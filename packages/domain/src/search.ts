/**
 * Name search across the menu, regulars, stock, and suppliers. A manager only sees their outlet.
 */
import { items, menuItems } from "@resto/db";
import { eq } from "drizzle-orm";
import type { ServiceContext } from "./context";
import { listCustomers } from "./promotions";
import { scopeOutlet } from "./queries";
import { supplierDirectory } from "./suppliers";

export type SearchHit = { label: string; detail: string; route: string };

export async function searchWorkspace(ctx: ServiceContext, memberId: string, query: string): Promise<SearchHit[]> {
  const q = query.trim().toLowerCase();
  if (q.length < 2) return [];
  const outlet = await scopeOutlet(ctx, memberId, null);
  const hits: SearchHit[] = [];

  const dishes = await ctx.db.select().from(menuItems).where(eq(menuItems.orgId, ctx.orgId));
  for (const dish of dishes) {
    if (outlet && dish.outletId && dish.outletId !== outlet) continue;
    if (!dish.name.toLowerCase().includes(q)) continue;
    hits.push({ label: dish.name, detail: dish.category, route: `dish:${dish.id}` });
  }

  const people = await listCustomers(ctx);
  for (const person of people) {
    if (outlet && person.outletId !== outlet) continue;
    if (!person.name.toLowerCase().includes(q)) continue;
    hits.push({ label: person.name, detail: person.segment || "Regular", route: `customer:${person.id}` });
  }

  const stock = await ctx.db.select().from(items).where(eq(items.orgId, ctx.orgId));
  for (const item of stock) {
    if (!item.name.toLowerCase().includes(q)) continue;
    const routeOutlet = outlet ?? "deli";
    hits.push({ label: item.name, detail: item.category, route: `item:${routeOutlet}:${item.id}` });
  }

  const directory = await supplierDirectory(ctx);
  for (const supplier of directory) {
    if (outlet && !supplier.outlets.includes(outlet)) continue;
    if (!supplier.name.toLowerCase().includes(q)) continue;
    hits.push({ label: supplier.name, detail: supplier.category, route: `supplier:${supplier.id}` });
  }

  return hits.slice(0, 8);
}
