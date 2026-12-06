/**
 * Where the CRM lead form goes inside an uploaded landing-page HTML file.
 * Plain string work, so it runs (and is tested) without a browser.
 */

export const ALTA_FORM_TOKEN = "{{alta_form}}";
export const FORM_MOUNT = '<div id="alta-crm-form-mount"></div>';

/** True when the HTML has its own <form data-alta-form>, wired to the CRM by Integrate Code. */
export function hasIntegratedForm(html: string): boolean {
  return /<form\b[^>]*\sdata-alta-form(?=[\s=>/])/i.test(html);
}

/** True when Smart HTML Import has already swapped the page's form for the CRM form placeholder. */
export function hasSmartImportPlaceholder(html: string): boolean {
  return html.includes(ALTA_FORM_TOKEN) || html.includes("alta-crm-form-shell");
}

/**
 * The HTML with a mount point for the CRM form, or with no CRM form at all when
 * the lead form is off, floats above the page as a card, or the page already has
 * its own form wired by Integrate Code (a second form would duplicate it).
 */
export function placeFormMount(html: string, opts: { formEnabled: boolean; htmlBehindCard: boolean }): string {
  const showCrmForm = opts.formEnabled && !opts.htmlBehindCard && !hasIntegratedForm(html);
  if (!showCrmForm) return html.split(ALTA_FORM_TOKEN).join("");
  if (html.includes(ALTA_FORM_TOKEN)) return html.split(ALTA_FORM_TOKEN).join(FORM_MOUNT);
  const withMount = html.replace(/<\/body>/i, `${FORM_MOUNT}</body>`);
  return withMount.includes(FORM_MOUNT) ? withMount : withMount + FORM_MOUNT;
}
