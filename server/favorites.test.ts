import { describe, expect, it, vi } from "vitest";
vi.mock("./db", () => ({ getDb: vi.fn(), getLeadById: vi.fn(), logActivity: vi.fn() }));
vi.mock("./adminAlerts", () => ({ alertAdminsOfLead: vi.fn() }));
vi.mock("./emailService", () => ({ sendEmail: vi.fn() }));
vi.mock("./websites", () => ({ isWebsiteOrigin: async (o: string) => o === "https://freehomesearchutah.com" || o === "https://altamortgagecrm.net" }));

import { favoriteInput, favoritesEmail, resultsPageUrl, withLeadCode } from "./favorites";

const home = { mls: "2191471", address: "415 Jackson Ave, Ogden, UT 84404", price: "389900", broker: "ERA Brokers Consolidated (Ogden)", favorite: "true" };

describe("favorites", () => {
  it("only gives private links to results pages on our own websites", async () => {
    expect(await resultsPageUrl("https://freehomesearchutah.com/weber-homes/?lead=9&k=x&a=1#top")).toBe("https://freehomesearchutah.com/weber-homes/?a=1");
    for (const bad of ["https://evil.example/weber-homes/", "http://freehomesearchutah.com/", "https://altamortgagecrm.net/uploads/1.html", "/thanks", "javascript:1", undefined, 5]) {
      expect(await resultsPageUrl(bad)).toBeNull();
    }
    expect(withLeadCode("https://freehomesearchutah.com/weber-homes/?a=1", 12, "abc")).toBe("https://freehomesearchutah.com/weber-homes/?a=1&lead=12&k=abc");
  });

  it("reads what the results page sends", () => {
    expect(favoriteInput.parse(home)).toEqual({ ...home, price: 389900, favorite: true });
    expect(favoriteInput.parse({ ...home, favorite: "false", price: "", broker: "" })).toMatchObject({ favorite: false, price: null, broker: null });
  });

  it("accepts every brokerage on the page, colons included", () => {
    expect(favoriteInput.parse({ ...home, broker: "Iconic: Realty Network, LLP" }).broker).toBe("Iconic: Realty Network, LLP");
  });

  it("refuses links and markup, which would end up in an email", () => {
    for (const address of ["see https://evil.example now", "<b>hello</b>", "x"]) {
      expect(favoriteInput.safeParse({ ...home, address }).success).toBe(false);
    }
    expect(favoriteInput.safeParse({ ...home, mls: "" }).success).toBe(false);
  });

  it("lists homes with courtesy-of lines, the license and both links", () => {
    const row = { id: 1, leadId: 12, mls: "2191471", address: home.address, price: 389900, broker: home.broker, favoritedAt: new Date(), removedAt: null };
    const { subject, body } = favoritesEmail("<Test>", [row, { ...row, id: 2, mls: "2208244" }], "https://a.b/?lead=12&k=c", "https://a.b/stop?k=c");
    expect(subject).toBe("Your 2 saved homes");
    expect(body.indexOf("fhsu-logo.png")).toBeLessThan(body.indexOf("Hi "));
    expect(body).not.toContain("equity-logo");
    for (const text of ["Hi &lt;Test&gt;", "$389,900", "MLS #2208244", "Courtesy of ERA Brokers", "5452345-SA00", "https://a.b/?lead=12&amp;k=c", "https://a.b/stop?k=c"]) {
      expect(body).toContain(text);
    }
  });
});
