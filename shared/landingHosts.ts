/**
 * Landing pages hosted on our other websites.
 *
 * freehomesearchutah.com and altamortgagegroup.net forward /lp/ to the CRM and
 * add <base href="https://altamortgagecrm.net/"> so the page's scripts and API
 * calls reach the CRM. Navigation must ignore that <base> so the visitor stays
 * on the website's address; template files, which live on the CRM, resolve
 * against it on purpose.
 */

/** websites.siteKey of altamortgagegroup.net (what Settings → Websites derives from its address). */
export const ALTA_WEBSITE_SITE_KEY = "altamortgagegroupnet";

export const HOMEBUYER_QUIZ_TEMPLATE_KEY = "homebuyer-quiz";

/** Websites the Homebuyer Quiz is offered on when creating a landing page. */
export const QUIZ_HOST_SITES: readonly string[] = [ALTA_WEBSITE_SITE_KEY, "freehomesearchutah"];

export function quizAvailableOn(siteKey: string | null | undefined): boolean {
  return !!siteKey && QUIZ_HOST_SITES.includes(siteKey);
}

/**
 * A full address on the current site. history.pushState resolves a bare path
 * against <base>, which on a forwarding website is another origin and throws.
 */
export function sameOriginUrl(path: string, origin: string): string {
  return new URL(path, origin).toString();
}

/** The address relative files in an HTML template resolve against. */
export function templateBaseUrl(htmlUrl: string | null | undefined, documentBase: string): string {
  return new URL(htmlUrl || documentBase, documentBase).toString();
}
