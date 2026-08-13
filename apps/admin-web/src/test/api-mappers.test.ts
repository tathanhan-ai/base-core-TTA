import { describe, expect, it } from "vitest";
import { mapManagementOverview, mapProjectSummary } from "@/lib/api-mappers";

describe("management API mappers", () => {
  it("maps projectId and enabled features into the admin project shape", () => {
    expect(mapProjectSummary({
      projectId: "projectos",
      name: "ProjectOS",
      type: "admin-dashboard",
      features: { auth: true, audit: true },
      domainServices: ["projectos-service"],
    })).toEqual({
      id: "projectos",
      name: "ProjectOS",
      type: "admin-dashboard",
      features: { auth: true, audit: true },
      serviceCount: 3,
    });
  });

  it("combines overview sections and service checks without inventing live data", () => {
    const result = mapManagementOverview({
      projectId: "projectos",
      checkedAt: "2026-08-13T08:00:00.000Z",
      sections: {
        users: { status: "ok", total: 9 },
        roles: { status: "unavailable", errorCode: "UPSTREAM_TIMEOUT" },
        audit: {
          status: "ok",
          items: [{ action: "role.create", actorId: "user-1", resource: "role", createdAt: "2026-08-13T07:55:00.000Z" }],
        },
      },
    }, [
      { key: "auth", name: "Authentication", state: "healthy", latencyMs: 23, checkedAt: "2026-08-13T08:00:00.000Z" },
      { key: "settings", name: "Settings", state: "not_configured", latencyMs: 80, checkedAt: "2026-08-13T08:00:00.000Z", errorCode: "NOT_CONFIGURED" },
    ]);

    expect(result.accounts).toBe(9);
    expect(result.roles).toBeNull();
    expect(result.sectionErrors.roles).toBe("UPSTREAM_TIMEOUT");
    expect(result.auditEvents).toBe(1);
    expect(result.healthyServices).toBe(1);
    expect(result.checkedServices).toBe(2);
    expect(result.services[1]).toMatchObject({ name: "Settings", status: "not_configured", latency: 80, errorCode: "NOT_CONFIGURED" });
    expect(result.activity[0].action).toBe("Role Create");
  });
});
