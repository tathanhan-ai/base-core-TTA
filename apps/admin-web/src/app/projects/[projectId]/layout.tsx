import type { ReactNode } from "react";
import { AdminSessionProvider } from "@/lib/session";
import { ProjectShell } from "@/components/project-shell";

export default async function ProjectLayout({ children, params }: { children: ReactNode; params: Promise<{ projectId: string }> }) {
  const { projectId } = await params;
  return <AdminSessionProvider projectId={projectId}><ProjectShell>{children}</ProjectShell></AdminSessionProvider>;
}
