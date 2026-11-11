import { EVENTS, syncMailboxNow } from "@resto/agents";
import { agentDeps, dispatch, type Dispatch } from "./agent";

/** Ties Google's redirect back to the browser that started "Connect Gmail". */
export const GMAIL_STATE_COOKIE = "resto_gmail_state";

const running = new Map<string, Promise<Dispatch>>();

/**
 * Asks the agent to read new mail for an organisation: queued on Inngest when it's running,
 * otherwise read in-process. Overlapping requests (several open tabs) share one run.
 */
export function checkMail(orgId: string): Promise<Dispatch> {
  const existing = running.get(orgId);
  if (existing) return existing;
  const run = dispatch(EVENTS.mailboxChanged, { orgId }, () =>
    syncMailboxNow(agentDeps, orgId),
  ).finally(() => running.delete(orgId));
  running.set(orgId, run);
  return run;
}
