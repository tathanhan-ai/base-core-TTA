"use client";

import type { ReactNode } from "react";
import { AdminShell } from "./admin-shell";
import { useAdminSession } from "@/lib/session";
import Link from "next/link";

export function ProjectShell({ children }: { children: ReactNode }) {
  const session = useAdminSession();
  if (!session.ready || !session.user) return <div className="loading-screen"><span className="brand-mark">N</span><p>Preparing your workspace…</p></div>;
  if (!session.projects.some((project) => project.id === session.projectId)) {
    const first = session.projects[0];
    return <main className="access-screen"><p className="eyebrow">PROJECT ACCESS</p><h1>This workspace isn’t available.</h1><p>The project may not exist, or your account may not have access to it.</p>{first && <Link href={`/projects/${first.id}/overview`}>Open {first.name}</Link>}</main>;
  }
  return <AdminShell user={session.user} projects={session.projects} projectId={session.projectId} onLogout={session.logout} onSwitchProject={session.switchProject} demo={session.demo}>{children}</AdminShell>;
}
