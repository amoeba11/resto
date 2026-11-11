import { serviceContext } from "@/server/context";
import { route } from "@/server/http";
import { checkMail } from "@/server/mailbox";

/**
 * POST /api/integrations/gmail/sync — reads new supplier mail now. The app calls this every
 * minute while open, so replies arrive without Pub/Sub or Inngest; both make it redundant.
 */
export const POST = route(async () => {
  const ctx = await serviceContext();
  const run = await checkMail(ctx.orgId);
  return Response.json({ agent: run.mode, result: run.result ?? null });
});
