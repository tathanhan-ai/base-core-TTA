import type {
  AuthSession,
  LoginRequest,
  MessageResponse,
  PasswordResetRequest,
  RegisterRequest,
  SafeUser,
} from "@internal/contracts";
import type { ApiClient, TokenStore } from "../index";

const saveSession = (store: TokenStore | undefined, session: AuthSession) => {
  store?.setAccessToken?.(session.accessToken);
  store?.setRefreshToken?.(session.refreshToken);
  return session;
};

export const createAuthClient = (api: ApiClient, tokenStore?: TokenStore) => ({
  register: async (body: RegisterRequest) =>
    saveSession(tokenStore, await api.post<AuthSession>("/api/v1/auth/register", body)),
  login: async (body: LoginRequest) =>
    saveSession(tokenStore, await api.post<AuthSession>("/api/v1/auth/login", body)),
  adminLogin: async (body: LoginRequest) =>
    saveSession(tokenStore, await api.post<AuthSession>("/api/v1/auth/admin/login", body)),
  refresh: async () => {
    const refreshToken = tokenStore?.getRefreshToken?.();
    if (!refreshToken) {
      throw new Error("Refresh token is missing");
    }

    return saveSession(
      tokenStore,
      await api.post<AuthSession>("/api/v1/auth/refresh", { refreshToken })
    );
  },
  logout: async () => {
    const response = await api.post<MessageResponse>("/api/v1/auth/logout", {
      refreshToken: tokenStore?.getRefreshToken?.(),
    });
    tokenStore?.clear?.();
    return response;
  },
  me: () => api.get<SafeUser>("/api/v1/auth/me"),
  forgotPassword: (email: string) =>
    api.post<MessageResponse>("/api/v1/auth/forgot-password", { email }),
  resetPassword: (body: PasswordResetRequest) =>
    api.post<MessageResponse>("/api/v1/auth/reset-password", body),
  adminListUsers: (page = 1, limit = 20, search = "", status?: "active" | "locked" | "disabled") => {
    const query = new URLSearchParams({ page: String(page), limit: String(limit) });
    if (search) query.set("search", search);
    if (status) query.set("status", status);
    return api.get<import("@internal/contracts").PaginatedResponse<SafeUser>>(
      `/api/v1/auth/admin/users?${query}`
    );
  },
  adminUpdateStatus: (userId: string, status: "active" | "locked" | "disabled") =>
    api.patch<SafeUser>(`/api/v1/auth/admin/users/${userId}/status`, { status }),
  adminUpdateAccess: (userId: string, role: string, projectIds: string[]) =>
    api.patch<SafeUser>(`/api/v1/auth/admin/users/${userId}/access`, { role, projectIds }),
});
