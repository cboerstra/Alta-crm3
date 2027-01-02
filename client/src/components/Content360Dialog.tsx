import { useEffect, useState } from "react";
import { Link } from "wouter";
import { AlertTriangle, Loader2, Share2 } from "lucide-react";
import { toast } from "sonner";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import type { AdCreative } from "@shared/adCreative";
import {
  accountTakes, CONTENT360_FORMATS, CONTENT360_LABELS, content360Media, type Content360Format, type Content360Kind,
} from "@shared/content360";

const upperFirst = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const networkName = (provider: string) => upperFirst(provider.replace(/_standalone$/, "").replace(/_/g, " "));
const statusText = (status: string) =>
  status === "draft" ? "saved as a draft"
    : status === "needs_approval" ? "waiting for approval there"
    : status === "scheduled" ? "sent to post"
    : status.replace(/_/g, " ");
const toggled = <T,>(list: T[], item: T) => (list.includes(item) ? list.filter((x) => x !== item) : [...list, item]);

/** "Publish to Content 360": posts a campaign's pictures and Reel to the accounts connected there. */
export function Content360Button({ campaignId, creative }: { campaignId: number; creative: AdCreative | null }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button size="sm" variant="outline" onClick={() => setOpen(true)}>
        <Share2 className="h-3.5 w-3.5 mr-1.5" /> Publish to Content 360
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Publish to Content 360</DialogTitle>
            <DialogDescription>
              Regular posts on your social accounts. They don't use the ad budget, and your Meta ad isn't changed.
            </DialogDescription>
          </DialogHeader>
          {open && <PublishForm campaignId={campaignId} creative={creative ?? {}} onDone={() => setOpen(false)} />}
        </DialogContent>
      </Dialog>
    </>
  );
}

function PublishForm({ campaignId, creative, onDone }: { campaignId: number; creative: AdCreative; onDone: () => void }) {
  const utils = trpc.useUtils();
  const status = trpc.content360.status.useQuery({ campaignId }, { retry: false, refetchOnWindowFocus: false });
  const available = CONTENT360_FORMATS.filter((f) => content360Media(creative, f));
  const [formats, setFormats] = useState<Content360Format[]>(available);
  const [accountIds, setAccountIds] = useState<number[]>([]);
  const [text, setText] = useState<string | null>(null);
  useEffect(() => { if (status.data) setText((t) => t ?? status.data.text); }, [status.data]);

  const publish = trpc.content360.publish.useMutation({
    onSuccess: ({ sent }) => {
      toast.success(`Content 360: ${sent.map((s) => `${CONTENT360_LABELS[s.kind]} ${statusText(s.status)}`).join(", ")}`);
      onDone();
    },
    onError: (e) => toast.error(e.message, { duration: 12_000 }),
    onSettled: () => utils.content360.status.invalidate({ campaignId }),
  });

  if (status.isLoading) {
    return <p className="flex items-center gap-2 py-4 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Loading your accounts…</p>;
  }
  if (!status.data) return <p className="py-4 text-sm text-destructive">{status.error?.message}</p>;
  const { connected, accounts, error, posts } = status.data;

  if (!connected || error) {
    return (
      <div className="space-y-3">
        <p className="flex gap-2 text-sm">
          <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" />
          {error ?? "Content 360 isn't connected yet. It takes one access token from your Content 360 account."}
        </p>
        <Button asChild><Link href="/settings?tab=content360">{error ? "Check the connection" : "Connect Content 360"}</Link></Button>
      </div>
    );
  }
  if (!available.length) {
    return <p className="text-sm">This campaign has no pictures or Reel yet. Add them with Edit, then come back here.</p>;
  }

  const chosen = accounts.filter((a) => accountIds.includes(a.id));
  const unusable = formats.filter((f) => !chosen.some((a) => accountTakes(a.provider, f)));
  const ready = formats.length > 0 && chosen.length > 0 && !unusable.length && !publish.isPending;
  const send = (when: "draft" | "now") => publish.mutate({ campaignId, accountIds, formats, text: text ?? "", when });

  return (
    <div className="space-y-4">
      <fieldset className="space-y-2">
        <legend className="mb-1 text-sm font-medium">What to post</legend>
        {CONTENT360_FORMATS.map((f) => (
          <div key={f} className="flex items-center gap-2">
            <Checkbox id={`c360-${f}`} disabled={!available.includes(f)} checked={formats.includes(f)} onCheckedChange={() => setFormats(toggled(formats, f))} />
            <Label htmlFor={`c360-${f}`} className="font-normal">
              {upperFirst(CONTENT360_LABELS[f])}{f === "post" && creative.squareImageUrl && <span className="text-muted-foreground"> (the square one on Facebook)</span>}
              {!available.includes(f) && <span className="text-muted-foreground"> (not added to this campaign)</span>}
            </Label>
          </div>
        ))}
      </fieldset>

      <fieldset className="space-y-2">
        <legend className="mb-1 text-sm font-medium">Where</legend>
        {accounts.map((a) => (
          <div key={a.id} className="flex items-center gap-2">
            <Checkbox id={`c360-account-${a.id}`} checked={accountIds.includes(a.id)} onCheckedChange={() => setAccountIds(toggled(accountIds, a.id))} />
            <Label htmlFor={`c360-account-${a.id}`} className="font-normal">{a.name} <span className="text-muted-foreground">{networkName(a.provider)}</span></Label>
          </div>
        ))}
        {!accounts.length && <p className="text-sm text-muted-foreground">No social accounts are connected in Content 360. Connect them there first.</p>}
        {chosen.length > 0 && unusable.map((f) => (
          <p key={f} className="text-xs text-amber-700">
            {f === "story" ? "The Stories picture needs a Facebook Page or Instagram account." : `None of these accounts can post the ${CONTENT360_LABELS[f]}.`}
          </p>
        ))}
      </fieldset>

      <div className="space-y-1.5">
        <Label htmlFor="c360-text">Text</Label>
        <Textarea id="c360-text" rows={7} maxLength={5000} value={text ?? ""} onChange={(e) => setText(e.target.value)} />
        <p className="text-xs text-muted-foreground">Instagram shows links as plain text, and Stories show no text at all.</p>
      </div>

      {posts.length > 0 && (
        <div className="rounded-md bg-muted p-3 text-xs">
          <p className="font-medium">Already sent from this campaign</p>
          <ul className="mt-1 space-y-0.5 text-muted-foreground">
            {posts.map((p) => (
              <li key={p.id}>
                {new Date(p.createdAt).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })}: {CONTENT360_LABELS[p.format as Content360Kind] ?? p.format}, {statusText(p.status)}
              </li>
            ))}
          </ul>
        </div>
      )}

      <DialogFooter>
        <Button variant="outline" disabled={!ready} onClick={() => send("draft")}>Save as draft there</Button>
        <Button disabled={!ready} onClick={() => send("now")}>
          {publish.isPending ? <><Loader2 className="h-4 w-4 animate-spin" /> Sending…</> : "Post now"}
        </Button>
      </DialogFooter>
    </div>
  );
}
