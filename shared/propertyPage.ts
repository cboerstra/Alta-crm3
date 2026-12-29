// Private pages where a real estate client views and comments on homes picked for them.

export const HOME_STATUSES = ["active", "under_contract", "sold", "off_market"] as const;
export type HomeStatus = (typeof HOME_STATUSES)[number];
export const HOME_STATUS_LABELS: Record<HomeStatus, string> = {
  active: "Active",
  under_contract: "Under Contract",
  sold: "Sold",
  off_market: "Off Market",
};

export const HOME_KINDS = ["home", "land"] as const;
export type HomeKind = (typeof HOME_KINDS)[number];

export const COMMENT_MAX = 2000;

/** Matches a brokerage to its saved logo however the name was capitalized or spaced. */
export function brokerKey(name: string | null | undefined): string {
  return (name ?? "").trim().replace(/\s+/g, " ").toLowerCase();
}

const SLUG = /^homes-([0-9a-f]{32})$/;

/**
 * Client pages share /lp/ with landing pages: the websites that forward /lp/
 * to the CRM pass on a single lowercase path segment and nothing deeper.
 */
export function propertyPageSlug(token: string): string {
  return `homes-${token}`;
}

export function tokenFromSlug(slug: string | null | undefined): string | null {
  return SLUG.exec(slug ?? "")?.[1] ?? null;
}

/** Marks the HTML of a base page, so ordinary landing pages don't wait on a lookup. */
export const BASE_PAGE_META = "property-base-page";

const EQUITY_SITE = "https://scott-boerstra.equity.us";

/** The listing on Scott's Equity site. It only finds land under "land", so the kind matters. */
export function equityListingUrl(mlsNumber: string, kind: HomeKind): string {
  return `${EQUITY_SITE}/property_listing/${encodeURIComponent(mlsNumber)}/mlsname/WFRMLS/ltype/${kind === "land" ? "land" : "res"}/home`;
}

export function listingLink(home: { listingUrl?: string | null; mlsNumber?: string | null; kind: HomeKind }): string | null {
  if (home.listingUrl) return home.listingUrl;
  return home.mlsNumber ? equityListingUrl(home.mlsNumber, home.kind) : null;
}

export function directionsUrl(address: string): string {
  return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(address)}`;
}

/**
 * Loaded by the visitor's browser each time: Google's terms don't allow saving
 * the picture. Answers 404 instead of a gray placeholder when there is none.
 */
export function streetViewUrl(address: string, key: string): string {
  const q = new URLSearchParams({ size: "640x400", scale: "2", location: address, source: "outdoor", return_error_code: "true", key });
  return `https://maps.googleapis.com/maps/api/streetview?${q}`;
}

type Facts = { beds?: number | null; baths?: number | null; sqft?: number | null; acres?: number | null };

/** "4 beds · 2.5 baths · 2,100 sq ft · 0.25 acres" */
export function homeFacts(h: Facts): string {
  const n = (v: number) => v.toLocaleString("en-US", { maximumFractionDigits: 2 });
  return [
    h.beds != null && `${n(h.beds)} bed${h.beds === 1 ? "" : "s"}`,
    h.baths != null && `${n(h.baths)} bath${h.baths === 1 ? "" : "s"}`,
    h.sqft != null && `${n(h.sqft)} sq ft`,
    h.acres != null && `${n(h.acres)} acre${h.acres === 1 ? "" : "s"}`,
  ].filter(Boolean).join(" · ");
}

export const WELCOME_MAX = 2000;

export const DEFAULT_BASE_WELCOME =
  "Take a look at these homes. See one you like, or want something a little different? Call or text me anytime.";

export const DEFAULT_WELCOME =
  "I picked these homes with you in mind. Take a look, then tell me what you like and what you don't in the notes under each one. " +
  "Your comments come straight to me, and they help me find the right place for you. Want to see one in person? Just say so, or call or text me anytime.";
