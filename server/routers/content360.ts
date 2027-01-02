import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { accountTakes, CONTENT360_FORMATS, CONTENT360_LABELS, content360Media, type Content360Format, type Content360Kind } from "@shared/content360";
import type { AdCreative } from "@shared/adCreative";
import { adminProcedure, router } from "../_core/trpc";
import { getLandingPageById } from "../db";
import { getAdCampaignById } from "../marketingDb";
import { absoluteMediaUrl, campaignShareUrl, getPublicBaseUrl } from "../meta/publisher";
import {
  Content360Error, copyToContent360, createContent360Post, forgetContent360Copy, listContent360Accounts, type Content360Account,
} from "../content360";
import {
  getContent360Connection, listContent360Posts, recordContent360Post, saveContent360Connection,
} from "../content360Store";

const UUID = /[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/i;
const bad = (message: string) => new TRPCError({ code: "BAD_REQUEST", message });
const toTrpc = (err: unknown) => (err instanceof Content360Error ? bad(err.message) : err);

async function requireCampaign(id: number) {
  const campaign = await getAdCampaignById(id);
  if (!campaign) throw new TRPCError({ code: "NOT_FOUND", message: "Campaign not found" });
  return campaign;
}

export const content360Router = router({
  /** Whether it's connected. The token itself never leaves the server. */
  settings: adminProcedure.query(async () => {
    const c = await getContent360Connection();
    return { connected: !!c, workspaceId: c?.workspaceId ?? "" };
  }),

  /** Checks the token against Content 360 first; a refused one saves nothing. */
  connect: adminProcedure
    .input(z.object({ workspace: z.string().trim().min(1), accessToken: z.string().trim().min(1, "Paste the access token") }))
    .mutation(async ({ input }) => {
      const workspaceId = input.workspace.match(UUID)?.[0].toLowerCase();
      if (!workspaceId) throw bad("That address has no workspace in it. Open your Content 360 dashboard and copy the whole address from the top of the browser.");
      const connection = { workspaceId, accessToken: input.accessToken };
      try {
        const accounts = await listContent360Accounts(connection);
        await saveContent360Connection(connection);
        return { accounts: accounts.length };
      } catch (err) {
        throw toTrpc(err);
      }
    }),

  disconnect: adminProcedure.mutation(async () => {
    await saveContent360Connection(null);
    return { success: true };
  }),

  /** Everything the publish window shows for a campaign. */
  status: adminProcedure.input(z.object({ campaignId: z.number() })).query(async ({ input }) => {
    const [connection, campaign, posts] = await Promise.all([
      getContent360Connection(), requireCampaign(input.campaignId), listContent360Posts(input.campaignId),
    ]);
    const creative = (campaign.creative ?? {}) as AdCreative;
    const page = campaign.landingPageId ? await getLandingPageById(campaign.landingPageId) : null;
    const baseUrl = getPublicBaseUrl();
    const link = page && baseUrl ? await campaignShareUrl(campaign, page, baseUrl) : null;

    let accounts: Content360Account[] = [];
    let error: string | null = null;
    if (connection) {
      try {
        accounts = (await listContent360Accounts(connection)).filter((a) => a.authorized);
      } catch (err) {
        if (!(err instanceof Content360Error)) throw err;
        error = err.message;
      }
    }
    return {
      connected: !!connection, accounts, error, posts,
      text: [creative.primaryText, link].filter(Boolean).join("\n\n"),
    };
  }),

  publish: adminProcedure
    .input(z.object({
      campaignId: z.number(),
      accountIds: z.array(z.number()).min(1, "Choose at least one account"),
      formats: z.array(z.enum(CONTENT360_FORMATS)).min(1, "Choose what to post"),
      text: z.string().max(5000),
      when: z.enum(["draft", "now"]),
    }))
    .mutation(async ({ input, ctx }) => {
      const connection = await getContent360Connection();
      if (!connection) throw bad("Connect Content 360 in Settings first.");
      const campaign = await requireCampaign(input.campaignId);
      const creative = (campaign.creative ?? {}) as AdCreative;
      const baseUrl = getPublicBaseUrl();
      const formats = CONTENT360_FORMATS.filter((f) => input.formats.includes(f));
      const sent: { kind: Content360Kind; status: string }[] = [];

      try {
        // Everything is checked and copied before the first post is made.
        for (const format of formats) {
          if (!content360Media(creative, format)) throw bad(`Add a ${CONTENT360_LABELS[format]} to the campaign first.`);
        }
        if (!baseUrl) throw bad("PUBLIC_BASE_URL is not configured, so Content 360 can't fetch the files.");
        const chosen = (await listContent360Accounts(connection)).filter((a) => a.authorized && input.accountIds.includes(a.id));
        // One post per format and file: a feed post is two when Facebook has its own square picture.
        const jobs: { format: Content360Format; kind: Content360Kind; url: string; accountIds: number[]; mediaId: number }[] = [];
        for (const format of formats) {
          const accounts = chosen.filter((a) => accountTakes(a.provider, format));
          if (!accounts.length) {
            throw bad(format === "story"
              ? "The Stories picture needs a Facebook Page or Instagram account."
              : `None of the chosen accounts can post the ${CONTENT360_LABELS[format]}.`);
          }
          for (const account of accounts) {
            const { kind, url } = content360Media(creative, format, account.provider)!;
            const job = jobs.find((j) => j.format === format && j.kind === kind);
            if (job) job.accountIds.push(account.id);
            else jobs.push({ format, kind, url: absoluteMediaUrl(url, baseUrl)!, accountIds: [account.id], mediaId: 0 });
          }
        }
        for (const job of jobs) job.mediaId = await copyToContent360(connection, job.url, job.kind);

        for (const job of jobs) {
          try {
            const made = await createContent360Post(connection, {
              format: job.format, accountIds: job.accountIds, mediaId: job.mediaId,
              text: input.text, title: creative.headline || campaign.name, now: input.when === "now",
            });
            sent.push({ kind: job.kind, status: made.status });
            await recordContent360Post({
              adCampaignId: campaign.id, format: job.kind, status: made.status, postUuid: made.postUuid, createdBy: ctx.user.id,
            });
          } catch (err) {
            forgetContent360Copy(connection, job.url);
            if (!(err instanceof Content360Error)) throw err;
            const done = sent.length ? ` Already sent: ${sent.map((s) => CONTENT360_LABELS[s.kind]).join(", ")}.` : "";
            throw bad(`The ${CONTENT360_LABELS[job.kind]} wasn't accepted: ${err.message}.${done}`);
          }
        }
        return { sent };
      } catch (err) {
        throw toTrpc(err);
      }
    }),
});
