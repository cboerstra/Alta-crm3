import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import express from "express";
import type { AddressInfo } from "net";
import type { Server } from "http";

const createEmailReminder = vi.fn(async (_email: any) => {});
const createLead = vi.fn(async (_lead: any) => 7);
vi.mock("./db", () => ({
  createLead: (lead: any) => createLead(lead),
  createEmailReminder: (email: any) => createEmailReminder(email),
  getLandingPageLogos: async () => [],
  logActivity: vi.fn(async () => {}),
  notifyAdminsBySms: vi.fn(async () => {}),
  getLandingPageBySlug: async (slug: string) =>
    slug === "homes" ? { id: 5, title: "Homes", isActive: true, hostSite: "freehomesearchutah", campaignTag: null,
        confirmationEmailSubject: "Your list, {{firstName}}", confirmationEmailBody: "Hi {{fullName}}", confirmationPdfUrl: "/uploads/list.pdf" }
    : slug === "quiet" ? { id: 8, title: "Quiet", isActive: true, hostSite: "freehomesearchutah", confirmationEmailSubject: null }
    : slug === "webinar" ? { id: 9, title: "Webinar", isActive: true, webinarId: 3, hostSite: "freehomesearchutah", confirmationEmailSubject: "S" }
    : slug === "off" ? { id: 6, title: "Off", isActive: false, hostSite: "freehomesearchutah" }
    : undefined,
}));
vi.mock("./favorites", () => ({
  ensureLeadCode: async () => "c0de",
  resultsPageUrl: async (url: unknown) => (typeof url === "string" && url.startsWith("https://freehomesearchutah.com/") ? url : null),
  withLeadCode: (url: string, id: number, code: string) => `${url}?lead=${id}&k=${code}`,
}));
vi.mock("./websites", () => ({
  isWebsiteOrigin: async (origin: string) => origin === "https://freehomesearchutah.com",
  siteBaseUrl: async () => "https://freehomesearchutah.com",
}));
vi.mock("./meta/publisher", () => ({ getPublicBaseUrl: () => "https://altamortgagecrm.net" }));
vi.mock("./adminAlerts", () => ({ alertAdminsOfLead: vi.fn(async () => {}) }));
vi.mock("./_core/notification", () => ({ notifyOwner: vi.fn(async () => {}) }));
vi.mock("./smsReminderService", () => ({ sendSmsOptInConfirmation: vi.fn(async () => {}) }));

import { queuePageConfirmation } from "./landingConfirmation";
import { registerWebsiteLeadRoute } from "./websiteLeads";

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
beforeEach(() => { createLead.mockClear(); createEmailReminder.mockClear(); });

const allowedFor = async (origin: string) =>
  (await fetch(url, { method: "OPTIONS", headers: { Origin: origin } })).headers.get("access-control-allow-origin");
const send = (extra: object, apiKey = "test-key") => fetch(url, {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ apiKey, firstName: "Ann", lastName: "Lee", email: "ann@example.com", ...extra }),
});

describe("website lead form", () => {
  it("accepts WEBSITE_ORIGIN and the sites in Settings, and no others", async () => {
    expect(await allowedFor("https://altamortgagegroup.net")).toBe("https://altamortgagegroup.net");
    expect(await allowedFor("https://freehomesearchutah.com")).toBe("https://freehomesearchutah.com");
    expect(await allowedFor("https://evil.example")).toBeNull();
  });

  it("files a landing page's lead under that page and lets the page set its type", async () => {
    expect((await send({ pageSlug: "homes" })).status).toBe(200);
    expect(createLead.mock.calls[0][0]).toMatchObject({ landingPageId: 5, leadType: undefined, campaign: "freehomesearchutah.com" });
  });

  it.each([undefined, "off", "missing", 42])("keeps the mortgage website defaults for page %s", async (pageSlug) => {
    expect((await send({ pageSlug })).status).toBe(200);
    const lead = createLead.mock.calls[0][0];
    expect(lead).toMatchObject({ leadType: "mortgage", campaign: "altamortgagegroup.net" });
    expect(lead.landingPageId).toBeUndefined();
  });

  it("queues the page's confirmation email with its PDF", async () => {
    await send({ pageSlug: "homes" });
    expect(createEmailReminder).toHaveBeenCalledTimes(1);
    expect(createEmailReminder.mock.calls[0][0]).toMatchObject({ leadId: 7, subject: "Your list, Ann", attachmentUrl: "/uploads/list.pdf" });
    expect(createEmailReminder.mock.calls[0][0].body).toContain("Hi Ann Lee");
  });

  it.each([undefined, "off", "quiet", "webinar"])("sends no confirmation email for page %s", async (pageSlug) => {
    expect((await send({ pageSlug })).status).toBe(200);
    expect(createEmailReminder).not.toHaveBeenCalled();
  });

  it("still saves the lead when the email can't be queued", async () => {
    createEmailReminder.mockRejectedValueOnce(new Error("down"));
    expect(await (await send({ pageSlug: "homes" })).json()).toEqual({ success: true, leadId: 7 });
  });

  it("sends the visitor on with their id and code, and puts the same link in the email", async () => {
    const link = "https://freehomesearchutah.com/weber-homes/?lead=7&k=c0de";
    const res = await send({ pageSlug: "homes", successRedirect: "https://freehomesearchutah.com/weber-homes/" });
    expect(await res.json()).toEqual({ success: true, leadId: 7, redirectUrl: link });
    expect(createEmailReminder.mock.calls[0][0].body).toContain(link.replace("&", "&amp;"));
  });

  it("adds nothing for a redirect that isn't one of our results pages", async () => {
    const res = await send({ pageSlug: "homes", successRedirect: "https://evil.example/" });
    expect(await res.json()).toEqual({ success: true, leadId: 7 });
    expect(createEmailReminder.mock.calls[0][0].body).not.toContain("lead=");
  });

  it("fills in {{resultsLink}} and lead={{id}} where the email puts them, once", async () => {
    const page = { id: 5, confirmationEmailSubject: "S" };
    const lead = { id: 7, firstName: "Test", lastName: "Visitor" };
    const url = "https://freehomesearchutah.com/weber-homes/";
    await queuePageConfirmation({ ...page, confirmationEmailBody: "Go: {{resultsLink}}" }, lead, url);
    await queuePageConfirmation({ ...page, confirmationEmailBody: "Go: https://x.y/?lead={{id}}" }, lead, null);
    await queuePageConfirmation({ ...page, confirmationEmailBody: "Go: https://x.y/?lead={{contact.id}}" }, lead, url);
    const bodies = createEmailReminder.mock.calls.map(([email]) => email.body as string);
    expect(bodies[0].match(/lead=7&amp;k=c0de/g)).toHaveLength(1);
    expect(bodies[1]).toContain("https://x.y/?lead=7&amp;k=c0de");
    expect(bodies[2].match(/lead=7&amp;k=c0de/g)).toHaveLength(1);
  });

  it("puts the FreeHomeSearchUtah logo on that site's emails only", async () => {
    const page = { id: 5, confirmationEmailSubject: "S", confirmationEmailBody: "Hi" };
    const lead = { id: 7, firstName: "Test", lastName: "Visitor" };
    await queuePageConfirmation({ ...page, hostSite: "freehomesearchutah" }, lead);
    await queuePageConfirmation({ ...page, hostSite: "altamortgagecrm" }, lead);
    const bodies = createEmailReminder.mock.calls.map(([email]) => email.body as string);
    expect(bodies[0].indexOf("fhsu-logo.jpg")).toBeGreaterThan(-1);
    expect(bodies[0].indexOf("fhsu-logo.jpg")).toBeLessThan(bodies[0].indexOf("Hi</div>"));
    expect(bodies[1]).not.toContain("fhsu-logo");
  });

  it("still refuses a wrong key", async () => {
    expect((await send({ pageSlug: "homes" }, "nope")).status).toBe(401);
    expect(createLead).not.toHaveBeenCalled();
  });
});
