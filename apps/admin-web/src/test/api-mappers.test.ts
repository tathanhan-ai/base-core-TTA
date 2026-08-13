import { describe, expect, it } from "vitest";
import { mapServiceStatus } from "@/lib/api-mappers";

describe("management API mappers", () => {
  it("preserves every global service diagnostic field", () => {
    expect(mapServiceStatus({
      key: "auth",
      name: "Authentication",
      port: 4101,
      state: "degraded",
      health: "ok",
      readiness: "not_ready",
      latencyMs: 80,
      checkedAt: "2026-08-13T08:00:00.000Z",
      manifest: { version: "2.0.0", responsibilities: ["sessions"] },
      errorCode: "UPSTREAM_TIMEOUT",
    })).toEqual({
      key: "auth",
      name: "Authentication",
      port: 4101,
      status: "degraded",
      health: "ok",
      readiness: "not_ready",
      latency: 80,
      checkedAt: "2026-08-13T08:00:00.000Z",
      manifest: { version: "2.0.0", responsibilities: ["sessions"] },
      errorCode: "UPSTREAM_TIMEOUT",
    });
  });
});
