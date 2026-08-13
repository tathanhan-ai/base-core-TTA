import type { AdminProject, OverviewData } from "./types";

export type ProjectSummaryResponse = {
  projectId: string;
  name: string;
  type: string;
  features: Record<string, boolean>;
  domainServices?: string[];
};

type OverviewSection = { status: "ok" | "unavailable"; total?: number; items?: Array<Record<string, unknown>>; errorCode?: string };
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
  readiness?: "ready" | "not_ready";
  manifest?: { version?: string; responsibilities: string[] };
  errorCode?: string;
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
  const sectionErrors = Object.fromEntries(Object.entries(overview.sections)
    .filter(([, section]) => section.status === "unavailable")
    .map(([key, section]) => [key, section.errorCode || "UPSTREAM_ERROR"]));
  const total = (key: string) => overview.sections[key]?.status === "ok" ? (overview.sections[key].total ?? 0) : null;
  return {
    accounts: total("users"),
    roles: total("roles"),
    healthyServices: services.filter((service) => service.state === "healthy").length,
    checkedServices: services.length,
    auditEvents: audit.length,
    checkedAt: overview.checkedAt,
    sectionErrors,
    services: services.map((service) => ({
      name: service.name,
      status: service.state,
      latency: service.latencyMs || 0,
      checkedAt: service.checkedAt,
      readiness: service.readiness,
      manifest: service.manifest,
      errorCode: service.errorCode,
    })),
    activity: audit.map((entry) => ({
      action: humanize(String(entry.action || "Activity")),
      actor: String(entry.actorId || "System"),
      resource: humanize(String(entry.resource || "Platform")),
      when: entry.createdAt ? new Date(String(entry.createdAt)).toLocaleString() : "Recently",
    })),
  };
};
