import { createApiClient, createAuthClient, createManagementClient } from "@internal/api-client";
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
const refreshApi = createApiClient({ baseUrl, tokenStore });
const refreshAuth = createAuthClient(refreshApi, tokenStore);
export const rawApi = createApiClient({ baseUrl, tokenStore, refreshAccessToken: () => refreshAuth.refresh() });
export const authApi = createAuthClient(rawApi, tokenStore);
const managementApi = createManagementClient(rawApi);

export async function fetchProjects(): Promise<AdminProject[]> {
  const result = await managementApi.listProjects() as ProjectSummaryResponse[];
  return result.map(mapProjectSummary);
}

export async function fetchOverview(projectId: string): Promise<OverviewData> {
  const overview = await managementApi.getOverview(projectId) as ManagementOverviewResponse;
  let services: ServiceStatusResponse[] = [];
  try {
    services = await managementApi.getServices(projectId) as ServiceStatusResponse[];
  } catch (reason) {
    if (!(reason instanceof TypeError) && (!(reason instanceof Error) || !("status" in reason) || Number((reason as { status: number }).status) < 500)) throw reason;
  }
  return mapManagementOverview(overview, services);
}
