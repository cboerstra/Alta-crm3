import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const WS = "9b1e5f4a-3c2d-4a7b-8e6f-1d2c3b4a5e6f";
const store = vi.hoisted(() => ({ connection: null as any, sent: [] as any[], campaign: {} as any }));
vi.mock("./content360Store", () => ({
  getContent360Connection: async () => store.connection,
  saveContent360Connection: async (c: any) => { store.connection = c; },
  recordContent360Post: async (row: any) => { store.sent.push(row); },
  listContent360Posts: async () => store.sent,
}));
vi.mock("./marketingDb", async (original) => ({
  ...(await original<typeof import("./marketingDb")>()),
  getAdCampaignById: async () => store.campaign,
}));
vi.mock("./db", async (original) => ({
  ...(await original<typeof import("./db")>()),
  getLandingPageById: async () => ({ id: 88, slug: "homes", hostSite: null }),
}));
vi.mock("./websites", async (original) => ({
  ...(await original<typeof import("./websites")>()),
  listWebsites: async () => [],
}));

import { content360Router } from "./routers/content360";
import { clearContent360MediaCache } from "./content360";

const caller = (role = "admin") =>
  content360Router.createCaller({ user: { id: 1, role }, req: { headers: {} }, res: {} } as any);

const ACCOUNTS = [
  { id: 1, name: "FHSU", provider: "facebook_page", authorized: true },
  { id: 2, name: "fhsu", provider: "instagram", authorized: true },
  { id: 3, name: "FHSU", provider: "linkedin_page", authorized: true },
  { id: 4, name: "Old", provider: "youtube", authorized: false },
];

let sent: { method: string; path: string; auth: string | null; body: any }[];
let answer: (method: string, path: string, body: any) => { status?: number; body: unknown } | undefined;

beforeEach(() => {
  clearContent360MediaCache();
  sent = [];
  answer = () => undefined;
  store.sent = [];
  store.connection = { workspaceId: WS, accessToken: "tok" };
  store.campaign = {
    id: 12, name: "Weber", landingPageId: 88, utmCampaign: "weber",
    creative: { primaryText: "Homes", imageUrl: "/uploads/feed.jpg", storyImageUrl: "/uploads/story.jpg", videoUrl: "/uploads/reel.mp4" },
  };
  vi.stubEnv("PUBLIC_BASE_URL", "https://crm.example");
  let n = 0;
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    const u = new URL(String(url));
    expect(u.origin).toBe("https://app.content360.io");
    const path = u.pathname.replace(`/os/api/${WS}`, "");
    const method = init?.method ?? "GET";
    const body = init?.body ? JSON.parse(init.body as string) : null;
    sent.push({ method, path, auth: new Headers(init?.headers).get("authorization"), body });
    const custom = answer(method, path, body);
    if (custom) return new Response(JSON.stringify(custom.body), { status: custom.status ?? 200 });
    if (path === "/accounts") return new Response(JSON.stringify({ data: ACCOUNTS }));
    if (path === "/media/remote/initiate") return new Response(JSON.stringify({ status: "completed", media: { id: String(++n + 100) } }));
    if (path === "/posts") return new Response(JSON.stringify({ uuid: `post-${++n}`, status: body.schedule_now ? "scheduled" : "draft" }));
    return new Response("{}", { status: 404 });
  }));
});
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); vi.useRealTimers(); });

const posts = () => sent.filter((s) => s.path === "/posts").map((s) => s.body);

describe("connecting Content 360", () => {
  it("takes the workspace from the pasted page address and checks the token before saving", async () => {
    store.connection = null;
    await caller().connect({ workspace: `https://app.content360.io/os/${WS}/calendar`, accessToken: " new " });
    expect(sent[0]).toMatchObject({ path: "/accounts", auth: "Bearer new" });
    expect(store.connection).toMatchObject({ workspaceId: WS, accessToken: "new" });
  });
  it("saves nothing when Content 360 refuses the token", async () => {
    store.connection = null;
    answer = () => ({ status: 401, body: { message: "Unauthenticated." } });
    await expect(caller().connect({ workspace: WS, accessToken: "bad" })).rejects.toThrow(/access token/i);
    expect(store.connection).toBeNull();
  });
  it("is for administrators only", async () => {
    await expect(caller("user").connect({ workspace: WS, accessToken: "t" })).rejects.toThrow();
  });
  it("never sends the token to the browser", async () => {
    expect(JSON.stringify(await caller().status({ campaignId: 12 }))).not.toContain("tok");
  });
});

describe("the publish window", () => {
  it("offers the connected accounts and text linking to the landing page, without Meta's ad codes", async () => {
    const s = await caller().status({ campaignId: 12 });
    expect(s.accounts.map((a) => a.id)).toEqual([1, 2, 3]);
    expect(s.text).toBe("Homes\n\nhttps://crm.example/lp/homes?utm_source=content360&utm_medium=social&utm_campaign=weber");
  });
  it("says when it isn't connected", async () => {
    store.connection = null;
    expect(await caller().status({ campaignId: 12 })).toMatchObject({ connected: false, accounts: [] });
  });
});

describe("publishing to Content 360", () => {
  const all = { campaignId: 12, accountIds: [1, 2, 3], formats: ["post", "story", "reel"] as ("post" | "story" | "reel")[], text: "Hi <b>\nline 2" };

  it("sends each format as its own post with its own file, to the accounts that can show it", async () => {
    await caller().publish({ ...all, when: "draft" });
    expect(sent.filter((s) => s.path.endsWith("/initiate")).map((s) => s.body.url)).toEqual([
      "https://crm.example/uploads/feed.jpg", "https://crm.example/uploads/story.jpg", "https://crm.example/uploads/reel.mp4",
    ]);
    expect(posts().map((p) => [p.accounts, p.versions[0].content[0].media, p.versions[0].options.facebook_page.type, p.versions[0].options.instagram.type])).toEqual([
      [[1, 2, 3], [101], "post", "post"],
      [[1, 2], [102], "story", "story"],
      [[1, 2, 3], [103], "reel", "reel"],
    ]);
    expect(posts()[0].versions[0]).toMatchObject({ account_id: 0, is_original: true, content: [{ body: "<div>Hi &lt;b&gt;</div><div>line 2</div>" }] });
  });
  it("posts the square picture on Facebook and the feed picture elsewhere", async () => {
    store.campaign.creative.squareImageUrl = "/uploads/square.jpg";
    await caller().publish({ ...all, formats: ["post"], when: "draft" });
    expect(sent.filter((s) => s.path.endsWith("/initiate")).map((s) => s.body.url)).toEqual([
      "https://crm.example/uploads/square.jpg", "https://crm.example/uploads/feed.jpg",
    ]);
    expect(posts().map((p) => [p.accounts, p.versions[0].content[0].media])).toEqual([[[1], [101]], [[2, 3], [102]]]);
  });
  it("posts the square picture everywhere when there is no feed picture", async () => {
    store.campaign.creative = { primaryText: "Homes", squareImageUrl: "/uploads/square.jpg" };
    await caller().publish({ ...all, formats: ["post"], when: "draft" });
    expect(posts().map((p) => p.accounts)).toEqual([[1, 2, 3]]);
  });
  it("posts right away only when asked to", async () => {
    await caller().publish({ ...all, formats: ["post"], when: "draft" });
    await caller().publish({ ...all, formats: ["post"], when: "now" });
    expect(posts().map((p) => p.schedule_now)).toEqual([false, true]);
    expect(store.sent.map((r) => r.status)).toEqual(["draft", "scheduled"]);
  });
  it("waits for a large Reel to be copied", async () => {
    vi.useFakeTimers();
    let polls = 0;
    answer = (_m, path) => {
      if (path.endsWith("/initiate")) return { body: { status: "pending", download_id: "d1" } };
      if (path === "/media/remote/d1/status") return { body: ++polls < 3 ? { status: "downloading" } : { status: "completed", media: { id: "77" } } };
    };
    const done = caller().publish({ ...all, formats: ["reel"], when: "draft" });
    await vi.runAllTimersAsync();
    await done;
    expect(posts()[0].versions[0].content[0].media).toEqual([77]);
  });
  it("picks up the same copy when a slow one is tried again", async () => {
    vi.useFakeTimers();
    let ready = false;
    answer = (_m, path) => {
      if (path.endsWith("/initiate")) return { body: { status: "pending", download_id: "d1" } };
      if (path === "/media/remote/d1/status") return { body: ready ? { status: "completed", media: { id: "77" } } : { status: "pending" } };
    };
    const first = expect(caller().publish({ ...all, formats: ["reel"], when: "now" })).rejects.toThrow(/still copying/);
    await vi.runAllTimersAsync();
    await first;
    expect(posts()).toHaveLength(0);
    ready = true;
    await caller().publish({ ...all, formats: ["reel"], when: "now" });
    expect(sent.filter((s) => s.path.endsWith("/initiate"))).toHaveLength(1);
    expect(posts()).toHaveLength(1);
  });
  it("creates nothing when a file can't be copied", async () => {
    answer = (_m, path, body) => (path.endsWith("/initiate") && body.url.endsWith("reel.mp4") ? { body: { status: "failed", error: "x" } } : undefined);
    await expect(caller().publish({ ...all, when: "now" })).rejects.toThrow(/Reel/);
    expect(posts()).toHaveLength(0);
  });
  it("says which posts went through when a later one is refused", async () => {
    answer = (_m, path, body) => (path === "/posts" && body.versions[0].options.instagram.type === "story" ? { status: 422, body: { message: "Too tall" } } : undefined);
    await expect(caller().publish({ ...all, when: "now" })).rejects.toThrow(/Too tall.*Already sent: feed picture/s);
    expect(store.sent).toHaveLength(1);
  });
  it("refuses a format the campaign has no file for, and accounts that can't take it", async () => {
    store.campaign.creative = { primaryText: "Homes", storyImageUrl: "/uploads/story.jpg" };
    await expect(caller().publish({ ...all, formats: ["reel"], when: "now" })).rejects.toThrow(/Add a Reel/);
    await expect(caller().publish({ ...all, accountIds: [3], formats: ["story"], when: "now" })).rejects.toThrow(/Facebook Page or Instagram/);
    expect(posts()).toHaveLength(0);
  });
});
