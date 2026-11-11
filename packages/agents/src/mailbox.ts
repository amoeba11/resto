/**
 * The restaurant's own Gmail as a supplier channel. The agent emails suppliers from it, and reads
 * new mail from suppliers into the same steps as WhatsApp: replies go to 5.4 (track order) and
 * invoice attachments to 5.6 (match invoice). Mail from anyone who isn't a supplier is skipped
 * and never stored.
 */
import { organisations } from "@resto/db";
import {
  activeMailboxes,
  DomainError,
  disconnectMailbox,
  findSupplierByAddress,
  getMailbox,
  hasSupplierMessage,
  ingestInvoice,
  orderForEmailThread,
  recordSupplierReply,
  saveMailbox,
  updateMailbox,
  type EmailDetails,
  type MailboxConnection,
  type ServiceContext,
} from "@resto/domain";
import {
  ChannelRouter,
  decryptSecret,
  encryptSecret,
  exchangeGoogleCode,
  GMAIL_SCOPES,
  GmailApiError,
  GmailClient,
  GmailMessenger,
  GoogleOAuthError,
  mockMessengerShared,
  parseGmailMessage,
  refreshGoogleToken,
  revokeGoogleToken,
  stripQuotedReply,
  type GmailConfig,
  type ParsedAttachment,
  type ParsedEmail,
} from "@resto/integrations";
import type { SupplierMessenger } from "@resto/shared";
import { eq } from "drizzle-orm";
import { extractInvoice, type InvoiceInput } from "./parse/invoice";
import {
  EVENTS,
  processInvoice,
  receiveSupplierMessage,
  type AgentDeps,
  type Step,
} from "./workflows/ordering";

const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif"] as const;
const MAX_ATTACHMENT_BYTES = 15 * 1024 * 1024;
/** Renew Gmail's 7-day watch when it has less than this left. */
const WATCH_RENEW_MS = 2 * 24 * 60 * 60 * 1000;

const contextFor = async (deps: AgentDeps, orgId: string): Promise<ServiceContext> => ({
  db: await deps.db(),
  orgId,
  now: deps.now,
});

function requireGmail(deps: AgentDeps): GmailConfig {
  const config = deps.gmail?.() ?? null;
  if (!config) {
    throw new DomainError(
      "invalid_state",
      "Gmail isn't set up on this server. Add GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET and RESTO_ENCRYPTION_KEY.",
    );
  }
  return config;
}

/** A Gmail client for a stored connection. Refreshes the access token when it is about to expire. */
async function gmailClient(deps: AgentDeps, ctx: ServiceContext, mailbox: MailboxConnection) {
  const config = requireGmail(deps);
  const key = config.encryptionKey;
  let access = mailbox.accessToken ? decryptSecret(mailbox.accessToken, key) : null;
  let expiresAt = mailbox.accessTokenExpiresAt;
  return new GmailClient(async () => {
    if (access && expiresAt && expiresAt.getTime() - 60_000 > Date.now()) return access;
    try {
      const fresh = await refreshGoogleToken(
        config.oauth,
        decryptSecret(mailbox.refreshToken, key),
        deps.fetch,
      );
      access = fresh.accessToken;
      expiresAt = fresh.expiresAt;
      await updateMailbox(ctx, mailbox.id, {
        accessToken: encryptSecret(access, key),
        accessTokenExpiresAt: expiresAt,
      });
      return access;
    } catch (error) {
      if (error instanceof GoogleOAuthError && error.code === "invalid_grant") {
        await updateMailbox(ctx, mailbox.id, {
          status: "error",
          lastError: "Google access was removed or has expired. Connect Gmail again.",
        });
      }
      throw error;
    }
  }, deps.fetch);
}

// ---------------------------------------------------------------------------
// Sending

/** Sends email from the organisation's connected Gmail, looked up when a message goes out. */
export function gmailMessengerFor(deps: AgentDeps, orgId: string): SupplierMessenger {
  return {
    provider: "gmail",
    async send(message) {
      const ctx = await contextFor(deps, orgId);
      const mailbox = await getMailbox(ctx);
      if (!mailbox || mailbox.status !== "active") {
        throw new DomainError(
          "invalid_state",
          "Connect Gmail on the Integrations page so the agent can email this supplier",
        );
      }
      const [org] = await ctx.db
        .select({ name: organisations.name })
        .from(organisations)
        .where(eq(organisations.id, orgId));
      const client = await gmailClient(deps, ctx, mailbox);
      return new GmailMessenger(client, { address: mailbox.emailAddress, name: org?.name }).send(
        message,
      );
    },
  };
}

/** WhatsApp and SMS through `chat` (Twilio or the mock); email through Gmail, or the mock without it. */
export function supplierMessengerFor(
  deps: AgentDeps,
  orgId: string,
  chat: SupplierMessenger,
): SupplierMessenger {
  const email = deps.gmail?.() ? gmailMessengerFor(deps, orgId) : mockMessengerShared();
  return new ChannelRouter({ whatsapp: chat, sms: chat, email });
}

// ---------------------------------------------------------------------------
// Connecting

/** Finishes the Google sign-in: stores the tokens and starts reading mail from now on. */
export async function connectGmail(
  deps: AgentDeps,
  ctx: ServiceContext,
  input: { code: string; memberId: string },
) {
  const config = requireGmail(deps);
  const tokens = await exchangeGoogleCode(config.oauth, input.code, deps.fetch);
  const granted = tokens.scopes.split(/\s+/);
  if (GMAIL_SCOPES.some((s) => !granted.includes(s))) {
    throw new DomainError(
      "invalid_input",
      "Resto needs to both read and send Gmail. Connect again and tick both boxes when Google asks.",
    );
  }
  if (!tokens.refreshToken) {
    throw new DomainError(
      "invalid_state",
      "Google didn't grant offline access. Remove Resto under your Google Account's third-party access, then connect again.",
    );
  }
  const client = new GmailClient(async () => tokens.accessToken, deps.fetch);
  const profile = await client.profile();
  const watch = config.push ? await client.watch(config.push.topic) : null;
  const key = config.encryptionKey;
  const mailbox = await saveMailbox(ctx, {
    provider: "gmail",
    emailAddress: profile.emailAddress,
    refreshToken: encryptSecret(tokens.refreshToken, key),
    accessToken: encryptSecret(tokens.accessToken, key),
    accessTokenExpiresAt: tokens.expiresAt,
    scopes: tokens.scopes,
    syncCursor: watch?.historyId ?? profile.historyId,
    watchExpiresAt: watch ? new Date(Number(watch.expiration)) : null,
    connectedBy: input.memberId,
  });
  return mailboxSummary(mailbox, config);
}

/** Stops notifications, revokes Resto's access with Google and forgets the tokens. */
export async function disconnectGmail(deps: AgentDeps, ctx: ServiceContext, memberId: string) {
  const config = deps.gmail?.() ?? null;
  const mailbox = await getMailbox(ctx);
  if (config && mailbox?.status === "active" && mailbox.refreshToken) {
    try {
      const client = await gmailClient(deps, ctx, mailbox);
      if (mailbox.watchExpiresAt) await client.stop();
      await revokeGoogleToken(
        decryptSecret(mailbox.refreshToken, config.encryptionKey),
        deps.fetch,
      );
    } catch (error) {
      console.warn(`[resto] Couldn't revoke Gmail access cleanly: ${(error as Error).message}`);
    }
  }
  await disconnectMailbox(ctx, memberId);
}

export function mailboxSummary(mailbox: MailboxConnection | null, config: GmailConfig | null) {
  return {
    mode: config ? ("gmail" as const) : ("mock" as const),
    push: Boolean(config?.push),
    connection:
      mailbox && mailbox.status !== "disconnected"
        ? {
            emailAddress: mailbox.emailAddress,
            status: mailbox.status,
            lastSyncedAt: mailbox.lastSyncedAt?.toISOString() ?? null,
            lastError: mailbox.lastError,
          }
        : null,
  };
}

export async function mailboxStatus(deps: AgentDeps, ctx: ServiceContext) {
  return mailboxSummary(await getMailbox(ctx), deps.gmail?.() ?? null);
}

// ---------------------------------------------------------------------------
// Reading new mail

export type MailboxSyncResult = {
  /** New inbox messages looked at. */
  checked: number;
  /** Messages from suppliers, stored and read. */
  fromSuppliers: number;
  replies: { poId: string; status: string | null }[];
  invoices: string[];
  errors: string[];
};

const emptySync = (): MailboxSyncResult => ({
  checked: 0,
  fromSuppliers: 0,
  replies: [],
  invoices: [],
  errors: [],
});

/** Reads mail that arrived since the last sync. Safe to run twice: each email is handled once. */
export async function syncMailbox(deps: AgentDeps, orgId: string): Promise<MailboxSyncResult> {
  const result = emptySync();
  if (!deps.gmail?.()) return result;
  const ctx = await contextFor(deps, orgId);
  const mailbox = await getMailbox(ctx);
  if (!mailbox || mailbox.status !== "active") return result;
  const client = await gmailClient(deps, ctx, mailbox);

  try {
    let ids: string[] = [];
    let cursor: string;
    if (!mailbox.syncCursor) {
      cursor = (await client.profile()).historyId;
    } else {
      try {
        cursor = mailbox.syncCursor;
        let pageToken: string | undefined;
        do {
          const page = await client.listHistory(mailbox.syncCursor, pageToken);
          for (const entry of page.history ?? []) {
            for (const added of entry.messagesAdded ?? []) {
              const labels = added.message.labelIds ?? [];
              if (!labels.includes("SENT") && !labels.includes("DRAFT")) ids.push(added.message.id);
            }
          }
          cursor = page.historyId;
          pageToken = page.nextPageToken;
        } while (pageToken);
      } catch (error) {
        // Gmail keeps about a week of history; after a long gap, look at the last two days instead.
        if (!(error instanceof GmailApiError && error.status === 404)) throw error;
        ids = ((await client.listMessages("in:inbox newer_than:2d")).messages ?? []).map(
          (m) => m.id,
        );
        cursor = (await client.profile()).historyId;
      }
    }

    for (const id of [...new Set(ids)]) {
      result.checked++;
      try {
        await readEmail(deps, ctx, client, mailbox, id, result);
      } catch (error) {
        result.errors.push(`${id}: ${(error as Error).message}`);
      }
    }
    await updateMailbox(ctx, mailbox.id, {
      syncCursor: cursor,
      lastSyncedAt: new Date(),
      lastError: result.errors.length ? result.errors.join("; ").slice(0, 500) : null,
    });
    return result;
  } catch (error) {
    await updateMailbox(ctx, mailbox.id, { lastError: (error as Error).message.slice(0, 500) });
    throw error;
  }
}

function invoiceFile(a: ParsedAttachment): "pdf" | (typeof IMAGE_TYPES)[number] | null {
  const type = a.contentType.toLowerCase();
  if (type === "application/pdf" || /\.pdf$/i.test(a.filename)) return "pdf";
  if ((IMAGE_TYPES as readonly string[]).includes(type))
    return type as (typeof IMAGE_TYPES)[number];
  return null;
}

async function readEmail(
  deps: AgentDeps,
  ctx: ServiceContext,
  client: GmailClient,
  mailbox: MailboxConnection,
  id: string,
  result: MailboxSyncResult,
) {
  if (await hasSupplierMessage(ctx, "gmail", id)) return;
  const email = parseGmailMessage(await client.getMessage(id));
  if (!email.from || email.from.address === mailbox.emailAddress) return;
  const supplier = await findSupplierByAddress(ctx, email.from.address);
  if (!supplier) return;
  result.fromSuppliers++;

  const files = email.attachments.filter((a) => invoiceFile(a) && a.size <= MAX_ATTACHMENT_BYTES);
  const textInvoice = !files.length && /\binvoice\b/i.test(email.subject);
  const details = {
    subject: email.subject,
    threadId: email.threadId,
    internetMessageId: email.internetMessageId,
    attachments: email.attachments.map((a) => ({
      filename: a.filename,
      contentType: a.contentType,
      size: a.size,
    })),
  };
  const body = stripQuotedReply(email.text) || email.subject;

  if (!files.length && !textInvoice) {
    const reply = await receiveSupplierMessage(deps, {
      orgId: ctx.orgId,
      from: email.from.address,
      body,
      channel: "email",
      provider: "gmail",
      externalId: email.id,
      email: details,
    });
    if (reply.matched && reply.poId)
      result.replies.push({ poId: reply.poId, status: reply.status });
    return;
  }

  // An invoice email is logged as such, not read as a reply: "delivered" in an invoice shouldn't
  // move the order along. Its order is the thread's; otherwise invoice matching finds it.
  const threadOrder = await orderForEmailThread(ctx, supplier.id, email.threadId);
  await recordInvoiceEmail(ctx, supplier.id, email, body, details, threadOrder?.id);

  const inputs: InvoiceInput[] = [];
  for (const file of files) {
    const kind = invoiceFile(file)!;
    const data = file.data ?? (await client.getAttachment(email.id, file.attachmentId!));
    inputs.push(kind === "pdf" ? { kind: "pdf", data } : { kind: "image", data, mediaType: kind });
  }
  if (textInvoice) inputs.push({ kind: "text", text: email.text });

  for (const input of inputs) {
    const extracted = await extractInvoice(input, deps.claude());
    if (input.kind === "text" && !extracted.extraction.lines.length) continue;
    const invoice = await ingestInvoice(ctx, {
      ...extracted,
      source: "email",
      supplierId: supplier.id,
      poId: threadOrder?.id,
    });
    result.invoices.push(invoice.id);
  }
}

async function recordInvoiceEmail(
  ctx: ServiceContext,
  supplierId: string,
  email: ParsedEmail,
  body: string,
  details: EmailDetails,
  poId: string | undefined,
) {
  const files = email.attachments.map((a) => a.filename).join(", ");
  await recordSupplierReply(ctx, {
    supplierId,
    poId,
    body,
    parsed: {
      status: "unrelated",
      eta: null,
      lines: [],
      allOtherLinesConfirmed: false,
      summary: files ? `Sent an invoice by email (${files})` : "Sent an invoice by email",
    },
    parser: "invoice-email",
    provider: "gmail",
    channel: "email",
    externalId: email.id,
    email: details,
  });
}

// ---------------------------------------------------------------------------
// Workflows

/** Reads new mail, then wakes the order and invoice workflows waiting on it. */
export async function mailboxSyncHandler(deps: AgentDeps, data: { orgId: string }, step: Step) {
  const result = (await step.run("sync-mailbox", () =>
    syncMailbox(deps, data.orgId),
  )) as MailboxSyncResult;
  const events = [
    ...result.replies.map((r) => ({
      name: EVENTS.replyRecorded,
      data: { orgId: data.orgId, poId: r.poId, status: r.status },
    })),
    ...result.invoices.map((invoiceId) => ({
      name: EVENTS.invoiceReceived,
      data: { orgId: data.orgId, invoiceId },
    })),
  ];
  if (events.length) await step.sendEvent("mail-received", events);
  return result;
}

/** The same without Inngest: matches each new invoice in-process. */
export async function syncMailboxNow(deps: AgentDeps, orgId: string) {
  const result = await syncMailbox(deps, orgId);
  const ctx = await contextFor(deps, orgId);
  for (const invoiceId of result.invoices) await processInvoice(deps, ctx, invoiceId);
  return result;
}

/** Polling: asks every connected mailbox to sync. Covers setups without Pub/Sub push. */
export async function pollMailboxesHandler(deps: AgentDeps, step: Step) {
  if (!deps.gmail?.()) return { mailboxes: 0 };
  const db = await deps.db();
  const orgIds = (await step.run("list-mailboxes", async () =>
    (await activeMailboxes(db)).map((m) => m.orgId),
  )) as string[];
  if (orgIds.length) {
    await step.sendEvent(
      "sync-each",
      orgIds.map((orgId) => ({ name: EVENTS.mailboxChanged, data: { orgId } })),
    );
  }
  return { mailboxes: orgIds.length };
}

/** Gmail stops pushing after 7 days unless the watch is renewed. */
export async function renewMailboxWatches(deps: AgentDeps) {
  const config = deps.gmail?.() ?? null;
  if (!config?.push) return { renewed: 0 };
  const db = await deps.db();
  let renewed = 0;
  for (const mailbox of await activeMailboxes(db)) {
    if (mailbox.watchExpiresAt && mailbox.watchExpiresAt.getTime() - Date.now() > WATCH_RENEW_MS)
      continue;
    const ctx = await contextFor(deps, mailbox.orgId);
    try {
      const watch = await (await gmailClient(deps, ctx, mailbox)).watch(config.push.topic);
      await updateMailbox(ctx, mailbox.id, { watchExpiresAt: new Date(Number(watch.expiration)) });
      renewed++;
    } catch (error) {
      await updateMailbox(ctx, mailbox.id, { lastError: (error as Error).message.slice(0, 500) });
    }
  }
  return { renewed };
}
