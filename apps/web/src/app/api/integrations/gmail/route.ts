import { disconnectGmail, mailboxStatus } from "@resto/agents";
import { agentDeps } from "@/server/agent";
import { serviceContext } from "@/server/context";
import { route } from "@/server/http";
import { currentMemberId } from "@/server/session";

/** GET /api/integrations/gmail — the connected mailbox, if any, and how mail reaches the agent. */
export const GET = route(async () =>
  Response.json(await mailboxStatus(agentDeps, await serviceContext())),
);

/** DELETE /api/integrations/gmail — disconnects Gmail and revokes Resto's access with Google. */
export const DELETE = route(async (request: Request) => {
  const ctx = await serviceContext();
  await disconnectGmail(agentDeps, ctx, currentMemberId(request));
  return Response.json(await mailboxStatus(agentDeps, ctx));
});
