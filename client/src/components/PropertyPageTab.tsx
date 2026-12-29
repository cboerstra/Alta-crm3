import { useState } from "react";
import { ArrowDown, ArrowUp, Copy, CopyPlus, ExternalLink, Eye, EyeOff, Home as HomeIcon, Loader2, Pencil, Plus, RefreshCw, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import type { inferRouterOutputs } from "@trpc/server";
import type { AppRouter } from "../../../server/routers";
import { trpc } from "@/lib/trpc";
import HomePicture from "@/components/HomePicture";
import PropertyHomeDialog, { showError } from "@/components/PropertyHomeDialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Input } from "@/components/ui/input";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { COMMENT_MAX, DEFAULT_BASE_WELCOME, DEFAULT_WELCOME, HOME_STATUS_LABELS, WELCOME_MAX, homeFacts, listingLink } from "@shared/propertyPage";

type Page = NonNullable<inferRouterOutputs<AppRouter>["propertyPages"]["getByLead"]>;
export type PageHome = Page["homes"][number];
type Confirm = { title: string; text: string; action: string; run: () => void };

/** Builds a real estate lead's private page: its link, welcome message, homes and comments. */
export default function PropertyPageTab({ leadId, firstName }: { leadId: number; firstName: string }) {
  const page = trpc.propertyPages.getByLead.useQuery({ leadId });
  const utils = trpc.useUtils();
  const create = trpc.propertyPages.create.useMutation({
    onSuccess: () => { utils.propertyPages.getByLead.invalidate({ leadId }); utils.leads.getActivity.invalidate({ leadId }); },
    onError: showError,
  });

  if (page.isLoading) {
    return <Card className="border-0 shadow-sm"><CardContent className="flex justify-center py-10"><Loader2 className="h-5 w-5 animate-spin" aria-label="Loading" /></CardContent></Card>;
  }
  if (page.error) {
    return <Card className="border-0 shadow-sm"><CardContent className="py-10 text-center text-sm text-destructive">The property page didn't load. {page.error.message}</CardContent></Card>;
  }
  if (!page.data) {
    return (
      <Card className="border-0 shadow-sm">
        <CardContent className="space-y-3 py-10 text-center">
          <HomeIcon className="mx-auto h-9 w-9 text-muted-foreground/40" />
          <p className="font-medium">Create a private page of homes for {firstName}</p>
          <p className="mx-auto max-w-md text-sm text-muted-foreground">
            Add the homes or parcels you want them to see, then send them the link. They can comment on each one without signing in.
          </p>
          <Button disabled={create.isPending} onClick={() => create.mutate({ leadId })}>{create.isPending ? "Creating…" : "Create property page"}</Button>
          <div><CopyFromBase leadId={leadId} /></div>
        </CardContent>
      </Card>
    );
  }
  return <PropertyPageEditor page={page.data} firstName={firstName} />;
}

/** Adds every home on a base page to this client's page. Shows nothing until a base page exists. */
function CopyFromBase({ leadId }: { leadId: number }) {
  const utils = trpc.useUtils();
  const bases = trpc.propertyPages.basePages.useQuery();
  const copy = trpc.propertyPages.copyToLead.useMutation({
    onSuccess: ({ copied, skipped }) => {
      const homes = (n: number) => `${n} ${n === 1 ? "home" : "homes"}`;
      if (copied) toast.success(`${homes(copied)} copied${skipped ? `. ${homes(skipped)} already here.` : ""}`);
      else toast.info(skipped ? "Those homes are already on this page" : "That base page has no homes to copy yet");
      utils.propertyPages.getByLead.invalidate({ leadId });
      utils.leads.getActivity.invalidate({ leadId });
    },
    onError: showError,
  });
  if (!bases.data?.length) return null;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button size="sm" variant="outline" disabled={copy.isPending}><CopyPlus /> {copy.isPending ? "Copying…" : "Copy from a base page"}</Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {bases.data.map((b) => (
          <DropdownMenuItem key={b.id} onSelect={() => copy.mutate({ basePageId: b.id, leadId })}>{b.title} ({b.homes})</DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** Edits a client's page, or a base page when there is no first name: that one has no comments. */
export function PropertyPageEditor({ page, firstName }: { page: Page; firstName: string | null }) {
  const viewer = firstName ?? "visitors";
  const utils = trpc.useUtils();
  const refresh = () => (page.leadId === null
    ? Promise.all([utils.propertyPages.getBase.invalidate({ pageId: page.id }), utils.propertyPages.basePages.invalidate()])
    : utils.propertyPages.getByLead.invalidate({ leadId: page.leadId }));
  const options = { onSuccess: refresh, onError: showError };
  const update = trpc.propertyPages.update.useMutation(options);
  const replaceLink = trpc.propertyPages.replaceLink.useMutation({
    onSuccess: () => { toast.success("New link ready. The old one no longer works."); return refresh(); },
    onError: showError,
  });
  const setHidden = trpc.propertyPages.setHidden.useMutation(options);
  const removeHome = trpc.propertyPages.removeHome.useMutation(options);
  const reorder = trpc.propertyPages.reorder.useMutation(options);
  const deleteComment = trpc.propertyPages.deleteComment.useMutation(options);

  const [editing, setEditing] = useState<PageHome | "new" | null>(null);
  const [confirm, setConfirm] = useState<Confirm | null>(null);

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(page.url);
      toast.success("Link copied");
    } catch {
      toast.error("Couldn't copy. Select the link and copy it.");
    }
  };
  const move = (index: number, by: 1 | -1) => {
    const ids = page.homes.map((h) => h.id);
    [ids[index], ids[index + by]] = [ids[index + by], ids[index]];
    reorder.mutate({ pageId: page.id, homeIds: ids });
  };

  return (
    <div className="space-y-4">
      <Card className="border-0 shadow-sm">
        <CardContent className="space-y-4 p-4">
          <div className="flex items-center justify-between gap-3">
            <Label htmlFor="page-on">{firstName ? `${firstName}'s link` : "This page"} is {page.isActive ? "on" : "off"}</Label>
            <Switch id="page-on" checked={page.isActive} disabled={update.isPending} onCheckedChange={(isActive) => update.mutate({ pageId: page.id, isActive })} />
          </div>
          <Input readOnly value={page.url} aria-label="Page link" onFocus={(e) => e.target.select()} />
          <div className="flex flex-wrap gap-2">
            <Button size="sm" onClick={copyLink} disabled={!page.isActive}><Copy /> Copy link</Button>
            {page.isActive && (
              <Button asChild size="sm" variant="outline">
                <a href={page.url} target="_blank" rel="noopener noreferrer"><ExternalLink /> Open page</a>
              </Button>
            )}
            {firstName && <Button size="sm" variant="ghost" onClick={() => setConfirm({
              title: "Replace the link?",
              text: `The link ${firstName} has now will stop working, and you'll need to send the new one. Homes and comments stay.`,
              action: "Replace link",
              run: () => replaceLink.mutate({ pageId: page.id }),
            })}><RefreshCw /> Replace link</Button>}
          </div>
          <p className="text-xs text-muted-foreground">{firstName ? "Anyone with this link can see the page and comment." : "Anyone with this link can see the page. There are no comments here; clients comment on their own copy."}</p>
          <Welcome page={page} firstName={firstName} onSaved={refresh} />
        </CardContent>
      </Card>

      <div className="flex items-center justify-between">
        <h3 className="font-semibold">Homes ({page.homes.length})</h3>
        <div className="flex flex-wrap justify-end gap-2">
          {page.leadId !== null && <CopyFromBase leadId={page.leadId} />}
          <Button size="sm" onClick={() => setEditing("new")}><Plus /> Add home</Button>
        </div>
      </div>
      {!page.streetViewKey && page.homes.length > 0 && (
        <p className="text-sm text-muted-foreground">Street pictures are off until a Google key is added in Settings → General.</p>
      )}
      {page.homes.length === 0 && (
        <Card className="border-0 shadow-sm">
          <CardContent className="py-8 text-center text-sm text-muted-foreground">No homes yet. Add the first one{firstName ? ` to show ${firstName}` : ""}.</CardContent>
        </Card>
      )}

      {page.homes.map((home, i) => {
        const listing = listingLink(home);
        return (
          <Card key={home.id} className="overflow-hidden border-0 py-0 shadow-sm">
            <CardContent className="p-0">
              <div className={`flex flex-col sm:flex-row ${home.isHidden ? "opacity-60" : ""}`}>
                <div className="shrink-0 sm:w-56"><HomePicture home={home} streetViewKey={page.streetViewKey} /></div>
                <div className="min-w-0 flex-1 space-y-1 p-4">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant="secondary">{HOME_STATUS_LABELS[home.status]}</Badge>
                    {home.isHidden && <Badge variant="outline">Hidden from {viewer}</Badge>}
                  </div>
                  <p className="break-words font-semibold">{home.address}</p>
                  <p className="text-sm">{[home.price != null && `$${home.price.toLocaleString("en-US")}`, homeFacts(home)].filter(Boolean).join(" · ")}</p>
                  {listing ? (
                    <a href={listing} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-sm text-primary hover:underline">
                      {home.listingUrl ? "Listing" : `MLS# ${home.mlsNumber} on your Equity site`} <ExternalLink className="h-3 w-3" />
                    </a>
                  ) : (
                    <p className="text-sm text-muted-foreground">No listing link</p>
                  )}
                  {home.listingBroker
                    ? <p className="text-sm text-muted-foreground">Listing courtesy of {home.listingBroker}{!home.brokerLogoUrl && " (no logo yet)"}</p>
                    : <p className="text-sm text-amber-700">Listing brokerage missing. Edit to add it.</p>}
                </div>
              </div>
              <div className="flex flex-wrap gap-1 border-t px-2 py-1.5">
                <Button size="sm" variant="ghost" aria-label={`Move ${home.address} up`} disabled={i === 0 || reorder.isPending} onClick={() => move(i, -1)}><ArrowUp /></Button>
                <Button size="sm" variant="ghost" aria-label={`Move ${home.address} down`} disabled={i === page.homes.length - 1 || reorder.isPending} onClick={() => move(i, 1)}><ArrowDown /></Button>
                <Button size="sm" variant="ghost" onClick={() => setEditing(home)}><Pencil /> Edit</Button>
                <Button size="sm" variant="ghost" onClick={() => setHidden.mutate({ homeId: home.id, isHidden: !home.isHidden })}>
                  {home.isHidden ? <><Eye /> Show</> : <><EyeOff /> Hide</>}
                </Button>
                <Button size="sm" variant="ghost" className="text-destructive" onClick={() => setConfirm({
                  title: `Remove ${home.address}?`,
                  text: firstName
                    ? "The home and its comments will be deleted. This can't be undone. To keep the comments, hide the home instead."
                    : "It will be deleted from this base page. This can't be undone. Clients who already have a copy keep it.",
                  action: "Remove home",
                  run: () => removeHome.mutate({ homeId: home.id }),
                })}><Trash2 /> Remove</Button>
              </div>
              {firstName && <div className="space-y-2 border-t bg-muted/20 p-4">
                {home.comments.map((c) => (
                  <div key={c.id} className={`flex items-start justify-between gap-2 rounded-lg border p-3 text-sm ${c.author === "staff" ? "bg-brand-green/10" : "bg-card"}`}>
                    <div className="min-w-0">
                      <p className="text-xs text-muted-foreground"><strong className="text-foreground">{c.authorName}</strong> · {new Date(c.createdAt).toLocaleString()}</p>
                      <p className="whitespace-pre-line break-words">{c.body}</p>
                    </div>
                    <Button size="sm" variant="ghost" className="h-7 w-7 shrink-0 p-0 text-muted-foreground" aria-label={`Delete comment from ${c.authorName}`}
                      onClick={() => setConfirm({
                        title: "Delete this comment?",
                        text: `${firstName} will no longer see it. This can't be undone.`,
                        action: "Delete comment",
                        run: () => deleteComment.mutate({ commentId: c.id }),
                      })}><X /></Button>
                  </div>
                ))}
                <Reply homeId={home.id} address={home.address} onSent={refresh} />
              </div>}
            </CardContent>
          </Card>
        );
      })}

      {editing && <PropertyHomeDialog pageId={page.id} home={editing === "new" ? null : editing} onClose={() => setEditing(null)} onSaved={refresh} />}
      <AlertDialog open={!!confirm} onOpenChange={(open) => !open && setConfirm(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{confirm?.title}</AlertDialogTitle>
            <AlertDialogDescription>{confirm?.text}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={() => confirm?.run()}>{confirm?.action}</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function Welcome({ page, firstName, onSaved }: { page: Page; firstName: string | null; onSaved: () => void }) {
  const standard = firstName ? DEFAULT_WELCOME : DEFAULT_BASE_WELCOME;
  const saved = page.welcomeMessage ?? standard;
  const [text, setText] = useState(saved);
  const save = trpc.propertyPages.update.useMutation({
    onSuccess: () => { toast.success("Welcome message saved"); onSaved(); },
    onError: showError,
  });
  return (
    <div className="space-y-1.5 border-t pt-4">
      <Label htmlFor="welcome">Welcome message</Label>
      <p className="text-xs text-muted-foreground">Shown at the top of the page, under {firstName ? `"Welcome, ${firstName}!"` : "its name"}</p>
      <Textarea id="welcome" rows={4} maxLength={WELCOME_MAX} value={text} onChange={(e) => setText(e.target.value)} />
      <div className="flex flex-wrap gap-2 pt-1">
        <Button size="sm" disabled={!text.trim() || text.trim() === saved || save.isPending}
          onClick={() => save.mutate({ pageId: page.id, welcomeMessage: text.trim() === standard ? null : text })}>
          {save.isPending ? "Saving…" : "Save message"}
        </Button>
        {text !== standard && <Button size="sm" variant="ghost" onClick={() => setText(standard)}>Use standard wording</Button>}
      </div>
    </div>
  );
}

function Reply({ homeId, address, onSent }: { homeId: number; address: string; onSent: () => void }) {
  const [body, setBody] = useState("");
  const send = trpc.propertyPages.reply.useMutation({ onSuccess: () => { setBody(""); onSent(); }, onError: showError });
  return (
    <form className="flex items-end gap-2" onSubmit={(e) => { e.preventDefault(); if (body.trim()) send.mutate({ homeId, body }); }}>
      <Textarea rows={1} maxLength={COMMENT_MAX} className="min-h-9 bg-card" aria-label={`Add a comment on ${address}`}
        placeholder="Add a comment for your client" value={body} onChange={(e) => setBody(e.target.value)} />
      <Button type="submit" size="sm" disabled={!body.trim() || send.isPending}>{send.isPending ? "Posting…" : "Post"}</Button>
    </form>
  );
}
