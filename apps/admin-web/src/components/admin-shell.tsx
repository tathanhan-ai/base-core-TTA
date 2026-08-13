"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Activity, ChevronRight, Gauge, LogOut, Menu, X } from "lucide-react";
import { buildNavigation } from "@/lib/navigation";
import type { AdminUser } from "@/lib/types";

const icons = { overview: Gauge, services: Activity };

function Sidebar({ pathname, onNavigate }: { pathname: string; onNavigate?: () => void }) {
  return <><div className="brand"><span className="brand-mark">N</span><span><strong>NORTHSTAR</strong><small>CONTROL PLANE</small></span></div><nav aria-label="Primary" className="nav-groups">{buildNavigation().map((group) => <div className="nav-group" key={group.label}><p>{group.label}</p>{group.items.map((item) => { const Icon = icons[item.key as keyof typeof icons]; const active = pathname === item.href; return <Link key={item.key} href={item.href} onClick={onNavigate} className={active ? "nav-link active" : "nav-link"} aria-current={active ? "page" : undefined}><Icon size={18} aria-hidden="true" />{item.label}</Link>; })}</div>)}</nav><div className="sidebar-foot"><span className="status-dot" /> <span><strong>Global monitoring</strong><small>Every registered service</small></span></div></>;
}

export function AdminShell({ children, user, onLogout, demo = false }: { children: ReactNode; user: AdminUser; onLogout: () => void; demo?: boolean }) {
  const pathname = usePathname() || "/overview";
  const [drawer, setDrawer] = useState(false);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const drawerRef = useRef<HTMLElement>(null);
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
  const section = pathname === "/services" ? "All Services" : "Overview";
  return <div className="admin-layout"><a className="skip-link" href="#main-content">Skip to content</a><aside className="desktop-sidebar"><Sidebar pathname={pathname} /></aside>{drawer && <div className="drawer-backdrop" onMouseDown={() => setDrawer(false)}><aside ref={drawerRef} role="dialog" aria-label="Navigation" aria-modal="true" className="mobile-drawer" onMouseDown={(event) => event.stopPropagation()}><button className="icon-button drawer-close" aria-label="Close navigation" onClick={() => setDrawer(false)}><X /></button><Sidebar pathname={pathname} onNavigate={() => setDrawer(false)} /></aside></div>}<div className="content-column"><header className="topbar"><button ref={menuButtonRef} className="icon-button mobile-menu" aria-label="Open navigation" aria-expanded={drawer} onClick={() => setDrawer(true)}><Menu /></button><div className="breadcrumb"><span>Platform</span><ChevronRight size={14}/><strong>{section}</strong></div><div className="topbar-actions"><div className="account"><span className="avatar">{user.name.split(" ").map((part) => part[0]).slice(0,2).join("")}</span><span className="account-copy"><strong>{user.name}</strong><small>{user.role.replace("_", " ")}</small></span><button className="icon-button" aria-label="Log out" onClick={onLogout}><LogOut size={17}/></button></div></div></header>{demo && <div className="demo-banner" role="status"><span>DEMO MODE</span> Live authentication is unavailable. You are viewing a clearly marked preview.</div>}<main id="main-content">{children}</main><footer><span>Northstar Control Plane</span><span>v1.0.0-preview</span></footer></div></div>;
}
