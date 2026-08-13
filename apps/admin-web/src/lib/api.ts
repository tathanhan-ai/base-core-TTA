import { createApiClient, createAuthClient } from "@internal/api-client";
import { createBrowserTokenStore } from "@internal/web-auth";
import {
  mapManagementOverview,
  mapProjectSummary,
  type ManagementOverviewResponse,
  type ProjectSummaryResponse,
  type ServiceStatusResponse,
} from "./api-mappers";
import type { AdminProject, OverviewData } from "./types";

export const tokenStore = createBrowserTokenStore("admin-web:access", typeof window === "undefined" ? undefined : window.localStorage);
const baseUrl = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4100";
export const rawApi = createApiClient({ baseUrl, tokenStore });
export const authApi = createAuthClient(rawApi, tokenStore);

export async function fetchProjects(): Promise<AdminProject[]> {
  const result = await rawApi.get<ProjectSummaryResponse[]>("/api/v1/management/projects");
  return result.map(mapProjectSummary);
}

export async function fetchOverview(projectId: string): Promise<OverviewData> {
  const headers = { "x-project-id": projectId };
  const [overview, services] = await Promise.all([
    rawApi.request<ManagementOverviewResponse>(`/api/v1/management/projects/${projectId}/overview`, { headers }),
    rawApi.request<ServiceStatusResponse[]>(`/api/v1/management/projects/${projectId}/services`, { headers }),
  ]);
  return mapManagementOverview(overview, services);
}
