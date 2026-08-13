import type { AdminProject, AdminUser, OverviewData } from "./types";

export const demoUser: AdminUser = { id: "demo-admin", name: "Morgan Lee", email: "admin@northstar.demo", role: "admin" };
export const demoProjects: AdminProject[] = [
  { id: "projectos", name: "ProjectOS", type: "Admin workspace", features: { auth: true, rbac: true, audit: true, settings: true }, serviceCount: 6 },
  { id: "anti-scam", name: "Uy Tin Mang", type: "Trust platform", features: { auth: true, rbac: true, audit: true, settings: true }, serviceCount: 7 },
];
export const demoOverview: OverviewData = {
  accounts: 2847, roles: 12, healthyServices: 5, checkedServices: 6, auditEvents: 184,
  checkedAt: "demo",
  sectionErrors: {},
  services: [
    { name: "API Gateway", status: "healthy", latency: 42, checkedAt: "demo" },
    { name: "Authentication", status: "healthy", latency: 68, checkedAt: "demo" },
    { name: "RBAC & Audit", status: "healthy", latency: 81, checkedAt: "demo" },
    { name: "Settings", status: "degraded", latency: 346, checkedAt: "demo" },
  ],
  activity: [
    { action: "Role updated", actor: "Avery Chen", resource: "Support lead", when: "8 min ago" },
    { action: "Account unlocked", actor: "Morgan Lee", resource: "jamie@company.com", when: "24 min ago" },
    { action: "Settings published", actor: "Noah Williams", resource: "Project identity", when: "1 hr ago" },
    { action: "Access assigned", actor: "Avery Chen", resource: "Operations admin", when: "2 hr ago" },
  ],
};
