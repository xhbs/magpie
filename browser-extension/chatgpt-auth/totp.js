(function attachMagpieTOTP(root) {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

  function decodeSecret(secret) {
    const normalized = String(secret || "").toUpperCase().replace(/[\s=-]/g, "");
    if (!normalized || /[^A-Z2-7]/.test(normalized)) throw new Error("2FA 密钥不是有效的 Base32 字符串。");
    let bits = 0;
    let value = 0;
    const bytes = [];
    for (const character of normalized) {
      value = (value << 5) | alphabet.indexOf(character);
      bits += 5;
      if (bits >= 8) {
        bytes.push((value >>> (bits - 8)) & 255);
        bits -= 8;
      }
    }
    return new Uint8Array(bytes);
  }

  async function code(secret, now = Date.now()) {
    const key = await crypto.subtle.importKey("raw", decodeSecret(secret), { name: "HMAC", hash: "SHA-1" }, false, ["sign"]);
    const counter = BigInt(Math.floor(now / 30000));
    const message = new Uint8Array(8);
    new DataView(message.buffer).setBigUint64(0, counter);
    const digest = new Uint8Array(await crypto.subtle.sign("HMAC", key, message));
    const offset = digest[digest.length - 1] & 15;
    const binary = ((digest[offset] & 127) << 24) | (digest[offset + 1] << 16) | (digest[offset + 2] << 8) | digest[offset + 3];
    return String(binary % 1000000).padStart(6, "0");
  }

  root.MagpieTOTP = { code };
})(globalThis);
