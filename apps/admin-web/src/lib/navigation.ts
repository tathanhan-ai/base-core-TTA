import type { AdminProject } from "./types";

export type NavigationItem = { key: string; label: string; href: string };
export type NavigationGroup = { label: string; items: NavigationItem[] };

const enabled = (project: AdminProject, key: string) => {
  if (key === "overview" || key === "services") return true;
  return Boolean(project.features[key === "users" ? "auth" : key]);
};

export function buildNavigation(project: AdminProject): NavigationGroup[] {
  const item = (key: string, label: string): NavigationItem => ({
    key,
    label,
    href: `/projects/${project.id}/${key}`,
  });
  return [
    { label: "Workspace", items: [item("overview", "Overview")] },
    {
      label: "Manage",
      items: [item("users", "Accounts"), item("roles", "Roles & access"), item("audit", "Audit log")].filter(
        (entry) => enabled(project, entry.key),
      ),
    },
    {
      label: "Configure",
      items: [item("settings", "Settings"), item("services", "Services")].filter((entry) =>
        enabled(project, entry.key),
      ),
    },
  ];
}

export function resolveProjectSwitchPath(pathname: string, destination: AdminProject) {
  const module = pathname.split("?")[0]?.match(/^\/projects\/[^/]+\/([^/]+)/)?.[1] ?? "overview";
  const available = buildNavigation(destination).flatMap((group) => group.items).some((item) => item.key === module);
  return `/projects/${destination.id}/${available ? module : "overview"}`;
}
