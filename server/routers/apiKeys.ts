import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { desc, eq } from "drizzle-orm";
import { adminProcedure, router } from "../_core/trpc";
import { getDb } from "../db";
import { apiKeyEvents, apiKeys } from "../../drizzle/schema";
import { API_SCOPES, generateApiKey, scopesOf, type ApiScope } from "../apiKeys";

const scopeEnum = z.enum(Object.keys(API_SCOPES) as [ApiScope, ...ApiScope[]]);
const cap = z.number().positive().max(100_000).nullable().optional();

async function requireDb() {
  const db = await getDb();
  if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
  return db;
}

const num = (v: string | null) => (v == null ? null : Number(v));

export const apiKeysRouter = router({
  /** The permissions a key can have, with their labels. */
  scopes: adminProcedure.query(() => Object.entries(API_SCOPES).map(([value, label]) => ({ value, label }))),

  list: adminProcedure.query(async () => {
    const db = await requireDb();
    const rows = await db.select().from(apiKeys).orderBy(desc(apiKeys.createdAt));
    return rows.map(({ keyHash: _hash, ...r }) => ({
      ...r,
      scopes: scopesOf(r),
      maxDailyBudget: num(r.maxDailyBudget),
      maxTotalDailyBudget: num(r.maxTotalDailyBudget),
    }));
  }),

  /** Creates a key. The key itself is returned only here; the CRM keeps just its hash. */
  create: adminProcedure
    .input(z.object({
      name: z.string().trim().min(1).max(128),
      scopes: z.array(scopeEnum).min(1),
      maxDailyBudget: cap,
      maxTotalDailyBudget: cap,
    }))
    .mutation(async ({ ctx, input }) => {
      const scopes = Array.from(new Set(input.scopes));
      const spends = scopes.some((s) => s === "campaigns:write" || s === "campaigns:delivery");
      if (spends && (!input.maxDailyBudget || !input.maxTotalDailyBudget)) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "Keys that can create or run campaigns need both spending limits.",
        });
      }
      const db = await requireDb();
      const { key, prefix, hash } = generateApiKey();
      await db.insert(apiKeys).values({
        name: input.name,
        keyPrefix: prefix,
        keyHash: hash,
        scopes: scopes.join(","),
        maxDailyBudget: input.maxDailyBudget != null ? String(input.maxDailyBudget) : null,
        maxTotalDailyBudget: input.maxTotalDailyBudget != null ? String(input.maxTotalDailyBudget) : null,
        createdBy: ctx.user.id,
      });
      return { key, name: input.name };
    }),

  /** Change a key's spending limits. */
  updateLimits: adminProcedure
    .input(z.object({ id: z.number().int(), maxDailyBudget: cap, maxTotalDailyBudget: cap }))
    .mutation(async ({ input }) => {
      const db = await requireDb();
      await db
        .update(apiKeys)
        .set({
          maxDailyBudget: input.maxDailyBudget != null ? String(input.maxDailyBudget) : null,
          maxTotalDailyBudget: input.maxTotalDailyBudget != null ? String(input.maxTotalDailyBudget) : null,
        })
        .where(eq(apiKeys.id, input.id));
      return { success: true };
    }),

  revoke: adminProcedure.input(z.object({ id: z.number().int() })).mutation(async ({ input }) => {
    const db = await requireDb();
    await db.update(apiKeys).set({ revokedAt: new Date() }).where(eq(apiKeys.id, input.id));
    return { success: true };
  }),

  /** What keys did lately, newest first. */
  events: adminProcedure
    .input(z.object({ limit: z.number().int().min(1).max(200).default(50) }).optional())
    .query(async ({ input }) => {
      const db = await requireDb();
      return db.select().from(apiKeyEvents).orderBy(desc(apiKeyEvents.id)).limit(input?.limit ?? 50);
    }),
});
