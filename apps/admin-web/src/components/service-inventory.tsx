import { AlertTriangle, CheckCircle2, CircleOff, XCircle } from "lucide-react";
import type { ServiceState, ServiceView } from "@/lib/types";

const statusLabel: Record<ServiceState, string> = {
  healthy: "Healthy",
  degraded: "Degraded",
  unreachable: "Unreachable",
  not_configured: "Not configured",
};

const StatusIcon = ({ status }: { status: ServiceState }) => {
  if (status === "healthy") return <CheckCircle2 size={16} aria-hidden="true" />;
  if (status === "degraded") return <AlertTriangle size={16} aria-hidden="true" />;
  if (status === "unreachable") return <XCircle size={16} aria-hidden="true" />;
  return <CircleOff size={16} aria-hidden="true" />;
};

const humanize = (value?: string) => value ? value.replaceAll("_", " ").replace(/^./, (letter) => letter.toUpperCase()) : "—";
const checkedAt = (value: string) => value === "demo" ? "Sample" : new Date(value).toLocaleString();

export function ServiceInventory({ services }: { services: ServiceView[] }) {
  return <div className="service-table-wrap"><table className="service-table" aria-label="All registered services"><thead><tr><th>Service</th><th>Port</th><th>Status</th><th>Readiness</th><th>Version</th><th>Latency</th><th>Last check</th><th>Diagnostics</th></tr></thead><tbody>{services.map((service) => <tr key={service.key}><td><strong>{service.name}</strong><small>{service.key}</small></td><td>{service.port ?? "—"}</td><td><span className={`status-badge ${service.status}`}><StatusIcon status={service.status}/>{statusLabel[service.status]}</span></td><td>{humanize(service.readiness)}</td><td>{service.manifest?.version || "—"}</td><td>{service.latency ? `${service.latency} ms` : "—"}</td><td>{checkedAt(service.checkedAt)}</td><td><span className="diagnostic">{service.errorCode || "No errors"}</span>{service.manifest?.responsibilities.length ? <small>{service.manifest.responsibilities.join(", ")}</small> : null}</td></tr>)}</tbody></table></div>;
}
