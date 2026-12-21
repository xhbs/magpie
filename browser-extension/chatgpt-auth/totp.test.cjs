const assert = require("node:assert/strict");
const test = require("node:test");

require("./totp.js");

test("generates the RFC 6238 SHA-1 six-digit code", async () => {
  const code = await globalThis.MagpieTOTP.code("GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ", 59000);
  assert.equal(code, "287082");
});

test("accepts spaces and padding in a Base32 secret", async () => {
  const plain = await globalThis.MagpieTOTP.code("GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ", 59000);
  const spaced = await globalThis.MagpieTOTP.code("GEZD GNBV GY3T QOJQ GEZD GNBV GY3T QOJQ====", 59000);
  assert.equal(spaced, plain);
});

test("rejects a secret outside the Base32 alphabet", async () => {
  await assert.rejects(globalThis.MagpieTOTP.code("not-a-secret!", 59000), /Base32/);
});
