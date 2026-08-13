import { describe, expect, it, vi } from "vitest";
import { authenticateAdmin, getIntendedRoute, isAdminUser, sanitizeIntendedRoute } from "@/lib/session-utils";

describe("admin session rules", () => {
  it("accepts admin and super-admin identities", () => {
    expect(isAdminUser({ role: "admin" })).toBe(true);
    expect(isAdminUser({ role: "super_admin" })).toBe(true);
  });

  it("clears tokens and rejects a non-admin login", async () => {
    const clear = vi.fn();

    await expect(
      authenticateAdmin(
        { adminLogin: vi.fn().mockResolvedValue({ user: { role: "customer" } }) },
        { email: "member@example.com", password: "password" },
        clear,
      ),
    ).rejects.toThrow("administrator account");
    expect(clear).toHaveBeenCalledOnce();
  });

  it("returns the authenticated admin identity", async () => {
    const user = { id: "1", name: "Ada", email: "ada@example.com", role: "admin" };
    const result = await authenticateAdmin(
      { adminLogin: vi.fn().mockResolvedValue({ user }) },
      { email: "ada@example.com", password: "password" },
      vi.fn(),
    );

    expect(result).toEqual(user);
  });

  it("preserves only safe local intended routes", () => {
    expect(sanitizeIntendedRoute("/projects/alpha/audit?actor=ada")).toBe(
      "/projects/alpha/audit?actor=ada",
    );
    expect(sanitizeIntendedRoute("https://malicious.example/path")).toBeNull();
    expect(sanitizeIntendedRoute("//malicious.example/path")).toBeNull();
    expect(getIntendedRoute("?next=%2Fprojects%2Falpha%2Fsettings")).toBe(
      "/projects/alpha/settings",
    );
  });
});
