const MAGPIE_URL = "https://magpie.nmmmmm.top/?view=providers";
const MAGPIE_PATTERN = "https://magpie.nmmmmm.top/*";
const connectionStatus = document.querySelector("#connectionStatus");
const batchStatus = document.querySelector("#batchStatus");

function showConnectionState(state, text) {
  connectionStatus.className = "connection-status " + state;
  connectionStatus.textContent = text;
}

async function checkConnection() {
  showConnectionState("checking", "Magpie 连接状态检查中…");
  const tabs = await chrome.tabs.query({ url: MAGPIE_PATTERN });
  const connectedTabs = await Promise.all(tabs.filter((tab) => tab.id).map(async (tab) => {
    try {
      const response = await chrome.tabs.sendMessage(tab.id, { type: "magpie-bridge-ping" });
      return response?.ok ? tab : null;
    } catch {
      return null;
    }
  }));
  if (connectedTabs.some(Boolean)) {
    showConnectionState("connected", "已连接 Magpie");
    return;
  }
  showConnectionState("disconnected", "未连接 Magpie");
}

chrome.storage.local.get(["batchStatus", "savedAccounts"]).then((saved) => {
  batchStatus.textContent = saved.batchStatus || "";
  if (Array.isArray(saved.savedAccounts)) {
    document.querySelector("#batchAccounts").value = saved.savedAccounts
      .map((account) => [account.username, account.password, account.totpSecret].join("----"))
      .join("\n");
  }
});
chrome.storage.onChanged.addListener((changes) => {
  if (changes.batchStatus) batchStatus.textContent = changes.batchStatus.newValue || "";
});
checkConnection();

function parseBatchAccounts(text) {
  return text.split(String.fromCharCode(10)).map((line) => line.trim()).filter(Boolean).map((line) => {
    const parts = line.includes(String.fromCharCode(9)) ? line.split(String.fromCharCode(9)) : line.split("----");
    if (parts.length !== 3 || !parts.every((part) => part.trim())) return null;
    return { username: parts[0].trim(), password: parts[1], totpSecret: parts[2].trim() };
  });
}

function waitForTab(tabId) {
  return new Promise((resolve) => {
    const onUpdated = (id, changeInfo) => {
      if (id !== tabId || changeInfo.status !== "complete") return;
      chrome.tabs.onUpdated.removeListener(onUpdated);
      resolve();
    };
    chrome.tabs.onUpdated.addListener(onUpdated);
    chrome.tabs.get(tabId).then((tab) => {
      if (tab.status === "complete") {
        chrome.tabs.onUpdated.removeListener(onUpdated);
        resolve();
      }
    }).catch(() => {
      chrome.tabs.onUpdated.removeListener(onUpdated);
      resolve();
    });
  });
}

async function installMagpieBridge(tabId) {
  const originPattern = "https://magpie.nmmmmm.top/*";
  const allowed = await chrome.permissions.contains({ origins: [originPattern] })
    || await chrome.permissions.request({ origins: [originPattern] });
  if (!allowed) throw new Error("未授予 Magpie 网站权限。");
  const existing = await chrome.scripting.getRegisteredContentScripts({ ids: ["magpie-chatgpt-auth-bridge"] });
  if (!existing.length) await chrome.scripting.registerContentScripts([{
    id: "magpie-chatgpt-auth-bridge",
    matches: [originPattern],
    js: ["bridge.js"],
    runAt: "document_idle",
    persistAcrossSessions: true,
  }]);
  await chrome.scripting.executeScript({ target: { tabId }, files: ["bridge.js"] });
}

document.querySelector("#batchSave").addEventListener("click", async () => {
  const accounts = parseBatchAccounts(document.querySelector("#batchAccounts").value);
  if (!accounts.length || accounts.some((account) => !account)) {
    batchStatus.textContent = "请按每行一个账号的格式填写完整批次。";
    return;
  }
  await chrome.storage.local.set({
    savedAccounts: accounts,
    username: accounts[0].username,
    password: accounts[0].password,
    totpSecret: accounts[0].totpSecret,
    batchStatus: "已保存 " + accounts.length + " 个账号，可随时启动批量授权。",
  });
});

document.querySelector("#batchStart").addEventListener("click", async () => {
  const accounts = parseBatchAccounts(document.querySelector("#batchAccounts").value);
  if (!accounts.length || accounts.some((account) => !account)) {
    batchStatus.textContent = "请按每行一个账号的格式填写完整批次。";
    return;
  }
  try {
    await chrome.storage.local.set({
      savedAccounts: accounts,
      batchAccounts: accounts,
      batchIndex: 0,
      batchRunning: true,
      batchStatus: "正在打开 Magpie，准备自动授权，共 " + accounts.length + " 个账号。",
    });
    const tab = await chrome.tabs.create({ url: MAGPIE_URL, active: true });
    await waitForTab(tab.id);
    await installMagpieBridge(tab.id);
    await chrome.tabs.sendMessage(tab.id, { type: "magpie-batch-start", accounts }).catch(() => {});
    batchStatus.textContent = "已启动自动批量授权，共 " + accounts.length + " 个账号。";
  } catch (error) {
    batchStatus.textContent = error.message || "无法启动批量授权。";
  }
});

document.querySelector("#batchStop").addEventListener("click", async () => {
  const tabs = await chrome.tabs.query({ url: ["https://magpie.nmmmmm.top/*"] });
  for (const tab of tabs) if (tab.id) chrome.tabs.sendMessage(tab.id, { type: "magpie-batch-stop" }).catch(() => {});
  await chrome.storage.local.remove(["batchAccounts", "batchIndex", "batchRunning"]);
  await chrome.storage.local.set({ batchStatus: "批量授权已停止。" });
});
