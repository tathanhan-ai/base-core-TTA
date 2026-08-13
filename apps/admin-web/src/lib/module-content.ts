export type ModuleContent = {
  title: string;
  description: string;
  state: "planned" | "available-on-overview";
  capabilities: string[];
};

const modules: Record<string, ModuleContent> = {
  users: {
    title: "Users",
    description: "Project-scoped account and profile administration.",
    state: "planned",
    capabilities: ["Search and filter accounts", "Review user profiles", "Lock or reactivate access"],
  },
  roles: {
    title: "Roles & access",
    description: "Project roles, permissions, and user assignments.",
    state: "planned",
    capabilities: ["Create project roles", "Edit permission keys", "Assign roles to users"],
  },
  audit: {
    title: "Audit log",
    description: "Trace administrative activity and request context.",
    state: "planned",
    capabilities: ["Filter by actor and action", "Inspect resource metadata", "Trace request IDs"],
  },
  settings: {
    title: "Project settings",
    description: "Identity, locale, SEO, contact, and feature configuration.",
    state: "planned",
    capabilities: ["Manage project identity", "Configure locales and SEO", "Review feature flags"],
  },
  services: {
    title: "Service status",
    description: "Read-only platform health, readiness, and latency.",
    state: "available-on-overview",
    capabilities: ["Live health on Overview", "Readiness and latency aggregation", "No restart or deployment controls"],
  },
};

export const getModuleContent = (module: string) => modules[module] || null;
