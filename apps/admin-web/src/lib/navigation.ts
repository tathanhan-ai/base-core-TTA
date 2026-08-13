export type NavigationItem = { key: string; label: string; href: string };
export type NavigationGroup = { label: string; items: NavigationItem[] };

export function buildNavigation(): NavigationGroup[] {
  return [
    {
      label: "Platform",
      items: [
        { key: "overview", label: "Overview", href: "/overview" },
        { key: "services", label: "All Services", href: "/services" },
      ],
    },
  ];
}
