if (!window.__magpieChatGPTBridgeInstalled) {
  window.__magpieChatGPTBridgeInstalled = true;
  let batchAccounts = [];
  let batchIndex = 0;
  let batchRunning = false;
  let batchAdvancing = false;
  let batchFlowId = "";

  const batchSleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const batchVisible = (element) => Boolean(element && element.getClientRects().length
    && getComputedStyle(element).visibility !== "hidden" && !element.disabled);
  const batchButton = (pattern, root = document) => Array.from(root.querySelectorAll("button"))
    .find((button) => {
      if (!batchVisible(button)) return false;
      const labels = [button.textContent, button.getAttribute("aria-label"), button.title]
        .filter(Boolean).map((value) => value.trim());
      return labels.some((label) => pattern.test(label));
    });

  async function batchWaitFor(find, timeout = 30000) {
    const deadline = Date.now() + timeout;
    while (Date.now() < deadline) {
      const value = find();
      if (value) return value;
      await batchSleep(300);
    }
    throw new Error("等待 Magpie 页面控件超时");
  }

  async function openChatGPTAccountForm() {
    const dialog = document.querySelector('[role="dialog"]');
    if (!dialog) {
      const existing = await batchWaitFor(() => batchButton(/^调整\s*ChatGPT$/i), 15000)
        .catch(() => null);
      if (existing) {
        existing.click();
      } else {
        const addProvider = await batchWaitFor(() => document.querySelector("#addProvider")
          || batchButton(/^添加供应商$/), 10000);
        if (!addProvider) throw new Error("找不到 Magpie 的供应商入口");
        addProvider.click();
        const tile = await batchWaitFor(() => document.querySelector('[data-pick="ChatGPT"]'));
        tile.click();
      }
    }

    const editor = await batchWaitFor(() => document.querySelector('[role="dialog"]'));
    const accountForm = batchButton(/添加另一个 ChatGPT 账号/, editor);
    if (!accountForm) throw new Error("ChatGPT 供应商页面没有添加账号入口");
    accountForm.click();
    await batchWaitFor(() => batchButton(/取消/, editor)
      && (editor.querySelector('input[placeholder*="回调"]')
        || editor.textContent.includes("请在浏览器中完成 ChatGPT 登录")), 15000);
  }

  async function batchStartAccount() {
    if (!batchRunning || batchIndex >= batchAccounts.length) {
      batchRunning = false;
      await chrome.storage.local.set({ batchRunning: false, batchStatus: "批量授权已完成。" });
      return;
    }
    const account = batchAccounts[batchIndex];
    await chrome.storage.local.set({
      username: account.username,
      password: account.password,
      totpSecret: account.totpSecret,
      batchIndex,
      batchStatus: "正在授权 " + account.username + "（" + (batchIndex + 1) + "/" + batchAccounts.length + "）",
    });
    await openChatGPTAccountForm();
  }

  async function batchAdvance() {
    if (!batchRunning || batchAdvancing) return;
    batchAdvancing = true;
    try {
      batchIndex += 1;
      await batchWaitFor(() => batchButton(/添加另一个 ChatGPT 账号/), 45000);
      await batchSleep(300);
      await batchStartAccount();
    } catch (error) {
      batchRunning = false;
      await chrome.storage.local.set({ batchRunning: false, batchStatus: "批量授权暂停：" + error.message });
    } finally {
      batchAdvancing = false;
    }
  }

  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (message?.type === "magpie-batch-start") {
      if (batchRunning) {
        sendResponse({ ok: true });
        return false;
      }
      batchAccounts = Array.isArray(message.accounts) ? message.accounts : [];
      batchIndex = 0;
      batchRunning = batchAccounts.length > 0;
      batchAdvancing = false;
      chrome.storage.local.set({ batchAccounts, batchIndex: 0, batchRunning });
      batchStartAccount().catch((error) => chrome.storage.local.set({ batchStatus: "批量授权启动失败：" + error.message }));
      sendResponse({ ok: batchRunning });
      return false;
    }
    if (message?.type === "magpie-batch-stop") {
      batchRunning = false;
      batchAccounts = [];
      batchIndex = 0;
      if (batchFlowId) window.postMessage({ source: "magpie", type: "codex-oauth-stop", flowId: batchFlowId }, location.origin);
      batchFlowId = "";
      chrome.storage.local.set({ batchRunning: false, batchStatus: "批量授权已停止。" });
      sendResponse({ ok: true });
      return false;
    }
  });

  chrome.storage.local.get(["batchAccounts", "batchIndex", "batchRunning"]).then((saved) => {
    if (!saved.batchRunning || !Array.isArray(saved.batchAccounts) || !saved.batchAccounts.length) return;
    batchAccounts = saved.batchAccounts;
    batchIndex = Number.isInteger(saved.batchIndex) ? saved.batchIndex : 0;
    batchRunning = true;
    batchStartAccount().catch((error) => chrome.storage.local.set({ batchStatus: "批量授权恢复失败：" + error.message }));
  });

  function announceMagpieConnection() {
    chrome.runtime.sendMessage({ type: "connect-magpie" }).then((result) => {
      if (!result?.ok) return;
      window.postMessage({
        source: "magpie-chatgpt-auth-extension",
        type: "ready",
        username: result.username || "",
        usernames: result.usernames || [],
      }, location.origin);
    }).catch(() => {});
  }

  announceMagpieConnection();
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === "local" && changes.savedAccounts) announceMagpieConnection();
  });

window.addEventListener("message", (event) => {
  if (event.source !== window || event.origin !== location.origin) return;
  const message = event.data;
  if (message?.source !== "magpie" || message.type !== "codex-oauth-start") return;
  batchFlowId = message.flowId || "";
  chrome.runtime.sendMessage({
    type: "codex-oauth-start",
    flowId: message.flowId,
    url: message.url,
    username: message.username || "",
  }).catch(() => {});
});

window.addEventListener("message", (event) => {
  if (event.source !== window || event.origin !== location.origin) return;
  const message = event.data;
  if (message?.source !== "magpie" || message.type !== "codex-oauth-stop") return;
  chrome.runtime.sendMessage({ type: "stop-chatgpt-flow", flowId: message.flowId }).catch(() => {});
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message?.type === "magpie-bridge-ping") {
    sendResponse({ ok: true });
    return false;
  }
  if (message?.type !== "chatgpt-callback") return;
  window.postMessage({
    source: "magpie-chatgpt-auth-extension",
    type: "callback",
    flowId: message.flowId,
    url: message.url,
  }, location.origin);
  batchFlowId = "";
  if (batchRunning) batchAdvance();
});
}
