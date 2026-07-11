import type { ProjectSettings } from "@internal/contracts";
import type { ApiClient } from "../index";

export const createSettingsClient = (api: ApiClient, projectId: string) => {
  const request = <T>(path: string, init?: RequestInit) =>
    api.request<T>(path, {
      ...init,
      headers: { ...Object.fromEntries(new Headers(init?.headers)), "x-project-id": projectId },
    });

  return {
    getPublic: () => request<ProjectSettings>("/api/v1/settings/public"),
    update: (body: Partial<Omit<ProjectSettings, "projectId" | "updatedAt">>) =>
      request<ProjectSettings>("/api/v1/settings/admin", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      }),
  };
};
