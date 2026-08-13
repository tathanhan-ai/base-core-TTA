"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Activity, ChevronRight, CircleUserRound, FileClock, Gauge, LogOut, Menu, Settings, ShieldCheck, Users, X } from "lucide-react";
import { buildNavigation } from "@/lib/navigation";
import type { AdminProject, AdminUser } from "@/lib/types";
import { ProjectSwitcher } from "./project-switcher";

const icons = { overview: Gauge, users: Users, roles: ShieldCheck, audit: FileClock, settings: Settings, services: Activity };

function Sidebar({ project, pathname, onNavigate }: { project: AdminProject; pathname: string; onNavigate?: () => void }) {
  return <><div className="brand"><span className="brand-mark">N</span><span><strong>NORTHSTAR</strong><small>CONTROL PLANE</small></span></div><nav aria-label="Primary" className="nav-groups">{buildNavigation(project).map((group) => <div className="nav-group" key={group.label}><p>{group.label}</p>{group.items.map((item) => { const Icon = icons[item.key as keyof typeof icons]; const active = pathname === item.href; return <Link key={item.key} href={item.href} onClick={onNavigate} className={active ? "nav-link active" : "nav-link"} aria-current={active ? "page" : undefined}><Icon size={18} aria-hidden="true" />{item.label}</Link>; })}</div>)}</nav><div className="sidebar-foot"><span className="status-dot" /> <span><strong>Monitoring active</strong><small>Open Services for live status</small></span></div></>;
}

export function AdminShell({ children, user, projects, projectId, onLogout, onSwitchProject, demo = false }: { children: ReactNode; user: AdminUser; projects: AdminProject[]; projectId: string; onLogout: () => void; onSwitchProject: (id: string) => void; demo?: boolean }) {
  const pathname = usePathname() || `/projects/${projectId}/overview`;
  const [drawer, setDrawer] = useState(false);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const drawerRef = useRef<HTMLElement>(null);
  const project = projects.find((item) => item.id === projectId) ?? projects[0];
  useEffect(() => {
    if (!drawer) return;
    const focusable = () => Array.from(drawerRef.current?.querySelectorAll<HTMLElement>("a[href], button:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex='-1'])") || []);
    focusable()[0]?.focus();
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") { setDrawer(false); return; }
      if (event.key !== "Tab") return;
      const items = focusable();
      const first = items[0];
      const last = items.at(-1);
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
    };
    window.addEventListener("keydown", handleKey);
    return () => { window.removeEventListener("keydown", handleKey); menuButtonRef.current?.focus(); };
  }, [drawer]);
  if (!project) return null;
  return <div className="admin-layout"><a className="skip-link" href="#main-content">Skip to content</a><aside className="desktop-sidebar"><Sidebar project={project} pathname={pathname} /></aside>{drawer && <div className="drawer-backdrop" onMouseDown={() => setDrawer(false)}><aside ref={drawerRef} role="dialog" aria-label="Navigation" aria-modal="true" className="mobile-drawer" onMouseDown={(event) => event.stopPropagation()}><button className="icon-button drawer-close" aria-label="Close navigation" onClick={() => setDrawer(false)}><X /></button><Sidebar project={project} pathname={pathname} onNavigate={() => setDrawer(false)} /></aside></div>}<div className="content-column"><header className="topbar"><button ref={menuButtonRef} className="icon-button mobile-menu" aria-label="Open navigation" aria-expanded={drawer} onClick={() => setDrawer(true)}><Menu /></button><div className="breadcrumb"><span>Workspace</span><ChevronRight size={14}/><strong>{project.name}</strong></div><div className="topbar-actions"><ProjectSwitcher projects={projects} projectId={projectId} onSwitch={onSwitchProject}/><div className="account"><span className="avatar">{user.name.split(" ").map((part) => part[0]).slice(0,2).join("")}</span><span className="account-copy"><strong>{user.name}</strong><small>{user.role.replace("_", " ")}</small></span><button className="icon-button" aria-label="Log out" onClick={onLogout}><LogOut size={17}/></button></div></div></header>{demo && <div className="demo-banner" role="status"><span>DEMO MODE</span> Live management APIs are unavailable. You are viewing clearly marked sample data.</div>}<main id="main-content">{children}</main><footer><span>Northstar Control Plane</span><span>v1.0.0-preview</span></footer></div></div>;
}
