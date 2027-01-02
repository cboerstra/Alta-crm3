import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const page = vi.hoisted(() => ({ id: 88, slug: "weber-homes", hostSite: "freehomesearchutah" as string | null }));
vi.mock("./marketingDb", async (original) => ({
  ...(await original<typeof import("./marketingDb")>()),
  getAdCampaignById: async () => ({ id: 12, name: "Weber homes", landingPageId: 88, utmCampaign: "weber" }),
  getAdCampaignMetrics: async () => [],
  getLeadsForAdCampaign: async () => [],
}));
vi.mock("./db", async (original) => ({
  ...(await original<typeof import("./db")>()),
  getLandingPageById: async () => page,
}));
vi.mock("./websites", async (original) => ({
  ...(await original<typeof import("./websites")>()),
  listWebsites: async () => [{ siteKey: "freehomesearchutah", baseUrl: "https://freehomesearchutah.com" }],
}));

import { adCampaignsRouter } from "./routers/adCampaigns";

describe("the ad link shown for a campaign", () => {
  const caller = adCampaignsRouter.createCaller({ user: { id: 1, role: "admin" }, req: { headers: {} }, res: {} } as any);
  const shown = async () => [
    (await caller.getById({ id: 12 }))?.destinationUrl,
    (await caller.previewDestinationUrl({ id: 12 })).url,
  ];
  beforeAll(() => { vi.stubEnv("PUBLIC_BASE_URL", "https://altamortgagecrm.net"); });
  afterAll(() => { vi.unstubAllEnvs(); });

  it("is on the website that hosts the landing page", async () => {
    page.hostSite = "freehomesearchutah";
    for (const url of await shown()) expect(url).toMatch(/^https:\/\/freehomesearchutah\.com\/lp\/weber-homes\?utm_source=facebook&/);
  });

  it("stays on the CRM for a page the CRM hosts", async () => {
    page.hostSite = null;
    for (const url of await shown()) expect(url).toMatch(/^https:\/\/altamortgagecrm\.net\/lp\/weber-homes\?/);
  });
});
