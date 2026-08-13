import type { AdminUser } from "./types";

type LoginClient = { adminLogin: (input: { email: string; password: string }) => Promise<{ user: AdminUser }> };

export const isAdminUser = (user: { role?: string } | null | undefined) =>
  user?.role === "admin" || user?.role === "super_admin";

export async function authenticateAdmin(
  client: LoginClient,
  input: { email: string; password: string },
  clearTokens: () => void,
) {
  const session = await client.adminLogin(input);
  if (!isAdminUser(session.user)) {
    clearTokens();
    throw new Error("Sign in with an administrator account.");
  }
  return session.user;
}

export function sanitizeIntendedRoute(value: string | null) {
  if (!value || !value.startsWith("/") || value.startsWith("//")) return null;
  return value;
}

export function getIntendedRoute(search: string) {
  return sanitizeIntendedRoute(new URLSearchParams(search).get("next"));
}
