import { useState } from "react";
import { trpc } from "@/lib/trpc";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Bot, Copy, KeyRound, Loader2, Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";

type Scope =
  | "leads:write" | "leads:read"
  | "media:write" | "landing_pages:read" | "landing_pages:write" | "landing_pages:edit"
  | "campaigns:write" | "campaigns:publish" | "campaigns:read" | "campaigns:delivery";

/** Permission checkboxes, grouped the way people think about them. */
const GROUPS: { title: string; items: { value: Scope; label: string; hint?: string }[] }[] = [
  {
    title: "Ads and campaigns",
    items: [
      { value: "media:write", label: "Create ads", hint: "Upload images and Reels for ads" },
      { value: "campaigns:write", label: "Create campaigns", hint: "Create and edit drafts: budget, areas, audiences, ad copy" },
      { value: "campaigns:publish", label: "Publish campaigns to Meta", hint: "They arrive on Meta paused" },
      { value: "campaigns:read", label: "Get stats from Meta", hint: "Spend, clicks, leads; can refresh them from Meta" },
      { value: "campaigns:delivery", label: "Turn campaigns on and off", hint: "Pause and stop right away; turning on waits for your approval" },
    ],
  },
  {
    title: "Landing pages",
    items: [
      { value: "landing_pages:write", label: "Create landing pages", hint: "Includes editing" },
      { value: "landing_pages:edit", label: "Edit landing pages", hint: "Find and change pages you already have; can't create or delete" },
      { value: "landing_pages:read", label: "Read landing pages" },
    ],
  },
  {
    title: "Leads",
    items: [
      { value: "leads:write", label: "Create leads" },
      { value: "leads:read", label: "Read leads", hint: "Names, emails and phone numbers" },
    ],
  },
];
const LABEL: Record<string, string> = Object.fromEntries(GROUPS.flatMap((g) => g.items.map((i) => [i.value, i.label])));
const AGENT_PRESET: Scope[] = [
  "media:write", "campaigns:write", "campaigns:publish", "campaigns:read", "campaigns:delivery",
  "landing_pages:write", "landing_pages:edit", "landing_pages:read",
];
const SPENDS: Scope[] = ["campaigns:write", "campaigns:delivery"];

const fmt = (d: string | Date | null | undefined) => (d ? new Date(d).toLocaleString() : "Never");
const money = (n: number | null | undefined) => (n == null ? "no limit" : `$${n}`);

function copy(text: string, what = "Copied") {
  navigator.clipboard.writeText(text).then(() => toast.success(what), () => toast.error("Couldn't copy. Select it and copy by hand."));
}

const ACTIONS: Record<string, string> = {
  "lead.create": "created a lead",
  "file.upload": "uploaded a file",
  "landing_page.create": "created a landing page",
  "landing_page.update": "edited a landing page",
  "campaign.create": "created a campaign",
  "campaign.update": "edited a campaign",
  "campaign.publish": "published a campaign to Meta",
  "campaign.start_requested": "asked to start a campaign",
  "campaign.start_approved": "start approved",
  "campaign.start_declined": "start declined",
  "campaign.pause": "paused a campaign",
  "campaign.stop": "stopped a campaign",
};

/** Keys that let outside apps and AI agents work with the CRM through /api/v1. */
export default function ApiKeysPanel() {
  const utils = trpc.useUtils();
  const { data: keys = [], isLoading } = trpc.apiKeys.list.useQuery();
  const { data: events = [] } = trpc.apiKeys.events.useQuery({ limit: 30 });
  const [name, setName] = useState("");
  const [scopes, setScopes] = useState<Scope[]>(["leads:write"]);
  const [maxDaily, setMaxDaily] = useState("");
  const [maxTotal, setMaxTotal] = useState("");
  const [created, setCreated] = useState<{ key: string; name: string } | null>(null);
  const [revoking, setRevoking] = useState<{ id: number; name: string } | null>(null);
  const [editing, setEditing] = useState<{ id: number; name: string; daily: string; total: string } | null>(null);

  const needsCaps = scopes.some((s) => SPENDS.includes(s));
  const capsOk = !needsCaps || (Number(maxDaily) > 0 && Number(maxTotal) > 0);

  const refresh = () => { utils.apiKeys.list.invalidate(); utils.apiKeys.events.invalidate(); };
  const create = trpc.apiKeys.create.useMutation({
    onSuccess: (r) => {
      setCreated(r); setName(""); setScopes(["leads:write"]); setMaxDaily(""); setMaxTotal(""); refresh();
    },
    onError: (e) => toast.error(e.message),
  });
  const revoke = trpc.apiKeys.revoke.useMutation({
    onSuccess: () => { toast.success("Key revoked"); setRevoking(null); refresh(); },
    onError: (e) => toast.error(e.message),
  });
  const updateLimits = trpc.apiKeys.updateLimits.useMutation({
    onSuccess: () => { toast.success("Limits saved"); setEditing(null); refresh(); },
    onError: (e) => toast.error(e.message),
  });

  // A key that can create landing pages can also edit them.
  const included = (s: Scope) => s === "landing_pages:edit" && scopes.includes("landing_pages:write");
  const toggle = (s: Scope, on: boolean) => setScopes((prev) => {
    if (!on) return prev.filter((x) => x !== s);
    return Array.from(new Set([...prev, s, ...(s === "landing_pages:write" ? ["landing_pages:edit" as const] : [])]));
  });
  const base = typeof window !== "undefined" ? window.location.origin : "https://altamortgagecrm.net";
  const example = `curl -X POST ${base}/api/v1/campaigns \\
  -H "Authorization: Bearer YOUR_API_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{"name":"Plain City - Tour Reel","objective":"OUTCOME_LEADS","dailyBudget":20,"landingPageId":12}'`;

  return (
    <div className="space-y-4">
      <Card>
        <CardContent className="p-4 space-y-3">
          <div>
            <h3 className="font-semibold flex items-center gap-2"><KeyRound className="h-4 w-4" /> API keys</h3>
            <p className="text-xs text-muted-foreground">
              Let an AI agent or another app (Zapier, a website's server) work with this CRM. Tick only what it needs.
              Treat a key like a password: use it only on a server, never in a web page.
            </p>
          </div>

          <form
            className="space-y-3 rounded-md border p-3"
            onSubmit={(e) => {
              e.preventDefault();
              if (!name.trim() || scopes.length === 0 || !capsOk) return;
              create.mutate({
                name: name.trim(),
                scopes,
                maxDailyBudget: maxDaily ? Number(maxDaily) : null,
                maxTotalDailyBudget: maxTotal ? Number(maxTotal) : null,
              });
            }}
          >
            <div className="flex flex-wrap items-end gap-2">
              <div className="space-y-1.5 flex-1 min-w-[220px]">
                <Label htmlFor="api-key-name">Name</Label>
                <Input id="api-key-name" placeholder="e.g. Ads agent, Zapier" value={name} onChange={(e) => setName(e.target.value)} maxLength={128} />
              </div>
              <Button type="button" variant="outline" onClick={() => setScopes(AGENT_PRESET)}>
                <Bot className="h-4 w-4 mr-1" /> AI ads agent preset
              </Button>
            </div>

            <div className="grid gap-3 sm:grid-cols-3">
              {GROUPS.map((g) => (
                <fieldset key={g.title} className="space-y-2">
                  <legend className="text-xs font-semibold uppercase tracking-wide text-muted-foreground mb-1">{g.title}</legend>
                  {g.items.map((s) => (
                    <label key={s.value} className="flex items-start gap-2 text-sm">
                      <Checkbox className="mt-0.5" checked={scopes.includes(s.value)} disabled={included(s.value)} onCheckedChange={(on) => toggle(s.value, !!on)} />
                      <span>
                        {s.label}
                        {s.hint && <span className="block text-xs text-muted-foreground">{s.hint}</span>}
                      </span>
                    </label>
                  ))}
                </fieldset>
              ))}
            </div>

            {needsCaps && (
              <div className="rounded-md bg-muted/40 p-3 space-y-2">
                <p className="text-xs text-muted-foreground">
                  Spending limits for this key. Budgets over them are refused, and a campaign only starts after you click
                  <strong> Approve</strong> on it in Ad Campaigns.
                </p>
                <div className="flex flex-wrap gap-3">
                  <div className="space-y-1">
                    <Label htmlFor="cap-daily" className="text-xs">Most per campaign, per day ($)</Label>
                    <Input id="cap-daily" type="number" min={1} step="1" className="w-40" value={maxDaily} onChange={(e) => setMaxDaily(e.target.value)} placeholder="e.g. 25" />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="cap-total" className="text-xs">Most for all its running campaigns, per day ($)</Label>
                    <Input id="cap-total" type="number" min={1} step="1" className="w-40" value={maxTotal} onChange={(e) => setMaxTotal(e.target.value)} placeholder="e.g. 60" />
                  </div>
                </div>
              </div>
            )}

            <Button type="submit" disabled={!name.trim() || scopes.length === 0 || !capsOk || create.isPending}>
              {create.isPending ? <Loader2 className="h-4 w-4 mr-1 animate-spin" /> : <Plus className="h-4 w-4 mr-1" />} Create key
            </Button>
          </form>

          {isLoading ? (
            <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
          ) : keys.length === 0 ? (
            <p className="text-sm text-muted-foreground">No keys yet.</p>
          ) : (
            <ul className="divide-y rounded-md border">
              {keys.map((k) => (
                <li key={k.id} className="flex flex-wrap items-center gap-2 p-2.5">
                  <div className="flex-1 min-w-[220px]">
                    <p className="text-sm font-medium">
                      {k.name}{" "}
                      {k.revokedAt && <Badge variant="outline" className="ml-1 text-[10px]">Revoked</Badge>}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      <code>{k.keyPrefix}…</code> · {k.scopes.map((s) => LABEL[s] ?? s).join(", ")}
                    </p>
                    {(k.maxDailyBudget != null || k.maxTotalDailyBudget != null) && (
                      <p className="text-xs text-muted-foreground">
                        Limits: {money(k.maxDailyBudget)}/day per campaign · {money(k.maxTotalDailyBudget)}/day in all
                      </p>
                    )}
                    <p className="text-xs text-muted-foreground">Created {fmt(k.createdAt)} · Last used {fmt(k.lastUsedAt)}</p>
                  </div>
                  {!k.revokedAt && k.scopes.some((s) => SPENDS.includes(s as Scope)) && (
                    <Button size="sm" variant="ghost" aria-label={`Edit limits for ${k.name}`}
                      onClick={() => setEditing({ id: k.id, name: k.name, daily: String(k.maxDailyBudget ?? ""), total: String(k.maxTotalDailyBudget ?? "") })}>
                      <Pencil className="h-4 w-4 mr-1" /> Limits
                    </Button>
                  )}
                  {!k.revokedAt && (
                    <Button size="sm" variant="ghost" aria-label={`Revoke ${k.name}`} onClick={() => setRevoking({ id: k.id, name: k.name })}>
                      <Trash2 className="h-4 w-4 mr-1" /> Revoke
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      {events.length > 0 && (
        <Card>
          <CardContent className="p-4 space-y-2">
            <h3 className="font-semibold">Recent API activity</h3>
            <ul className="text-xs divide-y">
              {events.map((e) => (
                <li key={e.id} className="py-1.5 flex flex-wrap gap-x-2">
                  <span className="text-muted-foreground tabular-nums">{fmt(e.createdAt)}</span>
                  <span className="font-medium">{e.keyName}</span>
                  <span>{ACTIONS[e.action] ?? e.action}{e.targetId ? ` #${e.targetId}` : ""}</span>
                  {e.detail && <span className="text-muted-foreground truncate max-w-full">{e.detail}</span>}
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardContent className="p-4 space-y-2 text-sm">
          <h3 className="font-semibold">How to use a key</h3>
          <p className="text-xs text-muted-foreground">
            Send the key in the <code>Authorization: Bearer</code> header to <code>{base}/api/v1</code>. Requests use JSON;
            file uploads use a multipart form field named <code>file</code>.
          </p>
          <ul className="text-xs text-muted-foreground list-disc pl-5 space-y-0.5">
            <li><b>Create ads:</b> <code>POST /files</code> (image, MP4/MOV Reel, HTML or PDF; add <code>campaignId</code> to file it in the campaign's folder). Returns the <code>url</code> to use as <code>creative.imageUrl</code> (feed, 4:5), <code>squareImageUrl</code> (Facebook, 1:1), <code>storyImageUrl</code> (Stories, 9:16), <code>videoUrl</code> (Reel) or <code>thumbnailUrl</code>.</li>
            <li><b>Landing pages:</b> <code>GET/POST /landing-pages</code>, <code>GET /landing-pages/ID</code>, <code>GET /websites</code>. To edit one, <code>PATCH /landing-pages/ID</code> with only what changes, such as <code>{'{"headline":"New headline"}'}</code>.</li>
            <li><b>Campaigns:</b> <code>GET/POST /campaigns</code>, <code>GET/PATCH /campaigns/ID</code>, <code>GET /audiences</code>, <code>GET /sequences</code>.</li>
            <li><b>Meta:</b> <code>POST /campaigns/ID/publish</code> (arrives paused), <code>POST /campaigns/ID/start</code> (waits for your approval), <code>/pause</code>, <code>/stop</code>.</li>
            <li><b>Stats:</b> <code>GET /campaigns/ID</code> (daily spend, clicks, leads), <code>POST /campaigns/ID/sync-stats</code> or <code>POST /stats/sync</code> to refresh from Meta.</li>
            <li><b>Leads:</b> <code>POST /leads</code>, <code>GET /leads</code>, <code>GET /leads/ID</code>. <code>GET /ping</code> checks a key.</li>
          </ul>
          <div className="relative">
            <pre className="text-xs bg-muted/40 border rounded-md p-3 overflow-x-auto whitespace-pre">{example}</pre>
            <Button size="sm" variant="ghost" className="absolute top-1 right-1" aria-label="Copy example" onClick={() => copy(example, "Example copied")}>
              <Copy className="h-4 w-4" />
            </Button>
          </div>
        </CardContent>
      </Card>

      <Dialog open={created !== null} onOpenChange={(o) => !o && setCreated(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Copy your new key</DialogTitle>
            <DialogDescription>
              This is the only time "{created?.name}" is shown. The CRM keeps only a fingerprint of it, so if it's lost,
              revoke it and create a new one.
            </DialogDescription>
          </DialogHeader>
          <div className="flex gap-2">
            <Input readOnly value={created?.key ?? ""} className="font-mono text-xs" onFocus={(e) => e.currentTarget.select()} aria-label="New API key" />
            <Button type="button" onClick={() => created && copy(created.key, "Key copied")}><Copy className="h-4 w-4 mr-1" /> Copy</Button>
          </div>
          <DialogFooter><Button variant="outline" onClick={() => setCreated(null)}>Done</Button></DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={editing !== null} onOpenChange={(o) => !o && setEditing(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Spending limits for "{editing?.name}"</DialogTitle>
            <DialogDescription>New limits apply to the next budget change or start request.</DialogDescription>
          </DialogHeader>
          {editing && (
            <div className="flex flex-wrap gap-3">
              <div className="space-y-1">
                <Label htmlFor="edit-daily" className="text-xs">Most per campaign, per day ($)</Label>
                <Input id="edit-daily" type="number" min={1} className="w-40" value={editing.daily} onChange={(e) => setEditing({ ...editing, daily: e.target.value })} />
              </div>
              <div className="space-y-1">
                <Label htmlFor="edit-total" className="text-xs">Most for all running campaigns, per day ($)</Label>
                <Input id="edit-total" type="number" min={1} className="w-40" value={editing.total} onChange={(e) => setEditing({ ...editing, total: e.target.value })} />
              </div>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditing(null)}>Cancel</Button>
            <Button
              disabled={!editing || !(Number(editing.daily) > 0) || !(Number(editing.total) > 0) || updateLimits.isPending}
              onClick={() => editing && updateLimits.mutate({ id: editing.id, maxDailyBudget: Number(editing.daily), maxTotalDailyBudget: Number(editing.total) })}
            >
              Save limits
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={revoking !== null} onOpenChange={(o) => !o && setRevoking(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Revoke "{revoking?.name}"?</AlertDialogTitle>
            <AlertDialogDescription>Apps using this key stop working right away. This can't be undone.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction className="bg-destructive text-white hover:bg-destructive/90"
              onClick={(e) => { e.preventDefault(); if (revoking) revoke.mutate({ id: revoking.id }); }}>
              Revoke key
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
