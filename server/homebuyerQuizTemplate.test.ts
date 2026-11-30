// The Homebuyer Quiz from altamortgagegroup.net, offered as a landing page
// template. The quiz is an uploaded-HTML page: the CRM's own lead form is
// dropped in at {{alta_form}}, which sits inside the "you passed" block, so the
// form only appears once a visitor passes.

import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { SYSTEM_TEMPLATES, templateFormEmbedded } from "./marketingTemplates";
import { consentSatisfied } from "../shared/landingConsent";

const template = SYSTEM_TEMPLATES.find((t) => t.key === "homebuyer-quiz");
const publicDir = join(process.cwd(), "client", "public");
const htmlPath = join(publicDir, "landing-templates", "homebuyer-quiz.html");
const html = existsSync(htmlPath) ? readFileSync(htmlPath, "utf8") : "";

describe("homebuyer quiz template", () => {
  it("is a built-in template pointing at the quiz page", () => {
    expect(template).toBeDefined();
    expect(template).toMatchObject({
      name: "Homebuyer Quiz",
      category: "purchase",
      backgroundHtmlUrl: "/landing-templates/homebuyer-quiz.html",
      conversionEventName: "Lead",
      isSystem: true,
    });
  });

  it("asks for name, email and phone, and requires consent", () => {
    expect(template?.enabledFields).toEqual(
      expect.arrayContaining(["firstName", "lastName", "email", "phone", "optIn", "requireConsent"]),
    );
  });

  it("puts the CRM form inside the page, not over it", () => {
    expect(templateFormEmbedded("homebuyer-quiz")).toBe(true);
    expect(templateFormEmbedded("home-value")).toBe(false);
  });
});

describe("homebuyer quiz page", () => {
  it("has one form slot, inside the passed block", () => {
    expect(html.split("{{alta_form}}").length - 1).toBe(1);
    const slot = html.indexOf("{{alta_form}}");
    expect(slot).toBeGreaterThan(html.indexOf('id="pass-block"'));
    expect(slot).toBeLessThan(html.indexOf('id="fail-block"'));
  });

  it("leaves lead capture to the CRM", () => {
    expect(html).not.toContain('id="claim-form"');
    expect(html).not.toContain("/api/leads");
    expect(html).not.toContain("googletagmanager");
  });

  it("loads images that ship with the CRM", () => {
    const srcs = [...html.matchAll(/src="(homebuyer-quiz\/[^"]+)"/g)].map((m) => m[1]);
    expect(srcs.length).toBeGreaterThan(0);
    for (const src of srcs) expect(existsSync(join(publicDir, "landing-templates", src)), src).toBe(true);
  });

  it("states the form and consent in the reward terms", () => {
    expect(html).toContain("submit the claim form on this page");
    expect(html).toContain("by text message and email");
  });
});

describe("required consent on landing page forms", () => {
  const page = { enabledFields: ["firstName", "email", "phone", "optIn", "requireConsent"], smsConsentEnabled: true, showOptIn: false };

  it("blocks a submission without both boxes ticked", () => {
    expect(consentSatisfied(page, { smsConsent: false, contactOptIn: true, phone: "8015550100" })).toBe(false);
    expect(consentSatisfied(page, { smsConsent: true, contactOptIn: false, phone: "8015550100" })).toBe(false);
    expect(consentSatisfied(page, { smsConsent: true, contactOptIn: true, phone: "8015550100" })).toBe(true);
    expect(consentSatisfied(page, { smsConsent: true, contactOptIn: true, phone: " " })).toBe(false);
  });

  it("changes nothing on pages that don't require consent", () => {
    const ordinary = { ...page, enabledFields: ["firstName", "email", "phone", "optIn"] };
    expect(consentSatisfied(ordinary, {})).toBe(true);
  });

  it("only requires the boxes the page actually shows", () => {
    const smsOff = { ...page, smsConsentEnabled: false };
    expect(consentSatisfied(smsOff, { contactOptIn: true })).toBe(true);
    const noPhone = { ...page, enabledFields: ["firstName", "email", "optIn", "requireConsent"] };
    expect(consentSatisfied(noPhone, { contactOptIn: true })).toBe(true);
  });
});
