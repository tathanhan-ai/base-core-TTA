import { createApiClient, createAuthClient, createManagementClient } from "@internal/api-client";
import { createBrowserTokenStore } from "@internal/web-auth";
import {
  mapServiceStatus,
  type ServiceStatusResponse,
} from "./api-mappers";
import type { ServiceView } from "./types";

export const tokenStore = createBrowserTokenStore("admin-web:access", typeof window === "undefined" ? undefined : window.localStorage);
const baseUrl = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4100";
const refreshApi = createApiClient({ baseUrl, tokenStore });
const refreshAuth = createAuthClient(refreshApi, tokenStore);
export const rawApi = createApiClient({ baseUrl, tokenStore, refreshAccessToken: () => refreshAuth.refresh() });
export const authApi = createAuthClient(rawApi, tokenStore);
const managementApi = createManagementClient(rawApi);

export async function fetchServices(): Promise<ServiceView[]> {
  const services = await managementApi.listServices() as ServiceStatusResponse[];
  return services.map(mapServiceStatus);
}
