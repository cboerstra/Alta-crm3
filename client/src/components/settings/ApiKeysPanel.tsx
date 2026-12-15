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
import { Copy, KeyRound, Loader2, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";

const SCOPES = [
  { value: "leads:write", label: "Create leads" },
  { value: "leads:read", label: "Read leads" },
] as const;
type Scope = (typeof SCOPES)[number]["value"];

const fmt = (d: string | Date | null | undefined) => (d ? new Date(d).toLocaleString() : "Never");

function copy(text: string, what = "Copied") {
  navigator.clipboard.writeText(text).then(() => toast.success(what), () => toast.error("Couldn't copy. Select it and copy by hand."));
}

/** Keys that let outside apps send leads to the CRM, or read them, through /api/v1. */
export default function ApiKeysPanel() {
  const utils = trpc.useUtils();
  const { data: keys = [], isLoading } = trpc.apiKeys.list.useQuery();
  const [name, setName] = useState("");
  const [scopes, setScopes] = useState<Scope[]>(["leads:write"]);
  const [created, setCreated] = useState<{ key: string; name: string } | null>(null);
  const [revoking, setRevoking] = useState<{ id: number; name: string } | null>(null);

  const create = trpc.apiKeys.create.useMutation({
    onSuccess: (r) => { setCreated(r); setName(""); setScopes(["leads:write"]); utils.apiKeys.list.invalidate(); },
    onError: (e) => toast.error(e.message),
  });
  const revoke = trpc.apiKeys.revoke.useMutation({
    onSuccess: () => { toast.success("Key revoked"); setRevoking(null); utils.apiKeys.list.invalidate(); },
    onError: (e) => toast.error(e.message),
  });

  const base = typeof window !== "undefined" ? window.location.origin : "https://altamortgagecrm.net";
  const example = `curl -X POST ${base}/api/v1/leads \\
  -H "Authorization: Bearer YOUR_API_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{"firstName":"Jane","lastName":"Doe","email":"jane@example.com","phone":"801-555-0100","source":"zapier","campaign":"Spring open house"}'`;

  return (
    <div className="space-y-4">
      <Card>
        <CardContent className="p-4 space-y-3">
          <div>
            <h3 className="font-semibold flex items-center gap-2"><KeyRound className="h-4 w-4" /> API keys</h3>
            <p className="text-xs text-muted-foreground">
              Let another app (Zapier, a website's server, another CRM) send leads to this CRM or read them.
              Treat a key like a password: use it only on a server, never in a web page.
            </p>
          </div>

          <form
            className="space-y-3 rounded-md border p-3"
            onSubmit={(e) => { e.preventDefault(); if (name.trim() && scopes.length) create.mutate({ name: name.trim(), scopes }); }}
          >
            <div className="space-y-1.5">
              <Label htmlFor="api-key-name">Name</Label>
              <Input id="api-key-name" placeholder="e.g. Zapier, Open house sign-in" value={name} onChange={(e) => setName(e.target.value)} maxLength={128} />
            </div>
            <div className="flex flex-wrap gap-4">
              {SCOPES.map((s) => (
                <label key={s.value} className="flex items-center gap-2 text-sm">
                  <Checkbox
                    checked={scopes.includes(s.value)}
                    onCheckedChange={(on) => setScopes((prev) => (on ? [...prev, s.value] : prev.filter((x) => x !== s.value)))}
                  />
                  {s.label}
                </label>
              ))}
            </div>
            <Button type="submit" disabled={!name.trim() || scopes.length === 0 || create.isPending}>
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
                  <div className="flex-1 min-w-[200px]">
                    <p className="text-sm font-medium">
                      {k.name}{" "}
                      {k.revokedAt && <Badge variant="outline" className="ml-1 text-[10px]">Revoked</Badge>}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      <code>{k.keyPrefix}…</code> · {k.scopes.map((s) => SCOPES.find((x) => x.value === s)?.label ?? s).join(", ")}
                    </p>
                    <p className="text-xs text-muted-foreground">Created {fmt(k.createdAt)} · Last used {fmt(k.lastUsedAt)}</p>
                  </div>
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

      <Card>
        <CardContent className="p-4 space-y-2 text-sm">
          <h3 className="font-semibold">How to use a key</h3>
          <p className="text-xs text-muted-foreground">
            Send the key in the <code>Authorization: Bearer</code> header. New leads land in Leads as "New lead", and
            admins get the usual new-lead alert.
          </p>
          <ul className="text-xs text-muted-foreground list-disc pl-5 space-y-0.5">
            <li><code>POST {base}/api/v1/leads</code>: create a lead. Needs <code>email</code> and <code>firstName</code> (or <code>name</code>). Optional: <code>lastName</code>, <code>phone</code>, <code>source</code>, <code>campaign</code>, <code>message</code>, <code>smsConsent</code>, <code>utmSource</code>…<code>utmTerm</code>.</li>
            <li><code>GET {base}/api/v1/leads</code>: newest leads. Optional <code>limit</code> (up to 100), <code>offset</code>, <code>stage</code>, <code>source</code>, <code>search</code>.</li>
            <li><code>GET {base}/api/v1/leads/ID</code>: one lead.</li>
            <li><code>GET {base}/api/v1/ping</code>: check that a key works.</li>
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
