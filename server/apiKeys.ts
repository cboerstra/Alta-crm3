// API keys for outside apps calling the CRM's REST API (/api/v1).
// Keys look like "alta_<43 url-safe chars>". Only their SHA-256 is stored.

import { createHash, randomBytes } from "node:crypto";
import { and, eq, isNull } from "drizzle-orm";
import { getDb } from "./db";
import { apiKeyEvents, apiKeys, type ApiKey } from "../drizzle/schema";

export const API_SCOPES = {
  "leads:write": "Create leads",
  "leads:read": "Read leads",
  "media:write": "Create ads: upload images and Reels",
  "landing_pages:read": "Read landing pages",
  "landing_pages:write": "Create landing pages",
  "landing_pages:edit": "Edit landing pages",
  "campaigns:write": "Create campaigns",
  "campaigns:publish": "Publish campaigns to Meta (they start paused)",
  "campaigns:read": "Get stats from Meta",
  "campaigns:delivery": "Turn campaigns on and off (turning on needs your approval)",
} as const;
export type ApiScope = keyof typeof API_SCOPES;

export function hashApiKey(key: string): string {
  return createHash("sha256").update(key).digest("hex");
}

/** A new random key and the parts stored for it. */
export function generateApiKey(): { key: string; prefix: string; hash: string } {
  const key = `alta_${randomBytes(32).toString("base64url")}`;
  return { key, prefix: key.slice(0, 12), hash: hashApiKey(key) };
}

/** The key sent with a request: "Authorization: Bearer <key>" or "X-API-Key: <key>". */
export function keyFromHeaders(headers: Record<string, unknown>): string | null {
  const auth = typeof headers.authorization === "string" ? headers.authorization : "";
  const m = auth.match(/^Bearer\s+(\S+)$/i);
  if (m) return m[1];
  const x = headers["x-api-key"];
  return typeof x === "string" && x.trim() ? x.trim() : null;
}

export function scopesOf(row: Pick<ApiKey, "scopes">): ApiScope[] {
  return row.scopes.split(",").map((s) => s.trim()).filter((s): s is ApiScope => s in API_SCOPES);
}

/** The active key row for a key, or null. Records when it was last used (at most once a minute). */
export async function findActiveKey(key: string): Promise<ApiKey | null> {
  if (!key.startsWith("alta_") || key.length < 20) return null;
  const db = await getDb();
  if (!db) return null;
  const [row] = await db
    .select()
    .from(apiKeys)
    .where(and(eq(apiKeys.keyHash, hashApiKey(key)), isNull(apiKeys.revokedAt)))
    .limit(1);
  if (!row) return null;
  if (!row.lastUsedAt || Date.now() - new Date(row.lastUsedAt).getTime() > 60_000) {
    db.update(apiKeys).set({ lastUsedAt: new Date() }).where(eq(apiKeys.id, row.id)).catch(() => {});
  }
  return row;
}

/** Records something a key did, for the activity list in Settings → API Keys. */
export async function logApiKeyEvent(
  key: Pick<ApiKey, "id" | "name">,
  action: string,
  target?: { type: string; id?: number | null },
  detail?: string,
): Promise<void> {
  const db = await getDb();
  if (!db) return;
  try {
    await db.insert(apiKeyEvents).values({
      apiKeyId: key.id,
      keyName: key.name,
      action,
      targetType: target?.type ?? null,
      targetId: target?.id ?? null,
      detail: detail ? detail.slice(0, 2000) : null,
    });
  } catch (err) {
    console.error("[API] Couldn't log key event:", err instanceof Error ? err.message : err);
  }
}

export async function getApiKeyById(id: number): Promise<ApiKey | undefined> {
  const db = await getDb();
  if (!db) return undefined;
  const [row] = await db.select().from(apiKeys).where(eq(apiKeys.id, id)).limit(1);
  return row;
}
