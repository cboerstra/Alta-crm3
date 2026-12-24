// Storage for the private pages where a real estate client views and comments on homes.

import { randomBytes } from "crypto";
import { and, asc, count, eq, gte, inArray, isNull, max, type SQL } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import { getDb } from "./db";
import { getPublicBaseUrl } from "./meta/publisher";
import { siteBaseUrl } from "./websites";
import { brokerages, leads, mapsSettings, propertyComments, propertyHomes, propertyPages } from "../drizzle/schema";
import { DEFAULT_BASE_WELCOME, DEFAULT_WELCOME, brokerKey, propertyPageSlug } from "@shared/propertyPage";

/** Client comments allowed on one page in ten minutes, and in total. A leaked link can't flood the inbox. */
const RECENT_LIMIT = 20;
const TOTAL_LIMIT = 1000;

export async function requireDb() {
  const db = await getDb();
  if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
  return db;
}

export const newToken = () => randomBytes(16).toString("hex");

async function propertyPageUrl(page: { token: string; slug: string | null }): Promise<string> {
  const base = await siteBaseUrl("freehomesearchutah", getPublicBaseUrl());
  return `${base}/lp/${page.slug ?? propertyPageSlug(page.token)}`;
}

export async function getStreetViewKey(): Promise<string | null> {
  const db = await requireDb();
  const [row] = await db.select().from(mapsSettings).where(eq(mapsSettings.id, 1)).limit(1);
  return row?.streetViewKey ?? null;
}

async function homesAndComments(pageId: number) {
  const db = await requireDb();
  const [homes, comments, brokers] = await Promise.all([
    db.select().from(propertyHomes).where(eq(propertyHomes.pageId, pageId)).orderBy(asc(propertyHomes.sortOrder), asc(propertyHomes.id)),
    db.select().from(propertyComments).where(eq(propertyComments.pageId, pageId)).orderBy(asc(propertyComments.id)),
    listBrokerages(),
  ]);
  const logos = new Map(brokers.map((b) => [b.nameKey, b.logoUrl]));
  return homes.map((h) => ({
    ...h,
    brokerLogoUrl: logos.get(brokerKey(h.listingBroker)) ?? null,
    comments: comments.filter((c) => c.homeId === h.id),
  }));
}

export async function listBrokerages() {
  const db = await requireDb();
  return db.select().from(brokerages).orderBy(asc(brokerages.name));
}

/** Saves a brokerage's logo for all its listings; null removes it. */
export async function saveBrokerLogo(name: string, logoUrl: string | null) {
  const nameKey = brokerKey(name);
  if (!nameKey) return;
  const db = await requireDb();
  if (logoUrl) {
    await db.insert(brokerages).values({ nameKey, name, logoUrl }).onDuplicateKeyUpdate({ set: { name, logoUrl } });
  } else {
    await db.delete(brokerages).where(eq(brokerages.nameKey, nameKey));
  }
}

export const getStaffPage = (leadId: number) => staffPage(eq(propertyPages.leadId, leadId));
export const getStaffBasePage = (pageId: number) => staffPage(and(eq(propertyPages.id, pageId), isNull(propertyPages.leadId)));

async function staffPage(where: SQL | undefined) {
  const db = await requireDb();
  const [page] = await db.select().from(propertyPages).where(where).limit(1);
  if (!page) return null;
  const [homes, url, streetViewKey] = await Promise.all([
    homesAndComments(page.id), propertyPageUrl(page), getStreetViewKey(),
  ]);
  return { ...page, homes, url, streetViewKey };
}

/** The page behind a working link, with its lead. */
export async function findActivePage(token: string) {
  const db = await requireDb();
  const [row] = await db
    .select({ page: propertyPages, leadId: leads.id, firstName: leads.firstName, lastName: leads.lastName })
    .from(propertyPages)
    .innerJoin(leads, eq(leads.id, propertyPages.leadId))
    .where(and(eq(propertyPages.token, token), eq(propertyPages.isActive, true)))
    .limit(1);
  return row ?? null;
}

/** What the client's browser receives. Fields are listed one by one so nothing else about the lead can leak. */
export async function getClientPage(token: string) {
  const row = await findActivePage(token);
  if (!row) return null;
  const [homes, streetViewKey] = await Promise.all([homesAndComments(row.page.id), getStreetViewKey()]);
  return {
    firstName: row.firstName,
    welcomeMessage: row.page.welcomeMessage ?? DEFAULT_WELCOME,
    streetViewKey,
    homes: homes.filter((h) => !h.isHidden).map((h) => ({
      ...publicHome(h),
      comments: h.comments.map((c) => ({
        id: c.id, author: c.author, authorName: c.authorName, body: c.body, createdAt: c.createdAt,
      })),
    })),
  };
}

function publicHome(h: Awaited<ReturnType<typeof homesAndComments>>[number]) {
  return {
    id: h.id, kind: h.kind, status: h.status, mlsNumber: h.mlsNumber, address: h.address, price: h.price,
    beds: h.beds, baths: h.baths, sqft: h.sqft, acres: h.acres, details: h.details, listingBroker: h.listingBroker, brokerLogoUrl: h.brokerLogoUrl,
    listingUrl: h.listingUrl, photoUrl: h.photoUrl, useStreetView: h.useStreetView,
  };
}

export async function listBasePages() {
  const db = await requireDb();
  return db.select({
    id: propertyPages.id, title: propertyPages.title, slug: propertyPages.slug, isActive: propertyPages.isActive, homes: count(propertyHomes.id),
  }).from(propertyPages).leftJoin(propertyHomes, eq(propertyHomes.pageId, propertyPages.id))
    .where(isNull(propertyPages.leadId)).groupBy(propertyPages.id).orderBy(asc(propertyPages.title));
}

export async function findActiveBasePage(slug: string) {
  const db = await getDb();
  if (!db) return null;
  const [page] = await db.select().from(propertyPages)
    .where(and(eq(propertyPages.slug, slug), eq(propertyPages.isActive, true), isNull(propertyPages.leadId))).limit(1);
  return page ?? null;
}

export async function basePageSlugTaken(slug: string) {
  const db = await requireDb();
  const [page] = await db.select({ id: propertyPages.id }).from(propertyPages).where(eq(propertyPages.slug, slug)).limit(1);
  return !!page;
}

/** What a visitor to a base page receives: its homes, with no client and no comments. */
export async function getPublicBasePage(slug: string) {
  const page = await findActiveBasePage(slug);
  if (!page) return null;
  const [homes, streetViewKey] = await Promise.all([homesAndComments(page.id), getStreetViewKey()]);
  return {
    title: page.title ?? "",
    welcomeMessage: page.welcomeMessage ?? DEFAULT_BASE_WELCOME,
    streetViewKey,
    homes: homes.filter((h) => !h.isHidden).map(publicHome),
  };
}

const forSale = (h: { isHidden: boolean; status: string }) => !h.isHidden && (h.status === "active" || h.status === "under_contract");

/** What a visitor to a Home Filter Search landing page receives: the base page's homes still on the market. */
export async function getSearchHomes(basePageId: number) {
  const [homes, streetViewKey] = await Promise.all([homesAndComments(basePageId), getStreetViewKey()]);
  return { streetViewKey, homes: homes.filter(forSale).map(publicHome) };
}

/** The home a visitor asked about, if that search page really shows it. */
export async function findSearchHome(basePageId: number, homeId: number) {
  const db = await requireDb();
  const [home] = await db.select().from(propertyHomes)
    .where(and(eq(propertyHomes.id, homeId), eq(propertyHomes.pageId, basePageId))).limit(1);
  return home && forSale(home) ? home : null;
}

/** Copies a base page's visible homes to the end of a client's page, skipping any already there. */
export async function copyHomes(fromPageId: number, toPageId: number) {
  const db = await requireDb();
  const homesOn = (pageId: number) => db.select().from(propertyHomes).where(eq(propertyHomes.pageId, pageId))
    .orderBy(asc(propertyHomes.sortOrder), asc(propertyHomes.id));
  const [source, existing, start] = await Promise.all([homesOn(fromPageId), homesOn(toPageId), nextSortOrder(toPageId)]);
  const address = (h: { address: string }) => h.address.trim().toLowerCase();
  const mls = new Set(existing.map((h) => h.mlsNumber).filter(Boolean));
  const addresses = new Set(existing.map(address));
  const visible = source.filter((h) => !h.isHidden);
  const fresh = visible.filter((h) => !(h.mlsNumber && mls.has(h.mlsNumber)) && !addresses.has(address(h)));
  if (fresh.length > 0) {
    await db.insert(propertyHomes).values(fresh.map(({ id, createdAt, ...h }, i) => ({ ...h, pageId: toPageId, sortOrder: start + i })));
  }
  return { copied: fresh.length, skipped: visible.length - fresh.length };
}

export async function assertCommentAllowed(pageId: number) {
  const db = await requireDb();
  const fromClient = and(eq(propertyComments.pageId, pageId), eq(propertyComments.author, "client"));
  const [[recent], [total]] = await Promise.all([
    db.select({ n: count() }).from(propertyComments)
      .where(and(fromClient, gte(propertyComments.createdAt, new Date(Date.now() - 10 * 60_000)))),
    db.select({ n: count() }).from(propertyComments).where(fromClient),
  ]);
  if (recent.n >= RECENT_LIMIT || total.n >= TOTAL_LIMIT) {
    throw new TRPCError({ code: "TOO_MANY_REQUESTS", message: "That's a lot of comments at once. Please wait a few minutes, or call or text Scott." });
  }
}

export async function nextSortOrder(pageId: number): Promise<number> {
  const db = await requireDb();
  const [row] = await db.select({ top: max(propertyHomes.sortOrder) }).from(propertyHomes).where(eq(propertyHomes.pageId, pageId));
  return (row?.top ?? -1) + 1;
}

/** Saves a new order. Ids from any other page are ignored. */
export async function reorderHomes(pageId: number, homeIds: number[]) {
  if (homeIds.length === 0) return;
  const db = await requireDb();
  const own = await db.select({ id: propertyHomes.id }).from(propertyHomes)
    .where(and(eq(propertyHomes.pageId, pageId), inArray(propertyHomes.id, homeIds)));
  const ids = new Set(own.map((h) => h.id));
  await Promise.all(homeIds.filter((id) => ids.has(id)).map((id, i) =>
    db.update(propertyHomes).set({ sortOrder: i }).where(eq(propertyHomes.id, id))));
}
