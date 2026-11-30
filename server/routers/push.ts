import { z } from "zod";
import { adminProcedure, router } from "../_core/trpc";
import { deletePushSubscription, getPushPublicKey, savePushSubscription, sendTestPush } from "../adminAlerts";

/** Push notifications for new-lead alerts on the CRM app (admins only). */
export const pushRouter = router({
  publicKey: adminProcedure.query(async () => ({ publicKey: await getPushPublicKey() })),

  subscribe: adminProcedure
    .input(
      z.object({
        endpoint: z.string().url().max(2048),
        keys: z.object({ p256dh: z.string().min(1).max(255), auth: z.string().min(1).max(255) }),
      })
    )
    .mutation(async ({ ctx, input }) => {
      await savePushSubscription(ctx.user.id, input, ctx.req.headers["user-agent"]);
      const sent = await sendTestPush(ctx.user.id);
      return { ok: true, devices: sent };
    }),

  unsubscribe: adminProcedure
    .input(z.object({ endpoint: z.string().max(2048) }))
    .mutation(async ({ ctx, input }) => {
      await deletePushSubscription(ctx.user.id, input.endpoint);
      return { ok: true };
    }),
});
