import { agentActions, auditLog, type Db } from "@resto/db";
import type { AgentActionStatus } from "@resto/shared";
import { actorId, type Actor } from "./context";

type Subject = { type: string; id: string };

/** Appends to the audit log. Every step of the order-to-invoice path calls this (spec 3, level 2). */
export async function audit(
  db: Db,
  orgId: string,
  actor: Actor,
  action: string,
  subject: Subject,
  data: Record<string, unknown> = {},
): Promise<void> {
  await db.insert(auditLog).values({
    orgId,
    actorType: actor.type,
    actorId: actorId(actor),
    action,
    subjectType: subject.type,
    subjectId: subject.id,
    data,
  });
}

/** Records what an agent did or proposed, for "Done for you" and the agent activity log. */
export async function logAgentAction(
  db: Db,
  orgId: string,
  entry: {
    agent: "ordering" | "insights" | "promotions" | "labor";
    kind: string;
    status: AgentActionStatus;
    summary: string;
    outletId?: string | null;
    subject?: Subject;
    input?: unknown;
    reasoning?: string;
    toolCalls?: unknown;
    outcome?: unknown;
  },
): Promise<string> {
  const [row] = await db
    .insert(agentActions)
    .values({
      orgId,
      outletId: entry.outletId ?? null,
      agent: entry.agent,
      kind: entry.kind,
      status: entry.status,
      summary: entry.summary,
      input: entry.input ?? null,
      reasoning: entry.reasoning ?? null,
      toolCalls: entry.toolCalls ?? null,
      outcome: entry.outcome ?? null,
      subjectType: entry.subject?.type ?? null,
      subjectId: entry.subject?.id ?? null,
    })
    .returning({ id: agentActions.id });
  return row!.id;
}
