import type {
  AuditLog,
  EffectivePermissions,
  PaginatedResponse,
  PermissionCheckResponse,
  RbacRole,
} from "@internal/contracts";
import type { ApiClient } from "../index";

export const createRbacClient = (api: ApiClient) => ({
  listRoles: () => api.get<RbacRole[]>("/api/v1/rbac/roles"),
  getRole: (roleKey: string) => api.get<RbacRole>(`/api/v1/rbac/roles/${roleKey}`),
  createRole: (body: Omit<RbacRole, "id" | "system"> & { system?: boolean }) =>
    api.post<RbacRole>("/api/v1/rbac/roles", body),
  updateRole: (roleKey: string, body: Partial<Omit<RbacRole, "id" | "key" | "system">>) =>
    api.put<RbacRole>(`/api/v1/rbac/roles/${roleKey}`, body),
  deleteRole: (roleKey: string) => api.delete<void>(`/api/v1/rbac/roles/${roleKey}`),
  myPermissions: () => api.get<EffectivePermissions>("/api/v1/rbac/me/permissions"),
  checkPermission: (permission: string) =>
    api.post<PermissionCheckResponse>("/api/v1/rbac/me/check", { permission }),
  getUserRoles: (userId: string) =>
    api.get<EffectivePermissions>(`/api/v1/rbac/users/${userId}/roles`),
  setUserRoles: (userId: string, roles: string[]) =>
    api.put<EffectivePermissions>(`/api/v1/rbac/users/${userId}/roles`, { roles }),
  listAudit: (page = 1, limit = 20) =>
    api.get<PaginatedResponse<AuditLog>>(`/api/v1/audit/logs?page=${page}&limit=${limit}`),
});
