const FLOW_KEY = "activeChatGPTFlow";

chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if (message?.type === "connect-magpie") {
    chrome.storage.local.get("username").then((saved) => respond({ ok: Boolean(sender.tab?.id), username: saved.username || "" }));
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
    chrome.storage.session.set({ [FLOW_KEY]: { flowId: message.flowId, tabId, state: url.searchParams.get("state") || "", startedAt: Date.now() } });
    respond({ ok: true });
    return;
  }

  if (message?.type === "stop-chatgpt-flow") {
    chrome.storage.session.get(FLOW_KEY).then((result) => {
      if (!message.flowId || result[FLOW_KEY]?.flowId === message.flowId) chrome.storage.session.remove(FLOW_KEY);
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
  if (!flow?.flowId || !flow.tabId || !callback.searchParams.get("code") || !callback.searchParams.get("state")
    || callback.searchParams.get("state") !== flow.state) return;

  try {
    await chrome.tabs.sendMessage(flow.tabId, { type: "chatgpt-callback", flowId: flow.flowId, url: details.url });
    await chrome.storage.session.remove(FLOW_KEY);
  } catch {
    // Magpie still has its callback field if its page was reloaded or closed.
  }
});
