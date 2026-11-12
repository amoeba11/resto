import { listApprovals } from "@resto/domain";
import {
  APPROVAL_KINDS,
  APPROVAL_STATUSES,
  type ApprovalKind,
  type ApprovalStatus,
} from "@resto/shared";
import { withOutlet } from "@/server/scope";
import { route } from "@/server/http";

/**
 * GET /api/approvals?status=pending&agent=ordering&outlet=roadhouse&kind=purchase_order&minValue=100
 * History: ?status=approved,edited,skipped&since=2026-03-14T00:00:00Z
 */
export const GET = route(async (request: Request) => {
  const params = new URL(request.url).searchParams;
  const status = (params.get("status") ?? "pending")
    .split(",")
    .filter((s): s is ApprovalStatus => (APPROVAL_STATUSES as readonly string[]).includes(s));
  const kind = params.get("kind");
  const minValue = params.get("minValue");
  const since = params.get("since");
  const { ctx, outlet } = await withOutlet(request, params.get("outlet"));
  const approvals = await listApprovals(ctx, {
    status,
    agent: params.get("agent") ?? undefined,
    outletId: outlet ?? undefined,
    kind:
      kind && (APPROVAL_KINDS as readonly string[]).includes(kind)
        ? (kind as ApprovalKind)
        : undefined,
    minValue: minValue ? Number(minValue) : undefined,
    decidedSince: since ? new Date(since) : undefined,
  });
  return Response.json({ approvals });
});
