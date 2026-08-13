import { describe, expect, it } from "vitest";
import { buildNavigation } from "@/lib/navigation";

describe("buildNavigation", () => {
  it("shows only global platform destinations", () => {
    expect(buildNavigation()).toEqual([
      {
        label: "Platform",
        items: [
          { key: "overview", label: "Overview", href: "/overview" },
          { key: "services", label: "All Services", href: "/services" },
        ],
      },
    ]);
  });
});
