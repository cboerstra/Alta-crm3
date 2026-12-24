import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { ExternalLink, Loader2, Navigation } from "lucide-react";
import type { inferRouterOutputs } from "@trpc/server";
import type { AppRouter } from "../../../server/routers";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import HomePicture from "@/components/HomePicture";
import { COMMENT_MAX, HOME_STATUS_LABELS, directionsUrl, homeFacts, listingLink } from "@shared/propertyPage";
import TourBookingShell from "./TourBookingShell";
import "./propertyPage.css";

const NAME_KEY = "property-page-name";

function savedName(): string {
  try { return localStorage.getItem(NAME_KEY) ?? ""; } catch { return ""; }
}

/** A real estate client's private page: the homes picked for them, each with its own comment thread. */
export default function PublicPropertyPage({ token }: { token: string }) {
  const page = trpc.propertyPages.view.useQuery({ token }, { retry: 1 });
  const [name, setName] = useState(savedName);

  usePrivatePage("Homes picked for you");

  const rememberName = (value: string) => {
    setName(value);
    try { localStorage.setItem(NAME_KEY, value); } catch { /* private browsing: asked again next time */ }
  };

  if (page.isLoading) {
    return <TourBookingShell><div className="fb-spinner"><Loader2 className="h-8 w-8 animate-spin" aria-label="Loading" /></div></TourBookingShell>;
  }
  if (!page.data) {
    return (
      <TourBookingShell>
        <div className="fb-notfound">
          <h1 className="mb-2 text-2xl font-bold">{page.error ? "This page didn't load" : "This page isn't available"}</h1>
          <p>{page.error ? "Please check your connection and try again." : "The link may have changed. Call or text Scott at 801-628-9400 for a new one."}</p>
          {page.error && <Button className="tour-primary mt-5" onClick={() => page.refetch()}>Try again</Button>}
        </div>
      </TourBookingShell>
    );
  }

  const { firstName, welcomeMessage, homes, streetViewKey } = page.data;
  return (
    <TourBookingShell>
      <section className="pp-welcome">
        <h1>Welcome, {firstName}!</h1>
        <p>{welcomeMessage}</p>
        <p className="pp-signature">Scott Boerstra<span>Equity Real Estate</span></p>
      </section>

      {homes.length === 0 && <p className="py-10 text-center">Your homes are on the way. Check back soon.</p>}

      <div className="space-y-8">
        {homes.map((home) => (
          <HomeCard key={home.id} home={home} streetViewKey={streetViewKey}>
            <div className="pp-notes">
              <h3>Your notes on this home</h3>
              {home.comments.length > 0 && (
                <ul>
                  {home.comments.map((c) => (
                    <li key={c.id} className={c.author === "staff" ? "pp-staff" : undefined}>
                      <p className="pp-by">
                        <strong>{c.authorName}</strong>{" "}
                        <time dateTime={new Date(c.createdAt).toISOString()}>
                          {new Date(c.createdAt).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}
                        </time>
                      </p>
                      <p className="pp-text">{c.body}</p>
                    </li>
                  ))}
                </ul>
              )}
              <CommentForm token={token} homeId={home.id} name={name} onName={rememberName} />
            </div>
          </HomeCard>
        ))}
      </div>

      <HomesLegal streetView={!!streetViewKey} />
    </TourBookingShell>
  );
}

type PublicHome = NonNullable<inferRouterOutputs<AppRouter>["propertyPages"]["viewBase"]>["homes"][number];

/** One home: picture, price, facts, brokerage and links. Anything passed in goes below, such as the comments. */
export function HomeCard({ home, streetViewKey, children }: { home: PublicHome; streetViewKey: string | null; children?: ReactNode }) {
  const facts = homeFacts(home);
  const listing = listingLink(home);
  return (
    <article className="fb-card pp-home" aria-labelledby={`home-${home.id}`}>
      <div className="relative">
        <HomePicture home={home} streetViewKey={streetViewKey} />
        <span className={`pp-status pp-${home.status}`}>{HOME_STATUS_LABELS[home.status]}</span>
      </div>
      <div className="pp-body">
        <h2 id={`home-${home.id}`}>{home.address}</h2>
        <div className="pp-summary">
          <div>
            {home.price != null && <p className="pp-price">${home.price.toLocaleString("en-US")}</p>}
            {facts && <p className="pp-facts">{facts}</p>}
          </div>
          {home.listingBroker && (
            <div className="pp-broker">
              {home.brokerLogoUrl && <img src={home.brokerLogoUrl} alt="" />}
              <p>Listing courtesy of<strong>{home.listingBroker}</strong></p>
            </div>
          )}
        </div>
        {home.details && <p className="pp-details">{home.details}</p>}
        <div className="flex flex-wrap gap-3 pt-1">
          {listing && (
            <Button asChild className="tour-primary">
              <a href={listing} target="_blank" rel="noopener noreferrer"><ExternalLink /> Photos and listing</a>
            </Button>
          )}
          <Button asChild variant="outline" className="pp-outline">
            <a href={directionsUrl(home.address)} target="_blank" rel="noopener noreferrer"><Navigation /> Directions</a>
          </Button>
        </div>
        {home.mlsNumber && <p className="pp-source">MLS# {home.mlsNumber}</p>}
      </div>
      {children}
    </article>
  );
}

export function HomesLegal({ streetView }: { streetView: boolean }) {
  return (
    <p className="pp-legal">
      Prices and availability can change. Information is deemed reliable but not guaranteed.
      {streetView && (
        <> Street View images are subject to the{" "}
          <a href="https://maps.google.com/help/terms_maps/" target="_blank" rel="noopener noreferrer">Google Maps terms</a> and{" "}
          <a href="https://policies.google.com/privacy" target="_blank" rel="noopener noreferrer">Google Privacy Policy</a>.</>
      )}
    </p>
  );
}

/** Sets the tab's title and keeps the page out of search engines. */
export function usePrivatePage(title: string) {
  useEffect(() => { document.title = `${title} | Scott Boerstra, Equity Real Estate`; }, [title]);
  useEffect(() => {
    const robots = document.createElement("meta");
    robots.name = "robots";
    robots.content = "noindex, nofollow";
    document.head.appendChild(robots);
    return () => robots.remove();
  }, []);
}

function CommentForm({ token, homeId, name, onName }: { token: string; homeId: number; name: string; onName: (name: string) => void }) {
  const utils = trpc.useUtils();
  const [body, setBody] = useState("");
  const [draftName, setDraftName] = useState("");
  const [askName, setAskName] = useState(false);
  const editingName = !name || askName;

  const post = trpc.propertyPages.comment.useMutation({
    onSuccess: async (_, sent) => {
      onName(sent.name);
      setAskName(false);
      setBody("");
      await utils.propertyPages.view.invalidate({ token });
    },
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    post.mutate({ token, homeId, name: (editingName ? draftName : name).trim(), body: body.trim() });
  };

  const ready = body.trim() && (editingName ? draftName.trim() : name);
  return (
    <form onSubmit={submit} className="space-y-3">
      {editingName && (
        <div className="space-y-1.5">
          <Label htmlFor={`name-${homeId}`}>Your name</Label>
          <Input id={`name-${homeId}`} autoComplete="given-name" maxLength={80} value={draftName} onChange={(e) => setDraftName(e.target.value)} />
        </div>
      )}
      <div className="space-y-1.5">
        <Label htmlFor={`comment-${homeId}`}>Comment</Label>
        <Textarea id={`comment-${homeId}`} rows={3} maxLength={COMMENT_MAX} value={body} onChange={(e) => setBody(e.target.value)}
          placeholder="What do you like? What doesn't work?" />
      </div>
      {post.error && <p role="alert" className="text-sm font-medium text-red-700">Your comment wasn't posted. {post.error.data ? post.error.message : "Please check your connection and try again."}</p>}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <Button type="submit" className="tour-primary" disabled={!ready || post.isPending}>
          {post.isPending ? "Posting…" : "Post comment"}
        </Button>
        {!editingName && (
          <p className="text-sm text-muted-foreground">
            Posting as {name}.{" "}
            <button type="button" className="font-medium text-primary underline" onClick={() => { setDraftName(""); setAskName(true); }}>Not you?</button>
          </p>
        )}
      </div>
    </form>
  );
}
