import React from "react";
import { projectType } from "./projectTypeFilter";

type Project = { site_type?: string | null; brand?: string | null };

/** Display policy only: historical showcase data stays intact when the project type changes. */
export function ProjectShowcaseScope({ site, children }: { site: Project; children: React.ReactNode }) {
  return projectType(site) === "general" ? <>{children}</> : null;
}
