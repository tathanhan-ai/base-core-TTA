const fs = require("fs");
const path = require("path");

const projectIdPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

const invalid = (message) => new Error(`Invalid project profile: ${message}`);

const validateProjectConfig = (config) => {
  if (!config || typeof config !== "object" || Array.isArray(config)) throw invalid("must be an object");
  if (config.schemaVersion !== "1.0") throw invalid("schemaVersion must be 1.0");
  if (typeof config.projectId !== "string" || !projectIdPattern.test(config.projectId)) throw invalid("projectId");
  if (typeof config.name !== "string" || !config.name.trim()) throw invalid("name");
  if (typeof config.type !== "string" || !config.type.trim()) throw invalid("type");
  if (!config.features || typeof config.features !== "object" || Array.isArray(config.features)) throw invalid("features");
  if (Object.values(config.features).some((enabled) => typeof enabled !== "boolean")) throw invalid("features values");
  if (config.locales && (!Array.isArray(config.locales) || config.locales.some((locale) => typeof locale !== "string"))) throw invalid("locales");
  if (config.domainServices && (!Array.isArray(config.domainServices) || config.domainServices.some((service) => typeof service !== "string"))) throw invalid("domainServices");
  return config;
};

const loadProjectRegistry = (projectsDir) => {
  const registry = new Map();
  const folders = fs.readdirSync(projectsDir, { withFileTypes: true }).filter((entry) => entry.isDirectory());
  for (const folder of folders) {
    const sourcePath = path.join(projectsDir, folder.name, "project.config.json");
    if (!fs.existsSync(sourcePath)) continue;
    let config;
    try {
      config = JSON.parse(fs.readFileSync(sourcePath, "utf8"));
    } catch (error) {
      if (error instanceof SyntaxError) throw new Error(`Invalid JSON in ${sourcePath}`);
      throw error;
    }
    validateProjectConfig(config);
    if (registry.has(config.projectId)) throw new Error(`Duplicate projectId: ${config.projectId}`);
    registry.set(config.projectId, Object.freeze({ ...config, sourcePath }));
  }
  return registry;
};

const toSummary = (project) => ({
  projectId: project.projectId,
  name: project.name,
  type: project.type,
  ...(project.locales ? { locales: [...project.locales] } : {}),
  features: Object.fromEntries(Object.entries(project.features || {}).filter(([, enabled]) => enabled)),
  ...(project.domainServices ? { domainServices: [...project.domainServices] } : {}),
});

const getAuthorizedProjects = (registry, projectIds) =>
  [...new Set(projectIds || [])]
    .map((projectId) => registry.get(projectId))
    .filter(Boolean)
    .map(toSummary)
    .sort((left, right) => left.name.localeCompare(right.name));

module.exports = { getAuthorizedProjects, loadProjectRegistry, toSummary, validateProjectConfig };
