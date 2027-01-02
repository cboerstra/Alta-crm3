// Posts a campaign's pictures and Reel to social accounts through Content 360
// (app.content360.io), which runs on Mixpost: docs.mixpost.app/api.

import { CONTENT360_LABELS, type Content360Format, type Content360Kind } from "@shared/content360";
import type { Content360Connection } from "./content360Store";

const API = "https://app.content360.io/os/api";
const REQUEST_TIMEOUT_MS = 30_000;
const COPY_WAIT_MS = 45_000;
const COPY_POLL_MS = 3_000;
const COPY_REMEMBERED_MS = 50 * 60_000;

export type Content360Account = { id: number; name: string; provider: string; authorized: boolean };

export class Content360Error extends Error {}

function errorText(status: number, body: any): string {
  if (status === 401) return "Content 360 didn't accept the access token. Create a new one there and save it in Settings → Content 360.";
  if (status === 403) return "Your Content 360 user isn't allowed to do that in this workspace.";
  const detail = Object.values(body?.errors ?? {}).flat()[0] ?? body?.message;
  if (typeof detail === "string" && detail) return detail.replace(/\.$/, "");
  return status === 404 ? "Content 360 couldn't find that workspace" : `Content 360 answered with an error (${status})`;
}

async function call(c: Content360Connection, path: string, body?: unknown): Promise<any> {
  let res: Response;
  try {
    res = await fetch(`${API}/${c.workspaceId}${path}`, {
      method: body === undefined ? "GET" : "POST",
      headers: {
        Authorization: `Bearer ${c.accessToken}`,
        Accept: "application/json",
        ...(body === undefined ? {} : { "Content-Type": "application/json" }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  } catch {
    throw new Content360Error("Content 360 didn't answer. Look there before trying again, in case it went through");
  }
  const json = await res.json().catch(() => null);
  if (!res.ok) throw new Content360Error(errorText(res.status, json));
  if (!json) throw new Content360Error("Content 360 sent an answer the CRM couldn't read");
  return json;
}

export async function listContent360Accounts(c: Content360Connection): Promise<Content360Account[]> {
  const { data } = await call(c, "/accounts");
  if (!Array.isArray(data)) throw new Content360Error("Content 360 sent an answer the CRM couldn't read");
  return data.map((a: any) => ({
    id: Number(a.id), name: String(a.name ?? a.username ?? ""), provider: String(a.provider), authorized: a.authorized !== false,
  }));
}

/** Files already copied to Content 360, or still being copied, so a second try doesn't copy them again. */
const copies = new Map<string, { at: number; mediaId?: number; downloadId?: string }>();
const copyKey = (c: Content360Connection, url: string) => `${c.workspaceId} ${url}`;
export const clearContent360MediaCache = () => copies.clear();
export const forgetContent360Copy = (c: Content360Connection, url: string) => { copies.delete(copyKey(c, url)); };

/** Copies a public file into Content 360's library. Large ones are copied in the background there. */
export async function copyToContent360(c: Content360Connection, url: string, kind: Content360Kind): Promise<number> {
  const key = copyKey(c, url);
  const label = CONTENT360_LABELS[kind];
  const failed = () => {
    copies.delete(key);
    return new Content360Error(`Content 360 couldn't copy the ${label} from the CRM. Nothing was posted`);
  };
  const keep = (media: any): number => {
    const mediaId = Number(media?.id);
    if (!mediaId) throw failed();
    copies.set(key, { at: Date.now(), mediaId });
    return mediaId;
  };

  let copy = copies.get(key);
  if (copy && Date.now() - copy.at > COPY_REMEMBERED_MS) copy = undefined;
  if (copy?.mediaId) return copy.mediaId;
  if (!copy) {
    const started = await call(c, "/media/remote/initiate", { url });
    if (started.status === "completed") return keep(started.media);
    if (!started.download_id) throw failed();
    copy = { at: Date.now(), downloadId: started.download_id };
    copies.set(key, copy);
  }

  const deadline = Date.now() + COPY_WAIT_MS;
  for (;;) {
    let state: any;
    try {
      state = await call(c, `/media/remote/${copy.downloadId}/status`);
    } catch (err) {
      copies.delete(key);
      throw err;
    }
    if (state.status === "completed") return keep(state.media);
    if (state.status === "failed") throw failed();
    if (Date.now() >= deadline) {
      throw new Content360Error(`Content 360 is still copying the ${label}. Nothing was posted. Try again in a minute`);
    }
    await new Promise((resolve) => setTimeout(resolve, COPY_POLL_MS));
  }
}

const escapeHtml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** Creates one post: a draft, or posted right away. Resolves with the status Content 360 gave it. */
export async function createContent360Post(c: Content360Connection, post: {
  format: Content360Format; accountIds: number[]; mediaId: number; text: string; title: string; now: boolean;
}): Promise<{ status: string; postUuid: string | null }> {
  const type = { type: post.format };
  const answer = await call(c, "/posts", {
    schedule_now: post.now,
    accounts: post.accountIds,
    tags: [],
    versions: [{
      account_id: 0,
      is_original: true,
      content: [{ body: post.text.split(/\r?\n/).map((l) => `<div>${escapeHtml(l)}</div>`).join(""), media: [post.mediaId] }],
      options: { facebook_page: type, instagram: type, instagram_standalone: type, youtube: { title: post.title.slice(0, 100), status: "public" } },
    }],
  });
  const made = answer.data ?? answer;
  return { status: String(made.status ?? (post.now ? "scheduled" : "draft")), postUuid: made.uuid ?? null };
}
