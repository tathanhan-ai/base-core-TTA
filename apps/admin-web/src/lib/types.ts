export type AdminUser = {
  id: string;
  name: string;
  email: string;
  role: string;
  projectIds?: string[];
};

export type ServiceState = "healthy" | "degraded" | "unreachable" | "not_configured";

export type ServiceView = {
  key: string;
  name: string;
  port?: number;
  status: ServiceState;
  health?: "ok";
  readiness?: "ready" | "not_ready";
  latency: number;
  checkedAt: string;
  manifest?: { version?: string; responsibilities: string[] };
  errorCode?: string;
};
