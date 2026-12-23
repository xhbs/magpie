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

  function chooseAnotherAccount() {
    if (location.hostname !== "auth.openai.com" || !location.pathname.includes("choose-an-account")) return false;
    const button = Array.from(document.querySelectorAll("button, a")).find((candidate) => {
      if (!visible(candidate)) return false;
      const labels = [candidate.textContent, candidate.getAttribute("aria-label"), candidate.getAttribute("title")]
        .filter(Boolean).map((label) => label.replace(/\s+/g, " ").trim());
      return labels.some((label) => /^(use another account|使用其他帐户|使用其他账户)$/i.test(label));
    });
    if (!button) return false;
    const step = "choose-another-account:" + location.pathname;
    stepChanged(step);
    if (submitted.has(step)) return true;
    button.click();
    submitted.add(step);
    return true;
  }

  function continueWorkspaceSelection() {
    if (location.hostname !== "auth.openai.com") return false;
    const pageText = document.body?.innerText || "";
    if (!/(choose|select) a workspace|choose a workspace|选择一个工作空间|选择工作空间/i.test(pageText)) return false;
    const button = Array.from(document.querySelectorAll("button")).find((candidate) => visible(candidate) && !candidate.disabled
      && /^(continue|继续)$/i.test(candidate.textContent.trim()));
    if (!button) return false;
    const step = "continue-workspace:" + location.pathname;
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
      if (chooseAnotherAccount()) return;
      if (continueWorkspaceSelection()) return;
      const hasLoginCredentials = username && password && totpSecret;
      if (hasLoginCredentials && await fillTOTP({ totpSecret })) return;
      if (hasLoginCredentials && await fillLogin({ username, password })) return;
      approveOAuth();
    } catch {
      // Keep unexpected page changes from breaking the user's tab.
    } finally {
      running = false;
    }
  }

  function activateWhenFlowIsReady() {
    chrome.runtime.sendMessage({ type: "auth-page-ready" }).then((result) => {
      if (!result?.active) {
        setTimeout(activateWhenFlowIsReady, 1000);
        return;
      }
      enabled = Boolean(result?.active);
      run();
      new MutationObserver(() => run()).observe(document.documentElement, { childList: true, subtree: true });
      setInterval(run, 1000);
    }).catch(() => setTimeout(activateWhenFlowIsReady, 1000));
  }

  activateWhenFlowIsReady();
})();
