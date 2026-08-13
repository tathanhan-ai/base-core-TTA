import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowRight, CheckCircle2, Clock3 } from "lucide-react";
import { getModuleContent } from "@/lib/module-content";

export default async function ModulePage({ params }: { params: Promise<{ projectId: string; module: string }> }) {
  const { projectId, module } = await params;
  const content = getModuleContent(module);
  if (!content) notFound();

  return <div className="module-page"><div className="page-heading"><div><p className="eyebrow">MANAGEMENT MODULE</p><h1>{content.title}</h1><p>{content.description}</p></div><span className={content.state === "planned" ? "module-state planned" : "module-state available"}>{content.state === "planned" ? <Clock3 size={15}/> : <CheckCircle2 size={15}/>} {content.state === "planned" ? "Next implementation slice" : "Live on Overview"}</span></div><section className="module-card"><p className="eyebrow">V1 CAPABILITY</p><h2>{content.state === "planned" ? "Interface reserved and project-scoped" : "Read-only checks are already running"}</h2><p>{content.state === "planned" ? "This localhost build establishes the secure shell, project access, and live control-plane overview. This management workflow is the next planned slice and is intentionally not represented as complete." : "The current Overview calls the management service for allowlisted health, readiness, and latency. The dedicated table and polling controls are the next enhancement."}</p><ul>{content.capabilities.map((capability) => <li key={capability}>{capability}</li>)}</ul><Link className="module-link" href={`/projects/${projectId}/overview`}>Return to live overview <ArrowRight size={16}/></Link></section></div>;
}
