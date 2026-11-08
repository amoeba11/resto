import {
  claudeFromEnv,
  createOrderingFunctions,
  inngest,
  InlineStep,
  type AgentDeps,
} from "@resto/agents";
import { getDb } from "@resto/db";
import { accountingFromEnv, messengerFromEnv } from "@resto/integrations";

export const agentDeps: AgentDeps = {
  db: async () => (await getDb()).db,
  messenger: () => messengerFromEnv(),
  accounting: () => accountingFromEnv(),
  claude: () => claudeFromEnv(),
};

export const orderingFunctions = createOrderingFunctions(agentDeps);

export type Dispatch = { mode: "queued" | "inline" | "not_running"; result?: unknown };

/**
 * Hands work to the Ordering agent by sending an Inngest event. When Inngest isn't reachable
 * (local dev without `pnpm dev:inngest`), steps that don't need to wait run in-process instead,
 * so the app stays usable; anything that waits on time or people needs Inngest running.
 */
export async function dispatch(
  name: string,
  data: Record<string, unknown>,
  inline?: (step: InlineStep) => Promise<unknown>,
): Promise<Dispatch> {
  try {
    await inngest.send({ name, data });
    return { mode: "queued" };
  } catch (error) {
    if (!inline) {
      console.warn(`[resto] Inngest unavailable, ${name} not queued: ${(error as Error).message}`);
      return { mode: "not_running" };
    }
    const result = await inline(new InlineStep({ clock: { now: new Date() } }));
    return { mode: "inline", result };
  }
}
