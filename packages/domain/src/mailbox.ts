/**
 * The mailbox an owner connected (Gmail today). Tokens arrive here already encrypted; this module
 * only stores them and tracks how far the agent has read.
 */
import { mailboxConnections, type Db, type MailboxProvider } from "@resto/db";
import { and, eq } from "drizzle-orm";
import { audit } from "./audit";
import type { ServiceContext } from "./context";

export type MailboxConnection = typeof mailboxConnections.$inferSelect;
type MailboxPatch = Partial<
  Omit<typeof mailboxConnections.$inferInsert, "id" | "orgId" | "provider" | "createdAt">
>;

export async function getMailbox(
  ctx: ServiceContext,
  provider: MailboxProvider = "gmail",
): Promise<MailboxConnection | null> {
  const [row] = await ctx.db
    .select()
    .from(mailboxConnections)
    .where(and(eq(mailboxConnections.orgId, ctx.orgId), eq(mailboxConnections.provider, provider)));
  return row ?? null;
}

/** Every connected mailbox across organisations, for the polling and watch-renewal jobs. */
export function activeMailboxes(db: Db, provider: MailboxProvider = "gmail") {
  return db
    .select()
    .from(mailboxConnections)
    .where(and(eq(mailboxConnections.provider, provider), eq(mailboxConnections.status, "active")));
}

/** The connection a push notification is about, by the mailbox's address. */
export async function findMailboxByAddress(
  db: Db,
  emailAddress: string,
  provider: MailboxProvider = "gmail",
): Promise<MailboxConnection | null> {
  const [row] = await db
    .select()
    .from(mailboxConnections)
    .where(
      and(
        eq(mailboxConnections.provider, provider),
        eq(mailboxConnections.emailAddress, emailAddress.toLowerCase()),
        eq(mailboxConnections.status, "active"),
      ),
    );
  return row ?? null;
}

export async function saveMailbox(
  ctx: ServiceContext,
  input: {
    provider: MailboxProvider;
    emailAddress: string;
    refreshToken: string;
    accessToken: string | null;
    accessTokenExpiresAt: Date | null;
    scopes: string;
    syncCursor: string | null;
    watchExpiresAt: Date | null;
    connectedBy: string;
  },
): Promise<MailboxConnection> {
  const values = {
    ...input,
    emailAddress: input.emailAddress.toLowerCase(),
    status: "active" as const,
    lastError: null,
    lastSyncedAt: null,
  };
  return ctx.db.transaction(async (tx) => {
    const [row] = await tx
      .insert(mailboxConnections)
      .values({ orgId: ctx.orgId, ...values })
      .onConflictDoUpdate({
        target: [mailboxConnections.orgId, mailboxConnections.provider],
        set: { ...values, updatedAt: new Date() },
      })
      .returning();
    await audit(
      tx,
      ctx.orgId,
      { type: "user", memberId: input.connectedBy },
      "mailbox.connected",
      { type: "mailbox", id: row!.id },
      { provider: input.provider, emailAddress: values.emailAddress, scopes: input.scopes },
    );
    return row!;
  });
}

export async function updateMailbox(
  ctx: ServiceContext,
  id: string,
  patch: MailboxPatch,
): Promise<void> {
  await ctx.db
    .update(mailboxConnections)
    .set({ ...patch, updatedAt: new Date() })
    .where(and(eq(mailboxConnections.orgId, ctx.orgId), eq(mailboxConnections.id, id)));
}

/** Forgets the tokens. Returns the old connection so the caller can revoke the grant with Google. */
export async function disconnectMailbox(
  ctx: ServiceContext,
  memberId: string,
  provider: MailboxProvider = "gmail",
): Promise<MailboxConnection | null> {
  const existing = await getMailbox(ctx, provider);
  if (!existing || existing.status === "disconnected") return existing;
  await ctx.db.transaction(async (tx) => {
    await tx
      .update(mailboxConnections)
      .set({
        status: "disconnected",
        refreshToken: "",
        accessToken: null,
        accessTokenExpiresAt: null,
        syncCursor: null,
        watchExpiresAt: null,
        updatedAt: new Date(),
      })
      .where(eq(mailboxConnections.id, existing.id));
    await audit(
      tx,
      ctx.orgId,
      { type: "user", memberId },
      "mailbox.disconnected",
      { type: "mailbox", id: existing.id },
      { provider, emailAddress: existing.emailAddress },
    );
  });
  return existing;
}
