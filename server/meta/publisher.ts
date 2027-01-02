/**
 * Publishes a CRM campaign to Meta and pulls its performance back.
 *
 * The destination URL is built here rather than in the UI, because getting it
 * right is what makes six-month-later attribution work: every ad points at the
 * campaign's landing page with UTM tags *and* Meta's dynamic macros
 * ({{campaign.id}}, {{adset.id}}, {{ad.id}}), so the landing page can record the
 * exact ad that produced each lead without any manual URL bookkeeping.
 */

import { listWebsites } from "../websites";
import {
  createMetaAd,
  createMetaAdCreative,
  createMetaAdSet,
  createMetaCampaign,
  setMetaCampaignSpecialAdCategories,
  getAdVideoStatus,
  uploadAdVideo,
  fetchCampaignInsights,
  extractLeadCount,
  updateAdSetBudget,
  updateObjectStatus,
  deleteMetaObject,
  type MetaCredentials,
  type MetaCreative,
  type MetaTargeting,
} from "./marketingApi";
import { MetaApiError } from "./graph";
import {
  getAdCampaignById,
  getMetaSettings,
  updateAdCampaign,
  upsertAdCampaignMetric,
} from "../marketingDb";
import { getLandingPageById } from "../db";
import { resolveMetaAudienceIds } from "../audienceSync";
import type { AdCampaign } from "../../drizzle/schema";
import type { AdCreative } from "@shared/adCreative";

export class CampaignPublishError extends Error {
  readonly stage: string;
  constructor(stage: string, message: string) {
    super(message);
    this.name = "CampaignPublishError";
    this.stage = stage;
  }
}

/** Public base URL of this CRM, used to build ad destination links. */
export function getPublicBaseUrl(): string {
  const raw =
    process.env.PUBLIC_BASE_URL ||
    process.env.APP_BASE_URL ||
    process.env.VITE_APP_URL ||
    "";
  return raw.replace(/\/+$/, "");
}

/**
 * Pages hosted on another website (Settings → Websites) are served there, so ads
 * must link there too. Unknown or CRM-hosted pages use the CRM's own address.
 */
export function landingPageSiteUrl(
  hostSite: string | null | undefined,
  crmBaseUrl: string,
  sites: { siteKey: string; baseUrl: string }[] = [],
): string {
  if (!hostSite || hostSite === "altamortgagecrm") return crmBaseUrl;
  const site = sites.find((w) => w.siteKey === hostSite);
  if (site) return site.baseUrl;
  return hostSite === "freehomesearchutah" ? "https://freehomesearchutah.com" : crmBaseUrl;
}

/** Uploaded files are stored as /uploads/…; Meta needs the full public address to download them. */
export function absoluteMediaUrl(url: string | undefined, baseUrl: string): string | undefined {
  if (!url) return undefined;
  return url.startsWith("/") ? `${baseUrl}${url}` : url;
}

/** Run one publishing step; a failure names the step, e.g. "Ad set: …". */
async function step<T>(label: string, fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    throw new Error(`${label}: ${message}`);
  }
}

const VIDEO_WAIT_MS = 45_000;
const VIDEO_POLL_MS = 5_000;

/**
 * Upload the campaign's video to Meta once and wait briefly for processing.
 * Meta often needs a minute or two for a Reel; publishing again picks up
 * where this left off, because the video id is saved on the campaign.
 */
async function ensureVideoReady(
  campaign: AdCampaign,
  creds: Awaited<ReturnType<typeof resolveCredentials>>,
  baseUrl: string,
): Promise<string> {
  const creative = (campaign.creative ?? {}) as Partial<MetaCreative>;
  let videoId = creative.videoId;
  if (!videoId) {
    videoId = await uploadAdVideo(creds, absoluteMediaUrl(creative.videoUrl, baseUrl)!, `${campaign.name} — Video`);
    await updateAdCampaign(campaign.id, { creative: { ...creative, videoId } as any });
  }
  const deadline = Date.now() + VIDEO_WAIT_MS;
  for (;;) {
    const { status, message } = await getAdVideoStatus(creds, videoId);
    if (status === "ready") return videoId;
    if (status === "error") {
      // Clear the id so the next publish uploads the video again.
      await updateAdCampaign(campaign.id, { creative: { ...creative, videoId: undefined } as any });
      throw new Error(`Meta couldn't process the video${message ? `: ${message}` : ""}. Check it's an MP4 or MOV under 4 GB, then publish again.`);
    }
    if (Date.now() >= deadline) {
      throw new Error("Meta is still processing the video. Publish again in a minute or two; the campaign and ad set are already set up and won't be duplicated.");
    }
    await new Promise((resolve) => setTimeout(resolve, VIDEO_POLL_MS));
  }
}

/**
 * Builds the ad's destination URL for a campaign's landing page.
 * Meta substitutes the `{{...}}` macros at delivery time; anything it cannot
 * substitute arrives literally and is discarded by the attribution normalizer.
 */
export function buildDestinationUrl(opts: {
  baseUrl: string;
  slug: string;
  utmSource?: string | null;
  utmMedium?: string | null;
  utmCampaign?: string | null;
  utmContent?: string | null;
}): string {
  const base = `${opts.baseUrl.replace(/\/+$/, "")}/lp/${opts.slug}`;
  const params = new URLSearchParams();
  params.set("utm_source", opts.utmSource || "facebook");
  params.set("utm_medium", opts.utmMedium || "paid_social");
  if (opts.utmCampaign) params.set("utm_campaign", opts.utmCampaign);
  if (opts.utmContent) params.set("utm_content", opts.utmContent);

  // URLSearchParams percent-encodes the braces, which stops Meta substituting the
  // macros — so they are appended raw, after the encoded portion.
  const macros = [
    "meta_campaign_id={{campaign.id}}",
    "meta_campaign_name={{campaign.name}}",
    "meta_adset_id={{adset.id}}",
    "meta_adset_name={{adset.name}}",
    "meta_ad_id={{ad.id}}",
    "meta_ad_name={{ad.name}}",
    "meta_placement={{placement}}",
  ].join("&");

  return `${base}?${params.toString()}&${macros}`;
}

/** The link a campaign's ad uses, on the website that hosts its landing page. */
export async function campaignDestinationUrl(
  campaign: Pick<AdCampaign, "name" | "utmSource" | "utmMedium" | "utmCampaign" | "utmContent">,
  page: { slug: string; hostSite?: string | null },
  crmBaseUrl: string,
): Promise<string> {
  return buildDestinationUrl({
    baseUrl: landingPageSiteUrl(page.hostSite, crmBaseUrl, await listWebsites()),
    slug: page.slug,
    utmSource: campaign.utmSource,
    utmMedium: campaign.utmMedium,
    utmCampaign: campaign.utmCampaign ?? campaign.name,
    utmContent: campaign.utmContent,
  });
}

/** The landing page link for a post outside Meta's ads: its own source tag, and none of Meta's macros. */
export async function campaignShareUrl(
  campaign: Pick<AdCampaign, "name" | "utmCampaign">,
  page: { slug: string; hostSite?: string | null },
  crmBaseUrl: string,
): Promise<string> {
  const baseUrl = landingPageSiteUrl(page.hostSite, crmBaseUrl, await listWebsites());
  const params = new URLSearchParams({
    utm_source: "content360", utm_medium: "social", utm_campaign: campaign.utmCampaign ?? campaign.name,
  });
  return `${baseUrl.replace(/\/+$/, "")}/lp/${page.slug}?${params}`;
}

async function resolveCredentials(): Promise<MetaCredentials> {
  const settings = await getMetaSettings();
  if (!settings?.adAccountId || !settings.accessToken) {
    throw new CampaignPublishError("credentials", "Connect a Meta ad account in Settings → Meta Ads first");
  }
  return {
    adAccountId: settings.adAccountId,
    accessToken: settings.accessToken,
    apiVersion: settings.apiVersion ?? undefined,
    pageId: settings.pageId,
    instagramActorId: settings.instagramActorId,
  };
}

export type PublishResult = {
  metaCampaignId: string;
  metaAdSetId: string;
  metaCreativeId: string;
  metaAdId: string;
  destinationUrl: string;
};

/**
 * Creates (or completes) the Campaign → Ad Set → Creative → Ad chain on Meta.
 *
 * Each id is written back to the CRM as soon as Meta returns it. If a later step
 * fails, re-running skips what already exists instead of creating duplicates —
 * the ad account stays clean and the operator can just fix the error and retry.
 */
export async function publishCampaign(campaignId: number): Promise<PublishResult> {
  const campaign = await getAdCampaignById(campaignId);
  if (!campaign) throw new CampaignPublishError("load", "Campaign not found");

  const settings = await getMetaSettings();
  if (!settings?.publishEnabled) {
    throw new CampaignPublishError(
      "disabled",
      "Publishing to Meta is turned off. Enable it in Settings → Meta Ads once you are ready to create live ad objects."
    );
  }

  const creds = await resolveCredentials();

  if (!campaign.landingPageId) {
    throw new CampaignPublishError("landing_page", "Attach a landing page before publishing");
  }
  const page = await getLandingPageById(campaign.landingPageId);
  if (!page) throw new CampaignPublishError("landing_page", "The attached landing page no longer exists");

  const baseUrl = getPublicBaseUrl();
  if (!baseUrl) {
    throw new CampaignPublishError(
      "config",
      "Set PUBLIC_BASE_URL (e.g. https://crm.altamortgagegroup.net) so ads can link to your landing pages"
    );
  }

  const destinationUrl = await campaignDestinationUrl(campaign, page, baseUrl);

  const creativeInput = (campaign.creative ?? {}) as AdCreative;
  // Meta allows one format per ad. With pictures and a Reel, the pictures are
  // the campaign's ad (metaAdId) and the Reel is a second ad in the same ad set.
  const hasPicture = !!(creativeInput.imageUrl || creativeInput.imageHash || creativeInput.squareImageUrl || creativeInput.storyImageUrl);
  const separateReel = hasPicture && !!creativeInput.videoUrl && !campaign.metaAdId;
  if (!creativeInput.primaryText) {
    throw new CampaignPublishError("creative", "Add ad copy (primary text) before publishing");
  }

  const zipTargets = ((campaign.targeting ?? {}) as MetaTargeting).zips ?? [];
  if (zipTargets.length > 0) {
    throw new CampaignPublishError(
      "targeting",
      "Housing ads can't target ZIP codes. Edit the campaign and choose a target area (a town and a radius of 15 miles or more), then publish again.",
    );
  }

  // CRM audience ids → Meta audience ids, checked before anything is created in Meta.
  const storedTargeting = (campaign.targeting ?? {}) as MetaTargeting & {
    includeAudienceIds?: number[];
    excludeAudienceIds?: number[];
  };
  const { includeAudienceIds, excludeAudienceIds, ...metaTargeting } = storedTargeting;
  let targeting: MetaTargeting | null = campaign.targeting ? metaTargeting : null;
  try {
    const include = await resolveMetaAudienceIds(includeAudienceIds ?? []);
    const exclude = await resolveMetaAudienceIds(excludeAudienceIds ?? []);
    if (include.length || exclude.length) {
      targeting = { ...metaTargeting, customAudiences: include, excludedCustomAudiences: exclude };
    }
  } catch (err) {
    throw new CampaignPublishError("audiences", err instanceof Error ? err.message : String(err));
  }

  await updateAdCampaign(campaignId, { syncStatus: "syncing", syncError: null });

  try {
    // ── Campaign ───────────────────────────────────────────────────────────
    let metaCampaignId = campaign.metaCampaignId ?? undefined;
    if (!metaCampaignId) {
      const created = await step("Campaign", () => createMetaCampaign(creds, {
        name: campaign.name,
        objective: campaign.objective,
        status: "PAUSED",
      }));
      metaCampaignId = created.id;
      await updateAdCampaign(campaignId, { metaCampaignId, metaAdAccountId: creds.adAccountId });
    } else {
      // Campaign already on Meta (e.g. a publish that stopped partway):
      // make sure it carries both special ad categories before ads go under it.
      await step("Campaign", () => setMetaCampaignSpecialAdCategories(creds, metaCampaignId!));
    }

    // ── Ad set ─────────────────────────────────────────────────────────────
    let metaAdSetId = campaign.metaAdSetId ?? undefined;
    if (!metaAdSetId) {
      const created = await step("Ad set", () => createMetaAdSet(creds, {
        name: `${campaign.name} — Ad Set`,
        campaignId: metaCampaignId!,
        dailyBudget: campaign.dailyBudget ? Number(campaign.dailyBudget) : null,
        lifetimeBudget: campaign.lifetimeBudget ? Number(campaign.lifetimeBudget) : null,
        startTime: campaign.startDate,
        endTime: campaign.endDate,
        targeting,
        bidStrategy: campaign.bidStrategy ?? undefined,
        pixelId: (page as any).metaPixelId || settings.pixelId,
        conversionEvent: (page as any).conversionEventName || "Lead",
        status: "PAUSED",
      }));
      metaAdSetId = created.id;
      await updateAdCampaign(campaignId, { metaAdSetId });
    }

    // ── Creative ───────────────────────────────────────────────────────────
    const copy = {
      primaryText: creativeInput.primaryText!,
      headline: creativeInput.headline,
      description: creativeInput.description,
      callToAction: creativeInput.callToAction,
      destinationUrl,
    };
    const reelMedia = async () => ({
      videoId: await step("Video upload", () => ensureVideoReady(campaign, creds, baseUrl)),
      thumbnailUrl: absoluteMediaUrl(creativeInput.thumbnailUrl, baseUrl),
    });

    // The Reel's ad comes first: metaAdId, set last, is what marks the campaign as published.
    let reel: AdCreative = creativeInput;
    if (separateReel && !reel.reelCreativeId) {
      const media = await reelMedia();
      const created = await step("Reel ad creative", () => createMetaAdCreative(creds, {
        name: `${campaign.name} — Reel Creative`,
        creative: { ...copy, ...media },
      }));
      reel = { ...reel, videoId: media.videoId, reelCreativeId: created.id };
      await updateAdCampaign(campaignId, { creative: reel as any });
    }

    let metaCreativeId = campaign.metaCreativeId ?? undefined;
    if (!metaCreativeId) {
      const media = hasPicture || !creativeInput.videoUrl
        ? {
            imageUrl: absoluteMediaUrl(creativeInput.imageUrl, baseUrl),
            imageHash: creativeInput.imageHash,
            squareImageUrl: absoluteMediaUrl(creativeInput.squareImageUrl, baseUrl),
            storyImageUrl: absoluteMediaUrl(creativeInput.storyImageUrl, baseUrl),
          }
        : await reelMedia();
      const created = await step("Ad creative", () => createMetaAdCreative(creds, {
        name: `${campaign.name} — Creative`,
        creative: { ...copy, ...media },
        platforms: metaTargeting.platforms,
      }));
      metaCreativeId = created.id;
      await updateAdCampaign(campaignId, { metaCreativeId });
    }

    // ── Ad ─────────────────────────────────────────────────────────────────
    if (separateReel && !reel.reelAdId) {
      const created = await step("Reel ad", () => createMetaAd(creds, {
        name: `${campaign.name} — Reel Ad`,
        adSetId: metaAdSetId!,
        creativeId: reel.reelCreativeId!,
        status: "PAUSED",
      }));
      reel = { ...reel, reelAdId: created.id };
      await updateAdCampaign(campaignId, { creative: reel as any });
    }

    let metaAdId = campaign.metaAdId ?? undefined;
    if (!metaAdId) {
      const created = await step("Ad", () => createMetaAd(creds, {
        name: `${campaign.name} — Ad`,
        adSetId: metaAdSetId!,
        creativeId: metaCreativeId!,
        status: "PAUSED",
      }));
      metaAdId = created.id;
      await updateAdCampaign(campaignId, { metaAdId });
    }

    await updateAdCampaign(campaignId, {
      syncStatus: "synced",
      syncError: null,
      lastSyncedAt: new Date(),
      // The new ad set and ad are created paused, so the campaign is paused until
      // the operator starts delivery, which switches all three on together.
      status: campaign.status === "completed" || campaign.status === "archived" ? campaign.status : "paused",
    });

    return { metaCampaignId, metaAdSetId, metaCreativeId, metaAdId, destinationUrl };
  } catch (err) {
    const message =
      err instanceof MetaApiError ? err.message
      : err instanceof Error ? err.message
      : String(err);
    await updateAdCampaign(campaignId, { syncStatus: "error", syncError: message });
    throw new CampaignPublishError("publish", message);
  }
}

/** The campaign's ads on Meta: its main ad, and the Reel's when that is separate. */
function adIds(campaign: AdCampaign): string[] {
  return [campaign.metaAdId, (campaign.creative as AdCreative | null)?.reelAdId].filter((id): id is string => !!id);
}

/** Starts or pauses delivery of an already-published campaign. */
export async function setCampaignDelivery(
  campaignId: number,
  active: boolean
): Promise<{ status: AdCampaign["status"] }> {
  const campaign = await getAdCampaignById(campaignId);
  if (!campaign) throw new CampaignPublishError("load", "Campaign not found");

  // A publish that stopped partway has no ad to deliver; switching the empty
  // campaign on makes Meta report it as not delivering.
  if (active && campaign.metaCampaignId && !campaign.metaAdId) {
    throw new CampaignPublishError(
      "incomplete",
      "Publishing to Meta didn't finish, so there's no ad to run yet. Click Finish publishing first, then Start delivery.",
    );
  }

  // Local-only campaigns just flip their CRM status.
  if (!campaign.metaCampaignId) {
    const status = active ? "active" : "paused";
    await updateAdCampaign(campaignId, { status });
    return { status };
  }

  const creds = await resolveCredentials();
  const metaStatus = active ? "ACTIVE" : "PAUSED";

  try {
    // Ad set and ad must both be live for delivery; pausing the campaign alone is
    // enough to stop it, but we mirror the state down the chain so the ad account
    // reads the way the CRM does.
    await updateObjectStatus(creds, campaign.metaCampaignId, metaStatus);
    if (campaign.metaAdSetId) await updateObjectStatus(creds, campaign.metaAdSetId, metaStatus);
    for (const id of adIds(campaign)) await updateObjectStatus(creds, id, metaStatus);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    await updateAdCampaign(campaignId, { syncStatus: "error", syncError: message });
    throw new CampaignPublishError("status", message);
  }

  const status = active ? "active" : "paused";
  await updateAdCampaign(campaignId, { status, syncStatus: "synced", syncError: null, lastSyncedAt: new Date() });
  return { status };
}

/**
 * Stop a campaign for good: pause everything on Meta and move it to Finished.
 * It can still be started again later, or deleted.
 */
export async function stopCampaign(campaignId: number): Promise<{ status: AdCampaign["status"] }> {
  const campaign = await getAdCampaignById(campaignId);
  if (!campaign) throw new CampaignPublishError("load", "Campaign not found");
  if (campaign.metaCampaignId) {
    const creds = await resolveCredentials();
    try {
      for (const id of [...adIds(campaign), campaign.metaAdSetId, campaign.metaCampaignId]) {
        if (id) await updateObjectStatus(creds, id, "PAUSED");
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      await updateAdCampaign(campaignId, { syncStatus: "error", syncError: message });
      throw new CampaignPublishError("status", message);
    }
  }
  await updateAdCampaign(campaignId, { status: "completed", syncStatus: campaign.metaCampaignId ? "synced" : campaign.syncStatus, lastSyncedAt: new Date() });
  return { status: "completed" };
}

/**
 * Delete the campaign on Meta (its ad set and ad go with it). Already gone on
 * Meta counts as done. The caller then removes it from the CRM.
 */
export async function deleteCampaignOnMeta(campaignId: number): Promise<void> {
  const campaign = await getAdCampaignById(campaignId);
  if (!campaign?.metaCampaignId) return;
  const creds = await resolveCredentials();
  try {
    await deleteMetaObject(creds, campaign.metaCampaignId);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    if (/does not exist|cannot be loaded|Unsupported delete|already been deleted/i.test(message)) return;
    throw new CampaignPublishError("delete", `Meta didn't delete the campaign: ${message}`);
  }
}

/** Pushes a budget change to the live ad set. */
export async function syncCampaignBudget(campaignId: number): Promise<void> {
  const campaign = await getAdCampaignById(campaignId);
  if (!campaign?.metaAdSetId) return;
  const creds = await resolveCredentials();
  await updateAdSetBudget(creds, campaign.metaAdSetId, {
    dailyBudget: campaign.dailyBudget ? Number(campaign.dailyBudget) : null,
    lifetimeBudget: campaign.lifetimeBudget ? Number(campaign.lifetimeBudget) : null,
  });
  await updateAdCampaign(campaignId, { lastSyncedAt: new Date() });
}

/** Pulls daily insights for one campaign and stores them. Returns rows written. */
export async function syncCampaignMetrics(
  campaignId: number,
  opts?: { datePreset?: string; since?: string; until?: string }
): Promise<number> {
  const campaign = await getAdCampaignById(campaignId);
  if (!campaign?.metaCampaignId) return 0;

  const creds = await resolveCredentials();
  const rows = await fetchCampaignInsights(creds, campaign.metaCampaignId, opts);

  for (const row of rows) {
    await upsertAdCampaignMetric({
      adCampaignId: campaignId,
      date: row.date_start,
      impressions: Number(row.impressions ?? 0),
      reach: Number(row.reach ?? 0),
      clicks: Number(row.clicks ?? 0),
      spend: String(Number(row.spend ?? 0).toFixed(2)),
      reportedLeads: extractLeadCount(row),
      cpc: row.cpc ? String(Number(row.cpc).toFixed(4)) : null,
      cpm: row.cpm ? String(Number(row.cpm).toFixed(4)) : null,
      ctr: row.ctr ? String(Number(row.ctr).toFixed(4)) : null,
      raw: row as any,
    });
  }

  await updateAdCampaign(campaignId, { lastSyncedAt: new Date() });
  return rows.length;
}

/** Refreshes insights for every campaign that has been published to Meta. */
export async function syncAllCampaignMetrics(): Promise<{
  campaigns: number;
  rows: number;
  failed: { id: number; name: string; error: string }[];
}> {
  const { getAdCampaigns } = await import("../marketingDb");
  const all = await getAdCampaigns();
  const published = all.filter((c) => c.metaCampaignId);
  let rows = 0;
  const failed: { id: number; name: string; error: string }[] = [];
  for (const c of published) {
    try {
      rows += await syncCampaignMetrics(c.id, { datePreset: "last_30d" });
    } catch (err) {
      const error = err instanceof Error ? err.message : String(err);
      failed.push({ id: c.id, name: c.name, error });
      console.error(`[Meta] Metrics sync failed for campaign ${c.id}:`, error);
    }
  }
  return { campaigns: published.length, rows, failed };
}
