// Landing pages can live on our other websites (freehomesearchutah.com and
// altamortgagegroup.net). Those sites forward /lp/ to the CRM and add
// <base href="https://altamortgagecrm.net/">, so the page's own files load
// from the CRM while the address bar stays on the website.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  ALTA_WEBSITE_SITE_KEY,
  HOMEBUYER_QUIZ_TEMPLATE_KEY,
  quizAvailableOn,
  sameOriginUrl,
  templateBaseUrl,
} from "../shared/landingHosts";
import { siteKeyFor } from "./websites";

const read = (p: string) => readFileSync(join(process.cwd(), p), "utf8");

describe("quiz host sites", () => {
  it("uses the same key Settings → Websites would give altamortgagegroup.net", () => {
    expect(ALTA_WEBSITE_SITE_KEY).toBe(siteKeyFor("https://www.altamortgagegroup.net"));
  });

  it("offers the quiz on altamortgagegroup.net and freehomesearchutah.com only", () => {
    expect(quizAvailableOn(ALTA_WEBSITE_SITE_KEY)).toBe(true);
    expect(quizAvailableOn("freehomesearchutah")).toBe(true);
    expect(quizAvailableOn("altamortgagecrm")).toBe(false);
    expect(quizAvailableOn(undefined)).toBe(false);
  });

  it("names the quiz template", () => {
    expect(HOMEBUYER_QUIZ_TEMPLATE_KEY).toBe("homebuyer-quiz");
  });

  it("adds altamortgagegroup.net to the websites list on startup", () => {
    expect(read("server/db.ts")).toMatch(
      /INSERT IGNORE INTO websites[^"]*'altamortgagegroupnet', 'altamortgagegroup\.net', 'https:\/\/www\.altamortgagegroup\.net'/,
    );
  });
});

describe("pages served through another website", () => {
  it("keeps navigation on the website, not the CRM address in <base>", () => {
    expect(sameOriginUrl("/lp/quiz/thanks", "https://freehomesearchutah.com")).toBe(
      "https://freehomesearchutah.com/lp/quiz/thanks",
    );
  });

  it("loads template files from the CRM when the page has a <base> tag", () => {
    expect(templateBaseUrl("/landing-templates/homebuyer-quiz.html", "https://altamortgagecrm.net/")).toBe(
      "https://altamortgagecrm.net/landing-templates/homebuyer-quiz.html",
    );
  });

  it("leaves uploaded (absolute) HTML addresses alone", () => {
    expect(templateBaseUrl("https://cdn.example.com/a/page.html", "https://altamortgagecrm.net/")).toBe(
      "https://cdn.example.com/a/page.html",
    );
  });

  it("is what the public landing page uses", () => {
    const src = read("client/src/pages/PublicLandingPage.tsx");
    expect(src).toContain("navigate(sameOriginUrl(`/lp/${params.slug}/thanks`, window.location.origin))");
    expect(src).toContain("templateBaseUrl((page as any)?.backgroundHtmlUrl, document.baseURI)");
  });
});

describe("creating a quiz page", () => {
  it("lets a page made from a template choose its website", () => {
    const src = read("server/routers/templates.ts");
    expect(src).toMatch(/hostSite: z\.string\(\)\.min\(1\)\.max\(64\)\.optional\(\)/);
    expect(src).toContain("hostSite: input.hostSite ?? CRM_SITE_KEY");
  });

  it("offers the quiz in Landing Pages → Create Page once the site is chosen", () => {
    const src = read("client/src/pages/LandingPages.tsx");
    expect(src).toContain("quizAvailableOn(form.hostSite)");
    expect(src).toContain("Homebuyer Quiz");
  });
});

describe("cross-site headers", () => {
  it("tells browsers the CRM's files differ by which website asked", () => {
    expect(read("server/_core/index.ts")).toMatch(/res\.vary\("Origin"\);\s*let allowed = false;/);
  });
});
