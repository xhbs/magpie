if (!window.__magpieChatGPTBridgeInstalled) {
  window.__magpieChatGPTBridgeInstalled = true;
  chrome.runtime.sendMessage({ type: "connect-magpie" }).then((result) => {
    if (!result?.ok || !result.username) return;
    window.postMessage({ source: "magpie-chatgpt-auth-extension", type: "ready", username: result.username }, location.origin);
  }).catch(() => {});

window.addEventListener("message", (event) => {
  if (event.source !== window || event.origin !== location.origin) return;
  const message = event.data;
  if (message?.source !== "magpie" || message.type !== "codex-oauth-start") return;
  chrome.runtime.sendMessage({
    type: "codex-oauth-start",
    flowId: message.flowId,
    url: message.url,
  }).catch(() => {});
});

window.addEventListener("message", (event) => {
  if (event.source !== window || event.origin !== location.origin) return;
  const message = event.data;
  if (message?.source !== "magpie" || message.type !== "codex-oauth-stop") return;
  chrome.runtime.sendMessage({ type: "stop-chatgpt-flow", flowId: message.flowId }).catch(() => {});
});

chrome.runtime.onMessage.addListener((message) => {
  if (message?.type !== "chatgpt-callback") return;
  window.postMessage({
    source: "magpie-chatgpt-auth-extension",
    type: "callback",
    flowId: message.flowId,
    url: message.url,
  }, location.origin);
});
}
