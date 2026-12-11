import type { NavTab } from "@/components/Sidebar";
import { ORGANIZATION_BLUE_ID } from "@/lib/organization-ids";

/** Strip query/hash, trailing slashes, and map legacy /bulk → /campaign */
export function normalizeAppPathname(pathname: string): string {
  const base = (pathname.split("?")[0]?.split("#")[0] || "/").trim();
  const trimmed =
    base.length > 1 ? base.replace(/\/+$/, "") : base || "/";
  return trimmed === "/bulk" ? "/campaign" : trimmed;
}

export function isCampaignAppPath(pathname: string): boolean {
  const path = normalizeAppPathname(pathname);
  return path === "/campaign" || path.startsWith("/campaign/");
}

export function isInvoiceAppPath(pathname: string): boolean {
  const path = normalizeAppPathname(pathname);
  return path === "/invoices" || path.startsWith("/invoices/");
}

export function isProposalAppPath(pathname: string): boolean {
  const path = normalizeAppPathname(pathname);
  return path === "/proposals" || path.startsWith("/proposals/");
}

export const TAB_ORDER: NavTab[] = [
  "overview",
  "messages",
  "campaign",
  "cost",
  "team",
  "invoices",
  "proposals",
  "dispatch",
];

export const TAB_ROUTES: Record<NavTab, string> = {
  overview: "/dashboard",
  messages: "/messages",
  campaign: "/campaign",
  cost: "/cost",
  team: "/team",
  invoices: "/invoices",
  proposals: "/proposals",
  dispatch: "/dispatch-agreement",
};

const ADMIN_TABS = new Set<NavTab>(["campaign", "cost", "invoices", "proposals"]);

/** Tabs that exist for one organization only (tab → organization id). */
const ORGANIZATION_TABS: Partial<Record<NavTab, string>> = {
  proposals: ORGANIZATION_BLUE_ID,
  /** Carrier Dispatch Agreement: every RevenelX Blue user, admin or not. */
  dispatch: ORGANIZATION_BLUE_ID,
};

/** @deprecated Old nav id from earlier builds — maps to campaign */
export type LegacyNavTab = "bulk";

export function normalizeNavTab(tab: NavTab | LegacyNavTab): NavTab {
  return tab === "bulk" ? "campaign" : tab;
}

export function tabToPath(tab: NavTab | LegacyNavTab): string {
  return TAB_ROUTES[normalizeNavTab(tab)];
}

export function pathnameToTab(pathname: string): NavTab | null {
  const canonicalPath = normalizeAppPathname(pathname);
  if (isCampaignAppPath(canonicalPath)) {
    return "campaign";
  }
  if (isInvoiceAppPath(canonicalPath)) {
    return "invoices";
  }
  if (isProposalAppPath(canonicalPath)) {
    return "proposals";
  }
  const entry = Object.entries(TAB_ROUTES).find(([, path]) => path === canonicalPath);
  return entry ? (entry[0] as NavTab) : null;
}

export function resolveTabFromPathname(pathname: string): NavTab {
  return pathnameToTab(pathname) ?? "messages";
}

export function isAdminTab(tab: NavTab | LegacyNavTab): boolean {
  return ADMIN_TABS.has(normalizeNavTab(tab));
}

/** False when the tab belongs to a different organization (e.g. Proposals is Blue only). */
export function isTabAvailableForOrganization(
  tab: NavTab | LegacyNavTab,
  organizationId: string | null | undefined
): boolean {
  const only = ORGANIZATION_TABS[normalizeNavTab(tab)];
  return !only || only === organizationId;
}
