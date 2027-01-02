import { useRef, useState } from "react";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Textarea } from "@/components/ui/textarea";
import { FileText, Loader2, Upload } from "lucide-react";
import { decodeTextFile, parseCampaignScript, type CampaignScript, type PageCopy } from "@shared/campaignScript";

const MAX_BYTES = 200_000;

export type LoadedScript = CampaignScript & { source: string };

type Props = {
  script: LoadedScript | null;
  onLoad: (script: LoadedScript) => void;
  /** The chosen landing page, or null when a new one is made on saving. */
  landingPageId: number | null;
  newPage: boolean;
  /** Name of another campaign that already uses the chosen page. */
  otherCampaign: string | null;
  updatePage: boolean;
  onUpdatePage: (on: boolean) => void;
};

/** Fills the campaign form from a campaign text file, and shows what it will change on the landing page. */
export function CampaignScriptInput({ script, onLoad, landingPageId, newPage, otherCampaign, updatePage, onUpdatePage }: Props) {
  const fileInput = useRef<HTMLInputElement>(null);
  const [pasting, setPasting] = useState(false);
  const [pasted, setPasted] = useState("");
  const [errors, setErrors] = useState<string[]>([]);

  const load = (text: string, source: string) => {
    const parsed = parseCampaignScript(text);
    setErrors(parsed.errors);
    if (parsed.errors.length) return;
    setPasting(false);
    setPasted("");
    onLoad({ ...parsed, source });
  };

  const readFile = async (file: File) => {
    if (file.size > MAX_BYTES) {
      setErrors(["That file is too big to be a campaign text file."]);
      return;
    }
    load(decodeTextFile(new Uint8Array(await file.arrayBuffer())), file.name);
  };

  return (
    <section aria-label="Campaign script" className="space-y-3 rounded-lg border p-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="min-w-0 flex-1 basis-60">
          <h3 className="flex items-center gap-1.5 text-sm font-medium"><FileText className="h-4 w-4" /> Campaign script</h3>
          <p className="text-xs text-muted-foreground">
            One text file fills in the ad and the landing page, so the wording matches. Blank lines in it leave things as they are.
          </p>
        </div>
        <Button type="button" variant="outline" size="sm" onClick={() => fileInput.current?.click()}>
          <Upload className="h-4 w-4" /> Upload text file
        </Button>
        <Button type="button" variant="outline" size="sm" aria-expanded={pasting} onClick={() => setPasting(!pasting)}>
          Paste text
        </Button>
        <input ref={fileInput} type="file" accept=".txt,text/plain" className="hidden"
          onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) readFile(f); }} />
      </div>

      {pasting && (
        <div className="space-y-2">
          <Textarea aria-label="Campaign script text" rows={6} className="max-h-60" value={pasted} onChange={(e) => setPasted(e.target.value)}
            placeholder="Paste the whole campaign text file here" />
          <Button type="button" size="sm" disabled={!pasted.trim()} onClick={() => load(pasted, "the pasted text")}>Use this text</Button>
        </div>
      )}

      {errors.length > 0 && (
        <div role="alert" className="space-y-1 rounded-md border border-red-200 bg-red-50 p-3 text-xs text-red-800">
          <p className="font-semibold">Nothing was filled in</p>
          {errors.map((error) => <p key={error}>{error}</p>)}
        </div>
      )}

      {script && errors.length === 0 && (
        <div className="space-y-3 text-xs">
          <p role="status">Filled in from {script.source}. Check each tab, then save.</p>
          {script.notes.length > 0 && (
            <div className="rounded-md border border-amber-200 bg-amber-50 p-3 text-amber-900">
              <p className="font-semibold">Check these</p>
              <ul className="list-disc space-y-0.5 pl-4">{script.notes.map((note) => <li key={note}>{note}</li>)}</ul>
            </div>
          )}
          {Object.keys(script.page).length > 0 && (
            <PageChanges copy={script.page} landingPageId={landingPageId} newPage={newPage} otherCampaign={otherCampaign}
              updatePage={updatePage} onUpdatePage={onUpdatePage} />
          )}
        </div>
      )}
    </section>
  );
}

function PageChanges({ copy, landingPageId, newPage, otherCampaign, updatePage, onUpdatePage }:
  { copy: PageCopy } & Omit<Props, "script" | "onLoad">) {
  const preview = trpc.landingPages.previewCopy.useQuery(
    { id: landingPageId ?? 0, copy },
    { enabled: !newPage && landingPageId !== null, retry: false },
  );

  if (newPage) return <p>The new landing page gets the file's wording when you save.</p>;
  if (landingPageId === null) return <p>Choose the landing page on its tab to see what the file changes there.</p>;
  if (preview.isLoading) return <p className="flex items-center gap-1.5"><Loader2 className="h-3.5 w-3.5 animate-spin" /> Comparing with the landing page…</p>;
  if (preview.error) return <p role="alert" className="text-red-800">{preview.error.message}</p>;
  if (!preview.data) return null;

  const { changes, missing } = preview.data;
  return (
    <div className="space-y-2 rounded-md border p-3">
      {changes.length === 0 ? <p>The landing page already matches the file.</p> : (
        <>
          <label className="flex items-start gap-2 text-sm">
            <Checkbox className="mt-0.5" checked={updatePage} onCheckedChange={(on) => onUpdatePage(on === true)} />
            <span>Change the landing page too ({changes.length} {changes.length === 1 ? "line" : "lines"}). Visitors see it as soon as you save.</span>
          </label>
          {otherCampaign && <p className="text-amber-800">This page is already used by the campaign "{otherCampaign}", so its visitors would see the new wording.</p>}
          <ul className="max-h-60 space-y-2 overflow-y-auto">
            {changes.map((c, i) => (
              <li key={i} className="break-words">
                <span className="font-medium">{c.label}</span>
                <span className="block text-muted-foreground">Now: {c.from || "(blank)"}</span>
                <span className="block">New: {c.to}</span>
              </li>
            ))}
          </ul>
        </>
      )}
      {missing.length > 0 && <p className="text-muted-foreground">No place for these on this page: {missing.join(", ")}.</p>}
    </div>
  );
}
