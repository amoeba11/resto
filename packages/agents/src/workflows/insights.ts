/**
 * Insights & Planning agent. Detects findings from the database, asks Claude to phrase and rank
 * them, and saves the feed. Numbers never come from the model.
 */
import { organisations } from "@resto/db";
import { detectInsights, saveInsights, type ServiceContext } from "@resto/domain";
import { narrateInsights } from "../insights/narrate";
import type { AgentDeps, Step } from "./ordering";

const run = async <T>(step: Step, id: string, fn: () => Promise<T>): Promise<T> =>
  (await step.run(id, fn)) as T;

export async function insightsRunHandler(
  deps: AgentDeps,
  data: { orgId?: string },
  step: Step,
): Promise<{ count: number }> {
  const db = await deps.db();
  const orgIds = data.orgId
    ? [data.orgId]
    : (await db.select({ id: organisations.id }).from(organisations)).map((row) => row.id);
  let count = 0;
  for (const orgId of orgIds) {
    const ctx: ServiceContext = { db, orgId, now: deps.now };
    const drafts = await run(step, `detect-${orgId}`, () => detectInsights(ctx));
    const narrated = await run(step, `narrate-${orgId}`, () => narrateInsights(deps.claude(), drafts));
    count += await run(step, `save-${orgId}`, () => saveInsights(ctx, narrated));
  }
  return { count };
}
