import { describe, expect, it } from "vitest";
import { getModuleContent } from "@/lib/module-content";

describe("module content", () => {
  it("describes known management modules without pretending they are complete", () => {
    expect(getModuleContent("users")).toMatchObject({ title: "Users", state: "planned" });
    expect(getModuleContent("services")).toMatchObject({ title: "Service status", state: "available-on-overview" });
  });

  it("returns null for an unknown module", () => {
    expect(getModuleContent("deployments")).toBeNull();
  });
});
