import type { AdminUser, ServiceView } from "./types";

export const demoUser: AdminUser = { id: "demo-admin", name: "Morgan Lee", email: "admin@northstar.demo", role: "admin" };
export const demoServices: ServiceView[] = [
  { key: "apiGateway", name: "API Gateway", port: 4100, status: "healthy", health: "ok", readiness: "ready", latency: 42, checkedAt: "demo", manifest: { version: "preview", responsibilities: ["routing"] } },
  { key: "auth", name: "Authentication", port: 4101, status: "healthy", health: "ok", readiness: "ready", latency: 68, checkedAt: "demo", manifest: { version: "preview", responsibilities: ["sessions"] } },
  { key: "content", name: "Content", port: 4116, status: "unreachable", latency: 0, checkedAt: "demo", errorCode: "UPSTREAM_ERROR" },
  { key: "media", name: "Media", port: 4106, status: "not_configured", latency: 0, checkedAt: "demo", errorCode: "NOT_CONFIGURED" },
];
