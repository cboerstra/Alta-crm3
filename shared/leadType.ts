export const LEAD_TYPES = ["real_estate", "mortgage"] as const;
export type LeadType = (typeof LEAD_TYPES)[number];

export const LEAD_TYPE_LABELS: Record<LeadType, string> = {
  real_estate: "Real Estate",
  mortgage: "Mortgage",
};

/** The kind of lead a landing page brings in; null when its type doesn't say. */
export function leadTypeForPage(pageType: string | null | undefined): LeadType | null {
  switch (pageType) {
    case "re_agent":
    case "prospective_re_client":
      return "real_estate";
    case "past_mortgage":
    case "prospective_mortgage":
      return "mortgage";
    default:
      return null;
  }
}
