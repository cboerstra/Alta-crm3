import { createEmailReminder, getLandingPageLogos } from "./db";

/** Plain text typed in the editor keeps its line breaks once a logo makes the email HTML. */
export function plainTextToHtml(text: string): string {
  if (/<[a-z][\s\S]*>/i.test(text)) return text;
  const escaped = text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  return `<div style="font-family:Arial,sans-serif;font-size:15px;line-height:1.7;color:#333;max-width:600px;">${escaped.replace(/\n/g, "<br>")}</div>`;
}

type ConfirmationPage = {
  id: number;
  webinarId?: number | null;
  logoSize?: number | null;
  confirmationEmailSubject?: string | null;
  confirmationEmailBody?: string | null;
  confirmationPdfUrl?: string | null;
};

/**
 * Queues a landing page's confirmation email, with its logos and PDF. Pages with
 * no subject send none; webinar pages send their own registration emails.
 */
export async function queuePageConfirmation(
  page: ConfirmationPage,
  lead: { id: number; firstName: string; lastName: string },
): Promise<void> {
  if (page.webinarId || !page.confirmationEmailSubject) return;
  const resolve = (tpl: string) => tpl
    .replace(/\{\{firstName\}\}/g, () => lead.firstName)
    .replace(/\{\{lastName\}\}/g, () => lead.lastName)
    .replace(/\{\{fullName\}\}/g, () => `${lead.firstName} ${lead.lastName}`);
  const logoUrls = await getLandingPageLogos(page.id);
  const logoHtml = logoUrls.length > 0
    ? `<div style="text-align:center;margin-bottom:16px;">${logoUrls.map(url => `<img src="${url}" alt="" style="height:${page.logoSize ?? 64}px;max-width:100%;object-fit:contain;" />`).join(" ")}</div>`
    : "";
  await createEmailReminder({
    leadId: lead.id,
    webinarId: 0,
    type: "registration_confirmation",
    scheduledAt: new Date(),
    subject: resolve(page.confirmationEmailSubject),
    body: logoHtml + plainTextToHtml(resolve(page.confirmationEmailBody ?? "Thank you for your interest!")),
    attachmentUrl: page.confirmationPdfUrl ?? undefined,
  });
}
