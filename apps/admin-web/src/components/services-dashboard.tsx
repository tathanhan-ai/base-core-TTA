"use client";

import { RefreshCw } from "lucide-react";
import { useServices } from "@/lib/use-services";
import { ServiceInventory } from "./service-inventory";

export function ServicesDashboard() {
  const { services, loading, demo, refresh } = useServices();
  if (!services) return <div className="loading-screen" aria-busy="true"><span className="brand-mark">N</span><p>Loading every registered service…</p></div>;
  return <div className="overview services-page"><div className="page-heading"><div><p className="eyebrow">GLOBAL INVENTORY</p><h1>All Services</h1><p>Health, readiness, version, latency, and responsibility for every registered microservice.</p></div><button className="refresh-button" onClick={() => void refresh()} disabled={loading}><RefreshCw size={16} className={loading ? "spinning" : ""}/>{loading ? "Checking…" : "Refresh all"}</button></div>{demo && <div className="degraded-callout"><div><strong>Live services are temporarily unavailable</strong><p>Clearly marked sample records are shown for layout evaluation.</p></div><span>DEMO DATA</span></div>}<section className="panel inventory-panel"><div className="panel-heading"><div><p className="eyebrow">REGISTERED SERVICES</p><h2>{services.length} services</h2></div><span className="inventory-note">No project filter</span></div>{services.length ? <ServiceInventory services={services}/> : <div className="empty-panel">No service definitions were returned.</div>}</section></div>;
}
