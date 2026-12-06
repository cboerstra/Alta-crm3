import { describe, expect, it } from "vitest";
import { FORM_MOUNT, hasIntegratedForm, hasSmartImportPlaceholder, placeFormMount } from "@shared/embeddedForm";

const page = (body: string) => `<!doctype html><html><head></head><body>${body}</body></html>`;
const wired = page('<form data-alta-form data-api-key="k"><input name="email"></form>');

describe("hasIntegratedForm", () => {
  it("spots a form wired by Integrate Code", () => {
    expect(hasIntegratedForm(wired)).toBe(true);
    expect(hasIntegratedForm(page('<form class="x" data-alta-form="">'))).toBe(true);
  });
  it("ignores plain forms and look-alike attributes", () => {
    expect(hasIntegratedForm(page('<form id="fsbo-form" method="post">'))).toBe(false);
    expect(hasIntegratedForm(page('<div data-alta-form></div>'))).toBe(false);
    expect(hasIntegratedForm(page('<form data-alta-formatted>'))).toBe(false);
  });
});

describe("hasSmartImportPlaceholder", () => {
  it("spots the placeholder Smart HTML Import puts where the form was", () => {
    expect(hasSmartImportPlaceholder(page('<div class="alta-crm-form-shell">\n  {{alta_form}}\n</div>'))).toBe(true);
    expect(hasSmartImportPlaceholder(page("{{alta_form}}"))).toBe(true);
    expect(hasSmartImportPlaceholder(wired)).toBe(false);
  });
});

describe("placeFormMount", () => {
  const on = { formEnabled: true, htmlBehindCard: false };

  it("puts the CRM form at the placeholder", () => {
    const out = placeFormMount(page("<p>a</p>{{alta_form}}<p>b</p>"), on);
    expect(out).toContain(`<p>a</p>${FORM_MOUNT}<p>b</p>`);
    expect(out).not.toContain("{{alta_form}}");
  });

  it("adds the CRM form at the end when there is no placeholder", () => {
    expect(placeFormMount(page("<p>a</p>"), on)).toContain(`<p>a</p>${FORM_MOUNT}</body>`);
  });

  it("adds no CRM form when the page has its own form wired by Integrate Code", () => {
    const out = placeFormMount(wired, on);
    expect(out).not.toContain(FORM_MOUNT);
    expect(out).toContain("data-alta-form");
  });

  it("adds no CRM form when the lead form is off or floats as a card, and drops the placeholder", () => {
    for (const opts of [{ formEnabled: false, htmlBehindCard: false }, { formEnabled: true, htmlBehindCard: true }]) {
      const out = placeFormMount(page("<p>a</p>{{alta_form}}"), opts);
      expect(out).not.toContain(FORM_MOUNT);
      expect(out).not.toContain("{{alta_form}}");
    }
  });
});
