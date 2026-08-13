"use client";

import type { ReactNode } from "react";
import { useAdminSession } from "@/lib/session";
import { AdminShell } from "./admin-shell";

export function AdminGate({ children }: { children: ReactNode }) {
  const session = useAdminSession();
  if (!session.ready || !session.user) {
    return <div className="loading-screen"><span className="brand-mark">N</span><p>Preparing the control plane…</p></div>;
  }
  return <AdminShell user={session.user} onLogout={session.logout} demo={session.demo}>{children}</AdminShell>;
}
