import { mailboxStatus } from "@resto/agents";
import { integrationModes } from "@resto/integrations";
import { agentDeps } from "@/server/agent";
import { serviceContext } from "@/server/context";
import { route } from "@/server/http";

/** GET /api/integrations/status — which integrations are live and which run on mock adapters. */
export const GET = route(async () =>
  Response.json({
    integrations: integrationModes(),
    mailbox: await mailboxStatus(agentDeps, await serviceContext()),
  }),
);
