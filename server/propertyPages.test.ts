import { describe, expect, it } from "vitest";
import { leadTypeForPage } from "@shared/leadType";
import {
  directionsUrl, equityListingUrl, homeFacts, listingLink, propertyPageSlug, streetViewUrl, tokenFromSlug,
} from "@shared/propertyPage";
import { newToken } from "./propertyPages";
import { homeInput } from "./routers/propertyPages";

const home = {
  kind: "home", status: "active", mlsNumber: "2194767", address: "1 Main St", price: 1, beds: null, baths: 2.5, sqft: null,
  acres: null, details: "", listingBroker: "", listingUrl: "", photoUrl: null, useStreetView: true,
};

describe("property page links", () => {
  it("round-trips a token through its slug, in characters the website's forwarding keeps", () => {
    const token = newToken();
    expect(propertyPageSlug(token)).toMatch(/^[a-z0-9-]+$/);
    expect(tokenFromSlug(propertyPageSlug(token))).toBe(token);
  });

  it("leaves ordinary landing pages alone", () => {
    for (const slug of ["homes-in-ogden", "homes-", "homes-abc123", `homes-${"g".repeat(32)}`, undefined]) {
      expect(tokenFromSlug(slug)).toBeNull();
    }
  });

  it("builds Equity links, which need the right listing type", () => {
    expect(equityListingUrl("2194767", "home")).toBe("https://scott-boerstra.equity.us/property_listing/2194767/mlsname/WFRMLS/ltype/res/home");
    expect(equityListingUrl("2208630", "land")).toContain("/ltype/land/");
    expect(listingLink({ mlsNumber: "2194767", listingUrl: "https://example.com/x", kind: "home" })).toBe("https://example.com/x");
    expect(listingLink({ mlsNumber: null, listingUrl: null, kind: "home" })).toBeNull();
  });

  it("encodes addresses", () => {
    const address = "1 Main St #2 & Co";
    expect(new URL(streetViewUrl(address, "k")).searchParams.get("location")).toBe(address);
    expect(new URL(directionsUrl(address)).searchParams.get("destination")).toBe(address);
  });
});

describe("home details", () => {
  it("lists only what is known", () => {
    expect(homeFacts({ beds: 1, baths: 2.5, sqft: 2100, acres: 0.25 })).toBe("1 bed · 2.5 baths · 2,100 sq ft · 0.25 acres");
    expect(homeFacts({ acres: 1.19 })).toBe("1.19 acres");
    expect(homeFacts({})).toBe("");
  });

  it("stores blanks as empty and rejects unsafe links", () => {
    expect(homeInput.parse(home)).toMatchObject({ details: null, listingUrl: null, listingBroker: null });
    expect(homeInput.safeParse({ ...home, listingUrl: "javascript:alert(1)" }).success).toBe(false);
    expect(homeInput.safeParse({ ...home, photoUrl: "https://elsewhere.example/a.jpg" }).success).toBe(false);
    expect(homeInput.safeParse({ ...home, mlsNumber: "21-94" }).success).toBe(false);
  });
});

describe("leadTypeForPage", () => {
  it("follows the landing page's type", () => {
    expect(leadTypeForPage("prospective_re_client")).toBe("real_estate");
    expect(leadTypeForPage("past_mortgage")).toBe("mortgage");
    expect(leadTypeForPage(null)).toBeNull();
  });
});
