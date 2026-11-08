import { undoApproval } from "@resto/domain";
import { serviceContext } from "@/server/context";
import { route } from "@/server/http";
import { currentMemberId } from "@/server/session";

/** POST /api/approvals/:id/undo — within five minutes of the decision; nothing has been sent yet. */
export const POST = route(
  async (request: Request, ctx: RouteContext<"/api/approvals/[id]/undo">) => {
    const { id } = await ctx.params;
    const approval = await undoApproval(await serviceContext(), {
      approvalId: id,
      memberId: currentMemberId(request),
    });
    return Response.json({ approval });
  },
);
