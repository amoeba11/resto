import { sendCampaign } from "@resto/domain";
import { messengerFromEnv } from "@resto/integrations";
import { serviceContext } from "@/server/context";
import { route } from "@/server/http";

/** POST /api/campaigns/:id/send — after approval and the undo window. Mock messenger unless Twilio is set. */
export const POST = route(async (_request: Request, ctx: { params: Promise<{ id: string }> }) => {
  const { id } = await ctx.params;
  const result = await sendCampaign(await serviceContext(), id, messengerFromEnv());
  return Response.json(result);
});
