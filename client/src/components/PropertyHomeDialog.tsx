import { useState } from "react";
import { Upload } from "lucide-react";
import { toast } from "sonner";
import type { inferRouterInputs } from "@trpc/server";
import type { AppRouter } from "../../../server/routers";
import type { PageHome } from "@/components/PropertyPageTab";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { brokerKey, HOME_STATUSES, HOME_STATUS_LABELS, type HomeKind, type HomeStatus } from "@shared/propertyPage";

type HomeInput = inferRouterInputs<AppRouter>["propertyPages"]["addHome"]["home"];

/** Validation errors arrive as a JSON list; show the first one in words. */
export function showError(e: { message: string }) {
  let text = e.message;
  try { text = JSON.parse(e.message)[0].message; } catch { /* already plain text */ }
  toast.error(text);
}

const NUMBER_FIELDS = { price: "price", beds: "beds", baths: "baths", sqft: "square feet", acres: "acres" } as const;
type NumberField = keyof typeof NUMBER_FIELDS;
const FIELDS = Object.keys(NUMBER_FIELDS) as NumberField[];

/** Add a home to a client's page, or edit one. */
export default function PropertyHomeDialog({ pageId, home, onClose, onSaved }: {
  pageId: number; home: PageHome | null; onClose: () => void; onSaved: () => void;
}) {
  const [form, setForm] = useState({
    kind: (home?.kind ?? "home") as HomeKind,
    status: (home?.status ?? "active") as HomeStatus,
    mlsNumber: home?.mlsNumber ?? "",
    address: home?.address ?? "",
    details: home?.details ?? "",
    listingBroker: home?.listingBroker ?? "",
    listingUrl: home?.listingUrl ?? "",
    photoUrl: home?.photoUrl ?? null,
    useStreetView: home?.useStreetView ?? true,
  });
  const [numbers, setNumbers] = useState(
    () => Object.fromEntries(FIELDS.map((f) => [f, home?.[f]?.toString() ?? ""])) as Record<NumberField, string>
  );
  const [uploading, setUploading] = useState<"photo" | "logo" | null>(null);
  const brokers = trpc.propertyPages.brokerages.useQuery();
  // undefined until changed here; the saved logo for the typed brokerage shows meanwhile.
  const [newLogo, setNewLogo] = useState<string | null | undefined>(undefined);
  const savedLogo = brokers.data?.find((b) => b.nameKey === brokerKey(form.listingBroker))?.logoUrl ?? null;
  const logo = newLogo === undefined ? savedLogo : newLogo;
  const set = (patch: Partial<typeof form>) => setForm((f) => ({ ...f, ...patch }));

  const utils = trpc.useUtils();
  const done = { onSuccess: () => { utils.propertyPages.brokerages.invalidate(); onSaved(); onClose(); }, onError: showError };
  const add = trpc.propertyPages.addHome.useMutation(done);
  const update = trpc.propertyPages.updateHome.useMutation(done);
  const saving = add.isPending || update.isPending;

  const upload = async (file: File, what: "photo" | "logo") => {
    setUploading(what);
    try {
      const data = new FormData();
      data.append("file", file);
      const res = await fetch("/api/upload", { method: "POST", body: data, credentials: "include" });
      const out = await res.json().catch(() => ({}));
      if (!res.ok || !out.url) throw new Error(out.error || `The ${what} didn't upload`);
      if (what === "logo") setNewLogo(out.url);
      else set({ photoUrl: out.url });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : `The ${what} didn't upload`);
    } finally {
      setUploading(null);
    }
  };

  const submit = () => {
    const values = {} as Record<NumberField, number | null>;
    for (const f of FIELDS) {
      const raw = numbers[f].replace(/[$,\s]/g, "");
      const value = raw === "" ? null : Number(raw);
      if (value !== null && !(value >= 0)) {
        toast.error(`Use numbers only for ${NUMBER_FIELDS[f]}`);
        return;
      }
      values[f] = value;
    }
    const input: HomeInput = { ...form, ...values, mlsNumber: form.mlsNumber.replace(/[#\s]/g, "") };
    // Land has no rooms; drop anything typed before the type was switched.
    if (form.kind === "land") Object.assign(input, { beds: null, baths: null, sqft: null });
    if (home) update.mutate({ homeId: home.id, home: input, brokerLogoUrl: newLogo });
    else add.mutate({ pageId, home: input, brokerLogoUrl: newLogo });
  };

  const numberInput = (field: NumberField, label: string) => (
    <div className="space-y-1.5">
      <Label htmlFor={`home-${field}`}>{label}</Label>
      <Input id={`home-${field}`} inputMode="decimal" value={numbers[field]} onChange={(e) => setNumbers((n) => ({ ...n, [field]: e.target.value }))} />
    </div>
  );

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto">
        <DialogHeader><DialogTitle>{home ? "Edit home" : "Add home"}</DialogTitle></DialogHeader>
        <form id="home-form" className="grid gap-4" onSubmit={(e) => { e.preventDefault(); submit(); }}>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="home-kind">Type</Label>
              <Select value={form.kind} onValueChange={(kind: HomeKind) => set({ kind })}>
                <SelectTrigger id="home-kind" className="w-full"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="home">Home</SelectItem>
                  <SelectItem value="land">Land</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="home-status">Status</Label>
              <Select value={form.status} onValueChange={(status: HomeStatus) => set({ status })}>
                <SelectTrigger id="home-status" className="w-full"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {HOME_STATUSES.map((s) => <SelectItem key={s} value={s}>{HOME_STATUS_LABELS[s]}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="home-address">Address *</Label>
            <Input id="home-address" maxLength={255} placeholder="Street, city, UT, ZIP" value={form.address} onChange={(e) => set({ address: e.target.value })} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="home-mls">MLS number</Label>
              <Input id="home-mls" maxLength={20} value={form.mlsNumber} onChange={(e) => set({ mlsNumber: e.target.value })} />
            </div>
            {numberInput("price", "Price")}
          </div>
          <p className="-mt-2 text-xs text-muted-foreground">
            The MLS number makes the link to your Equity site. Pick Home or Land to match the listing, or the link won't find it.
          </p>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {form.kind === "home" && <>{numberInput("beds", "Beds")}{numberInput("baths", "Baths")}{numberInput("sqft", "Sq ft")}</>}
            {numberInput("acres", "Acres")}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="home-details">Details</Label>
            <Textarea id="home-details" rows={3} maxLength={5000} value={form.details} onChange={(e) => set({ details: e.target.value })} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="home-broker">Listing brokerage</Label>
            <Input id="home-broker" list="home-brokers" maxLength={128} placeholder='Shown as "Listing courtesy of …"' value={form.listingBroker}
              onChange={(e) => { set({ listingBroker: e.target.value }); setNewLogo(undefined); }} />
            <datalist id="home-brokers">{brokers.data?.map((b) => <option key={b.nameKey} value={b.name} />)}</datalist>
            {form.listingBroker.trim() && (
              <div className="flex flex-wrap items-center gap-2 pt-1">
                {logo && <img src={logo} alt="Brokerage logo" className="h-12 max-w-40 rounded border bg-white object-contain p-1" />}
                <Button asChild size="sm" variant="outline">
                  <label className="cursor-pointer">
                    <Upload /> {uploading === "logo" ? "Uploading…" : logo ? "Change logo" : "Upload logo"}
                    <input id="home-logo" type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" disabled={!!uploading}
                      onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) upload(f, "logo"); }} />
                  </label>
                </Button>
                {logo && <Button type="button" size="sm" variant="ghost" onClick={() => setNewLogo(null)}>Remove logo</Button>}
                <p className="basis-full text-xs text-muted-foreground">Saved for every home listed by this brokerage.</p>
              </div>
            )}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="home-url">Different listing link</Label>
            <Input id="home-url" maxLength={1024} placeholder="Only if you don't want the Equity link" value={form.listingUrl} onChange={(e) => set({ listingUrl: e.target.value })} />
          </div>
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-3">
              <Label htmlFor="home-street">Use Google Street View</Label>
              <Switch id="home-street" checked={form.useStreetView} onCheckedChange={(useStreetView) => set({ useStreetView })} />
            </div>
            <p className="text-xs text-muted-foreground">
              Turn off if it shows the wrong place. A photo you upload is used instead. Only upload photos you have permission to use.
            </p>
            {form.photoUrl && <img src={form.photoUrl} alt="Uploaded" className="aspect-[640/400] w-40 rounded object-cover" />}
            <div className="flex gap-2">
              <Button asChild size="sm" variant="outline">
                <label className="cursor-pointer">
                  <Upload /> {uploading === "photo" ? "Uploading…" : form.photoUrl ? "Change photo" : "Upload photo"}
                  <input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" disabled={!!uploading}
                    onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) upload(f, "photo"); }} />
                </label>
              </Button>
              {form.photoUrl && <Button type="button" size="sm" variant="ghost" onClick={() => set({ photoUrl: null })}>Remove photo</Button>}
            </div>
          </div>
        </form>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button type="submit" form="home-form" disabled={saving || !!uploading || !form.address.trim()}>
            {saving ? "Saving…" : home ? "Save home" : "Add home"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
