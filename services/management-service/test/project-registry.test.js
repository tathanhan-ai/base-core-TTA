const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");

const { getAuthorizedProjects, loadProjectRegistry } = require("../src/project-registry");

const fixture = (root, folder, profile) => {
  const directory = path.join(root, folder);
  fs.mkdirSync(directory, { recursive: true });
  fs.writeFileSync(path.join(directory, "project.config.json"), JSON.stringify(profile));
};

const profile = (overrides = {}) => ({
  schemaVersion: "1.0",
  projectId: "northwind",
  name: "Northwind",
  type: "admin-dashboard",
  locales: ["en"],
  features: { auth: true, audit: false },
  domainServices: ["northwind-service"],
  adapters: { storage: "s3", credentials: "must-not-leak" },
  ...overrides,
});

test("loads valid profiles and returns safe, enabled feature summaries for authorized projects", (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "management-projects-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  fixture(root, "northwind", profile());
  fixture(root, "other", profile({ projectId: "other", name: "Other", features: { auth: false, audit: true } }));

  const registry = loadProjectRegistry(root);
  const result = getAuthorizedProjects(registry, ["northwind", "missing"]);

  assert.equal(registry.get("northwind").projectId, "northwind");
  assert.deepEqual(result, [{
    projectId: "northwind",
    name: "Northwind",
    type: "admin-dashboard",
    locales: ["en"],
    features: { auth: true },
    domainServices: ["northwind-service"],
  }]);
  assert.equal(JSON.stringify(result).includes("credentials"), false);
  assert.equal(JSON.stringify(result).includes("sourcePath"), false);
});

test("rejects malformed, invalid, and duplicate project profiles", (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "management-projects-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  fs.mkdirSync(path.join(root, "bad-json"));
  fs.writeFileSync(path.join(root, "bad-json", "project.config.json"), "{");
  assert.throws(() => loadProjectRegistry(root), /Invalid JSON/);

  fs.rmSync(path.join(root, "bad-json"), { recursive: true });
  fixture(root, "bad-id", profile({ projectId: "Invalid ID" }));
  assert.throws(() => loadProjectRegistry(root), /projectId/);

  fs.rmSync(path.join(root, "bad-id"), { recursive: true });
  fixture(root, "one", profile());
  fixture(root, "two", profile());
  assert.throws(() => loadProjectRegistry(root), /Duplicate projectId/);
});
