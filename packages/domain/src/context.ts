import type { Db } from "@resto/db";

/** Who is acting. Agents act inside owner limits; users act with their role's permissions. */
export type Actor =
  | { type: "user"; memberId: string }
  | { type: "agent"; agent: "ordering" | "insights" | "promotions" | "labor" }
  | { type: "supplier"; supplierId: string }
  | { type: "system" };

export type ServiceContext = {
  db: Db;
  orgId: string;
  /** Injectable clock so tests and demos can run on a fixed date. */
  now?: () => Date;
};

export const nowOf = (ctx: ServiceContext): Date => (ctx.now ? ctx.now() : new Date());

export const ORDERING_AGENT: Actor = { type: "agent", agent: "ordering" };

export function actorId(actor: Actor): string | null {
  switch (actor.type) {
    case "user":
      return actor.memberId;
    case "agent":
      return actor.agent;
    case "supplier":
      return actor.supplierId;
    default:
      return null;
  }
}
