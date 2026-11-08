import { EVENTS } from "@resto/agents";
import { decideApproval } from "@resto/domain";
import { z } from "zod";
import { dispatch } from "@/server/agent";
import { serviceContext } from "@/server/context";
import { body, route } from "@/server/http";
import { currentMemberId } from "@/server/session";

const Input = z.discriminatedUnion("decision", [
  z.object({ decision: z.literal("approve") }),
  z.object({ decision: z.literal("skip") }),
  z.object({
    decision: z.literal("edit"),
    edits: z.union([
      z.object({
        lines: z.array(z.object({ poLineId: z.string(), qty: z.number().min(0) })).min(1),
      }),
      z.object({ message: z.string().min(1) }),
    ]),
  }),
]);

/**
 * POST /api/approvals/:id/decision { decision: "approve" | "edit" | "skip", edits? }
 * Starts the five-minute undo window; the agent acts once it has passed.
 */
export const POST = route(
  async (request: Request, ctx: RouteContext<"/api/approvals/[id]/decision">) => {
    const { id } = await ctx.params;
    const input = await body(request, Input);
    const service = await serviceContext();
    const approval = await decideApproval(service, {
      approvalId: id,
      decision: input.decision,
      edits: input.decision === "edit" ? input.edits : undefined,
      memberId: currentMemberId(request),
    });
    const agent = await dispatch(EVENTS.approvalDecided, {
      orgId: service.orgId,
      approvalId: approval.id,
      status: approval.status,
    });
    return Response.json({ approval, agent: agent.mode });
  },
);
