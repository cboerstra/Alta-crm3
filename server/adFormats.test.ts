import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const store = vi.hoisted(() => ({ campaign: {} as any }));
vi.mock("./marketingDb", async (original) => ({
  ...(await original<typeof import("./marketingDb")>()),
  getAdCampaignById: async () => store.campaign,
  updateAdCampaign: async (_id: number, data: any) => { store.campaign = { ...store.campaign, ...data }; },
  getMetaSettings: async () => ({ adAccountId: "1", accessToken: "t", pageId: "p1", instagramActorId: "ig1", pixelId: "px", publishEnabled: true }),
}));
vi.mock("./db", async (original) => ({
  ...(await original<typeof import("./db")>()),
  getLandingPageById: async () => ({ id: 88, slug: "homes", hostSite: null }),
}));
vi.mock("./websites", async (original) => ({
  ...(await original<typeof import("./websites")>()),
  listWebsites: async () => [],
}));

import { adCampaignsRouter } from "./routers/adCampaigns";
import { publishCampaign, setCampaignDelivery, stopCampaign } from "./meta/publisher";
import { editedCreative } from "@shared/adCreative";

type Sent = { path: string; method: string; body: any };
let sent: Sent[];
let failOnce: RegExp | null;

beforeEach(() => {
  sent = [];
  failOnce = null;
  vi.stubEnv("PUBLIC_BASE_URL", "https://crm.example");
  let n = 0;
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    const path = new URL(String(url)).pathname.replace(/^\/v[\d.]+\//, "");
    const body = typeof init?.body === "string" ? JSON.parse(init.body) : null;
    const method = init?.method ?? "GET";
    sent.push({ path, method, body });
    const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status });
    if (failOnce?.test(`${path} ${body?.name ?? ""}`)) { failOnce = null; return json({ error: { message: "Meta said no", code: 1 } }, 400); }
    if (path.endsWith("/adimages")) return json({ images: { a: { hash: `hash:${body.url.split("/").pop()}` } } });
    if (path.endsWith("/thumbnails")) return json({ data: [{ uri: "https://meta/thumb.jpg" }] });
    if (method === "GET") return json({ status: { video_status: "ready" } });
    return json({ id: `${path.split("/").pop()}-${++n}` });
  }));
  store.campaign = {
    id: 12, name: "Weber", objective: "OUTCOME_LEADS", status: "draft", landingPageId: 88, dailyBudget: "35",
    targeting: { platforms: ["facebook", "instagram"] }, metaCampaignId: "c1", metaAdSetId: "s1",
  };
});
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

const withMedia = (media: Record<string, unknown>) => { store.campaign.creative = { primaryText: "Homes", headline: "30+ homes", ...media }; };
const posts = (end: string) => sent.filter((s) => s.method === "POST" && s.path.endsWith(end));
const all = { imageUrl: "/uploads/feed.jpg", storyImageUrl: "/uploads/story.jpg", videoUrl: "/uploads/reel.mp4" };

describe("an ad with a feed picture and a Stories picture", () => {
  it("shows the tall picture in Stories and Reels and the feed picture everywhere else", async () => {
    withMedia({ imageUrl: all.imageUrl, storyImageUrl: all.storyImageUrl });
    await publishCampaign(12);
    const [creative] = posts("/adcreatives");
    expect(creative.body.object_story_spec).toEqual({ page_id: "p1", instagram_user_id: "ig1" });
    const feed = creative.body.asset_feed_spec;
    expect(feed.ad_formats).toEqual(["SINGLE_IMAGE"]);
    expect(feed.optimization_type).toBe("PLACEMENT");
    expect(feed.bodies).toEqual([{ text: "Homes" }]);
    expect(feed.titles).toEqual([{ text: "30+ homes" }]);
    expect(feed.link_urls[0].website_url).toMatch(/^https:\/\/crm\.example\/lp\/homes\?.*meta_ad_id=\{\{ad\.id\}\}/);
    const hashFor = (rule: any) => feed.images.find((i: any) => i.adlabels[0].name === rule.image_label.name).hash;
    const [tall, rest] = feed.asset_customization_rules;
    expect(tall.customization_spec).toEqual({
      publisher_platforms: ["facebook", "instagram"],
      facebook_positions: ["story", "facebook_reels"],
      instagram_positions: ["story", "reels"],
    });
    expect(hashFor(tall)).toBe("hash:story.jpg");
    expect(rest.customization_spec).toEqual({});
    expect(hashFor(rest)).toBe("hash:feed.jpg");
  });

  it("names only the platforms the campaign runs on", async () => {
    store.campaign.targeting = { platforms: ["instagram"] };
    withMedia({ imageUrl: all.imageUrl, storyImageUrl: all.storyImageUrl });
    await publishCampaign(12);
    expect(posts("/adcreatives")[0].body.asset_feed_spec.asset_customization_rules[0].customization_spec).toEqual({
      publisher_platforms: ["instagram"], instagram_positions: ["story", "reels"],
    });
  });

  it("uses the Stories picture everywhere when it is the only one", async () => {
    withMedia({ storyImageUrl: all.storyImageUrl });
    await publishCampaign(12);
    const body = posts("/adcreatives")[0].body;
    expect(body.asset_feed_spec).toBeUndefined();
    expect(body.object_story_spec.link_data.image_hash).toBe("hash:story.jpg");
  });
});

describe("an ad with a square Facebook picture", () => {
  const square = { squareImageUrl: "/uploads/square.jpg" };
  const facebookFeed = { publisher_platforms: ["facebook"], facebook_positions: ["feed", "marketplace", "search", "right_hand_column"] };
  /** Which picture each rule shows, in order. */
  const rules = () => {
    const feed = posts("/adcreatives")[0].body.asset_feed_spec;
    return feed.asset_customization_rules.map((r: any) => [
      feed.images.find((i: any) => i.adlabels[0].name === r.image_label.name).hash, r.customization_spec,
    ]);
  };

  it("shows it in Facebook's feed, with the other pictures in their own places", async () => {
    withMedia({ imageUrl: all.imageUrl, storyImageUrl: all.storyImageUrl, ...square });
    await publishCampaign(12);
    expect(rules()).toEqual([
      ["hash:story.jpg", expect.objectContaining({ facebook_positions: ["story", "facebook_reels"] })],
      ["hash:square.jpg", facebookFeed],
      ["hash:feed.jpg", {}],
    ]);
  });
  it("works with only the feed picture beside it", async () => {
    withMedia({ imageUrl: all.imageUrl, ...square });
    await publishCampaign(12);
    expect(rules()).toEqual([["hash:square.jpg", facebookFeed], ["hash:feed.jpg", {}]]);
  });
  it("stands in for a missing feed picture", async () => {
    withMedia({ storyImageUrl: all.storyImageUrl, ...square });
    await publishCampaign(12);
    expect(rules().map((r: any) => r[0])).toEqual(["hash:story.jpg", "hash:square.jpg"]);
  });
  it("is used everywhere when it is the only picture, with a Reel as the second ad", async () => {
    withMedia({ ...square, videoUrl: all.videoUrl });
    await publishCampaign(12);
    expect(posts("/ads")).toHaveLength(2);
    expect(posts("/adcreatives")[1].body.object_story_spec.link_data.image_hash).toBe("hash:square.jpg");
  });
  it("is left out of a campaign that doesn't run on Facebook", async () => {
    store.campaign.targeting = { platforms: ["instagram"] };
    withMedia({ imageUrl: all.imageUrl, ...square });
    await publishCampaign(12);
    const body = posts("/adcreatives")[0].body;
    expect(body.asset_feed_spec).toBeUndefined();
    expect(body.object_story_spec.link_data.image_hash).toBe("hash:feed.jpg");
  });
});

describe("a campaign with pictures and a Reel", () => {
  it("publishes two ads in the same ad set", async () => {
    withMedia(all);
    await publishCampaign(12);
    expect(posts("/adcreatives")).toHaveLength(2);
    const ads = posts("/ads");
    expect(ads.map((a) => a.body.adset_id)).toEqual(["s1", "s1"]);
    expect(ads.map((a) => a.body.name)).toEqual(["Weber — Reel Ad", "Weber — Ad"]);
    expect(new Set(ads.map((a) => a.body.creative.creative_id)).size).toBe(2);
    expect(store.campaign.creative.reelAdId).toBeTruthy();
    expect(store.campaign.metaAdId).not.toBe(store.campaign.creative.reelAdId);
  });

  it("starts, pauses and stops both ads", async () => {
    withMedia({ ...all, reelAdId: "reel1" });
    store.campaign.metaAdId = "ad1";
    const statusOf = (id: string) => sent.filter((s) => s.path === id).map((s) => s.body.status);
    await setCampaignDelivery(12, true);
    await setCampaignDelivery(12, false);
    await stopCampaign(12);
    expect(statusOf("reel1")).toEqual(["ACTIVE", "PAUSED", "PAUSED"]);
    expect(statusOf("ad1")).toEqual(["ACTIVE", "PAUSED", "PAUSED"]);
  });

  it("doesn't make a second Reel ad when a stopped publish is finished", async () => {
    withMedia(all);
    failOnce = /\/ads Weber — Ad$/;
    await expect(publishCampaign(12)).rejects.toThrow("Meta said no");
    expect(store.campaign.metaAdId).toBeUndefined();
    await publishCampaign(12);
    expect(posts("/ads").filter((a) => a.body.name === "Weber — Reel Ad")).toHaveLength(1);
    expect(posts("/advideos")).toHaveLength(1);
    expect(store.campaign.metaAdId).toBeTruthy();
  });

  it("still publishes a Reel on its own as the campaign's one ad", async () => {
    withMedia({ videoUrl: all.videoUrl });
    await publishCampaign(12);
    expect(posts("/ads").map((a) => a.body.name)).toEqual(["Weber — Ad"]);
    expect(posts("/adcreatives")[0].body.object_story_spec.video_data.video_id).toBeTruthy();
  });
});

describe("saving the ad formats", () => {
  const caller = adCampaignsRouter.createCaller({ user: { id: 1, role: "admin" }, req: { headers: {} }, res: {} } as any);

  it("keeps every picture, and builds the ads again from the new files", async () => {
    store.campaign.metaCreativeId = "old";
    store.campaign.creative = { reelCreativeId: "old", reelAdId: "old" };
    await caller.update({ id: 12, creative: { primaryText: "Homes", squareImageUrl: "/uploads/square.jpg", ...all } });
    expect(store.campaign.creative).toEqual({ primaryText: "Homes", squareImageUrl: "/uploads/square.jpg", ...all });
    expect(store.campaign.metaCreativeId).toBeNull();
  });

  const form = { primaryText: "", headline: "", adDescription: "", callToAction: "LEARN_MORE", imageUrl: "", squareImageUrl: "", storyImageUrl: "", videoUrl: "", thumbnailUrl: "" };
  it("saves pictures and the Reel together", () => {
    const media = { ...all, squareImageUrl: "/uploads/square.jpg" };
    expect(editedCreative(null, { ...form, ...media })).toMatchObject(media);
  });
  it("keeps Meta's copy of a file only while that file is unchanged", () => {
    const existing = { imageUrl: all.imageUrl, imageHash: "h", videoUrl: all.videoUrl, videoId: "v" };
    expect(editedCreative(existing, { ...form, ...all })).toMatchObject({ imageHash: "h", videoId: "v" });
    const changed = editedCreative(existing, { ...form, imageUrl: "/uploads/new.jpg", videoUrl: "/uploads/new.mp4" });
    expect(changed?.imageHash).toBeUndefined();
    expect(changed?.videoId).toBeUndefined();
  });
  it("saves nothing for an empty form", () => {
    expect(editedCreative(null, form)).toBeNull();
  });
});
