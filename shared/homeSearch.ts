// Home Filter Search landing pages: visitors narrow a base page's homes, then ask about one.

export const LANDING_PURPOSES = ["webinar", "advertising", "home_search"] as const;
export type LandingPurpose = (typeof LANDING_PURPOSES)[number];
export const PURPOSE_LABELS: Record<LandingPurpose, string> = {
  webinar: "Webinar",
  advertising: "Advertising",
  home_search: "Home Filter Search",
};

export type HomeFilters = { maxPrice: number | null; beds: number | null; baths: number | null; sqft: number | null; city: string | null };
export const NO_FILTERS: HomeFilters = { maxPrice: null, beds: null, baths: null, sqft: null, city: null };

type Searchable = { address: string; price: number | null; beds: number | null; baths: number | null; sqft: number | null };

/** The city in "123 Main St, Ogden, UT 84401", or null when the address doesn't name one. */
export function homeCity(address: string): string | null {
  const parts = address.split(",").map((p) => p.trim())
    .map((p, i) => (i === 0 ? p : p.replace(/\b(USA|United States)$/i, "").replace(/\s*\b\d{5}(-\d{4})?$/, "").replace(/\s*\b(UT|Utah)\.?$/i, "").trim()))
    .filter((p, i) => i === 0 || p);
  if (parts.length < 2) return null;
  const city = parts[parts.length - 1];
  return /\d/.test(city) ? null : city.toLowerCase().replace(/(^|[\s-])[a-z]/g, (c) => c.toUpperCase());
}

export function homeCities(homes: { address: string }[]): string[] {
  return Array.from(new Set(homes.map((h) => homeCity(h.address)).filter((c): c is string => !!c))).sort();
}

/** Homes missing a detail are left out once the visitor filters on it. */
export function filterHomes<T extends Searchable>(homes: T[], f: HomeFilters): T[] {
  const atLeast = (value: number | null, min: number | null) => min === null || (value !== null && value >= min);
  return homes.filter((h) =>
    (f.maxPrice === null || (h.price !== null && h.price <= f.maxPrice)) &&
    atLeast(h.beds, f.beds) && atLeast(h.baths, f.baths) && atLeast(h.sqft, f.sqft) &&
    (f.city === null || homeCity(h.address) === f.city));
}
