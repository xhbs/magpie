const fields = ["username", "password", "totpSecret"];
const status = document.querySelector("#status");

chrome.storage.local.get(fields).then((saved) => {
  for (const name of fields) document.querySelector("#" + name).value = saved[name] || "";
});

document.querySelector("#save").addEventListener("click", async () => {
  const values = {
    username: document.querySelector("#username").value.trim(),
    password: document.querySelector("#password").value,
    totpSecret: document.querySelector("#totpSecret").value.trim(),
  };
  if (!values.username || !values.password || !values.totpSecret) {
    status.textContent = "请填写账号、密码和 2FA 密钥。";
    return;
  }
  try {
    await MagpieTOTP.code(values.totpSecret);
  } catch (error) {
    status.textContent = error.message;
    return;
  }
  await chrome.storage.local.set(values);
  status.textContent = "已保存在本机浏览器。";
});

document.querySelector("#connect").addEventListener("click", async () => {
  const saved = await chrome.storage.local.get(fields);
  if (!saved.username || !saved.password || !saved.totpSecret) {
    status.textContent = "请先保存账号、密码和 2FA 密钥。";
    return;
  }
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id || !/^https?:/.test(tab.url || "")) {
    status.textContent = "请先打开 Magpie 网页。";
    return;
  }
  try {
    const pageURL = new URL(tab.url);
    const originPattern = pageURL.protocol + "//" + pageURL.hostname + "/*";
    const hasPermission = await chrome.permissions.contains({ origins: [originPattern] });
    const allowed = hasPermission || await chrome.permissions.request({ origins: [originPattern] });
    if (!allowed) {
      status.textContent = "未授予当前 Magpie 网站权限。";
      return;
    }
    const existing = await chrome.scripting.getRegisteredContentScripts({ ids: ["magpie-chatgpt-auth-bridge"] });
    if (existing.length) await chrome.scripting.unregisterContentScripts({ ids: ["magpie-chatgpt-auth-bridge"] });
    await chrome.scripting.registerContentScripts([{
        id: "magpie-chatgpt-auth-bridge",
        matches: [originPattern],
        js: ["bridge.js"],
        runAt: "document_idle",
        persistAcrossSessions: true,
    }]);
    await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ["bridge.js"] });
    status.textContent = "已连接此 Magpie 网站，页面重载后仍可自动恢复登录。";
  } catch {
    status.textContent = "无法连接此网页，请刷新 Magpie 页面后重试。";
  }
});
