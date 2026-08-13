const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

test("management service explicitly disables inherited MongoDB configuration", () => {
  const source = fs.readFileSync(path.join(__dirname, "../src/index.js"), "utf8");
  assert.match(source, /startService\(\{[\s\S]*mongoUri:\s*""/);
});
