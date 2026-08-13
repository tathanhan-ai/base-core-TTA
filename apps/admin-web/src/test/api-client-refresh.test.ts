import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError, createApiClient } from "@internal/api-client";

describe("API client token refresh", () => {
  beforeEach(() => vi.restoreAllMocks());

  it("refreshes once and retries concurrent unauthorized requests", async () => {
    let token = "expired";
    let refreshCount = 0;
    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(async (_input, init) => {
      const authorization = new Headers(init?.headers).get("Authorization");
      return authorization === "Bearer renewed"
        ? new Response(JSON.stringify({ ok: true }), { status: 200 })
        : new Response(JSON.stringify({ message: "Expired" }), { status: 401 });
    });
    const client = createApiClient({
      baseUrl: "http://api.test",
      tokenStore: {
        getAccessToken: () => token,
        getRefreshToken: () => "refresh-token",
      },
      refreshAccessToken: async () => {
        refreshCount += 1;
        await Promise.resolve();
        token = "renewed";
      },
    });

    await expect(Promise.all([client.get("/one"), client.get("/two")])).resolves.toEqual([
      { ok: true },
      { ok: true },
    ]);
    expect(refreshCount).toBe(1);
    expect(fetchMock).toHaveBeenCalledTimes(4);
  });

  it("notifies unauthorized after a failed refresh and does not retry forever", async () => {
    const unauthorized = vi.fn();
    const clear = vi.fn();
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ message: "Expired" }), { status: 401 }),
    );
    const client = createApiClient({
      baseUrl: "http://api.test",
      tokenStore: { getAccessToken: () => "expired", getRefreshToken: () => "refresh", clear },
      refreshAccessToken: vi.fn().mockRejectedValue(new Error("Refresh denied")),
      onUnauthorized: unauthorized,
    });

    await expect(client.get("/private")).rejects.toBeInstanceOf(ApiError);
    expect(fetchMock).toHaveBeenCalledOnce();
    expect(clear).toHaveBeenCalledOnce();
    expect(unauthorized).toHaveBeenCalledOnce();
  });
});
