import type { ServiceView } from "./types";

export type ServiceStatusResponse = {
  key: string;
  name: string;
  port?: number;
  state: "healthy" | "degraded" | "unreachable" | "not_configured";
  health?: "ok";
  latencyMs?: number;
  checkedAt: string;
  readiness?: "ready" | "not_ready";
  manifest?: { version?: string; responsibilities: string[] };
  errorCode?: string;
};

export const mapServiceStatus = (service: ServiceStatusResponse): ServiceView => ({
  key: service.key,
  name: service.name,
  port: service.port,
  status: service.state,
  health: service.health,
  readiness: service.readiness,
  latency: service.latencyMs || 0,
  checkedAt: service.checkedAt,
  manifest: service.manifest,
  errorCode: service.errorCode,
});
