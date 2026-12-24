import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { and, eq, isNull } from "drizzle-orm";
import { adminProcedure, protectedProcedure, publicProcedure, router } from "../_core/trpc";
import { alertAdminsOfLead } from "../adminAlerts";
import { getLeadById, logActivity } from "../db";
import {
  assertCommentAllowed, copyHomes, findActivePage, getClientPage, getPublicBasePage, getStaffBasePage, getStaffPage, getStreetViewKey,
  listBasePages, listBrokerages, newToken, nextSortOrder, reorderHomes, requireDb, saveBrokerLogo,
} from "../propertyPages";
import { landingPages, mapsSettings, propertyComments, propertyHomes, propertyPages } from "../../drizzle/schema";
import { COMMENT_MAX, HOME_KINDS, HOME_STATUSES, WELCOME_MAX, tokenFromSlug } from "@shared/propertyPage";

const optionalText = (max: number) => z.string().trim().max(max).nullish().transform((v) => v || null);
const optionalNumber = (max: number) => z.number().min(0).max(max).nullish().transform((v) => v ?? null);

const UPLOADED = /^\/uploads\/[\w.-]+$/;

export const homeInput = z.object({
  kind: z.enum(HOME_KINDS),
  status: z.enum(HOME_STATUSES),
  mlsNumber: optionalText(16).refine((v) => !v || /^\d{4,12}$/.test(v), "The MLS number should be digits only"),
  address: z.string().trim().min(3, "Enter the address").max(255),
  price: optionalNumber(2_000_000_000).transform((v) => (v === null ? null : Math.round(v))),
  beds: optionalNumber(100).transform((v) => (v === null ? null : Math.round(v))),
  baths: optionalNumber(100),
  sqft: optionalNumber(10_000_000).transform((v) => (v === null ? null : Math.round(v))),
  acres: optionalNumber(1_000_000),
  details: optionalText(5000),
  listingBroker: optionalText(128),
  listingUrl: optionalText(1024).refine((v) => !v || /^https?:\/\/[^\s]+$/i.test(v), "The listing link should start with https://"),
  photoUrl: optionalText(512).refine((v) => !v || UPLOADED.test(v), "Upload the photo again"),
  useStreetView: z.boolean(),
});

/** Left out when the logo wasn't touched, so saving a home never clears a brokerage's logo by accident. */
const brokerLogoUrl = z.string().max(512).regex(UPLOADED, "Upload the logo again").nullable().optional();

const token = z.string().regex(/^[0-9a-f]{32}$/);
const baseSlug = z.string().trim().min(3, "Enter the page's address").max(128)
  .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, "Use only lowercase letters, numbers and single dashes in the address")
  .refine((v) => !tokenFromSlug(v), "Choose a different address");
const commentBody = z.string().trim().min(1, "Write a comment first").max(COMMENT_MAX);

async function requireHome(homeId: number) {
  const db = await requireDb();
  const [row] = await db.select({ home: propertyHomes, leadId: propertyPages.leadId }).from(propertyHomes)
    .innerJoin(propertyPages, eq(propertyPages.id, propertyHomes.pageId))
    .where(eq(propertyHomes.id, homeId)).limit(1);
  if (!row) throw new TRPCError({ code: "NOT_FOUND", message: "That home is no longer on the page" });
  return row;
}

/** The lead's page, made now if there isn't one yet. */
async function ensureLeadPage(leadId: number, userId: number) {
  const db = await requireDb();
  const lead = await getLeadById(leadId);
  if (!lead) throw new TRPCError({ code: "NOT_FOUND", message: "Lead not found" });
  if (lead.leadType !== "real_estate") {
    throw new TRPCError({ code: "BAD_REQUEST", message: "Set the lead type to Real Estate first" });
  }
  const find = () => db.select({ id: propertyPages.id }).from(propertyPages).where(eq(propertyPages.leadId, leadId)).limit(1);
  const [page] = await find();
  if (page) return page.id;
  await db.insert(propertyPages).values({ leadId, token: newToken() });
  await logActivity({ leadId, userId, type: "system", title: "Property page created" });
  return (await find())[0].id;
}

async function requireBasePage(pageId: number) {
  const db = await requireDb();
  const [page] = await db.select().from(propertyPages).where(and(eq(propertyPages.id, pageId), isNull(propertyPages.leadId))).limit(1);
  if (!page) throw new TRPCError({ code: "NOT_FOUND", message: "That base page no longer exists" });
  return page;
}

export const propertyPagesRouter = router({
  getByLead: protectedProcedure.input(z.object({ leadId: z.number() })).query(({ input }) => getStaffPage(input.leadId)),

  create: protectedProcedure.input(z.object({ leadId: z.number() })).mutation(async ({ input, ctx }) => {
    await ensureLeadPage(input.leadId, ctx.user.id);
    return { success: true };
  }),

  // ── Base pages: master lists of homes, copied to clients' pages ────────────
  basePages: protectedProcedure.query(() => listBasePages()),
  getBase: protectedProcedure.input(z.object({ pageId: z.number() })).query(({ input }) => getStaffBasePage(input.pageId)),

  createBase: protectedProcedure
    .input(z.object({ title: z.string().trim().min(1, "Name the page").max(128), slug: baseSlug }))
    .mutation(async ({ input }) => {
      const db = await requireDb();
      const [taken] = await db.select({ id: propertyPages.id }).from(propertyPages).where(eq(propertyPages.slug, input.slug)).limit(1);
      if (taken) throw new TRPCError({ code: "CONFLICT", message: "Another base page already uses that address" });
      const [result] = await db.insert(propertyPages).values({ ...input, token: newToken() });
      return { id: result.insertId };
    }),

  deleteBase: protectedProcedure.input(z.object({ pageId: z.number() })).mutation(async ({ input }) => {
    const page = await requireBasePage(input.pageId);
    const db = await requireDb();
    const [search] = await db.select({ title: landingPages.title }).from(landingPages)
      .where(and(eq(landingPages.basePageId, page.id), eq(landingPages.purpose, "home_search"))).limit(1);
    if (search) {
      throw new TRPCError({ code: "CONFLICT", message: `Your landing page "${search.title}" shows these homes. Point it at another base page or delete it first.` });
    }
    await db.delete(propertyHomes).where(eq(propertyHomes.pageId, page.id));
    await db.delete(propertyPages).where(eq(propertyPages.id, page.id));
    return { success: true };
  }),

  copyToLead: protectedProcedure.input(z.object({ basePageId: z.number(), leadId: z.number() })).mutation(async ({ input, ctx }) => {
    const base = await requireBasePage(input.basePageId);
    return copyHomes(base.id, await ensureLeadPage(input.leadId, ctx.user.id));
  }),

  update: protectedProcedure
    .input(z.object({ pageId: z.number(), isActive: z.boolean().optional(), welcomeMessage: optionalText(WELCOME_MAX).optional() }))
    .mutation(async ({ input }) => {
      const { pageId, ...data } = input;
      const db = await requireDb();
      await db.update(propertyPages).set(data).where(eq(propertyPages.id, pageId));
      return { success: true };
    }),

  /** Makes a new link; the old one stops working. */
  replaceLink: protectedProcedure.input(z.object({ pageId: z.number() })).mutation(async ({ input }) => {
    const db = await requireDb();
    await db.update(propertyPages).set({ token: newToken(), isActive: true }).where(eq(propertyPages.id, input.pageId));
    return { success: true };
  }),

  brokerages: protectedProcedure.query(() => listBrokerages()),

  addHome: protectedProcedure.input(z.object({ pageId: z.number(), home: homeInput, brokerLogoUrl })).mutation(async ({ input }) => {
    const db = await requireDb();
    const [page] = await db.select({ id: propertyPages.id }).from(propertyPages).where(eq(propertyPages.id, input.pageId)).limit(1);
    if (!page) throw new TRPCError({ code: "NOT_FOUND", message: "Property page not found" });
    await db.insert(propertyHomes).values({ ...input.home, pageId: page.id, sortOrder: await nextSortOrder(page.id) });
    if (input.home.listingBroker && input.brokerLogoUrl !== undefined) await saveBrokerLogo(input.home.listingBroker, input.brokerLogoUrl);
    return { success: true };
  }),

  updateHome: protectedProcedure.input(z.object({ homeId: z.number(), home: homeInput, brokerLogoUrl })).mutation(async ({ input }) => {
    const { home } = await requireHome(input.homeId);
    const db = await requireDb();
    await db.update(propertyHomes).set(input.home).where(eq(propertyHomes.id, home.id));
    if (input.home.listingBroker && input.brokerLogoUrl !== undefined) await saveBrokerLogo(input.home.listingBroker, input.brokerLogoUrl);
    return { success: true };
  }),

  setHidden: protectedProcedure.input(z.object({ homeId: z.number(), isHidden: z.boolean() })).mutation(async ({ input }) => {
    const { home } = await requireHome(input.homeId);
    const db = await requireDb();
    await db.update(propertyHomes).set({ isHidden: input.isHidden }).where(eq(propertyHomes.id, home.id));
    return { success: true };
  }),

  removeHome: protectedProcedure.input(z.object({ homeId: z.number() })).mutation(async ({ input }) => {
    const { home } = await requireHome(input.homeId);
    const db = await requireDb();
    await db.delete(propertyComments).where(eq(propertyComments.homeId, home.id));
    await db.delete(propertyHomes).where(eq(propertyHomes.id, home.id));
    return { success: true };
  }),

  reorder: protectedProcedure
    .input(z.object({ pageId: z.number(), homeIds: z.array(z.number()).max(500) }))
    .mutation(async ({ input }) => {
      await reorderHomes(input.pageId, input.homeIds);
      return { success: true };
    }),

  reply: protectedProcedure.input(z.object({ homeId: z.number(), body: commentBody })).mutation(async ({ input, ctx }) => {
    const { home } = await requireHome(input.homeId);
    const db = await requireDb();
    await db.insert(propertyComments).values({
      pageId: home.pageId, homeId: home.id, author: "staff", authorName: (ctx.user.name || "Scott Boerstra").slice(0, 128), body: input.body, createdAt: new Date(),
    });
    return { success: true };
  }),

  deleteComment: protectedProcedure.input(z.object({ commentId: z.number() })).mutation(async ({ input }) => {
    const db = await requireDb();
    await db.delete(propertyComments).where(eq(propertyComments.id, input.commentId));
    return { success: true };
  }),

  getStreetViewKey: adminProcedure.query(() => getStreetViewKey()),

  setStreetViewKey: adminProcedure
    .input(z.object({ key: z.string().trim().max(128).regex(/^[\w-]*$/, "That doesn't look like a Google API key") }))
    .mutation(async ({ input }) => {
      const db = await requireDb();
      if (!input.key) {
        await db.delete(mapsSettings).where(eq(mapsSettings.id, 1));
      } else {
        await db.insert(mapsSettings).values({ id: 1, streetViewKey: input.key })
          .onDuplicateKeyUpdate({ set: { streetViewKey: input.key } });
      }
      return { success: true };
    }),

  // ── The client's side: no sign-in, the link's token is the permission ──────
  view: publicProcedure.input(z.object({ token })).query(({ input }) => getClientPage(input.token)),

  viewBase: publicProcedure.input(z.object({ slug: z.string().max(128) })).query(({ input }) => getPublicBasePage(input.slug)),

  comment: publicProcedure
    .input(z.object({ token, homeId: z.number(), name: z.string().trim().min(1, "Enter your name").max(80), body: commentBody }))
    .mutation(async ({ input }) => {
      const row = await findActivePage(input.token);
      if (!row) throw new TRPCError({ code: "NOT_FOUND", message: "This page is no longer available" });
      const db = await requireDb();
      const [home] = await db.select().from(propertyHomes)
        .where(and(eq(propertyHomes.id, input.homeId), eq(propertyHomes.pageId, row.page.id), eq(propertyHomes.isHidden, false))).limit(1);
      if (!home) throw new TRPCError({ code: "NOT_FOUND", message: "This home is no longer on the page" });
      await assertCommentAllowed(row.page.id);
      await db.insert(propertyComments).values({
        pageId: row.page.id, homeId: home.id, author: "client", authorName: input.name, body: input.body, createdAt: new Date(),
      });

      const { leadId } = row;
      await logActivity({ leadId, type: "system", title: `${input.name} commented on ${home.address}`.slice(0, 250), content: input.body });
      const leadName = `${row.firstName} ${row.lastName}`.trim();
      alertAdminsOfLead({
        title: `New comment from ${input.name}`,
        lines: [home.address, input.body, ...(input.name === leadName ? [] : [`On ${leadName}'s property page`])],
        path: `/leads/${leadId}?tab=homes`,
      }).catch(() => {});
      return { success: true };
    }),
});
