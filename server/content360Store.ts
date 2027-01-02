// The saved Content 360 connection, and what each campaign has sent there.

import { desc, eq } from "drizzle-orm";
import { content360Posts, content360Settings, type InsertContent360Post } from "../drizzle/schema";
import { requireDb } from "./propertyPages";
import { decryptSecret, encryptSecret } from "./twoFactor";

export type Content360Connection = { workspaceId: string; accessToken: string };

export async function getContent360Connection(): Promise<Content360Connection | null> {
  const db = await requireDb();
  const [row] = await db.select().from(content360Settings).where(eq(content360Settings.id, 1)).limit(1);
  if (!row) return null;
  try {
    return { workspaceId: row.workspaceId, accessToken: decryptSecret(row.accessToken) };
  } catch {
    return null; // The server's key changed, so the token has to be entered again.
  }
}

/** Null forgets the connection. */
export async function saveContent360Connection(connection: Content360Connection | null): Promise<void> {
  const db = await requireDb();
  if (!connection) {
    await db.delete(content360Settings).where(eq(content360Settings.id, 1));
    return;
  }
  const values = { workspaceId: connection.workspaceId, accessToken: encryptSecret(connection.accessToken) };
  await db.insert(content360Settings).values({ id: 1, ...values }).onDuplicateKeyUpdate({ set: values });
}

export async function recordContent360Post(row: InsertContent360Post): Promise<void> {
  const db = await requireDb();
  await db.insert(content360Posts).values(row);
}

export async function listContent360Posts(adCampaignId: number) {
  const db = await requireDb();
  return db.select().from(content360Posts).where(eq(content360Posts.adCampaignId, adCampaignId))
    .orderBy(desc(content360Posts.id)).limit(20);
}
