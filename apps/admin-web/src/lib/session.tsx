"use client";

import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import { ApiError } from "@internal/api-client";
import { authApi, fetchProjects, tokenStore } from "./api";
import { isAuthorizationError, isInfrastructureError } from "./api-errors";
import { demoProjects, demoUser } from "./demo-data";
import { resolveProjectSwitchPath } from "./navigation";
import { isAdminUser } from "./session-utils";
import type { AdminProject, AdminUser } from "./types";

type SessionValue = { user: AdminUser | null; projects: AdminProject[]; projectId: string; ready: boolean; demo: boolean; logout: () => Promise<void>; switchProject: (projectId: string) => void };
const SessionContext = createContext<SessionValue | null>(null);

export function AdminSessionProvider({ children, projectId }: { children: ReactNode; projectId: string }) {
  const router = useRouter();
  const pathname = usePathname() || `/projects/${projectId}/overview`;
  const [state, setState] = useState<Omit<SessionValue, "logout" | "switchProject">>({ user: null, projects: [], projectId, ready: false, demo: false });
  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const user = await authApi.me();
        if (!isAdminUser(user)) {
          tokenStore.clear();
          router.replace(`/login?next=${encodeURIComponent(pathname)}`);
          return;
        }
        try {
          const projects = await fetchProjects();
          if (active) setState({ user: user as AdminUser, projects, projectId, ready: true, demo: false });
        } catch (reason) {
          if (isAuthorizationError(reason)) {
            tokenStore.clear();
            router.replace(`/login?next=${encodeURIComponent(pathname)}`);
            return;
          }
          if (active && isInfrastructureError(reason)) setState({ user: user as AdminUser, projects: demoProjects, projectId, ready: true, demo: true });
          else throw reason;
        }
      } catch (reason) {
        if (isAuthorizationError(reason)) {
          tokenStore.clear();
          router.replace(`/login?next=${encodeURIComponent(pathname)}`);
          return;
        }
        if (active && isInfrastructureError(reason)) setState({ user: demoUser, projects: demoProjects, projectId, ready: true, demo: true });
      }
    };
    void load();
    return () => { active = false; };
  }, [projectId, pathname, router]);
  const value = useMemo<SessionValue>(() => ({ ...state, logout: async () => { try { await authApi.logout(); } catch { tokenStore.clear(); } router.push("/login"); }, switchProject: (id) => { const project = state.projects.find((item) => item.id === id); if (project) router.push(resolveProjectSwitchPath(pathname, project)); } }), [state, router, pathname]);
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useAdminSession() {
  const value = useContext(SessionContext);
  if (!value) throw new Error("useAdminSession must be used inside AdminSessionProvider");
  return value;
}
