import { useMemo, useState, type ReactNode } from "react";
import { CheckCircle, Loader2, MessageCircle } from "lucide-react";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { NO_FILTERS, filterHomes, homeCities, type HomeFilters } from "@shared/homeSearch";
import { HomeCard, HomesLegal } from "./PublicPropertyPage";
import TourBookingShell from "./TourBookingShell";
import "./propertyPage.css";

const PRICES = [200, 250, 300, 350, 400, 450, 500, 550, 600, 700, 800, 900, 1000, 1250, 1500, 2000].map((k) => k * 1000);
const SQFT = [1000, 1250, 1500, 1750, 2000, 2500, 3000, 3500, 4000];
const money = (v: number) => `$${v.toLocaleString("en-US")}`;
const atLeast = (values: number[], unit = "") => values.map((v) => [v, `${v.toLocaleString("en-US")}+${unit}`] as const);

type Props = {
  page: { slug: string; title: string; headline: string | null; subheadline: string | null; bodyText: string | null };
  /** The home whose form is open, and the ones already asked about. */
  asking: number | null;
  onAsk: (homeId: number | null) => void;
  asked: number[];
  /** The page's own lead form; null when it's switched off. */
  form: ReactNode;
};

/** Home Filter Search landing page: filter a base page's homes, then ask about one with the page's lead form. */
export default function HomeSearchPage({ page, asking, onAsk, asked, form }: Props) {
  const search = trpc.landingPages.searchHomes.useQuery({ slug: page.slug }, { retry: 1 });
  const [filters, setFilters] = useState<HomeFilters>(NO_FILTERS);
  const homes = search.data?.homes ?? [];
  const cities = useMemo(() => homeCities(homes), [homes]);
  const matches = useMemo(() => filterHomes(homes, filters), [homes, filters]);
  const filtered = Object.values(filters).some((v) => v !== null);
  const setNumber = (key: "maxPrice" | "beds" | "baths" | "sqft") => (v: string) => setFilters((f) => ({ ...f, [key]: v ? Number(v) : null }));

  return (
    <TourBookingShell>
      <section className="pp-welcome">
        <h1>{page.headline || page.title}</h1>
        {page.subheadline && <p>{page.subheadline}</p>}
        {page.bodyText && <p className="mt-3">{page.bodyText}</p>}
      </section>

      {search.isLoading && <div className="fb-spinner"><Loader2 className="h-8 w-8 animate-spin" aria-label="Loading homes" /></div>}
      {search.error && (
        <div className="fb-notfound">
          <p>The homes didn't load. Please check your connection and try again.</p>
          <Button className="tour-primary mt-5" onClick={() => search.refetch()}>Try again</Button>
        </div>
      )}
      {search.data === null && <p className="py-10 text-center">This search isn't available right now. Call or text Scott at 801-628-9400.</p>}
      {search.data && homes.length === 0 && <p className="py-10 text-center">Homes are on the way. Check back soon.</p>}

      {homes.length > 0 && (
        <>
          <form className="hs-filters fb-card" aria-label="Filter homes" onSubmit={(e) => e.preventDefault()}>
            <Filter label="Price" value={filters.maxPrice} onChange={setNumber("maxPrice")} options={PRICES.map((p) => [p, `Up to ${money(p)}`])} />
            <Filter label="City" value={filters.city} onChange={(v) => setFilters((f) => ({ ...f, city: v || null }))} options={cities.map((c) => [c, c])} />
            <Filter label="Beds" value={filters.beds} onChange={setNumber("beds")} options={atLeast([1, 2, 3, 4, 5, 6])} />
            <Filter label="Baths" value={filters.baths} onChange={setNumber("baths")} options={atLeast([1, 1.5, 2, 2.5, 3, 4])} />
            <Filter label="Square feet" value={filters.sqft} onChange={setNumber("sqft")} options={atLeast(SQFT)} />
          </form>
          <div className="hs-count">
            <p role="status">{matches.length} {matches.length === 1 ? "home" : "homes"}{filtered && ` of ${homes.length}`}</p>
            {filtered && <button type="button" onClick={() => setFilters(NO_FILTERS)}>Clear filters</button>}
          </div>
          {matches.length === 0 && (
            <p className="py-8 text-center">No homes here match all of that. Try fewer filters, or call or text Scott at <a className="underline" href="tel:+18016289400">801-628-9400</a>.</p>
          )}
          <div className="space-y-8">
            {matches.map((home) => (
              <HomeCard key={home.id} home={home} streetViewKey={search.data!.streetViewKey}>
                {asked.includes(home.id) ? (
                  <p className="hs-sent" role="status"><CheckCircle className="h-5 w-5" aria-hidden /> Request sent. We'll be in touch about this home shortly.</p>
                ) : form && (
                  <div className="pp-notes">
                    {asking === home.id ? form : (
                      <Button className="tour-primary w-full" aria-label={`Ask about ${home.address}`} onClick={() => onAsk(home.id)}><MessageCircle /> Ask about this home</Button>
                    )}
                    {asking === home.id && <button type="button" className="hs-cancel" onClick={() => onAsk(null)}>Cancel</button>}
                  </div>
                )}
              </HomeCard>
            ))}
          </div>
          <HomesLegal streetView={!!search.data!.streetViewKey} />
        </>
      )}
    </TourBookingShell>
  );
}

function Filter({ label, value, onChange, options }: {
  label: string; value: string | number | null; onChange: (value: string) => void; options: (readonly [string | number, string])[];
}) {
  return (
    <label>
      {label}
      <select value={value ?? ""} onChange={(e) => onChange(e.target.value)}>
        <option value="">Any</option>
        {options.map(([v, text]) => <option key={v} value={v}>{text}</option>)}
      </select>
    </label>
  );
}
