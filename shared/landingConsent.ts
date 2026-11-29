/**
 * "Require consent" for landing page forms.
 *
 * A page opts in by listing "requireConsent" in its enabledFields (no schema
 * change needed). It then accepts a submission only when every consent box the
 * page shows is ticked: the SMS box (shown when SMS consent is on and the page
 * asks for a phone number, which must then be filled in) and the opt-in box.
 * Pages without the flag behave exactly as before.
 *
 * Used by the public form to enable its button and by the server to refuse a
 * submission that skipped the boxes.
 */
export type ConsentPage = {
  enabledFields?: unknown;
  smsConsentEnabled?: boolean | null;
  showOptIn?: boolean | null;
};

export type ConsentGiven = {
  smsConsent?: boolean;
  contactOptIn?: boolean;
  phone?: string | null;
};

export const REQUIRE_CONSENT_FIELD = "requireConsent";

export function consentSatisfied(page: ConsentPage, given: ConsentGiven): boolean {
  const fields = Array.isArray(page.enabledFields) ? (page.enabledFields as string[]) : [];
  if (!fields.includes(REQUIRE_CONSENT_FIELD)) return true;

  const asksSms = (page.smsConsentEnabled ?? true) && fields.includes("phone");
  const asksOptIn = fields.includes("optIn") || !!page.showOptIn;

  const smsOk = !asksSms || (given.smsConsent === true && !!given.phone?.trim());
  const optInOk = !asksOptIn || given.contactOptIn === true;
  return smsOk && optInOk;
}
