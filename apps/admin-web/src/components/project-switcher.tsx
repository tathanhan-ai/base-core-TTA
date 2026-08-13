"use client";

import { ChevronsUpDown } from "lucide-react";
import type { AdminProject } from "@/lib/types";

export function ProjectSwitcher({ projects, projectId, onSwitch }: { projects: AdminProject[]; projectId: string; onSwitch: (id: string) => void }) {
  return <label className="project-switcher"><span className="sr-only">Current project</span><span className="project-switcher-mark" aria-hidden="true">P</span><span className="project-switcher-copy"><span>Current project</span><select value={projectId} onChange={(event) => onSwitch(event.target.value)}>{projects.map((project) => <option key={project.id} value={project.id}>{project.name}</option>)}</select></span><ChevronsUpDown size={16} aria-hidden="true" /></label>;
}
