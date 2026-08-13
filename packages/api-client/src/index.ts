export type TokenStore = {
  getAccessToken: () => string | null | undefined;
  setAccessToken?: (token: string) => void;
  getRefreshToken?: () => string | null | undefined;
  setRefreshToken?: (token: string) => void;
  clear?: () => void;
};

export type ApiClientOptions = {
  baseUrl: string;
  tokenStore?: TokenStore;
  refreshAccessToken?: () => Promise<unknown>;
  onUnauthorized?: () => void;
};

export class ApiError extends Error {
  status: number;
  code?: string;
  details?: unknown;

  constructor(message: string, status: number, code?: string, details?: unknown) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export const createApiClient = ({ baseUrl, tokenStore, refreshAccessToken, onUnauthorized }: ApiClientOptions) => {
  let refreshInFlight: Promise<unknown> | null = null;

  const request = async <T>(path: string, init: RequestInit = {}, retried = false): Promise<T> => {
    const headers = new Headers(init.headers);
    const token = tokenStore?.getAccessToken?.();

    if (token) {
      headers.set("Authorization", `Bearer ${token}`);
    }

    if (init.body !== undefined && !headers.has("Content-Type")) {
      headers.set("Content-Type", "application/json");
    }

    const response = await fetch(`${baseUrl}${path}`, {
      ...init,
      headers,
    });
    const text = await response.text();
    const data = text ? JSON.parse(text) : null;

    if (!response.ok) {
      if (response.status === 401 && !retried && refreshAccessToken && tokenStore?.getRefreshToken?.()) {
        try {
          refreshInFlight ??= refreshAccessToken().finally(() => { refreshInFlight = null; });
          await refreshInFlight;
          return request<T>(path, init, true);
        } catch {
          tokenStore?.clear?.();
          onUnauthorized?.();
        }
      } else if (response.status === 401) {
        tokenStore?.clear?.();
        onUnauthorized?.();
      }

      throw new ApiError(data?.message || "Request failed", response.status, data?.code, data?.details);
    }

    return data as T;
  };

  return {
    request,
    get: <T>(path: string) => request<T>(path),
    post: <T>(path: string, body?: unknown) =>
      request<T>(path, { method: "POST", body: body === undefined ? undefined : JSON.stringify(body) }),
    put: <T>(path: string, body?: unknown) =>
      request<T>(path, { method: "PUT", body: body === undefined ? undefined : JSON.stringify(body) }),
    patch: <T>(path: string, body?: unknown) =>
      request<T>(path, { method: "PATCH", body: body === undefined ? undefined : JSON.stringify(body) }),
    delete: <T>(path: string) => request<T>(path, { method: "DELETE" }),
  };
};

export type ApiClient = ReturnType<typeof createApiClient>;

export * from "./v1/auth.client";
export * from "./v1/rbac.client";
export * from "./v1/settings.client";
export * from "./v1/user.client";
export * from "./v1/management.client";
