export const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_URL || "http://localhost:5000/api";

export const ADMIN_TOKEN_KEY = "angiagreen_admin_token";
export const ADMIN_USER_KEY = "angiagreen_admin_user";

export type Language = "vi" | "en" | "zh";
export type LocalizedText = Record<Language, string>;

export type Pagination = {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
};

export type PaginatedResponse<T> = {
  items: T[];
  pagination: Pagination;
};

export type AdminUser = {
  id: string;
  name: string;
  email: string;
  phone?: string;
  avatar?: string;
  role: "customer" | "doctor" | "admin";
  membershipLevel?: "member" | "silver" | "gold" | "platinum" | "diamond";
  points?: number;
};

export type AuthResponse = {
  user: AdminUser;
  token: string;
};

type RequestOptions = {
  method?: string;
  body?: unknown;
  headers?: HeadersInit;
};

const getToken = () => {
  if (typeof window === "undefined") {
    return "";
  }

  return localStorage.getItem(ADMIN_TOKEN_KEY) || "";
};

export const saveAdminSession = (response: AuthResponse) => {
  localStorage.setItem(ADMIN_TOKEN_KEY, response.token);
  localStorage.setItem(ADMIN_USER_KEY, JSON.stringify(response.user));
};

export const clearAdminSession = () => {
  localStorage.removeItem(ADMIN_TOKEN_KEY);
  localStorage.removeItem(ADMIN_USER_KEY);
};

export async function apiRequest<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const headers = new Headers(options.headers);
  const token = getToken();

  if (token) {
    headers.set("Authorization", `Bearer ${token}`);
  }

  if (options.body !== undefined) {
    headers.set("Content-Type", "application/json");
  }

  const response = await fetch(`${API_BASE_URL}${path}`, {
    method: options.method || "GET",
    headers,
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  });

  const text = await response.text();
  const data = text ? JSON.parse(text) : null;

  if (!response.ok) {
    throw new Error(data?.message || "Yeu cau khong thanh cong");
  }

  return data as T;
}

export const adminApi = {
  get: <T>(path: string) => apiRequest<T>(path),
  post: <T>(path: string, body: unknown) => apiRequest<T>(path, { method: "POST", body }),
  put: <T>(path: string, body: unknown) => apiRequest<T>(path, { method: "PUT", body }),
  patch: <T>(path: string, body: unknown) => apiRequest<T>(path, { method: "PATCH", body }),
  delete: <T>(path: string) => apiRequest<T>(path, { method: "DELETE" }),
};
