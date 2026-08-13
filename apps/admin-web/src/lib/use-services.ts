"use client";

import { useCallback, useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { fetchServices, tokenStore } from "./api";
import { isAuthorizationError, isInfrastructureError } from "./api-errors";
import { demoServices } from "./demo-data";
import type { ServiceView } from "./types";

export function useServices() {
  const router = useRouter();
  const pathname = usePathname();
  const [services, setServices] = useState<ServiceView[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [demo, setDemo] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setServices(await fetchServices());
      setDemo(false);
    } catch (reason) {
      if (isAuthorizationError(reason)) {
        tokenStore.clear();
        router.replace(`/login?next=${encodeURIComponent(pathname)}`);
      } else if (isInfrastructureError(reason)) {
        setServices(demoServices);
        setDemo(true);
      } else {
        setServices([]);
      }
    } finally {
      setLoading(false);
    }
  }, [pathname, router]);

  useEffect(() => { void load(); }, [load]);
  return { services, loading, demo, refresh: load };
}
