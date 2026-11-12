import { customerHistory, DomainError, listCustomers, notFound } from "@resto/domain";
import { withOutlet } from "@/server/scope";
import { route } from "@/server/http";

/** GET /api/customers/:id — the checks this person is on. */
export const GET = route(async (request: Request, context: { params: Promise<{ id: string }> }) => {
  const { id } = await context.params;
  const { ctx, outlet } = await withOutlet(request, null);
  const person = (await listCustomers(ctx)).find((customer) => customer.id === id);
  if (!person) throw notFound("Customer", id);
  if (outlet && person.outletId !== outlet) {
    throw new DomainError("forbidden", "That regular belongs to another outlet.");
  }
  return Response.json({ orders: await customerHistory(ctx, id) });
});
