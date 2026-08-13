export type AdminUser = {
  id: string;
  name: string;
  email: string;
  role: string;
  projectIds?: string[];
};

export type AdminProject = {
  id: string;
  name: string;
  type: string;
  features: Record<string, boolean>;
  serviceCount: number;
};

export type OverviewData = {
  accounts: number | null;
  roles: number | null;
  healthyServices: number;
  checkedServices: number;
  auditEvents: number;
  checkedAt: string;
  sectionErrors: Record<string, string>;
  services: Array<{ name: string; status: "healthy" | "degraded" | "unreachable" | "not_configured"; latency: number; checkedAt: string; readiness?: "ready" | "not_ready"; errorCode?: string; manifest?: { version?: string; responsibilities: string[] } }>;
  activity: Array<{ action: string; actor: string; resource: string; when: string }>;
};
