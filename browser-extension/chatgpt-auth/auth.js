(() => {
  const submitted = new Set();
  let lastStep = "";
  let running = false;
  let enabled = false;

  function visible(element) {
    return Boolean(element && element.getClientRects().length && getComputedStyle(element).visibility !== "hidden");
  }

  function setValue(input, value) {
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set;
    setter.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.dispatchEvent(new Event("change", { bubbles: true }));
  }

  function clickSubmit(input) {
    const form = input?.form || input?.closest("form");
    const submit = form?.querySelector('button[type="submit"], input[type="submit"]')
      || Array.from(document.querySelectorAll("button")).find((button) => visible(button) && /^(continue|log in|sign in|verify|authorize|allow)$/i.test(button.textContent.trim()));
    if (submit && visible(submit) && !submit.disabled) submit.click();
    else if (form) form.requestSubmit();
  }

  function stepChanged(step) {
    if (step !== lastStep) {
      submitted.clear();
      lastStep = step;
    }
  }

  async function fillLogin(settings) {
    const passwordRoute = Array.from(document.querySelectorAll("a, button")).find((element) => visible(element)
      && /^(use password to continue|continue with password|使用密码继续)$/i.test(element.textContent.trim()));
    if (passwordRoute) {
      const step = "password-route:" + location.pathname;
      stepChanged(step);
      if (!submitted.has(step)) {
        passwordRoute.click();
        submitted.add(step);
      }
      return true;
    }

    const email = Array.from(document.querySelectorAll('input[type="email"], input[name*="email" i], input[autocomplete="username"]')).find(visible);
    const password = Array.from(document.querySelectorAll('input[type="password"]')).find(visible);
    const fields = [email, password].filter(Boolean);
    if (!fields.length) return false;

    const step = (password ? "password:" : "email:") + location.pathname;
    stepChanged(step);
    const actionKey = step + ":" + settings.username;
    if (submitted.has(actionKey)) return true;
    if (email && !email.value) setValue(email, settings.username);
    if (password && !password.value) setValue(password, settings.password);
    clickSubmit(password || email);
    submitted.add(actionKey);
    return true;
  }

  async function fillTOTP(settings) {
    const codeInput = Array.from(document.querySelectorAll('input[autocomplete="one-time-code"], input[name*="otp" i], input[name*="code" i], input[inputmode="numeric"]')).find(visible);
    if (!codeInput) return false;
    const step = "totp:" + location.pathname;
    stepChanged(step);
    const value = await globalThis.MagpieTOTP.code(settings.totpSecret);
    const actionKey = step + ":" + value;
    if (submitted.has(actionKey)) return true;
    setValue(codeInput, value);
    clickSubmit(codeInput);
    submitted.add(actionKey);
    return true;
  }

  function approveOAuth() {
    if (!location.pathname.startsWith("/oauth/authorize")) return false;
    const button = Array.from(document.querySelectorAll("button")).find((candidate) => visible(candidate) && !candidate.disabled
      && /^(continue|authorize|allow|accept)$/i.test(candidate.textContent.trim()));
    if (!button) return false;
    const step = "approve:" + location.pathname;
    stepChanged(step);
    if (submitted.has(step)) return true;
    button.click();
    submitted.add(step);
    return true;
  }

  async function run() {
    if (!enabled || running) return;
    running = true;
    try {
      const { username = "", password = "", totpSecret = "" } = await chrome.storage.local.get(["username", "password", "totpSecret"]);
      if (!username || !password || !totpSecret) return;
      if (await fillTOTP({ totpSecret })) return;
      if (await fillLogin({ username, password })) return;
      approveOAuth();
    } catch {
      // Keep unexpected page changes from breaking the user's tab.
    } finally {
      running = false;
    }
  }

  chrome.runtime.sendMessage({ type: "auth-page-ready" }).then((result) => {
    enabled = Boolean(result?.active);
    if (!enabled) return;
    run();
    new MutationObserver(() => run()).observe(document.documentElement, { childList: true, subtree: true });
    setInterval(run, 1000);
  }).catch(() => {});
})();
