import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { desc, eq } from "drizzle-orm";
import { adminProcedure, router } from "../_core/trpc";
import { getDb } from "../db";
import { apiKeys } from "../../drizzle/schema";
import { API_SCOPES, generateApiKey, scopesOf, type ApiScope } from "../apiKeys";

const scopeEnum = z.enum(Object.keys(API_SCOPES) as [ApiScope, ...ApiScope[]]);

async function requireDb() {
  const db = await getDb();
  if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
  return db;
}

export const apiKeysRouter = router({
  list: adminProcedure.query(async () => {
    const db = await requireDb();
    const rows = await db.select().from(apiKeys).orderBy(desc(apiKeys.createdAt));
    return rows.map(({ keyHash: _hash, ...r }) => ({ ...r, scopes: scopesOf(r) }));
  }),

  /** Creates a key. The key itself is returned only here; the CRM keeps just its hash. */
  create: adminProcedure
    .input(z.object({ name: z.string().trim().min(1).max(128), scopes: z.array(scopeEnum).min(1) }))
    .mutation(async ({ ctx, input }) => {
      const db = await requireDb();
      const { key, prefix, hash } = generateApiKey();
      await db.insert(apiKeys).values({
        name: input.name,
        keyPrefix: prefix,
        keyHash: hash,
        scopes: Array.from(new Set(input.scopes)).join(","),
        createdBy: ctx.user.id,
      });
      return { key, name: input.name };
    }),

  revoke: adminProcedure.input(z.object({ id: z.number().int() })).mutation(async ({ input }) => {
    const db = await requireDb();
    await db.update(apiKeys).set({ revokedAt: new Date() }).where(eq(apiKeys.id, input.id));
    return { success: true };
  }),
});
