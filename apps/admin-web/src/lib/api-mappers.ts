import type { AdminProject, OverviewData } from "./types";

export type ProjectSummaryResponse = {
  projectId: string;
  name: string;
  type: string;
  features: Record<string, boolean>;
  domainServices?: string[];
};

type OverviewSection = { status: string; total?: number; items?: Array<Record<string, unknown>> };
export type ManagementOverviewResponse = {
  projectId: string;
  checkedAt: string;
  sections: Record<string, OverviewSection>;
};

export type ServiceStatusResponse = {
  key: string;
  name: string;
  state: "healthy" | "degraded" | "unreachable" | "not_configured";
  latencyMs?: number;
  checkedAt: string;
};

const humanize = (value: string) => value
  .replaceAll(/[._-]+/g, " ")
  .replace(/\b\w/g, (letter) => letter.toUpperCase());

export const mapProjectSummary = (project: ProjectSummaryResponse): AdminProject => ({
  id: project.projectId,
  name: project.name,
  type: project.type,
  features: project.features,
  serviceCount: Object.values(project.features).filter(Boolean).length + (project.domainServices?.length || 0),
});

export const mapManagementOverview = (
  overview: ManagementOverviewResponse,
  services: ServiceStatusResponse[]
): OverviewData => {
  const audit = overview.sections.audit?.items || [];
  return {
    accounts: overview.sections.users?.total || 0,
    roles: overview.sections.roles?.total || 0,
    healthyServices: services.filter((service) => service.state === "healthy").length,
    checkedServices: services.length,
    auditEvents: audit.length,
    services: services.map((service) => ({
      name: service.name,
      status: service.state === "not_configured" ? "unreachable" : service.state,
      latency: service.latencyMs || 0,
    })),
    activity: audit.map((entry) => ({
      action: humanize(String(entry.action || "Activity")),
      actor: String(entry.actorId || "System"),
      resource: humanize(String(entry.resource || "Platform")),
      when: entry.createdAt ? new Date(String(entry.createdAt)).toLocaleString() : "Recently",
    })),
  };
};
