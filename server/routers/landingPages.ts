import { z } from "zod";
import { protectedProcedure, publicProcedure, router } from "../_core/trpc";
import {
  createLandingPage, getLandingPages, getLandingPagesWithLeadCount, getLandingPageBySlug,
  getLandingPageById, updateLandingPage, deleteLandingPage,
  getWebinarById, getWebinarSessions,
} from "../db";
import { storagePut } from "../storage";
import { nanoid } from "nanoid";
import { TRPCError } from "@trpc/server";
import { LANDING_PURPOSES } from "@shared/homeSearch";
import { PAGE_LINES, type PageCopy } from "@shared/campaignScript";
import { planPageCopy } from "@shared/pageCopy";
import { readUploadedHtml, saveUploadedHtml } from "../uploadedHtml";
import { basePageSlugTaken, getSearchHomes, getStaffBasePage } from "../propertyPages";

type SearchFields = { purpose?: string | null; pageType?: string | null; basePageId?: number | null };

/** A Home Filter Search page is for real estate clients and needs a base page to take its homes from. */
async function assertSearchPage(page: SearchFields) {
  if (page.purpose !== "home_search") return;
  if (page.pageType !== "prospective_re_client") {
    throw new TRPCError({ code: "BAD_REQUEST", message: "Home Filter Search is only for Prospective RE Client pages" });
  }
  if (!page.basePageId || !(await getStaffBasePage(page.basePageId))) {
    throw new TRPCError({ code: "BAD_REQUEST", message: "Choose which base page's homes to show" });
  }
}

const copyLine = z.string().max(2000).optional();
const pageCopyInput = z.object({
  id: z.number(),
  copy: z.object({
    priceWording: z.string().max(80).optional(),
    ...(Object.fromEntries(Object.keys(PAGE_LINES).map((line) => [line, copyLine])) as Record<keyof typeof PAGE_LINES, typeof copyLine>),
  }),
});

/** What a campaign text file's wording would change on a page. */
async function planCopyFor(id: number, copy: PageCopy) {
  const page = await getLandingPageById(id);
  if (!page) throw new TRPCError({ code: "NOT_FOUND", message: "Landing page not found" });
  const html = await readUploadedHtml(page.backgroundHtmlUrl);
  return { html, plan: planPageCopy({ html, fields: page }, copy) };
}

async function getLandingPageSessions(webinarId: number) {
  const sessions = await getWebinarSessions(webinarId);
  if (sessions.length > 0) return sessions;

  const webinar = await getWebinarById(webinarId);
  if (!webinar) return [];

  return [{
    id: `webinar-${webinar.id}`,
    webinarId: webinar.id,
    sessionDate: webinar.scheduledAt,
    durationMinutes: webinar.durationMinutes,
    zoomWebinarId: webinar.zoomWebinarId,
    zoomJoinUrl: webinar.zoomJoinUrl,
    replayUrl: webinar.replayUrl,
    label: webinar.title,
    isWebinarDefaultSession: true,
  }];
}

export const landingPagesRouter = router({
  list: protectedProcedure.query(() => getLandingPagesWithLeadCount()),

  getBySlug: publicProcedure
    .input(z.object({ slug: z.string() }))
    .query(async ({ input }) => {
      const page = await getLandingPageBySlug(input.slug);
      if (!page) return null;
      // Also fetch webinar sessions if linked
      let sessions: any[] = [];
      if (page.webinarId) {
        sessions = await getLandingPageSessions(page.webinarId);
      }
      return { ...page, sessions };
    }),

  searchHomes: publicProcedure
    .input(z.object({ slug: z.string().max(128) }))
    .query(async ({ input }) => {
      const page = await getLandingPageBySlug(input.slug);
      if (!page?.isActive || page.purpose !== "home_search" || !page.basePageId) return null;
      return getSearchHomes(page.basePageId);
    }),

  getById: protectedProcedure
    .input(z.object({ id: z.number() }))
    .query(async ({ input }) => {
      const page = await getLandingPageById(input.id);
      if (!page) return null;
      let sessions: any[] = [];
      if (page.webinarId) {
        sessions = await getLandingPageSessions(page.webinarId);
      }
      return { ...page, sessions };
    }),

  create: protectedProcedure
    .input(z.object({
      title: z.string().min(1),
      slug: z.string().min(1).regex(/^[a-z0-9-]+$/, "Slug must be lowercase alphanumeric with hyphens"),
      pageType: z.enum(["re_agent", "past_mortgage", "prospective_mortgage", "prospective_re_client"]).default("prospective_mortgage"),
      purpose: z.enum(LANDING_PURPOSES).default("advertising"),
      basePageId: z.number().nullable().optional(),
      hostSite: z.string().min(1).max(64).default("altamortgagecrm"),
      headline: z.string().optional(),
      subheadline: z.string().optional(),
      bodyText: z.string().optional(),
      ctaText: z.string().optional(),
      campaignTag: z.string().optional(),
      sourceTag: z.string().optional(),
      webinarId: z.number().optional(),
      isActive: z.boolean().default(true),
      accentColor: z.string().optional(),
      textColor: z.string().optional(),
      backgroundHtmlUrl: z.string().optional(),
      enabledFields: z.array(z.string()).optional(),
      optInLabel: z.string().optional(),
      showOptIn: z.boolean().optional(),
      confirmationEmailSubject: z.string().optional(),
      confirmationEmailBody: z.string().optional(),
      formEnabled: z.boolean().optional(),
      smsConsentEnabled: z.boolean().optional(),
      headScripts: z.string().max(20000).optional(),
    }))
    .mutation(async ({ input, ctx }) => {
      const existing = await getLandingPageBySlug(input.slug);
      if (existing) throw new Error("Slug already in use");
      if (await basePageSlugTaken(input.slug)) throw new TRPCError({ code: "CONFLICT", message: "One of your Property Pages already uses that address. Choose a different one." });
      await assertSearchPage(input);
      const id = await createLandingPage({
        ...input,
        createdBy: ctx.user.id,
        enabledFields: input.enabledFields ?? ["firstName", "lastName", "email", "phone"],
      });
      return { id };
    }),

  update: protectedProcedure
    .input(z.object({
      id: z.number(),
      title: z.string().optional(),
      headline: z.string().optional(),
      subheadline: z.string().optional(),
      bodyText: z.string().optional(),
      ctaText: z.string().optional(),
      campaignTag: z.string().optional(),
      sourceTag: z.string().optional(),
      webinarId: z.number().nullable().optional(),
      isActive: z.boolean().optional(),
      accentColor: z.string().optional(),
      textColor: z.string().optional(),
      backgroundHtmlUrl: z.string().nullable().optional(),
      enabledFields: z.array(z.string()).optional(),
      optInLabel: z.string().optional(),
      showOptIn: z.boolean().optional(),
      confirmationEmailSubject: z.string().optional(),
      confirmationEmailBody: z.string().optional(),
      artworkUrl: z.string().nullable().optional(),
      artworkPosition: z.string().optional(),
      confirmationPdfUrl: z.string().nullable().optional(),
      bgOverlayOpacity: z.number().min(0).max(1).optional(),
      logoSize: z.number().min(20).max(300).optional(),
      logoOnHtmlBackground: z.boolean().optional(),
      formEmbedded: z.boolean().optional(),
      pageType: z.enum(["re_agent", "past_mortgage", "prospective_mortgage", "prospective_re_client"]).optional(),
      purpose: z.enum(LANDING_PURPOSES).optional(),
      basePageId: z.number().nullable().optional(),
      hostSite: z.string().min(1).max(64).optional(),
      formEnabled: z.boolean().optional(),
      smsConsentEnabled: z.boolean().optional(),
      headScripts: z.string().max(20000).nullable().optional(),
    }))
    .mutation(async ({ input }) => {
      const { id, ...data } = input;
      if (data.purpose || data.pageType || data.basePageId !== undefined) {
        const current = await getLandingPageById(id);
        await assertSearchPage({
          purpose: data.purpose ?? current?.purpose,
          pageType: data.pageType ?? current?.pageType,
          basePageId: data.basePageId === undefined ? current?.basePageId : data.basePageId,
        });
      }
      await updateLandingPage(id, data as any);
      return { success: true };
    }),

  /** The lines a campaign text file would change on this page. Changes nothing. */
  previewCopy: protectedProcedure.input(pageCopyInput).query(async ({ input }) => {
    const { plan } = await planCopyFor(input.id, input.copy);
    return { changes: plan.changes, missing: plan.missing };
  }),

  /** Puts a campaign text file's wording on this page. An uploaded file is saved as a new one, and the old one is kept. */
  applyCopy: protectedProcedure.input(pageCopyInput).mutation(async ({ input }) => {
    const { html, plan } = await planCopyFor(input.id, input.copy);
    const data: Parameters<typeof updateLandingPage>[1] = { ...plan.fields };
    if (plan.html !== null && plan.html !== html) data.backgroundHtmlUrl = await saveUploadedHtml(plan.html);
    if (Object.keys(data).length) await updateLandingPage(input.id, data);
    return { changes: plan.changes, missing: plan.missing };
  }),

  delete: protectedProcedure
    .input(z.object({ id: z.number() }))
    .mutation(async ({ input }) => {
      await deleteLandingPage(input.id);
      return { success: true };
    }),

  duplicate: protectedProcedure
    .input(z.object({ id: z.number() }))
    .mutation(async ({ input, ctx }) => {
      const page = await getLandingPageById(input.id);
      if (!page) throw new Error("Landing page not found");
      // Generate a unique slug by appending a short ID
      const newSlug = `${page.slug}-copy-${nanoid(4)}`;
      const id = await createLandingPage({
        title: `${page.title} (Copy)`,
        slug: newSlug,
        // A copied search page would be blank without these.
        ...(page.purpose === "home_search" && { purpose: page.purpose, basePageId: page.basePageId, pageType: page.pageType, hostSite: page.hostSite }),
        headline: page.headline ?? undefined,
        subheadline: page.subheadline ?? undefined,
        bodyText: page.bodyText ?? undefined,
        ctaText: page.ctaText ?? undefined,
        campaignTag: page.campaignTag ?? undefined,
        sourceTag: page.sourceTag ?? undefined,
        webinarId: page.webinarId ?? undefined,
        isActive: false, // start as draft
        accentColor: page.accentColor ?? undefined,
        textColor: page.textColor ?? undefined,
        enabledFields: page.enabledFields ?? ["firstName", "lastName", "email", "phone"],
        optInLabel: page.optInLabel ?? undefined,
        showOptIn: page.showOptIn ?? false,
        confirmationEmailSubject: page.confirmationEmailSubject ?? undefined,
        confirmationEmailBody: page.confirmationEmailBody ?? undefined,
        artworkUrl: page.artworkUrl ?? undefined,
        backgroundHtmlUrl: page.backgroundHtmlUrl ?? undefined,
        createdBy: ctx.user.id,
      });
      return { id, slug: newSlug };
    }),

  // Upload artwork image for a landing page
  uploadArtwork: protectedProcedure
    .input(z.object({
      landingPageId: z.number(),
      fileBase64: z.string(),
      fileName: z.string(),
      contentType: z.string(),
    }))
    .mutation(async ({ input }) => {
      const buffer = Buffer.from(input.fileBase64, "base64");
      const ext = input.fileName.split(".").pop() ?? "jpg";
      const key = `landing-pages/${input.landingPageId}/artwork-${nanoid()}.${ext}`;
      const { url } = await storagePut(key, buffer, input.contentType);
      await updateLandingPage(input.landingPageId, { artworkUrl: url });
      return { url };
    }),

  // Upload PDF for confirmation email attachment
  uploadPdf: protectedProcedure
    .input(z.object({
      landingPageId: z.number(),
      fileBase64: z.string(),
      fileName: z.string(),
    }))
    .mutation(async ({ input }) => {
      const buffer = Buffer.from(input.fileBase64, "base64");

      // Try S3 first; fall back to local disk when S3 credentials are unavailable (e.g. Hostinger)
      let url: string;
      try {
        const key = `landing-pages/${input.landingPageId}/pdf-${nanoid()}.pdf`;
        const result = await storagePut(key, buffer, "application/pdf");
        url = result.url;
        console.log(`[PDF Upload] Stored to S3: ${url}`);
      } catch (s3Err) {
        console.warn("[PDF Upload] S3 unavailable, falling back to local disk:", (s3Err as Error).message);
        // Save to local uploads directory
        const { default: fs } = await import("fs");
        const { default: path } = await import("path");
        const uploadsDir = process.env.UPLOADS_DIR
          ? path.resolve(process.env.UPLOADS_DIR)
          : path.resolve(process.cwd(), "uploads");
        if (!fs.existsSync(uploadsDir)) fs.mkdirSync(uploadsDir, { recursive: true });
        const safeName = input.fileName.replace(/[^a-zA-Z0-9._-]/g, "_");
        const filename = `${Date.now()}-${nanoid()}-${safeName}`;
        const filePath = path.join(uploadsDir, filename);
        fs.writeFileSync(filePath, buffer);
        url = `/uploads/${filename}`;
        console.log(`[PDF Upload] Stored to local disk: ${filePath}`);
      }

      await updateLandingPage(input.landingPageId, { confirmationPdfUrl: url });
      return { url };
    }),
});
