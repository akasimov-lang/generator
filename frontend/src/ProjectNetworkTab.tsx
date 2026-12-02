import React from "react";
import { ProjectNetworkIcon } from "./ProjectNetworkIcon";
import { PROJECT_NETWORK_LABEL } from "./projectNetworkNavigation";

export function ProjectNetworkTab({ href, active, onClick }: { href: string; active: boolean; onClick: () => void }) {
  return <a className={`tabButton ${active ? "active" : ""}`} href={href} aria-label={PROJECT_NETWORK_LABEL} aria-current={active ? "page" : undefined} onClick={event => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    onClick();
  }}><ProjectNetworkIcon />{PROJECT_NETWORK_LABEL}</a>;
}
