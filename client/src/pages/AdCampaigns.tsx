import { useEffect, useRef, useState, useMemo } from "react";
import { trpc } from "@/lib/trpc";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Megaphone, Plus, Sparkles, Loader2, AlertTriangle, CheckCircle2,
  DollarSign, MousePointerClick, Users, TrendingUp, Settings2, Pencil,
  RefreshCw,
} from "lucide-react";
import { toast } from "sonner";
import { useLocation, useSearch } from "wouter";
import { AudiencePicker } from "@/components/AudiencePicker";
import { DEFAULT_TARGET_AREAS, MIN_HOUSING_RADIUS_MILES, type TargetArea } from "@shared/metaGeo";
import { TargetAreaPicker } from "@/components/TargetAreaPicker";
import { PlatformPicker } from "@/components/PlatformPicker";
import { CampaignActions } from "@/components/CampaignActions";
import { DEFAULT_PLATFORMS, normalizePlatforms } from "@shared/metaPlacements";
import { AdMediaPicker } from "@/components/AdMediaPicker";
import { editedCreative } from "@shared/adCreative";
import { CampaignScriptInput, type LoadedScript } from "@/components/CampaignScriptInput";
import { CTA_OPTIONS } from "@shared/campaignScript";
import { campaignSection, canEditCampaign, type CampaignSection } from "@shared/adCampaignRules";

const STATUS_STYLES: Record<string, string> = {
  draft: "bg-gray-100 text-gray-700 border-gray-200",
  scheduled: "bg-blue-100 text-blue-700 border-blue-200",
  active: "bg-green-100 text-green-700 border-green-200",
  paused: "bg-amber-100 text-amber-700 border-amber-200",
  completed: "bg-slate-100 text-slate-700 border-slate-200",
  archived: "bg-slate-100 text-slate-500 border-slate-200",
};

const OBJECTIVES = [
  { value: "OUTCOME_LEADS", label: "Leads — collect contact details" },
  { value: "OUTCOME_TRAFFIC", label: "Traffic — send visits to the page" },
  { value: "OUTCOME_AWARENESS", label: "Awareness — maximise reach" },
  { value: "OUTCOME_ENGAGEMENT", label: "Engagement — likes, comments, shares" },
  { value: "OUTCOME_SALES", label: "Sales — optimise for conversions" },
];


const money = (n: number | null | undefined) =>
  n == null ? "—" : `$${Number(n).toLocaleString(undefined, { maximumFractionDigits: 2 })}`;

type DraftState = {
  name: string;
  description: string;
  objective: string;
  dailyBudget: string;
  lifetimeBudget: string;
  endDate: string;
  landingPageId: string;
  templateId: string;
  newPageTitle: string;
  sequenceId: string;
  primaryText: string;
  headline: string;
  adDescription: string;
  imageUrl: string;
  squareImageUrl: string;
  storyImageUrl: string;
  videoUrl: string;
  thumbnailUrl: string;
  callToAction: string;
  /** Target areas: towns from UTAH_AREAS with a radius in miles (housing ads need 15+). Meta reaches anyone in any of them. */
  areas: TargetArea[];
  platforms: string[];
  includeAudienceIds: number[];
  excludeAudienceIds: number[];
};

const EMPTY_DRAFT: DraftState = {
  name: "", description: "", objective: "OUTCOME_LEADS",
  dailyBudget: "35", lifetimeBudget: "", endDate: "",
  landingPageId: "", templateId: "", newPageTitle: "",
  sequenceId: "", primaryText: "", headline: "", adDescription: "",
  imageUrl: "", squareImageUrl: "", storyImageUrl: "", videoUrl: "", thumbnailUrl: "", callToAction: "LEARN_MORE",
  areas: DEFAULT_TARGET_AREAS,
  platforms: DEFAULT_PLATFORMS,
  includeAudienceIds: [], excludeAudienceIds: [],
};

const parseZips = (text: string) =>
  text
    .split(",")
    .map((z) => z.trim())
    .filter(Boolean)
    .map((z) => (z.includes(":") ? z : `US:${z}`));

const SECTIONS: { key: CampaignSection; title: string; empty: string }[] = [
  { key: "running", title: "Running Campaigns", empty: "No campaigns are running right now." },
  { key: "draft", title: "Draft Campaigns", empty: "" },
  { key: "finished", title: "Finished Campaigns", empty: "No campaigns have finished yet." },
];

/** Puts a saved campaign's values into the form's fields. */
function toDraftState(c: any): DraftState {
  const creative = c.creative ?? {};
  return {
    ...EMPTY_DRAFT,
    name: c.name ?? "",
    description: c.description ?? "",
    objective: c.objective ?? "OUTCOME_LEADS",
    dailyBudget: c.dailyBudget ? String(Number(c.dailyBudget)) : "",
    lifetimeBudget: c.lifetimeBudget ? String(Number(c.lifetimeBudget)) : "",
    endDate: c.endDate ? new Date(c.endDate).toISOString().slice(0, 10) : "",
    landingPageId: c.landingPageId ? String(c.landingPageId) : "",
    sequenceId: c.sequenceId ? String(c.sequenceId) : "",
    primaryText: creative.primaryText ?? "",
    headline: creative.headline ?? "",
    adDescription: creative.description ?? "",
    imageUrl: creative.imageUrl ?? "",
    squareImageUrl: creative.squareImageUrl ?? "",
    storyImageUrl: creative.storyImageUrl ?? "",
    videoUrl: creative.videoUrl ?? "",
    thumbnailUrl: creative.thumbnailUrl ?? "",
    callToAction: creative.callToAction ?? "LEARN_MORE",
    // Older campaigns stored ZIP codes, which Meta forbids for housing ads; they open on the default area.
    areas: c.targeting?.customLocations?.length
      ? c.targeting.customLocations.map((l: any) => ({ name: l.name ?? "Dropped pin", latitude: l.latitude, longitude: l.longitude, radius: l.radius }))
      : DEFAULT_TARGET_AREAS,
    platforms: normalizePlatforms(c.targeting?.platforms),
    includeAudienceIds: c.targeting?.includeAudienceIds ?? [],
    excludeAudienceIds: c.targeting?.excludeAudienceIds ?? [],
  };
}

/**
 * Keeps targeting the form doesn't show (age range, audiences' extras) and sets
 * the target area. ZIP codes and a whole-country setting are dropped: Meta's
 * housing category forbids ZIPs, and a country would widen the area to all of it.
 */
function editedTargeting(existing: any, draft: Pick<DraftState, "areas" | "platforms" | "includeAudienceIds" | "excludeAudienceIds">) {
  const { zips: _z, countries: _c, customLocations: _l, platforms: _p, includeAudienceIds: _i, excludeAudienceIds: _e, ...kept } = existing ?? {};
  const next: Record<string, unknown> = { ageMin: 18, ageMax: 65, ...kept };
  const areas = draft.areas.map((a) => ({ ...a, radius: Math.max(MIN_HOUSING_RADIUS_MILES, a.radius) }));
  if (areas.length) next.customLocations = areas;
  next.platforms = normalizePlatforms(draft.platforms);
  if (draft.includeAudienceIds.length) next.includeAudienceIds = draft.includeAudienceIds;
  if (draft.excludeAudienceIds.length) next.excludeAudienceIds = draft.excludeAudienceIds;
  return next;
}

/** Banner explaining what still has to be connected before ads can run. */
function ConnectionBanner() {
  const { data: status } = trpc.adCampaigns.connectionStatus.useQuery();
  const [, navigate] = useLocation();
  if (!status) return null;

  const missing: string[] = [];
  if (!status.adAccountConnected) missing.push("Meta ad account");
  if (!status.pageConnected) missing.push("Facebook Page");
  if (!status.pixelConfigured) missing.push("pixel ID");
  if (!status.baseUrlConfigured) missing.push("public site URL (PUBLIC_BASE_URL)");

  if (missing.length === 0 && status.publishEnabled) return null;

  return (
    <Card className="border-amber-200 bg-amber-50">
      <CardContent className="p-4 flex flex-col sm:flex-row sm:items-center gap-3">
        <AlertTriangle className="h-5 w-5 text-amber-600 shrink-0" />
        <div className="flex-1 min-w-0">
          <p className="text-sm font-medium text-amber-900">
            {missing.length > 0
              ? `Campaigns can be built and tracked now — publishing to Meta needs: ${missing.join(", ")}.`
              : "Publishing to Meta is switched off. Campaigns stay local until you enable it."}
          </p>
          <p className="text-xs text-amber-800 mt-0.5">
            Landing pages, attribution and nurture sequences all work without this.
          </p>
        </div>
        <Button size="sm" variant="outline" className="shrink-0" onClick={() => navigate("/settings")}>
          <Settings2 className="h-3.5 w-3.5 mr-1.5" /> Open settings
        </Button>
      </CardContent>
    </Card>
  );
}

/** The plain-language campaign brief → full draft flow. */
function AiDraftPanel({ onApply }: { onApply: (draft: any) => void }) {
  const [prompt, setPrompt] = useState("");
  const [, navigate] = useLocation();
  const aiStatus = trpc.ai.status.useQuery();
  const draftMutation = trpc.adCampaigns.draftWithAI.useMutation({
    onSuccess: (result) => {
      onApply(result);
      toast.success("Draft ready — review everything before publishing");
    },
    onError: (err) => toast.error(err.message),
  });

  return (
    <Card className="border-dashed">
      <CardContent className="p-4 space-y-3">
        <div className="flex items-center gap-2">
          <Sparkles className="h-4 w-4 text-brand-gold" />
          <h3 className="text-sm font-semibold">Draft a campaign with AI</h3>
        </div>
        <p className="text-xs text-muted-foreground">
          Describe the campaign in plain English — "create a Facebook campaign for the Weber County
          down payment grant". You get ad copy, targeting, budget, landing page copy and a follow-up
          sequence to review. Nothing is created on Meta until you publish it yourself.
        </p>
        {aiStatus.data && !aiStatus.data.connected && (
          <div className="flex flex-col sm:flex-row sm:items-center gap-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2">
            <p className="flex-1 text-xs text-amber-900">AI isn't connected yet. Add a Claude or OpenAI API key in Settings → AI.</p>
            <Button size="sm" variant="outline" className="shrink-0" onClick={() => navigate("/settings?tab=ai")}>
              <Settings2 className="h-3.5 w-3.5 mr-1.5" /> Connect AI
            </Button>
          </div>
        )}
        <Textarea
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          placeholder="Create a Facebook campaign for the Weber County down payment grant, targeting Ogden first-time buyers, $40/day"
          rows={3}
          className="text-sm"
        />
        <Button
          size="sm"
          disabled={prompt.trim().length < 5 || draftMutation.isPending}
          onClick={() => draftMutation.mutate({ prompt: prompt.trim() })}
        >
          {draftMutation.isPending
            ? <><Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" /> Drafting…</>
            : <><Sparkles className="h-3.5 w-3.5 mr-1.5" /> Draft campaign</>}
        </Button>
      </CardContent>
    </Card>
  );
}

export default function Campaigns() {
  const [, navigate] = useLocation();
  const [createOpen, setCreateOpen] = useState(false);
  const [draft, setDraft] = useState<DraftState>(EMPTY_DRAFT);
  const [aiNotes, setAiNotes] = useState<string[]>([]);
  const [aiPrompt, setAiPrompt] = useState<string | null>(null);
  const [pageMode, setPageMode] = useState<"existing" | "template">("existing");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [editing, setEditing] = useState<any | null>(null);

  // The campaign page's Edit button links here with ?edit=<id>.
  const search = useSearch();
  const editParam = Number(new URLSearchParams(search).get("edit")) || null;
  const { data: campaignToEdit } = trpc.adCampaigns.getById.useQuery(
    { id: editParam ?? 0 },
    { enabled: editParam !== null }
  );

  const utils = trpc.useUtils();
  const { data: campaigns, isLoading } = trpc.adCampaigns.list.useQuery(
    statusFilter === "all" ? undefined : { status: statusFilter as any }
  );
  // Stats: refresh from Meta when the page opens if they're over 10 minutes old.
  const quietRefresh = useRef(false);
  const refreshStats = trpc.marketing.syncAllMetrics.useMutation({
    onSuccess: (r) => {
      const quiet = quietRefresh.current;
      utils.adCampaigns.list.invalidate();
      if (r.failed.length > 0) {
        toast.error(`Couldn't refresh ${r.failed.map((f) => f.name).join(", ")}: ${r.failed[0].error}`);
      } else if (!quiet) {
        toast.success(r.campaigns > 0 ? `Stats refreshed for ${r.campaigns} campaign(s)` : "No published campaigns to refresh");
      }
    },
    onError: (err) => { if (!quietRefresh.current) toast.error(err.message); },
  });
  const lastSynced = useMemo(() => {
    const times = (campaigns ?? [])
      .filter((c: any) => c.metaCampaignId && c.lastSyncedAt)
      .map((c: any) => new Date(c.lastSyncedAt).getTime());
    return times.length ? new Date(Math.min(...times)) : null;
  }, [campaigns]);
  const hasPublished = (campaigns ?? []).some((c: any) => c.metaCampaignId);
  const [autoRefreshed, setAutoRefreshed] = useState(false);
  useEffect(() => {
    if (autoRefreshed || !campaigns || !hasPublished) return;
    setAutoRefreshed(true);
    if (!lastSynced || Date.now() - lastSynced.getTime() > 10 * 60_000) { quietRefresh.current = true; refreshStats.mutate(); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [campaigns, hasPublished, autoRefreshed]);

  const { data: pages } = trpc.marketing.landingPagePicker.useQuery();
  const { data: templates } = trpc.templates.list.useQuery();
  const { data: sequences } = trpc.automations.list.useQuery();

  const createPageFromTemplate = trpc.templates.createLandingPage.useMutation();
  const createAdCampaign = trpc.adCampaigns.create.useMutation();
  const updateAdCampaign = trpc.adCampaigns.update.useMutation();
  const applyPageCopy = trpc.landingPages.applyCopy.useMutation();

  const [script, setScript] = useState<LoadedScript | null>(null);
  const [updatePage, setUpdatePage] = useState<boolean | null>(null);
  const pageOwnerId = pageMode === "existing"
    ? (pages ?? []).find((p) => String(p.id) === draft.landingPageId)?.campaignId ?? null
    : null;
  const otherCampaign = pageOwnerId && pageOwnerId !== editing?.id
    ? (campaigns ?? []).find((c: any) => c.id === pageOwnerId)?.name ?? "another campaign"
    : null;
  // A page another campaign uses is only changed when asked to.
  const pageWillChange = updatePage ?? !otherCampaign;

  const applyScript = (loaded: LoadedScript) => {
    const { pageId, pageSlug } = loaded;
    const page = (pages ?? []).find((p) => p.id === pageId) ?? (pageId ? undefined : (pages ?? []).find((p) => p.slug === pageSlug));
    const notes = [...loaded.notes];
    if ((pageId || pageSlug) && !page) notes.push(`Landing page ${pageId ?? pageSlug} wasn't found. Choose one on the Landing page tab.`);
    if (page && pageSlug && page.slug !== pageSlug) notes.push(`Destination page ${page.id} is /lp/${page.slug}, but the Destination URL ends in ${pageSlug}. Page ${page.id} is used.`);
    setScript({ ...loaded, notes });
    setUpdatePage(null);
    setDraft((d) => ({ ...d, ...loaded.ad, ...(page && { landingPageId: String(page.id) }) }));
    if (page) setPageMode("existing");
  };

  const saving = createAdCampaign.isPending || updateAdCampaign.isPending || createPageFromTemplate.isPending || applyPageCopy.isPending;

  const openEdit = (campaign: any) => {
    setEditing(campaign);
    setScript(null);
    setUpdatePage(null);
    setDraft(toDraftState(campaign));
    setAiNotes([]);
    setAiPrompt(null);
    setPageMode("existing");
    setCreateOpen(true);
  };

  useEffect(() => {
    if (!campaignToEdit) return;
    if (canEditCampaign(campaignToEdit)) openEdit(campaignToEdit);
    else toast.error("This campaign is already published to Meta, so only its budget can be changed.");
    navigate("/ad-campaigns", { replace: true });
  }, [campaignToEdit]);

  const resetForm = () => {
    setEditing(null);
    setScript(null);
    setUpdatePage(null);
    setDraft(EMPTY_DRAFT);
    setAiNotes([]);
    setAiPrompt(null);
    setPageMode("existing");
  };

  const applyAiDraft = (result: any) => {
    const d = result.draft;
    setEditing(null);
    setAiPrompt(d.name);
    setAiNotes(d.notes ?? []);
    setDraft((prev) => ({
      ...prev,
      name: d.name ?? prev.name,
      description: d.description ?? "",
      objective: d.objective ?? "OUTCOME_LEADS",
      dailyBudget: d.dailyBudget != null ? String(d.dailyBudget) : prev.dailyBudget,
      lifetimeBudget: d.lifetimeBudget != null ? String(d.lifetimeBudget) : "",
      primaryText: d.creative?.primaryText ?? "",
      headline: d.creative?.headline ?? "",
      adDescription: d.creative?.description ?? "",
      callToAction: d.creative?.callToAction ?? "LEARN_MORE",
      templateId: result.matchedTemplateId ? String(result.matchedTemplateId) : prev.templateId,
      newPageTitle: d.landingPage?.title ?? prev.newPageTitle,
    }));
    if (result.matchedTemplateId) setPageMode("template");
    setCreateOpen(true);
  };

  const submit = async () => {
    if (!draft.name.trim()) {
      toast.error("Give the campaign a name");
      return;
    }
    const daily = draft.dailyBudget ? Number(draft.dailyBudget) : null;
    const lifetime = draft.lifetimeBudget ? Number(draft.lifetimeBudget) : null;
    if (!daily && !lifetime) {
      toast.error("Set a daily or lifetime budget");
      return;
    }
    if (lifetime && !draft.endDate) {
      toast.error("A lifetime budget needs an end date");
      return;
    }

    /** After the campaign is saved, so a page problem never loses the campaign. */
    const fillPage = async (id: number | null) => {
      if (!script || !id || !pageWillChange || !Object.keys(script.page).length) return;
      try {
        const { changes } = await applyPageCopy.mutateAsync({ id, copy: script.page });
        if (changes.length) toast.success("Landing page wording updated");
      } catch (err: any) {
        toast.error(`The campaign is saved, but the landing page wasn't changed: ${err?.message ?? "unknown error"}`);
      }
    };

    try {
      // Stamp out the landing page first so the campaign can be wired to it in
      // one step — a campaign without a destination cannot be published.
      let landingPageId: number | null = draft.landingPageId ? Number(draft.landingPageId) : null;
      if (pageMode === "template") {
        if (!draft.templateId) {
          toast.error("Pick a template for the landing page");
          return;
        }
        const title = draft.newPageTitle.trim() || draft.name.trim();
        const created = await createPageFromTemplate.mutateAsync({
          templateId: Number(draft.templateId),
          title,
          campaignTag: draft.name.trim(),
          sourceTag: "facebook",
          isActive: true,
        });
        landingPageId = created.id;
        toast.success(`Landing page created at /lp/${created.slug}`);
      }

      if (editing) {
        const savedCampaignId = editing.id;
        await updateAdCampaign.mutateAsync({
          id: savedCampaignId,
          name: draft.name.trim(),
          description: draft.description.trim() || null,
          objective: draft.objective as any,
          landingPageId,
          sequenceId: draft.sequenceId ? Number(draft.sequenceId) : null,
          dailyBudget: daily,
          lifetimeBudget: lifetime,
          endDate: draft.endDate ? new Date(draft.endDate) : null,
          targeting: editedTargeting(editing.targeting, draft),
          creative: editedCreative(editing.creative, draft),
        });
        toast.success("Campaign saved");
        await fillPage(landingPageId);
        utils.adCampaigns.list.invalidate();
        utils.adCampaigns.getById.invalidate({ id: savedCampaignId });
        utils.marketing.landingPagePicker.invalidate();
        setCreateOpen(false);
        resetForm();
        navigate(`/ad-campaigns/${savedCampaignId}`);
        return;
      }

      const result = await createAdCampaign.mutateAsync({
        name: draft.name.trim(),
        description: draft.description.trim() || undefined,
        objective: draft.objective as any,
        landingPageId,
        sequenceId: draft.sequenceId ? Number(draft.sequenceId) : null,
        dailyBudget: daily,
        lifetimeBudget: lifetime,
        endDate: draft.endDate ? new Date(draft.endDate) : null,
        targeting: editedTargeting(null, draft) as any,
        creative: editedCreative(null, draft),
        aiGenerated: !!aiPrompt,
        aiPrompt: aiPrompt ?? undefined,
      });

      toast.success("Campaign created as a draft");
      await fillPage(landingPageId);
      utils.adCampaigns.list.invalidate();
      utils.marketing.landingPagePicker.invalidate();
      setCreateOpen(false);
      resetForm();
      navigate(`/ad-campaigns/${result.id}`);
    } catch (err: any) {
      toast.error(err?.message ?? "Could not save the campaign");
    }
  };

  const totals = useMemo(() => {
    if (!campaigns) return { spend: 0, clicks: 0, leads: 0, active: 0 };
    return campaigns.reduce(
      (acc, c) => ({
        spend: acc.spend + (c.totals?.spend ?? 0),
        clicks: acc.clicks + (c.totals?.clicks ?? 0),
        leads: acc.leads + (c.totals?.reportedLeads ?? 0),
        active: acc.active + (c.status === "active" && campaignSection(c) === "running" ? 1 : 0),
      }),
      { spend: 0, clicks: 0, leads: 0, active: 0 }
    );
  }, [campaigns]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2">
            <Megaphone className="h-6 w-6 text-brand-green" /> Ad Campaigns
          </h1>
          <p className="text-sm text-muted-foreground mt-0.5">
            Facebook and Instagram campaigns, their landing pages, and the follow-up they trigger.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Select value={statusFilter} onValueChange={setStatusFilter}>
            <SelectTrigger className="w-[150px] h-9"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All statuses</SelectItem>
              <SelectItem value="draft">Draft</SelectItem>
              <SelectItem value="active">Active</SelectItem>
              <SelectItem value="paused">Paused</SelectItem>
              <SelectItem value="completed">Completed</SelectItem>
              <SelectItem value="archived">Archived</SelectItem>
            </SelectContent>
          </Select>
          {hasPublished && (
            <Button variant="outline" disabled={refreshStats.isPending} onClick={() => { quietRefresh.current = false; refreshStats.mutate(); }}
              title={lastSynced ? `Stats updated ${lastSynced.toLocaleString()}` : "Stats not synced yet"}>
              {refreshStats.isPending
                ? <Loader2 className="h-4 w-4 mr-1.5 animate-spin" />
                : <RefreshCw className="h-4 w-4 mr-1.5" />}
              Refresh stats
            </Button>
          )}
          <Button onClick={() => { resetForm(); setCreateOpen(true); }}>
            <Plus className="h-4 w-4 mr-1.5" /> New campaign
          </Button>
        </div>
      </div>

      <ConnectionBanner />

      {(() => {
        const waiting = (campaigns ?? []).filter((c: any) => c.startRequestedAt && c.status !== "completed" && c.status !== "archived");
        if (waiting.length === 0) return null;
        return (
          <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
            <strong>{waiting.length} campaign{waiting.length === 1 ? "" : "s"}</strong> waiting for your approval to start:{" "}
            {waiting.map((c: any, i: number) => (
              <span key={c.id}>
                {i > 0 && ", "}
                <button type="button" className="underline" onClick={() => navigate(`/ad-campaigns/${c.id}`)}>{c.name}</button>
              </span>
            ))}
          </div>
        );
      })()}

      {hasPublished && (
        <p className="text-xs text-muted-foreground -mt-2">
          {refreshStats.isPending
            ? "Refreshing stats from Meta…"
            : lastSynced
              ? `Stats from Meta, updated ${timeAgo(lastSynced)}. Meta can take a few hours to report the latest spend.`
              : "Stats haven't been pulled from Meta yet."}
        </p>
      )}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {[
          { label: "Total spend", value: money(totals.spend), icon: DollarSign },
          { label: "Clicks", value: totals.clicks.toLocaleString(), icon: MousePointerClick },
          { label: "Leads (Meta)", value: totals.leads.toLocaleString(), icon: Users },
          { label: "Active campaigns", value: String(totals.active), icon: TrendingUp },
        ].map((stat) => (
          <Card key={stat.label}>
            <CardContent className="p-4">
              <div className="flex items-center justify-between">
                <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide">{stat.label}</p>
                <stat.icon className="h-4 w-4 text-muted-foreground" />
              </div>
              <p className="text-2xl font-bold mt-1">{stat.value}</p>
            </CardContent>
          </Card>
        ))}
      </div>

      <AiDraftPanel onApply={applyAiDraft} />

      {isLoading ? (
        <div className="flex items-center justify-center py-16">
          <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
        </div>
      ) : !campaigns || campaigns.length === 0 ? (
        <Card>
          <CardContent className="p-12 text-center">
            <Megaphone className="h-10 w-10 mx-auto text-muted-foreground/50" />
            <h3 className="mt-3 font-semibold">No campaigns yet</h3>
            <p className="text-sm text-muted-foreground mt-1 max-w-md mx-auto">
              Start with a landing page from a template, wire it to a nurture sequence, then push the
              campaign to Meta when you're ready to spend.
            </p>
            <Button className="mt-4" onClick={() => { resetForm(); setCreateOpen(true); }}>
              <Plus className="h-4 w-4 mr-1.5" /> Create your first campaign
            </Button>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-8">
          {SECTIONS.map((section) => {
            const items = campaigns.filter((c) => campaignSection(c) === section.key);
            // Empty sections only explain themselves on the full list, and drafts need no placeholder.
            if (items.length === 0 && (statusFilter !== "all" || !section.empty)) return null;
            return (
              <section key={section.key} className="space-y-3">
                <h2 className="text-lg font-semibold tracking-tight">
                  {section.title} <span className="text-muted-foreground font-normal">({items.length})</span>
                </h2>
                {items.length === 0 ? (
                  <p className="text-sm text-muted-foreground">{section.empty}</p>
                ) : items.map((c) => {
                  const ended = section.key === "finished" && c.status !== "completed" && c.status !== "archived";
                  return (
                  <Card
                    key={c.id}
                    className="hover:border-brand-green/40 transition-colors cursor-pointer"
                    onClick={() => navigate(`/ad-campaigns/${c.id}`)}
                  >
                    <CardContent className="p-4">
                      <div className="flex flex-col lg:flex-row lg:items-center gap-4">
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <h3 className="font-semibold truncate">{c.name}</h3>
                            <Badge variant="outline" className={STATUS_STYLES[ended ? "completed" : c.status] ?? ""}>
                              {ended ? "ended" : c.status}
                            </Badge>
                            {(c as any).startRequestedAt && (
                              <Badge variant="outline" className="bg-amber-50 text-amber-800 border-amber-300">
                                Waiting for your approval to start
                              </Badge>
                            )}
                            {c.aiGenerated && (
                              <Badge variant="outline" className="bg-purple-50 text-purple-700 border-purple-200">
                                <Sparkles className="h-3 w-3 mr-1" /> AI draft
                              </Badge>
                            )}
                            {c.syncStatus === "error" && (
                              <Badge variant="outline" className="bg-red-50 text-red-700 border-red-200">
                                <AlertTriangle className="h-3 w-3 mr-1" /> sync error
                              </Badge>
                            )}
                            {c.syncStatus === "synced" && (
                              <Badge variant="outline" className="bg-blue-50 text-blue-700 border-blue-200">
                                <CheckCircle2 className="h-3 w-3 mr-1" /> on Meta
                              </Badge>
                            )}
                          </div>
                          {c.description && (
                            <p className="text-xs text-muted-foreground mt-1 line-clamp-1">{c.description}</p>
                          )}
                          <p className="text-xs text-muted-foreground mt-1">
                            {c.dailyBudget ? `${money(Number(c.dailyBudget))}/day` : null}
                            {c.lifetimeBudget ? `${money(Number(c.lifetimeBudget))} lifetime` : null}
                            {c.utmCampaign ? ` · utm_campaign=${c.utmCampaign}` : null}
                          </p>
                        </div>
                        <div className="grid grid-cols-4 gap-2 sm:gap-4 lg:gap-6 shrink-0">
                          {[
                            { label: "Spend", value: money(c.totals?.spend) },
                            { label: "Impr.", value: (c.totals?.impressions ?? 0).toLocaleString() },
                            { label: "Clicks", value: (c.totals?.clicks ?? 0).toLocaleString() },
                            { label: "Leads", value: (c.totals?.reportedLeads ?? 0).toLocaleString() },
                          ].map((m) => (
                            <div key={m.label} className="text-right">
                              <p className="text-[10px] uppercase tracking-wide text-muted-foreground">{m.label}</p>
                              <p className="text-sm font-semibold">{m.value}</p>
                            </div>
                          ))}
                        </div>
                        <div className="flex items-center gap-2 shrink-0 self-start lg:self-center" onClick={(e) => e.stopPropagation()}>
                          {canEditCampaign(c) && (
                            <Button variant="outline" size="sm" onClick={() => openEdit(c)}>
                              <Pencil className="h-3.5 w-3.5 mr-1.5" /> Edit
                            </Button>
                          )}
                          <CampaignActions campaign={c} />
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                  );
                })}
              </section>
            );
          })}
        </div>
      )}

      {/* ─── Create campaign dialog ─────────────────────────────────────── */}
      <Dialog open={createOpen} onOpenChange={(open) => { setCreateOpen(open); if (!open) resetForm(); }}>
        <DialogContent className="sm:max-w-3xl lg:max-w-5xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editing ? "Edit campaign" : "New campaign"}</DialogTitle>
            <DialogDescription>
              {editing?.metaCampaignId
                ? "An earlier publish stopped partway. Pieces already on Meta may not pick up these changes, so check them in Ads Manager."
                : "Everything is saved as a draft. Nothing reaches Meta until you publish it from the campaign page."}
            </DialogDescription>
          </DialogHeader>

          {aiNotes.length > 0 && (
            <div className="rounded-md border border-amber-200 bg-amber-50 p-3 space-y-1">
              <p className="text-xs font-semibold text-amber-900">Review before publishing</p>
              <ul className="text-xs text-amber-800 list-disc pl-4 space-y-0.5">
                {aiNotes.map((note, i) => <li key={i}>{note}</li>)}
              </ul>
            </div>
          )}

          <CampaignScriptInput
            script={script}
            onLoad={applyScript}
            landingPageId={draft.landingPageId ? Number(draft.landingPageId) : null}
            newPage={pageMode === "template"}
            otherCampaign={otherCampaign}
            updatePage={pageWillChange}
            onUpdatePage={setUpdatePage}
          />

          <Tabs defaultValue="basics">
            <TabsList className="w-full justify-start flex-wrap h-auto">
              <TabsTrigger value="basics">Basics &amp; budget</TabsTrigger>
              <TabsTrigger value="page">Landing page</TabsTrigger>
              <TabsTrigger value="creative">Ad creative</TabsTrigger>
              <TabsTrigger value="followup">Follow-up</TabsTrigger>
            </TabsList>

            <TabsContent value="basics" className="space-y-4 pt-4">
              <div className="space-y-1.5">
                <Label>Campaign name</Label>
                <Input
                  value={draft.name}
                  onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                  placeholder="Weber County Grant — Spring"
                />
              </div>
              <div className="space-y-1.5">
                <Label>Internal notes</Label>
                <Textarea
                  value={draft.description}
                  onChange={(e) => setDraft({ ...draft, description: e.target.value })}
                  rows={2}
                  placeholder="What this campaign is for, who it targets"
                />
              </div>
              <div className="space-y-1.5">
                <Label>Objective</Label>
                <Select value={draft.objective} onValueChange={(v) => setDraft({ ...draft, objective: v })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {OBJECTIVES.map((o) => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div className="grid sm:grid-cols-3 gap-3">
                <div className="space-y-1.5">
                  <Label>Daily budget ($)</Label>
                  <Input
                    type="number" min="1"
                    value={draft.dailyBudget}
                    onChange={(e) => setDraft({ ...draft, dailyBudget: e.target.value })}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>Lifetime budget ($)</Label>
                  <Input
                    type="number" min="1"
                    value={draft.lifetimeBudget}
                    onChange={(e) => setDraft({ ...draft, lifetimeBudget: e.target.value })}
                    placeholder="optional"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>End date</Label>
                  <Input
                    type="date"
                    value={draft.endDate}
                    onChange={(e) => setDraft({ ...draft, endDate: e.target.value })}
                  />
                </div>
              </div>
              <p className="text-xs text-muted-foreground">
                Set one or the other. A lifetime budget requires an end date — Meta rejects it otherwise.
              </p>
              <TargetAreaPicker areas={draft.areas} onChange={(areas) => setDraft({ ...draft, areas })} />
              <PlatformPicker value={draft.platforms} onChange={(platforms) => setDraft({ ...draft, platforms })} />
              <AudiencePicker
                include={draft.includeAudienceIds}
                exclude={draft.excludeAudienceIds}
                onChange={(include, exclude) =>
                  setDraft({ ...draft, includeAudienceIds: include, excludeAudienceIds: exclude })
                }
              />
            </TabsContent>

            <TabsContent value="page" className="space-y-4 pt-4">
              <div className="flex items-center gap-3">
                <Button
                  type="button"
                  size="sm"
                  variant={pageMode === "existing" ? "default" : "outline"}
                  onClick={() => setPageMode("existing")}
                >
                  Use an existing page
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant={pageMode === "template" ? "default" : "outline"}
                  onClick={() => setPageMode("template")}
                >
                  Build from a template
                </Button>
              </div>

              {pageMode === "existing" ? (
                <div className="space-y-1.5">
                  <Label>Landing page</Label>
                  <Select
                    value={draft.landingPageId}
                    onValueChange={(v) => setDraft({ ...draft, landingPageId: v })}
                  >
                    <SelectTrigger><SelectValue placeholder="Choose a page" /></SelectTrigger>
                    <SelectContent>
                      {(pages ?? []).map((p) => (
                        <SelectItem key={p.id} value={String(p.id)}>
                          {p.title} — /lp/{p.slug}{p.isActive ? "" : " (inactive)"}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="space-y-1.5">
                    <Label>Template</Label>
                    <Select value={draft.templateId} onValueChange={(v) => setDraft({ ...draft, templateId: v })}>
                      <SelectTrigger><SelectValue placeholder="Choose a template" /></SelectTrigger>
                      <SelectContent>
                        {(templates ?? []).map((t) => (
                          <SelectItem key={t.id} value={String(t.id)}>{t.name}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    {draft.templateId && (
                      <p className="text-xs text-muted-foreground">
                        {(templates ?? []).find((t) => String(t.id) === draft.templateId)?.description}
                      </p>
                    )}
                  </div>
                  <div className="space-y-1.5">
                    <Label>New page title</Label>
                    <Input
                      value={draft.newPageTitle}
                      onChange={(e) => setDraft({ ...draft, newPageTitle: e.target.value })}
                      placeholder="Weber County Down Payment Grant"
                    />
                    <p className="text-xs text-muted-foreground">
                      The URL is generated from this. The page is created live with the pixel and
                      Conversions API already switched on.
                    </p>
                  </div>
                </div>
              )}
            </TabsContent>

            <TabsContent value="creative" className="space-y-4 pt-4">
              <div className="space-y-1.5">
                <Label>Primary text</Label>
                <Textarea
                  value={draft.primaryText}
                  onChange={(e) => setDraft({ ...draft, primaryText: e.target.value })}
                  rows={4}
                  placeholder="The main body of the ad."
                />
              </div>
              <div className="grid sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label>Headline</Label>
                  <Input
                    value={draft.headline}
                    onChange={(e) => setDraft({ ...draft, headline: e.target.value })}
                    placeholder="Up to $15,000 in grant help"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>Link description</Label>
                  <Input
                    value={draft.adDescription}
                    onChange={(e) => setDraft({ ...draft, adDescription: e.target.value })}
                    placeholder="See if you qualify"
                  />
                </div>
              </div>
              <AdMediaPicker
                campaignId={editing?.id ?? null}
                imageUrl={draft.imageUrl}
                squareImageUrl={draft.squareImageUrl}
                storyImageUrl={draft.storyImageUrl}
                videoUrl={draft.videoUrl}
                thumbnailUrl={draft.thumbnailUrl}
                onChange={(m) => setDraft((d) => ({ ...d, ...m }))}
              />
              <div className="grid sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label>Call to action</Label>
                  <Select value={draft.callToAction} onValueChange={(v) => setDraft({ ...draft, callToAction: v })}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {CTA_OPTIONS.map((c) => (
                        <SelectItem key={c} value={c}>{c.replace(/_/g, " ").toLowerCase()}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>
              <p className="text-xs text-muted-foreground">
                No rates, payments or approval promises in ad copy — mortgage advertising rules apply
                and Meta rejects ads that break them.
              </p>
            </TabsContent>

            <TabsContent value="followup" className="space-y-4 pt-4">
              <div className="space-y-1.5">
                <Label>Nurture sequence</Label>
                <Select value={draft.sequenceId} onValueChange={(v) => setDraft({ ...draft, sequenceId: v })}>
                  <SelectTrigger><SelectValue placeholder="No automated follow-up" /></SelectTrigger>
                  <SelectContent>
                    {(sequences ?? []).map((s) => (
                      <SelectItem key={s.id} value={String(s.id)}>
                        {s.name} ({s.stepCount} step{s.stepCount === 1 ? "" : "s"})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <p className="text-xs text-muted-foreground">
                  Every lead from this campaign's landing page is enrolled automatically — texts,
                  emails and call tasks fire on the schedule the sequence defines.
                </p>
              </div>
              {(!sequences || sequences.length === 0) && (
                <div className="rounded-md border bg-muted/30 p-3">
                  <p className="text-xs text-muted-foreground">
                    No sequences yet. You can create the campaign now and attach one later from
                    Automations.
                  </p>
                </div>
              )}
            </TabsContent>
          </Tabs>

          <DialogFooter>
            <Button variant="outline" onClick={() => { setCreateOpen(false); resetForm(); }}>Cancel</Button>
            <Button
              onClick={submit}
              disabled={saving}
            >
              {saving
                ? <><Loader2 className="h-4 w-4 mr-1.5 animate-spin" /> Saving…</>
                : editing ? "Save changes" : "Create campaign"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function timeAgo(d: Date): string {
  const mins = Math.round((Date.now() - d.getTime()) / 60_000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins} min ago`;
  const hrs = Math.round(mins / 60);
  if (hrs < 24) return `${hrs} hour${hrs === 1 ? "" : "s"} ago`;
  return d.toLocaleString();
}
