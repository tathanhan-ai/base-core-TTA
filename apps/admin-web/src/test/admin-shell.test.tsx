import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { AdminShell } from "@/components/admin-shell";

vi.mock("next/navigation", () => ({
  usePathname: () => "/overview",
  useRouter: () => ({ push: vi.fn() }),
}));

describe("AdminShell", () => {
  it("exposes the grouped navigation and accessible mobile drawer", async () => {
    const user = userEvent.setup();
    render(
      <AdminShell
        user={{ id: "1", name: "Ada Lovelace", email: "ada@example.com", role: "admin" }}
        onLogout={vi.fn()}
      >
        <h1>Overview</h1>
      </AdminShell>,
    );

    expect(screen.getByRole("navigation", { name: "Primary" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "All Services" })).toHaveAttribute("href", "/services");
    expect(screen.queryByText("Current project")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Open navigation" }));
    const dialog = screen.getByRole("dialog", { name: "Navigation" });
    expect(dialog).toBeInTheDocument();
    expect(dialog).toContainElement(document.activeElement as HTMLElement);
    await user.click(screen.getByRole("button", { name: "Close navigation" }));
    expect(screen.queryByRole("dialog", { name: "Navigation" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Open navigation" })).toHaveFocus();
  });
});
