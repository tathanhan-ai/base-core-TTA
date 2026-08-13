import { OverviewDashboard } from "@/components/overview-dashboard";
export default async function OverviewPage({ params }: { params: Promise<{ projectId: string }> }) { const { projectId } = await params; return <OverviewDashboard projectId={projectId}/>; }
