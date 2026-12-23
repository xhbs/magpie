const FLOW_KEY = "activeChatGPTFlow";
const MAGPIE_PATTERN = "https://magpie.nmmmmm.top/*";

async function connectMagpieTab(tabId, url) {
  if (!tabId || !url?.startsWith("https://magpie.nmmmmm.top/")) return;
  try {
    await chrome.scripting.executeScript({ target: { tabId }, files: ["bridge.js"] });
  } catch {
    // A tab can close or navigate while the background is connecting it.
  }
}

async function connectOpenMagpieTabs() {
  const tabs = await chrome.tabs.query({ url: MAGPIE_PATTERN });
  await Promise.all(tabs.map((tab) => connectMagpieTab(tab.id, tab.url)));
}

chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  if (changeInfo.status === "complete") connectMagpieTab(tabId, tab.url);
});
chrome.runtime.onStartup.addListener(connectOpenMagpieTabs);
chrome.runtime.onInstalled.addListener(connectOpenMagpieTabs);
connectOpenMagpieTabs();

chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if (message?.type === "connect-magpie") {
    chrome.storage.local.get(["username", "savedAccounts"]).then((saved) => {
      const usernames = Array.isArray(saved.savedAccounts)
        ? saved.savedAccounts.map((account) => account.username).filter(Boolean)
        : [];
      if (!usernames.length && saved.username) usernames.push(saved.username);
      respond({ ok: Boolean(sender.tab?.id), username: saved.username || "", usernames });
    });
    return true;
  }

  if (message?.type === "auth-page-ready") {
    chrome.storage.session.get(FLOW_KEY).then((result) => {
      const flow = result[FLOW_KEY];
      respond({ active: Boolean(flow?.flowId && Date.now() - flow.startedAt < 10 * 60 * 1000) });
    });
    return true;
  }

  if (message?.type === "codex-oauth-start") {
    const tabId = sender.tab?.id;
    let url;
    try {
      url = new URL(message.url);
    } catch {
      respond({ ok: false });
      return;
    }
    if (!tabId || !message.flowId || url.origin !== "https://auth.openai.com" || url.pathname !== "/oauth/authorize") {
      respond({ ok: false });
      return;
    }
    (async () => {
      if (typeof message.username === "string" && message.username) {
        const saved = await chrome.storage.local.get("savedAccounts");
        const requestedUsername = message.username.toLowerCase();
        const account = saved.savedAccounts?.find((item) => typeof item.username === "string"
          && item.username.toLowerCase() === requestedUsername);
        if (account) {
          await chrome.storage.local.set({
            username: account.username,
            password: account.password,
            totpSecret: account.totpSecret,
          });
        }
      }
      const previous = await chrome.storage.session.get(FLOW_KEY);
      if (previous[FLOW_KEY]?.authTabId && previous[FLOW_KEY].authTabId !== tabId) {
        await chrome.tabs.remove(previous[FLOW_KEY].authTabId).catch(() => {});
      }
      const flow = {
        flowId: message.flowId,
        tabId,
        authTabId: 0,
        state: url.searchParams.get("state") || "",
        startedAt: Date.now(),
      };
      await chrome.storage.session.set({ [FLOW_KEY]: flow });
      const authTab = await chrome.tabs.create({ url: url.href, active: true });
      await chrome.storage.session.set({ [FLOW_KEY]: { ...flow, authTabId: authTab.id || 0 } });
      respond({ ok: true, authTabId: authTab.id || 0 });
    })().catch(() => respond({ ok: false }));
    return true;
  }

  if (message?.type === "stop-chatgpt-flow") {
    chrome.storage.session.get(FLOW_KEY).then((result) => {
      const flow = result[FLOW_KEY];
      if (!message.flowId || flow?.flowId === message.flowId) {
        if (flow?.authTabId) chrome.tabs.remove(flow.authTabId).catch(() => {});
        chrome.storage.session.remove(FLOW_KEY);
      }
      respond({ ok: true });
    });
    return true;
  }
});

chrome.webNavigation.onBeforeNavigate.addListener(async (details) => {
  if (details.frameId !== 0) return;
  let callback;
  try {
    callback = new URL(details.url);
  } catch {
    return;
  }
  if (callback.protocol !== "http:" || !["localhost", "127.0.0.1"].includes(callback.hostname)
    || callback.port !== "1455" || callback.pathname !== "/auth/callback") return;

  const result = await chrome.storage.session.get(FLOW_KEY);
  const flow = result[FLOW_KEY];
  if (!flow?.flowId || !flow.tabId || (flow.authTabId && details.tabId !== flow.authTabId)
    || !callback.searchParams.get("code") || !callback.searchParams.get("state")
    || callback.searchParams.get("state") !== flow.state) return;

  try {
    await chrome.tabs.sendMessage(flow.tabId, { type: "chatgpt-callback", flowId: flow.flowId, url: details.url });
    if (flow.authTabId) chrome.tabs.remove(flow.authTabId).catch(() => {});
    await chrome.storage.session.remove(FLOW_KEY);
  } catch {
    // Magpie still has its callback field if its page was reloaded or closed.
  }
});
