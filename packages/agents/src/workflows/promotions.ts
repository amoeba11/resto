import { organisations } from "@resto/db";
import { draftCampaigns, type ServiceContext } from "@resto/domain";
import type { AgentDeps, Step } from "./ordering";

const run = async <T>(step: Step, id: string, fn: () => Promise<T>): Promise<T> =>
  (await step.run(id, fn)) as T;

export async function promotionsRunHandler(
  deps: AgentDeps,
  data: { orgId?: string },
  step: Step,
): Promise<{ drafted: number }> {
  const db = await deps.db();
  const orgIds = data.orgId
    ? [data.orgId]
    : (await db.select({ id: organisations.id }).from(organisations)).map((row) => row.id);
  let drafted = 0;
  for (const orgId of orgIds) {
    const ctx: ServiceContext = { db, orgId, now: deps.now };
    const rows = await run(step, `draft-${orgId}`, () => draftCampaigns(ctx));
    drafted += rows.length;
  }
  return { drafted };
}
