import { createEmailReminder, getLandingPageLogos } from "./db";
import { FREE_HOME_SEARCH_HEADER } from "./emailBranding";
import { ensureLeadCode, withLeadCode } from "./favorites";

/** Plain text typed in the editor keeps its line breaks once a logo makes the email HTML. */
export function plainTextToHtml(text: string): string {
  if (/<[a-z][\s\S]*>/i.test(text)) return text;
  const escaped = text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  return `<div style="font-family:Arial,sans-serif;font-size:15px;line-height:1.7;color:#333;max-width:600px;">${escaped.replace(/\n/g, "<br>")}</div>`;
}

type ConfirmationPage = {
  id: number;
  hostSite?: string | null;
  webinarId?: number | null;
  logoSize?: number | null;
  confirmationEmailSubject?: string | null;
  confirmationEmailBody?: string | null;
  confirmationPdfUrl?: string | null;
};

/**
 * Queues a landing page's confirmation email, with its logos and PDF. Pages with
 * no subject send none; webinar pages send their own registration emails. Pages
 * on freehomesearchutah.com carry that site's logo instead of the page's own.
 *
 * `resultsUrl` is the results page the form sends the visitor to. Their private
 * link to it goes where the email says {{resultsLink}} (or ?lead={{id}} on a
 * typed-out address), and at the end when the email has neither.
 */
export async function queuePageConfirmation(
  page: ConfirmationPage,
  lead: { id: number; firstName: string; lastName: string },
  resultsUrl?: string | null,
): Promise<void> {
  if (page.webinarId || !page.confirmationEmailSubject) return;
  const template = page.confirmationEmailBody ?? "Thank you for your interest!";
  const typedLink = /\blead=\{\{(?:contact\.)?id\}\}/;
  const code = resultsUrl || typedLink.test(template) ? await ensureLeadCode(lead.id, resultsUrl) : "";
  const resultsLink = resultsUrl ? withLeadCode(resultsUrl, lead.id, code) : "";
  const hasLink = template.includes("{{resultsLink}}") || typedLink.test(template);
  const resolve = (tpl: string) => tpl
    .replace(new RegExp(typedLink, "g"), () => `lead=${lead.id}&k=${code}`)
    .replace(/\{\{(?:contact\.)?id\}\}/g, () => String(lead.id))
    .replace(/\{\{resultsLink\}\}/g, () => resultsLink)
    .replace(/\{\{firstName\}\}/g, () => lead.firstName)
    .replace(/\{\{lastName\}\}/g, () => lead.lastName)
    .replace(/\{\{fullName\}\}/g, () => `${lead.firstName} ${lead.lastName}`);
  const branded = page.hostSite === "freehomesearchutah";
  const logoUrls = branded ? [] : await getLandingPageLogos(page.id);
  const logoHtml = logoUrls.length > 0
    ? `<div style="text-align:center;margin-bottom:16px;">${logoUrls.map(url => `<img src="${url}" alt="" style="height:${page.logoSize ?? 64}px;max-width:100%;object-fit:contain;" />`).join(" ")}</div>`
    : "";
  const linkHtml = resultsLink && !hasLink
    ? `<p style="font-family:Arial,sans-serif;font-size:15px;line-height:1.7;color:#333;max-width:600px;">Your homes and saved favorites: <a href="${resultsLink.replace(/&/g, "&amp;")}">open my list</a></p>`
    : "";
  const body = logoHtml + plainTextToHtml(resolve(template)) + linkHtml;
  await createEmailReminder({
    leadId: lead.id,
    webinarId: 0,
    type: "registration_confirmation",
    scheduledAt: new Date(),
    subject: resolve(page.confirmationEmailSubject),
    body: branded
      ? `<div style="max-width:600px;margin:0 auto">${FREE_HOME_SEARCH_HEADER}<div style="padding:22px 18px">${body}</div></div>`
      : body,
    attachmentUrl: page.confirmationPdfUrl ?? undefined,
  });
}
