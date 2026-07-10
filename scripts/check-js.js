const { readdirSync, statSync } = require("fs");
const { join } = require("path");
const { spawnSync } = require("child_process");

const root = process.cwd();
const ignored = new Set(["node_modules", ".git", "dist", "build", ".next"]);
const files = [];

const walk = (dir) => {
  for (const name of readdirSync(dir)) {
    if (ignored.has(name)) {
      continue;
    }

    const filePath = join(dir, name);
    const stat = statSync(filePath);

    if (stat.isDirectory()) {
      walk(filePath);
      continue;
    }

    if (name.endsWith(".js")) {
      files.push(filePath);
    }
  }
};

walk(root);

for (const file of files) {
  const result = spawnSync(process.execPath, ["--check", file], { stdio: "inherit" });
  if (result.status !== 0) {
    process.exit(result.status);
  }
}

console.log(`Checked ${files.length} JavaScript files.`);
