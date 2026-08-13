import { describe, expect, it } from "vitest";
import { buildNavigation, resolveProjectSwitchPath } from "@/lib/navigation";
import type { AdminProject } from "@/lib/types";

const project = (features: Record<string, boolean>): AdminProject => ({
  id: "alpha",
  name: "Alpha Cloud",
  type: "admin-dashboard",
  features,
  serviceCount: 4,
});

describe("buildNavigation", () => {
  it("groups core modules and omits disabled features", () => {
    const groups = buildNavigation(project({ auth: true, rbac: false, audit: true, settings: true }));
    const keys = groups.flatMap((group) => group.items.map((item) => item.key));

    expect(groups.map((group) => group.label)).toEqual(["Workspace", "Manage", "Configure"]);
    expect(keys).toEqual(["overview", "users", "audit", "settings", "services"]);
    expect(keys).not.toContain("roles");
  });
});

describe("resolveProjectSwitchPath", () => {
  it("preserves a module available in the destination project", () => {
    expect(
      resolveProjectSwitchPath(
        "/projects/alpha/settings?section=seo",
        project({ settings: true }),
      ),
    ).toBe("/projects/alpha/settings");
  });

  it("falls back to overview when a module is unavailable", () => {
    expect(resolveProjectSwitchPath("/projects/source/roles", project({ rbac: false }))).toBe(
      "/projects/alpha/overview",
    );
  });
});
