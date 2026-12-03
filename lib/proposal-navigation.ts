import { normalizeAppPathname } from "@/lib/navigation";

export const PROPOSAL_ROUTES = {
  list: "/proposals",
  new: "/proposals/new",
  detail: (id: string) => `/proposals/${id}`,
} as const;

export type ProposalView = "list" | "create" | "detail";

export function proposalViewFromPath(pathname: string): ProposalView {
  const path = normalizeAppPathname(pathname);
  if (path === PROPOSAL_ROUTES.new) return "create";
  if (path.startsWith("/proposals/")) return "detail";
  return "list";
}

export function proposalDetailIdFromPath(pathname: string): string | null {
  const path = normalizeAppPathname(pathname);
  if (!path.startsWith("/proposals/") || path === PROPOSAL_ROUTES.new) {
    return null;
  }
  const id = path.slice("/proposals/".length).split("/")[0]?.trim();
  return id || null;
}
