export const PROJECT_NETWORK_LABEL = "Сетка и переклей";
export const PROJECT_NETWORK_PATH = "/project-network";
const LEGACY_REDIRECTS_PATH = "/project-redirects";

/** Old bookmarks open the complete network workspace, retaining project and URL state. */
export function projectNetworkPathname(pathname: string): string {
  return pathname === LEGACY_REDIRECTS_PATH || pathname.startsWith(`${LEGACY_REDIRECTS_PATH}/`)
    ? PROJECT_NETWORK_PATH + pathname.slice(LEGACY_REDIRECTS_PATH.length)
    : pathname;
}

export function replaceLegacyNetworkRoute(location: Pick<Location, "pathname" | "search" | "hash">, history: Pick<History, "state" | "replaceState">): string {
  const pathname = projectNetworkPathname(location.pathname);
  if (pathname !== location.pathname) history.replaceState(history.state, "", pathname + location.search + location.hash);
  return pathname;
}
