import { beforeEach, describe, expect, it, vi } from "vitest";
import { drizzle } from "drizzle-orm/mysql-proxy";

const relay = { sendMail: vi.fn(), close: vi.fn() };
const gmail = vi.fn(async (..._args: any[]) => {});
let relayOn = true;
let queue: any[] = [];
let answers: any[][] = [];
const queries: string[] = [];

const settings = { id: 1, host: "smtp-relay.example.com", port: 587, username: "u", password: "p", fromEmail: "scott@example.com", fromName: "Scott Boerstra", replyTo: "replies@example.com", dailyLimit: 290 };
const proxy = drizzle(async (sql) => { queries.push(sql); return { rows: [answers.shift() ?? [0, null]] }; });

// Enough of drizzle for the queue: settings, then Gmail, then the due emails.
const fakeDb = {
  select: () => {
    let table = "";
    const q: any = {
      from: (t: any) => { table = t[Symbol.for("drizzle:Name")]; return q; },
      innerJoin: () => q, where: () => q, orderBy: () => q,
      limit: async () => table === "bulk_email_settings" ? [{ ...settings, enabled: relayOn }]
        : table === "integrations" ? [{ accessToken: "app-pass", accountEmail: "crm@example.com", metadata: null }]
        : queue,
    };
    return q;
  },
  update: () => ({ set: (v: any) => { updates.push(v); return Object.assign(Promise.resolve(), { where: async () => {} }); } }),
};
const updates: any[] = [];
let db: any = fakeDb;

vi.mock("nodemailer", () => ({ default: { createTransport: () => relay } }));
vi.mock("./email", async (original) => ({ ...(await original<typeof import("./email")>()), sendEmail: (...args: any[]) => gmail(...args) }));
vi.mock("./db", () => ({
  getDb: async () => db, getLeadById: vi.fn(async () => undefined), getWebinarById: vi.fn(async () => undefined), getWebinarSessionById: vi.fn(async () => undefined),
  getSmsTemplate: vi.fn(async () => ({ isActive: true, emailSubject: "Soon", body: "Soon" })), logActivity: vi.fn(async () => {}),
}));

import { bulkUsage } from "./bulkEmail";
import { processPendingReminders, sendEmail } from "./emailService";

const mail = { to: "ann@example.com", subject: "Your list", body: "<p>Hi</p>", realEstate: true };
const signup = { id: 5, type: "registration_confirmation", subject: "Your list", body: "Hi", attachmentUrl: null, leadId: 7, webinarId: 0, leadEmail: "ann@example.com", leadType: "real_estate" };

beforeEach(() => {
  db = fakeDb; relayOn = true; queue = []; answers = []; queries.length = 0; updates.length = 0;
  relay.sendMail.mockReset().mockResolvedValue({}); relay.close.mockReset(); gmail.mockReset().mockResolvedValue(undefined);
  vi.spyOn(console, "log").mockImplementation(() => {}); vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("real estate email", () => {
  it("goes out from the bulk sender's address, not Gmail", async () => {
    expect(await sendEmail(mail)).toBe(true);
    expect(relay.sendMail.mock.calls[0][0]).toMatchObject({ from: "Scott Boerstra <scott@example.com>", replyTo: "replies@example.com", to: "ann@example.com", html: "<p>Hi</p>" });
    expect(relay.close).toHaveBeenCalled();
    expect(gmail).not.toHaveBeenCalled();
  });

  it("falls back to Gmail when the bulk sender is off", async () => {
    relayOn = false;
    expect(await sendEmail(mail)).toBe(true);
    expect(relay.sendMail).not.toHaveBeenCalled();
    expect(gmail).toHaveBeenCalledTimes(1);
  });

  it("falls back to Gmail when the relay refuses mail, and shows why in Settings", async () => {
    relay.sendMail.mockRejectedValue(Object.assign(new Error("daily limit"), { responseCode: 451 }));
    expect(await sendEmail(mail)).toBe(true);
    expect(gmail).toHaveBeenCalledTimes(1);
    expect(updates).toContainEqual({ lastError: "daily limit" });
  });

  it("doesn't send a second copy when only this address was refused", async () => {
    relay.sendMail.mockRejectedValue(Object.assign(new Error("no such user"), { responseCode: 550, response: "550 no such user" }));
    expect(await sendEmail(mail)).toBe(false);
    expect(gmail).not.toHaveBeenCalled();
  });

  it("leaves other email on Gmail", async () => {
    await sendEmail({ ...mail, realEstate: undefined });
    expect(relay.sendMail).not.toHaveBeenCalled();
    expect(gmail).toHaveBeenCalledTimes(1);
  });
});

describe("queued emails", () => {
  it("sends a real estate page's confirmation through the bulk sender", async () => {
    queue = [signup];
    expect(await processPendingReminders()).toBe(1);
    expect(relay.sendMail).toHaveBeenCalledTimes(1);
    expect(updates).toContainEqual(expect.objectContaining({ status: "sent" }));
  });

  it("keeps mortgage, untyped and webinar emails on Gmail", async () => {
    queue = [
      { ...signup, leadType: "mortgage" }, { ...signup, leadType: null },
      { ...signup, webinarId: 3 }, { ...signup, type: "reminder_24h", webinarId: 3 },
    ];
    expect(await processPendingReminders()).toBe(4);
    expect(relay.sendMail).not.toHaveBeenCalled();
    expect(gmail).toHaveBeenCalledTimes(4);
  });
});

describe("bulkUsage", () => {
  it("counts sign-up and saved-homes emails with the campaigns", async () => {
    db = proxy;
    answers = [[200, "2026-12-29T05:00:00Z"], [12, "2026-12-29T03:00:00Z"], [3, null]];
    expect(await bulkUsage(new Date("2026-12-29T08:00:00Z"))).toEqual({ sent: 215, oldestSentAt: new Date("2026-12-29T03:00:00Z") });
    expect(queries.map((q) => q.match(/from `(\w+)`/)?.[1])).toEqual(["campaign_recipients", "email_reminders", "lead_favorite_links"]);
  });
});
