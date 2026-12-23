// Run with node --test internal/gui/tests/render-providers-null.test.cjs.
// Providers can be cleared while the page is switching views. A queued redraw
// from a lazy import must wait for the next provider response instead of
// dereferencing the cleared value.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { test } = require("node:test");

const source = fs.readFileSync(path.resolve(__dirname, "../assets/app.js"), "utf8").replace(/\r\n/g, "\n");
const start = source.indexOf("function renderProviders(quiet) {");
assert.notEqual(start, -1, "app.js no longer has renderProviders");
const end = source.indexOf("\n}\n", start);
assert.notEqual(end, -1, "renderProviders is not closed at the left margin");

test("a queued provider redraw waits while provider data is cleared", () => {
  const renderProviders = source.slice(start, end + 2);
  const context = vm.createContext({ providers: null });
  vm.runInContext(renderProviders + "\nrenderProviders();", context);
});
