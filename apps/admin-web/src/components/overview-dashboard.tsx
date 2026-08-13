"use client";

import Link from "next/link";
import { Activity, AlertTriangle, ArrowUpRight, CheckCircle2, CircleOff, Clock3, RefreshCw } from "lucide-react";
import { useServices } from "@/lib/use-services";

export function OverviewDashboard() {
  const { services, loading, demo, refresh } = useServices();
  if (!services) return <div className="loading-screen" aria-busy="true"><span className="brand-mark">N</span><p>Loading global service health…</p></div>;
  const healthy = services.filter((service) => service.status === "healthy").length;
  const degraded = services.filter((service) => service.status === "degraded").length;
  const unavailable = services.filter((service) => ["unreachable", "not_configured"].includes(service.status)).length;
  const healthPercent = services.length ? Math.round((healthy / services.length) * 100) : 0;
  const latest = services.find((service) => service.checkedAt !== "demo")?.checkedAt;
  const kpis = [
    { label: "Registered services", value: services.length, meta: "Complete canonical inventory", icon: Activity },
    { label: "Healthy", value: healthy, meta: "Health and readiness passed", icon: CheckCircle2 },
    { label: "Degraded", value: degraded, meta: "Requires investigation", icon: AlertTriangle },
    { label: "Unavailable", value: unavailable, meta: "Unreachable or not configured", icon: CircleOff },
  ];
  return <div className="overview"><div className="page-heading"><div><p className="eyebrow">PLATFORM OVERVIEW</p><h1>Service control center</h1><p>One operational view across the complete microservices platform.</p></div><button className="refresh-button" onClick={() => void refresh()} disabled={loading}><RefreshCw size={16} className={loading ? "spinning" : ""}/>{loading ? "Checking…" : "Refresh all"}</button></div>{demo && <div className="degraded-callout"><div><strong>Live services are temporarily unavailable</strong><p>Sample values are clearly marked and never presented as live.</p></div><span>DEMO DATA</span></div>}<section className="health-hero" aria-labelledby="health-heading"><div className="health-score"><span><CheckCircle2 size={20}/></span><strong>{healthPercent}</strong><small>% healthy</small></div><div><p className="eyebrow">GLOBAL HEALTH</p><h2 id="health-heading">{degraded || unavailable ? "Attention recommended" : "Operating normally"}</h2><p>{healthy} of {services.length} registered services are healthy. No project filter is applied.</p></div><div className="health-meta"><span><Clock3 size={15}/>{latest ? new Date(latest).toLocaleString() : "Preview data"}</span><Link href="/services">Inspect all services <ArrowUpRight size={15}/></Link></div></section><section className="kpi-grid" aria-label="Global service metrics">{kpis.map(({ label, value, meta, icon: Icon }) => <article className="kpi" key={label}><div className="kpi-top"><span>{label}</span><Icon size={18}/></div><strong>{value}</strong><small>{meta}</small></article>)}</section><section className="panel services-panel"><div className="panel-heading"><div><p className="eyebrow">NEEDS ATTENTION</p><h2>Operational exceptions</h2></div><Link href="/services">Full inventory</Link></div><div className="service-list">{services.filter((service) => service.status !== "healthy").slice(0, 6).map((service) => <div className="service-row" key={service.key}><span className={`service-indicator ${service.status}`}/><div><strong>{service.name}</strong><small>{service.status.replaceAll("_", " ")}</small></div><span>{service.errorCode || `${service.latency} ms`}</span></div>)}{services.every((service) => service.status === "healthy") && <div className="empty-panel">Every registered service is healthy.</div>}</div></section></div>;
}
