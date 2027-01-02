import fs from "fs";
import os from "os";
import path from "path";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

const store = vi.hoisted(() => ({ page: {} as any }));
vi.mock("./db", async (original) => ({
  ...(await original<typeof import("./db")>()),
  getLandingPageById: async (id: number) => (id === store.page.id ? store.page : undefined),
  updateLandingPage: async (_id: number, data: any) => { store.page = { ...store.page, ...data }; },
}));

import { landingPagesRouter } from "./routers/landingPages";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "page-copy-"));
vi.stubEnv("UPLOADS_DIR", dir);
afterAll(() => { vi.unstubAllEnvs(); fs.rmSync(dir, { recursive: true, force: true }); });

const caller = landingPagesRouter.createCaller({ user: { id: 1, role: "admin" }, req: { headers: {} }, res: {} } as any);
const ORIGINAL = "<body><h1>Old words</h1></body>";

beforeEach(() => {
  fs.writeFileSync(path.join(dir, "page.html"), ORIGINAL);
  store.page = { id: 88, title: "Homes", slug: "homes", headline: "Old words", backgroundHtmlUrl: "/uploads/page.html", adCampaignId: 12 };
});

describe("the landing page half of a campaign text file", () => {
  it("shows the changes without making them", async () => {
    const preview = await caller.previewCopy({ id: 88, copy: { headline: "New words" } });
    expect(preview.changes).toEqual([{ label: "Headline (H1)", from: "Old words", to: "New words" }]);
    expect(store.page.backgroundHtmlUrl).toBe("/uploads/page.html");
    expect(fs.readdirSync(dir)).toEqual(["page.html"]);
  });

  it("saves the new words in a new file and keeps the old one", async () => {
    await caller.applyCopy({ id: 88, copy: { headline: "New words" } });
    expect(store.page.headline).toBe("New words");
    expect(store.page.backgroundHtmlUrl).toMatch(/^\/uploads\/.+\.html$/);
    expect(store.page.backgroundHtmlUrl).not.toBe("/uploads/page.html");
    expect(fs.readFileSync(path.join(dir, path.basename(store.page.backgroundHtmlUrl)), "utf8")).toBe("<body><h1>New words</h1></body>");
    expect(fs.readFileSync(path.join(dir, "page.html"), "utf8")).toBe(ORIGINAL);
  });

  it("leaves the page alone when nothing differs", async () => {
    await caller.applyCopy({ id: 88, copy: { headline: "Old words" } });
    expect(store.page.backgroundHtmlUrl).toBe("/uploads/page.html");
  });

  it("stops when the page's file can't be read, and never reads outside the uploads folder", async () => {
    for (const url of ["/uploads/gone.html", "/uploads/../secret.html"]) {
      store.page.backgroundHtmlUrl = url;
      await expect(caller.applyCopy({ id: 88, copy: { headline: "New" } })).rejects.toThrow(/file/);
      expect(store.page.headline).toBe("Old words");
    }
  });

  it("fills only the settings of a page that uses a built-in design", async () => {
    store.page.backgroundHtmlUrl = "/landing-templates/homebuyer-quiz.html";
    const result = await caller.applyCopy({ id: 88, copy: { headline: "New", eyebrow: "E" } });
    expect(store.page).toMatchObject({ headline: "New", backgroundHtmlUrl: "/landing-templates/homebuyer-quiz.html" });
    expect(result.missing).toContain("Eyebrow");
  });
});
