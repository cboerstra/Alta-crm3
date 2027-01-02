import { readFileSync } from "fs";
import vm from "vm";
import express from "express";
import type { AddressInfo } from "net";
import type { Server } from "http";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  updateLead: vi.fn(async (_id: number, _fields: any) => {}),
  sendConversionEvents: vi.fn(async (_config: any, _events: any[]) => ({ ok: true, status: 200, eventsReceived: 1, body: "{}" })),
  enrollLead: vi.fn(async () => ({ enrolled: true })),
}));
vi.mock("./db", () => ({
  createLead: async () => 7,
  getLeadById: async () => ({ id: 7, firstName: "Ann", lastName: "Lee", email: "ann@example.com", phone: null }),
  updateLead: mocks.updateLead,
  logActivity: async () => {},
  notifyAdminsBySms: async () => {},
  getLandingPageBySlug: async (slug: string) =>
    slug === "homes" ? { id: 5, slug: "homes", title: "Homes", isActive: true, hostSite: "freehomesearchutah", conversionEventName: "Lead" } : undefined,
}));
vi.mock("./marketingDb", () => ({
  getMetaSettings: async () => ({ pixelId: "111", accessToken: "t", capiEnabled: true }),
  findAdCampaignForAttribution: async () => ({ id: 12, name: "Weber homes", sequenceId: 3 }),
  logConversionEvent: async () => 1,
  updateConversionEvent: async () => {},
}));
vi.mock("./meta/conversionsApi", () => ({ sendConversionEvents: mocks.sendConversionEvents, generateEventId: () => "generated" }));
vi.mock("./automations/engine", () => ({ enrollLead: mocks.enrollLead }));
vi.mock("./landingConfirmation", () => ({ queuePageConfirmation: async () => {} }));
vi.mock("./favorites", () => ({ ensureLeadCode: async () => "c0de", resultsPageUrl: async () => null, withLeadCode: () => "" }));
vi.mock("./websites", () => ({ isWebsiteOrigin: async () => true, siteBaseUrl: async () => "https://freehomesearchutah.com" }));
vi.mock("./meta/publisher", () => ({ getPublicBaseUrl: () => "https://altamortgagecrm.net" }));
vi.mock("./adminAlerts", () => ({ alertAdminsOfLead: async () => {} }));
vi.mock("./_core/notification", () => ({ notifyOwner: async () => {} }));
vi.mock("./smsReminderService", () => ({ sendSmsOptInConfirmation: async () => {} }));

import { registerWebsiteLeadRoute } from "./websiteLeads";

describe("a sign-up sent to /api/website-lead", () => {
  let server: Server;
  let url = "";
  beforeAll(async () => {
    vi.stubEnv("WEBSITE_API_KEY", "test-key");
    vi.stubEnv("WEBSITE_ORIGIN", "https://altamortgagegroup.net");
    const app = express();
    app.use(express.json());
    registerWebsiteLeadRoute(app as any);
    await new Promise<void>((resolve) => { server = app.listen(0, () => resolve()); });
    url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/website-lead`;
  });
  afterAll(() => { server.close(); vi.unstubAllEnvs(); });
  beforeEach(() => vi.clearAllMocks());

  const send = (extra: object) => fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", "User-Agent": "TestBrowser" },
    body: JSON.stringify({ apiKey: "test-key", firstName: "Ann", lastName: "Lee", email: "ann@example.com", ...extra }),
  });

  it("is reported to Meta once, with the browser's event id", async () => {
    await send({ pageSlug: "homes", attribution: { eventId: "lp_1", fbclid: "abc", landingUrl: "https://freehomesearchutah.com/lp/homes" } });
    await vi.waitFor(() => expect(mocks.sendConversionEvents).toHaveBeenCalledTimes(1));
    const [event] = mocks.sendConversionEvents.mock.calls[0][1];
    expect(event).toMatchObject({ eventName: "Lead", eventId: "lp_1", eventSourceUrl: "https://freehomesearchutah.com/lp/homes" });
    expect(event.userData).toMatchObject({ email: "ann@example.com", clientUserAgent: "TestBrowser", fbc: expect.stringMatching(/\.abc$/) });
  });

  it("records the ad it came from", async () => {
    await send({ pageSlug: "homes", attribution: { utmSource: "facebook", metaAdId: "99" } });
    await vi.waitFor(() => expect(mocks.updateLead).toHaveBeenCalled());
    expect(mocks.updateLead.mock.calls[0]).toMatchObject([7, { adCampaignId: 12, utmSource: "facebook", metaAdId: "99" }]);
  });

  it("does not start the campaign's automatic messages", async () => {
    await send({ pageSlug: "homes", attribution: { eventId: "lp_1" } });
    await vi.waitFor(() => expect(mocks.sendConversionEvents).toHaveBeenCalled());
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(mocks.enrollLead).not.toHaveBeenCalled();
  });

  it.each(["junk", 5, null, { eventId: 42 }, { utmCampaign: "x".repeat(5000) }])("is saved whatever the attribution holds (%#)", async (attribution) => {
    const res = await send({ pageSlug: "homes", attribution });
    expect(await res.json()).toMatchObject({ success: true, leadId: 7 });
    await vi.waitFor(() => expect(mocks.sendConversionEvents).toHaveBeenCalledTimes(1));
  });

  it("is not reported when it didn't come from a landing page", async () => {
    await send({});
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(mocks.sendConversionEvents).not.toHaveBeenCalled();
  });
});

describe("the form script on a landing page", () => {
  /** Runs the real script against one form and submits it. */
  async function submit(tracking: object | undefined, reply: object) {
    const order: string[] = [];
    let onSubmit: (ev: object) => void = () => {};
    const form = {
      attrs: { "data-api-key": "k", "data-success-redirect": "/weber-homes/" } as Record<string, string>,
      getAttribute(name: string) { return this.attrs[name] ?? null; },
      setAttribute(name: string, value: string) { this.attrs[name] = value; },
      addEventListener: (_type: string, fn: typeof onSubmit) => { onSubmit = fn; },
      querySelector: () => ({ style: {}, setAttribute() {} }),
      querySelectorAll: () => [],
    };
    const location = { pathname: "/lp/homes" };
    Object.defineProperty(location, "href", { set: (to: string) => { order.push(`go ${to}`); } });
    let body: any;
    const window: any = { location, AltaTracking: tracking && { ...tracking, converted: () => order.push("converted") } };
    vm.runInNewContext(readFileSync("client/public/alta-form-embed.js", "utf8"), {
      window, URL, setTimeout,
      document: {
        readyState: "complete", baseURI: "https://freehomesearchutah.com/lp/homes",
        currentScript: { src: "https://crm.example/alta-form-embed.js" }, querySelectorAll: () => [form],
      },
      FormData: class { get(k: string) { return ({ firstName: "Ann", lastName: "Lee", email: "a@b.co" } as any)[k]; } has() { return false; } },
      fetch: async (_url: string, init: any) => { body = JSON.parse(init.body); return { ok: (reply as any).success, json: async () => reply }; },
    });
    onSubmit({ preventDefault() {} });
    await new Promise((resolve) => setTimeout(resolve, 20));
    return { body, order };
  }

  it("sends the visit's ad details with the sign-up", async () => {
    const { body } = await submit({ attribution: () => ({ eventId: "lp_1" }) }, { success: true });
    expect(body.attribution).toEqual({ eventId: "lp_1" });
  });

  it("reports the sign-up before moving on", async () => {
    const { order } = await submit({ attribution: () => ({}) }, { success: true });
    expect(order).toEqual(["converted", "go /weber-homes/"]);
  });

  it("reports nothing when the sign-up is refused", async () => {
    const { order } = await submit({ attribution: () => ({}) }, { success: false, error: "no" });
    expect(order).toEqual([]);
  });

  it("still works on websites without tracking", async () => {
    const { body, order } = await submit(undefined, { success: true });
    expect(body.attribution).toBeUndefined();
    expect(order).toEqual(["go /weber-homes/"]);
  });
});
