import { DomainError, menuDish, requestMenuPrice } from "@resto/domain";
import { withOutlet } from "@/server/scope";
import { currentMemberId } from "@/server/session";
import { route } from "@/server/http";

/** GET /api/menu/:id — one dish, its recipe cost, and the suggestion. */
export const GET = route(async (request: Request, context: { params: Promise<{ id: string }> }) => {
  const { id } = await context.params;
  const { ctx, outlet } = await withOutlet(request, null);
  const dish = await menuDish(ctx, id);
  if (outlet && dish.outletId && dish.outletId !== outlet) {
    throw new DomainError("forbidden", "That dish is on another outlet's menu.");
  }
  return Response.json({ dish });
});

/** POST /api/menu/:id — ask the owner to apply the cost-backed price. The price stays put until they approve. */
export const POST = route(async (request: Request, context: { params: Promise<{ id: string }> }) => {
  const { id } = await context.params;
  const { ctx, outlet } = await withOutlet(request, null);
  const dish = await menuDish(ctx, id);
  if (outlet && dish.outletId && dish.outletId !== outlet) {
    throw new DomainError("forbidden", "That dish is on another outlet's menu.");
  }
  const approval = await requestMenuPrice(ctx, { menuItemId: id, memberId: currentMemberId(request) });
  return Response.json({ approvalId: approval.id, title: approval.title });
});
