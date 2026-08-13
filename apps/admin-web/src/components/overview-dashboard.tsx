"use client";

import { useEffect, useState } from "react";
import { Activity, ArrowUpRight, CheckCircle2, Clock3, RefreshCw, ShieldCheck, Users, Workflow } from "lucide-react";
import { fetchOverview } from "@/lib/api";
import { isAuthorizationError, isInfrastructureError } from "@/lib/api-errors";
import { demoOverview } from "@/lib/demo-data";
import { tokenStore } from "@/lib/api";
import { usePathname, useRouter } from "next/navigation";
import type { OverviewData } from "@/lib/types";

const format = new Intl.NumberFormat("en-US");
export function OverviewDashboard({ projectId }: { projectId: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const [data, setData] = useState<OverviewData | null>(null);
  const [demo, setDemo] = useState(false);
  const [loading, setLoading] = useState(true);
  const load = () => { setLoading(true); fetchOverview(projectId).then((value) => { setData(value); setDemo(false); }).catch((reason) => { if (isAuthorizationError(reason)) { tokenStore.clear(); router.replace(`/login?next=${encodeURIComponent(pathname)}`); return; } if (isInfrastructureError(reason)) { setData(demoOverview); setDemo(true); } }).finally(() => setLoading(false)); };
  useEffect(load, [projectId]);
  if (!data) return <div className="loading-screen" aria-busy="true"><span className="brand-mark">N</span><p>{loading ? "Loading live workspace data…" : "Workspace data could not be loaded."}</p></div>;
  const unhealthy = Math.max(0, data.checkedServices - data.healthyServices);
  const healthPercent = data.checkedServices ? Math.round((data.healthyServices / data.checkedServices) * 100) : 0;
  const kpis = [{ label: "Project accounts", value: data.accounts === null ? "Unavailable" : format.format(data.accounts), meta: data.sectionErrors.users || "Authorized accounts", icon: Users }, { label: "Active roles", value: data.roles === null ? "Unavailable" : data.roles, meta: data.sectionErrors.roles || "Project-scoped access", icon: ShieldCheck }, { label: "Service health", value: `${data.healthyServices}/${data.checkedServices}`, meta: unhealthy ? `${unhealthy} need attention` : "All checked services healthy", icon: Activity }, { label: "Recent audit events", value: data.auditEvents, meta: data.sectionErrors.audit || "Latest API page", icon: Workflow }];
  return <div className="overview"><div className="page-heading"><div><p className="eyebrow">PROJECT OVERVIEW</p><h1>Workspace control center</h1><p>Live identity, access, audit, and service state for this project.</p></div><button className="refresh-button" onClick={load} disabled={loading}><RefreshCw size={16} className={loading ? "spinning" : ""}/>{loading ? "Checking…" : "Refresh data"}</button></div>{demo && <div className="degraded-callout"><div><strong>Live overview is temporarily unavailable</strong><p>Sample values are shown so you can evaluate the dashboard layout. No demo value is presented as live.</p></div><span>DEMO DATA</span></div>}<section className="health-hero" aria-labelledby="health-heading"><div className="health-score"><span><CheckCircle2 size={20}/></span><strong>{healthPercent}</strong><small>% healthy</small></div><div><p className="eyebrow">WORKSPACE HEALTH</p><h2 id="health-heading">{unhealthy ? "Attention recommended" : "Operating normally"}</h2><p>{data.checkedServices ? `${data.healthyServices} of ${data.checkedServices} configured services are healthy.` : "No service checks are configured for this project."}</p></div><div className="health-meta"><span><Clock3 size={15}/> Latest refresh</span><a href={`/projects/${projectId}/services`}>Inspect services <ArrowUpRight size={15}/></a></div></section><section className="kpi-grid" aria-label="Key metrics">{kpis.map(({ label, value, meta, icon: Icon }) => <article className="kpi" key={label}><div className="kpi-top"><span>{label}</span><Icon size={18}/></div><strong>{value}</strong><small>{meta}</small></article>)}</section><div className="overview-grid"><section className="panel activity-panel"><div className="panel-heading"><div><p className="eyebrow">RECENT ACTIVITY</p><h2>Audit trail</h2></div><a href={`/projects/${projectId}/audit`}>View all</a></div><div className="activity-list">{data.activity.length ? data.activity.map((event) => <div className="activity-row" key={`${event.action}-${event.when}`}><span className="activity-mark"/><div><strong>{event.action}</strong><p>{event.actor} · {event.resource}</p></div><time>{event.when}</time></div>) : <div className="empty-panel">No recent audit events.</div>}</div></section><section className="panel services-panel"><div className="panel-heading"><div><p className="eyebrow">SERVICE STATUS</p><h2>Platform services</h2></div><a href={`/projects/${projectId}/services`}>Details</a></div><div className="service-list">{data.services.length ? data.services.map((service) => <div className="service-row" key={service.name}><span className={`service-indicator ${service.status}`}/><div><strong>{service.name}</strong><small>{service.status}</small></div><span>{service.latency} ms</span></div>) : <div className="empty-panel">No services enabled for this project.</div>}</div></section></div></div>;
}
