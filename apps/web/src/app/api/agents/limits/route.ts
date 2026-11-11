import { listAgentSettings, updateAgentSettings } from "@resto/domain";
import type { Agent } from "@resto/shared";
import { z } from "zod";
import { serviceContext } from "@/server/context";
import { currentMemberId } from "@/server/session";
import { body, route } from "@/server/http";

/** GET /api/agents/limits — org-wide limits and the recent activity log. */
export const GET = route(async () => Response.json(await listAgentSettings(await serviceContext())));

const Patch = z.object({
  agent: z.enum(["ordering", "insights", "promotions", "labor"]),
  enabled: z.boolean().optional(),
  spendCapPerOrder: z.number().nullable().optional(),
  messageCapPerWeek: z.number().int().nullable().optional(),
  priceRiseThresholdPct: z.number().nullable().optional(),
});

/** PATCH /api/agents/limits — the owner edits the limits the agents actually enforce. */
export const PATCH = route(async (request: Request) => {
  const input = await body(request, Patch);
  const updated = await updateAgentSettings(await serviceContext(), {
    ...input,
    agent: input.agent as Agent,
    memberId: currentMemberId(request),
  });
  return Response.json({
    agent: updated.agent,
    enabled: updated.enabled,
    spendCapPerOrder: updated.spendCapPerOrder,
    messageCapPerWeek: updated.messageCapPerWeek,
    priceRiseThresholdPct: updated.priceRiseThresholdPct,
  });
});
