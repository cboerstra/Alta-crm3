import { describe, expect, it } from "vitest";
import { decodeTextFile, parseCampaignScript, usePriceWording } from "@shared/campaignScript";
import { planPageCopy } from "@shared/pageCopy";

const SCRIPT = `CAMPAIGN TEXT FILE — one file per campaign
================================================
- One field per line: Label: value

SHARED — used on both the ad and the landing page
--------------------------------------------------
Price wording: $350K or less
Tagline: Big homes, little prices.


AD — the campaign (Meta ad)
----------------------------
Campaign name: Davis Under $350K
  [Where it shows: campaign list in the CRM only]
Headline: Free list of 20+ homes $350k or less
Primary text: 20+ Homes in Davis County: under $400,000 and active today.
Big homes-Little prices. Get instant access now.
  [Where it shows: the ad body text
   above the image: always]
Description:
CTA: Learn More
Daily budget: $30/day
Campaign ends: Jan 9, 2027
Location: Ogden + Brigham City, 10-mile radius
Placements: Facebook + Instagram Feed


LANDING PAGE — the page the ad points to
-----------------------------------------
Destination page: 88
Destination URL: https://homes.example/lp/davis-homes
Eyebrow: DAVIS COUNTY, UTAH · ACTIVE TODAY
Headline (H1): 20+ HOMES OVER 2,000 SQ FT — ALL $400K OR LESS
Hero subhead: Big homes, little prices — all across Davis County.
Locked count: Plus 17 more homes waiting — unlock the full list.
Form heading: Unlock the Full List
Form text: Enter your info & unlock 20+ Davis County homes.
Form button: GET ACCESS
Form fine print: No spam.
Freshness line: List updated every morning


COPY ON THE IMAGES — the exact lines on every creative
--------------------------------------------------------
Headline: ignored
CTA: ALSO IGNORED

CREATIVES — the four images / video for this campaign
------------------------------------------------------
Portrait image (1080x1350): /uploads/a.jpg
Instagram image (1080x1920):
  [Not built yet — leave blank until there is one]
Reel (1080x1920 MP4):
Square image (1080x1080): /uploads/b.jpg

All four creatives use the same wording from this file: "$350K or less"
and "unlock the full list".
`;

describe("reading a campaign text file", () => {
  const script = parseCampaignScript(SCRIPT);

  it("fills the ad from it", () => {
    expect(script.errors).toEqual([]);
    expect(script.ad).toEqual({
      name: "Davis Under $350K",
      headline: "Free list of 20+ homes $350K or less",
      primaryText: "20+ Homes in Davis County: $350K or less and active today. Big homes-Little prices. Get instant access now.",
      callToAction: "LEARN_MORE",
      dailyBudget: "30",
      endDate: "2027-01-09",
      areas: [expect.objectContaining({ name: "Ogden", radius: 15 }), expect.objectContaining({ name: "Brigham City", radius: 15 })],
      platforms: ["facebook", "instagram"],
      imageUrl: "/uploads/a.jpg",
      squareImageUrl: "/uploads/b.jpg",
    });
  });

  it("fills the landing page from it, with the same price wording", () => {
    expect(script.pageId).toBe(88);
    expect(script.pageSlug).toBe("davis-homes");
    expect(script.page).toMatchObject({
      priceWording: "$350K or less",
      eyebrow: "DAVIS COUNTY, UTAH · ACTIVE TODAY",
      headline: "20+ HOMES OVER 2,000 SQ FT — ALL $350K OR LESS",
      formButton: "GET ACCESS",
    });
    expect(script.page).not.toHaveProperty("sectionSubhead");
  });

  it("says what it changed or couldn't use, and nothing about the notes in the file", () => {
    expect(script.notes).toEqual([
      expect.stringMatching(/10 miles.*15/),
      expect.stringMatching(/Feed.*Stories and Reels/),
      expect.stringMatching(/Price wording.*Headline, Primary text, Headline \(H1\)/),
    ]);
  });

  it("points out a misspelled label, an unknown town and a tagline that isn't used", () => {
    const notes = parseCampaignScript(SCRIPT.replace("Form button:", "Form buton:").replace("Brigham City", "Atlantis")
      .replace("Tagline: Big homes, little prices.", "Tagline: Room to grow.")).notes.join("\n");
    expect(notes).toContain("Form buton");
    expect(parseCampaignScript(SCRIPT.replace("Form button:", "Form buton:")).page.formText).toBe("Enter your info & unlock 20+ Davis County homes.");
    expect(notes).toContain("Atlantis");
    expect(notes).toContain("Room to grow.");
  });

  it("refuses rate claims and files that aren't a campaign text file", () => {
    for (const claim of ["Rates from 5.99%", "Low interest rate today", "5% APR"]) {
      expect(parseCampaignScript(SCRIPT.replace("Form fine print: No spam.", `Form fine print: ${claim}`)).errors[0]).toMatch(/rate/i);
    }
    expect(parseCampaignScript("Dear Scott, here are the notes: hello").errors).toHaveLength(1);
  });

  it("leaves dollar amounts that aren't the price alone", () => {
    const { ad } = parseCampaignScript(SCRIPT.replace("Description:", "Description: Up to $15,000 in help, homes over $200K"));
    expect(ad.adDescription).toBe("Up to $15,000 in help, homes over $200K");
  });

  it("fits the price into the sentence around it", () => {
    expect(usePriceWording("Homes under $400,000, updated daily", "$350K or less")).toBe("Homes $350K or less, updated daily");
    expect(usePriceWording("All Under $400K or Less Today", "$350K or less")).toBe("All $350K or less Today");
    expect(usePriceWording("All $350K or Less", "$350K or less")).toBe("All $350K or Less");
  });

  it("reads files saved by Notepad in an older encoding", () => {
    expect(decodeTextFile(new Uint8Array([0x41, 0x20, 0xb7]))).toBe("A ·");
    expect(decodeTextFile(new TextEncoder().encode("\uFEFFA — ·"))).toBe("A — ·");
    expect(decodeTextFile(new Uint8Array([0xff, 0xfe, 0x41, 0x00, 0x14, 0x20]))).toBe("A—");
  });
});

const PAGE = `<html><head><title>30+ Homes $400K or Less</title><style>.eyebrow { color: red }</style></head><body>
<!-- <h1>old</h1> -->
<div class="top eyebrow">WEBER COUNTY</div>
<h1><span class="lime">30+ HOMES</span> OVER 2,000 SQ FT<br>ALL $400K OR LESS</h1>
<p class="hero-sub">Big homes, little prices — all across Davis County.</p>
<div class="homes"><div class="price">$350,000</div></div>
<div class="locked-count">Plus <strong>29 more homes</strong> waiting.</div>
<p>Homes under $400K, updated daily.</p>
<div class="form-card"><h2>Unlock the <span>Full List</span></h2>
<p>Old words</p>
<form data-alta-form=""><label>Email</label><button type="submit">GO</button></form>
<p class="fine-print">No spam.</p></div>
<script>var s = "<h1>under $400K</h1>";</script></body></html>`;

describe("putting the file's wording on the landing page", () => {
  const { page: copy } = parseCampaignScript(SCRIPT);
  const fields = { headline: "Old", subheadline: null, bodyText: "Body", ctaText: "Go" };
  const plan = planPageCopy({ html: PAGE, fields }, copy);

  it("changes only the words, keeping the page's styling", () => {
    expect(plan.html).toBe(PAGE
      .replace("$400K or Less</title>", "$350K or less</title>")
      .replace("WEBER COUNTY", "DAVIS COUNTY, UTAH · ACTIVE TODAY")
      .replace('<span class="lime">30+ HOMES</span> OVER 2,000 SQ FT<br>ALL $400K', '<span class="lime">20+ HOMES</span> OVER 2,000 SQ FT<br>ALL $350K')
      .replace("<strong>29 more homes</strong> waiting.", "<strong>17 more homes</strong> waiting — unlock the full list.")
      .replace("Homes under $400K, updated", "Homes $350K or less, updated")
      .replace("Old words", "Enter your info &amp; unlock 20+ Davis County homes.")
      .replace(">GO<", ">GET ACCESS<"));
  });

  it("lists each change, and the lines the page has no place for", () => {
    expect(plan.changes).toContainEqual({ label: "Eyebrow", from: "WEBER COUNTY", to: "DAVIS COUNTY, UTAH · ACTIVE TODAY" });
    expect(plan.changes.map((c) => c.label)).not.toContain("Form heading");
    expect(plan.missing).toEqual(["Freshness line"]);
  });

  it("keeps the page's own settings in step", () => {
    expect(plan.fields).toEqual({ headline: copy.headline, subheadline: copy.heroSubhead, ctaText: "GET ACCESS" });
  });

  it("changes nothing the second time", () => {
    const again = planPageCopy({ html: plan.html!, fields: { ...fields, ...plan.fields } }, copy);
    expect(again.html).toBe(plan.html);
    expect(again.changes).toEqual([]);
    expect(again.fields).toEqual({});
  });

  it("fills a page with no uploaded file through its settings", () => {
    const plain = planPageCopy({ html: null, fields }, copy);
    expect(plain.html).toBeNull();
    expect(plain.fields).toEqual({ headline: copy.headline, subheadline: copy.heroSubhead, bodyText: copy.formText, ctaText: "GET ACCESS" });
    expect(plain.missing).toContain("Eyebrow");
  });

  it("doesn't touch a line that holds a picture", () => {
    const html = PAGE.replace("WEBER COUNTY", '<svg><use href="#x"/></svg>Quiz');
    const kept = planPageCopy({ html, fields }, copy);
    expect(kept.html).toContain("</svg>Quiz");
    expect(kept.missing).toContain("Eyebrow");
  });
});
