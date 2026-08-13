import { describe, expect, it } from "vitest";
import { ApiError } from "@internal/api-client";
import { isAuthorizationError, isInfrastructureError } from "@/lib/api-errors";

describe("dashboard API error classification", () => {
  it("never classifies access denial as an infrastructure fallback", () => {
    expect(isAuthorizationError(new ApiError("Denied", 401))).toBe(true);
    expect(isAuthorizationError(new ApiError("Forbidden", 403))).toBe(true);
    expect(isInfrastructureError(new ApiError("Denied", 401))).toBe(false);
    expect(isInfrastructureError(new ApiError("Forbidden", 403))).toBe(false);
  });

  it("allows demo fallback only for network and server failures", () => {
    expect(isInfrastructureError(new TypeError("fetch failed"))).toBe(true);
    expect(isInfrastructureError(new ApiError("Unavailable", 503))).toBe(true);
    expect(isInfrastructureError(new ApiError("Bad request", 400))).toBe(false);
  });
});
