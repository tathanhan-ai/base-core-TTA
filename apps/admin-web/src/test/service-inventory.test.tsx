import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ServiceInventory } from "@/components/service-inventory";

describe("ServiceInventory", () => {
  it("shows complete operational diagnostics", () => {
    render(<ServiceInventory services={[{
      key: "auth",
      name: "Authentication",
      port: 4101,
      status: "degraded",
      health: "ok",
      readiness: "not_ready",
      latency: 80,
      checkedAt: "2026-08-13T08:00:00.000Z",
      manifest: { version: "2.0.0", responsibilities: ["sessions", "tokens"] },
      errorCode: "UPSTREAM_TIMEOUT",
    }]} />);

    expect(screen.getByRole("table", { name: "All registered services" })).toBeInTheDocument();
    expect(screen.getByText("Authentication")).toBeInTheDocument();
    expect(screen.getByText("4101")).toBeInTheDocument();
    expect(screen.getByText("Degraded")).toBeInTheDocument();
    expect(screen.getByText("Not ready")).toBeInTheDocument();
    expect(screen.getByText("2.0.0")).toBeInTheDocument();
    expect(screen.getByText("sessions, tokens")).toBeInTheDocument();
    expect(screen.getByText("UPSTREAM_TIMEOUT")).toBeInTheDocument();
  });
});
