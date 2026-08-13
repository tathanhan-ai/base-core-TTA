"use client";

import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import { authApi, tokenStore } from "./api";
import { isAuthorizationError, isInfrastructureError } from "./api-errors";
import { demoUser } from "./demo-data";
import { isAdminUser } from "./session-utils";
import type { AdminUser } from "./types";

type SessionValue = { user: AdminUser | null; ready: boolean; demo: boolean; logout: () => Promise<void> };
const SessionContext = createContext<SessionValue | null>(null);

export function AdminSessionProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname() || "/overview";
  const [state, setState] = useState<Omit<SessionValue, "logout">>({ user: null, ready: false, demo: false });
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
        if (active) setState({ user: user as AdminUser, ready: true, demo: false });
      } catch (reason) {
        if (isAuthorizationError(reason)) {
          tokenStore.clear();
          router.replace(`/login?next=${encodeURIComponent(pathname)}`);
          return;
        }
        if (active && isInfrastructureError(reason)) setState({ user: demoUser, ready: true, demo: true });
      }
    };
    void load();
    return () => { active = false; };
  }, [pathname, router]);
  const value = useMemo<SessionValue>(() => ({ ...state, logout: async () => { try { await authApi.logout(); } catch { tokenStore.clear(); } router.push("/login"); } }), [state, router]);
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useAdminSession() {
  const value = useContext(SessionContext);
  if (!value) throw new Error("useAdminSession must be used inside AdminSessionProvider");
  return value;
}
