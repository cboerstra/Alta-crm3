import { Loader2 } from "lucide-react";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { HomeCard, HomesLegal, usePrivatePage } from "./PublicPropertyPage";
import TourBookingShell from "./TourBookingShell";
import "./propertyPage.css";

/** A base page of homes: the same cards as a client's page, with no client name and no comments. */
export default function PublicBasePage({ slug }: { slug: string }) {
  const page = trpc.propertyPages.viewBase.useQuery({ slug }, { retry: 1 });
  usePrivatePage(page.data?.title || "Homes picked for you");

  if (page.isLoading) {
    return <TourBookingShell><div className="fb-spinner"><Loader2 className="h-8 w-8 animate-spin" aria-label="Loading" /></div></TourBookingShell>;
  }
  if (!page.data) {
    return (
      <TourBookingShell>
        <div className="fb-notfound">
          <h1 className="mb-2 text-2xl font-bold">{page.error ? "This page didn't load" : "This page isn't available"}</h1>
          <p>{page.error ? "Please check your connection and try again." : "Call or text Scott at 801-628-9400 for homes like these."}</p>
          {page.error && <Button className="tour-primary mt-5" onClick={() => page.refetch()}>Try again</Button>}
        </div>
      </TourBookingShell>
    );
  }

  const { title, welcomeMessage, homes, streetViewKey } = page.data;
  return (
    <TourBookingShell>
      <section className="pp-welcome">
        <h1>{title}</h1>
        <p>{welcomeMessage}</p>
        <p className="pp-signature">Scott Boerstra<span>Equity Real Estate</span></p>
      </section>
      {homes.length === 0 && <p className="py-10 text-center">Homes are on the way. Check back soon.</p>}
      <div className="space-y-8">
        {homes.map((home) => <HomeCard key={home.id} home={home} streetViewKey={streetViewKey} />)}
      </div>
      <HomesLegal streetView={!!streetViewKey} />
    </TourBookingShell>
  );
}
