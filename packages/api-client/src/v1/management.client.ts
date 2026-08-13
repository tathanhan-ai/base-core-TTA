import type { ManagementOverview, ProjectSummary, ServiceStatus } from "@internal/contracts";
import type { ApiClient } from "../index";

const projectHeaders = (projectId: string) => ({ "x-project-id": projectId });

export const createManagementClient = (api: ApiClient) => ({
  listServices: () => api.get<ServiceStatus[]>("/api/v1/management/services"),
  listProjects: () => api.get<ProjectSummary[]>("/api/v1/management/projects"),
  getOverview: (projectId: string) =>
    api.request<ManagementOverview>(`/api/v1/management/projects/${encodeURIComponent(projectId)}/overview`, { headers: projectHeaders(projectId) }),
  getServices: (projectId: string) =>
    api.request<ServiceStatus[]>(`/api/v1/management/projects/${encodeURIComponent(projectId)}/services`, { headers: projectHeaders(projectId) }),
});
