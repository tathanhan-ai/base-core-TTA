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
  accounts: number;
  roles: number;
  healthyServices: number;
  checkedServices: number;
  auditEvents: number;
  services: Array<{ name: string; status: "healthy" | "degraded" | "unreachable"; latency: number }>;
  activity: Array<{ action: string; actor: string; resource: string; when: string }>;
};
