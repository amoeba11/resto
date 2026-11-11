/**
 * The Ordering agent on a connected Gmail, against an in-memory fake of Google's APIs: connect,
 * email an order, read the supplier's reply in the same thread, take in an emailed invoice, and
 * ignore everyone who isn't a supplier.
 */
import { randomBytes } from "node:crypto";
import {
  createDb,
  DEMO_ORG_ID,
  DEMO_OWNER_ID,
  mailboxConnections,
  seedDemo,
  supplierMessages,
  type DbHandle,
} from "@resto/db";
import {
  decideApproval,
  draftOrders,
  emailThreadFor,
  getInvoice,
  getMailbox,
  getOrder,
  reviewOrder,
  sendOrder,
  updateSupplierContact,
  type ServiceContext,
} from "@resto/domain";
import { MockAccounting, MockMessenger, type GmailConfig } from "@resto/integrations";
import { orderReference } from "@resto/shared";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  connectGmail,
  disconnectGmail,
  InlineStep,
  mailboxSyncHandler,
  supplierMessengerFor,
  syncMailbox,
  syncMailboxNow,
  type AgentDeps,
} from "../src";

const OWNER = "owner@zingermans.test";
const SUPPLIER = "maya@coastaldairy.test";

/** Just enough of Gmail and Google OAuth for the agent. */
class FakeGoogle {
  historyId = 1000;
  messages = new Map<string, { message: Record<string, unknown>; history: number }>();
  sent: { raw: string; threadId?: string }[] = [];
  revoked: string[] = [];
  refreshFails = false;
  private n = 0;

  receive(input: {
    from: string;
    subject: string;
    text: string;
    threadId?: string;
    attachments?: { filename: string; mimeType: string; data: string }[];
  }) {
    const id = `in${++this.n}`;
    this.historyId++;
    const parts = [
      { mimeType: "text/plain", body: { data: Buffer.from(input.text).toString("base64url") } },
      ...(input.attachments ?? []).map((a) => ({
        mimeType: a.mimeType,
        filename: a.filename,
        body: { size: a.data.length, data: Buffer.from(a.data).toString("base64url") },
      })),
    ];
    this.messages.set(id, {
      history: this.historyId,
      message: {
        id,
        threadId: input.threadId ?? `t_${id}`,
        labelIds: ["INBOX"],
        payload: {
          mimeType: "multipart/mixed",
          headers: [
            { name: "From", value: input.from },
            { name: "Subject", value: input.subject },
            { name: "Message-ID", value: `<${id}@mail.test>` },
          ],
          parts,
        },
      },
    });
    return id;
  }

  fetch = (async (input: string | URL, init: RequestInit = {}) => {
    const url = new URL(String(input));
    const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
    if (url.host === "oauth2.googleapis.com" && url.pathname === "/token") {
      const params = new URLSearchParams(String(init.body));
      if (params.get("grant_type") === "refresh_token" && this.refreshFails) {
        return reply({ error: "invalid_grant" }, 400);
      }
      return reply({
        access_token: `ya29.${++this.n}`,
        expires_in: 3600,
        refresh_token: params.get("grant_type") === "authorization_code" ? "1//refresh" : undefined,
        scope:
          "https://www.googleapis.com/auth/gmail.readonly https://www.googleapis.com/auth/gmail.send",
      });
    }
    if (url.pathname === "/revoke") {
      this.revoked.push(url.searchParams.get("token")!);
      return reply({});
    }
    const path = url.pathname.replace("/gmail/v1/users/me", "");
    if (path === "/profile")
      return reply({ emailAddress: OWNER, historyId: String(this.historyId) });
    if (path === "/messages/send") {
      const body = JSON.parse(String(init.body)) as { raw: string; threadId?: string };
      this.sent.push(body);
      const id = `out${++this.n}`;
      this.historyId++;
      this.messages.set(id, {
        history: this.historyId,
        message: {
          id,
          threadId: body.threadId ?? `t_${id}`,
          labelIds: ["SENT"],
          payload: { headers: [{ name: "Message-ID", value: `<${id}@mail.gmail.com>` }] },
        },
      });
      return reply({ id, threadId: body.threadId ?? `t_${id}` });
    }
    if (path === "/history") {
      const start = Number(url.searchParams.get("startHistoryId"));
      const added = [...this.messages.values()].filter((m) => m.history > start);
      return reply({
        history: added.map((m) => ({
          id: String(m.history),
          messagesAdded: [{ message: m.message }],
        })),
        historyId: String(this.historyId),
      });
    }
    const one = path.match(/^\/messages\/([^/]+)$/);
    if (one) {
      const found = this.messages.get(one[1]!);
      return found ? reply(found.message) : reply({ error: { message: "Not found" } }, 404);
    }
    if (path === "/stop") return reply({});
    return reply({ error: { message: `unexpected ${path}` } }, 500);
  }) as typeof fetch;
}

let handle: DbHandle;
let deps: AgentDeps;
let ctx: ServiceContext;
const clock = { now: new Date("2026-03-13T08:00:00Z") };
const google = new FakeGoogle();
const gmail: GmailConfig = {
  oauth: { clientId: "id", clientSecret: "secret", redirectUri: "http://localhost:3000/cb" },
  encryptionKey: randomBytes(32),
  push: null,
};
let poId: string;
let reference: string;

beforeAll(async () => {
  handle = await createDb();
  await handle.migrate();
  await seedDemo(handle.db, { today: clock.now });
  deps = {
    db: async () => handle.db,
    messenger: (orgId) => supplierMessengerFor(deps, orgId, new MockMessenger(["whatsapp", "sms"])),
    accounting: () => new MockAccounting(),
    claude: () => null,
    now: () => clock.now,
    gmail: () => gmail,
    fetch: google.fetch,
  };
  ctx = { db: handle.db, orgId: DEMO_ORG_ID, now: () => clock.now };
  await updateSupplierContact(
    ctx,
    "coastal-dairy",
    { email: SUPPLIER, preferredChannel: "email" },
    DEMO_OWNER_ID,
  );
});

afterAll(async () => {
  await handle.close();
});

describe("connecting Gmail", () => {
  it("refuses to email suppliers before a mailbox is connected", async () => {
    await expect(
      deps.messenger(DEMO_ORG_ID).send({ to: SUPPLIER, channel: "email", body: "x", subject: "x" }),
    ).rejects.toThrow(/Connect Gmail/);
  });

  it("stores the mailbox with its tokens encrypted", async () => {
    const summary = await connectGmail(deps, ctx, { code: "auth-code", memberId: DEMO_OWNER_ID });
    expect(summary.connection).toMatchObject({ emailAddress: OWNER, status: "active" });
    const [row] = await handle.db.select().from(mailboxConnections);
    expect(row!.refreshToken).not.toContain("1//refresh");
    expect(row!.accessToken).not.toContain("ya29");
    expect(row!.syncCursor).toBe(String(google.historyId));
  });
});

describe("ordering by email", () => {
  it("sends the order from the restaurant's Gmail with the reference in the subject", async () => {
    const [draft] = await draftOrders(ctx, { outletId: "deli", supplierId: "coastal-dairy" });
    poId = draft!.poId;
    reference = orderReference(poId);
    const review = await reviewOrder(ctx, poId);
    if (review.decision === "needs_approval") {
      await decideApproval(ctx, {
        approvalId: review.approvalId,
        decision: "approve",
        memberId: DEMO_OWNER_ID,
      });
      clock.now = new Date(clock.now.getTime() + 6 * 60_000);
    }
    const result = await sendOrder(ctx, poId, deps.messenger(DEMO_ORG_ID));
    expect(result).toMatchObject({ sent: true, provider: "gmail" });

    const raw = Buffer.from(google.sent.at(-1)!.raw, "base64url").toString();
    expect(raw).toContain(`To: ${SUPPLIER}`);
    expect(raw).toContain(`From: "Zingerman's" <${OWNER}>`);
    expect(raw).toMatch(new RegExp(`Subject: =\\?UTF-8\\?B\\?`));
    const thread = await emailThreadFor(ctx, poId);
    expect(thread).toMatchObject({ threadId: expect.stringMatching(/^t_out/) });
    expect(thread!.subject).toContain(reference);
  });

  it("reads the supplier's reply in the thread and ignores everyone else", async () => {
    const thread = (await emailThreadFor(ctx, poId))!;
    google.receive({
      from: `"Maya Chen" <${SUPPLIER}>`,
      subject: thread.subject!,
      threadId: thread.threadId,
      text: `Confirmed, all good. Driver there by 7am.\n\nOn Fri, Mar 13 Zingerman's <${OWNER}> wrote:\n> Order ${reference}`,
    });
    google.receive({ from: "deals@newsletter.test", subject: "50% off", text: "Buy now" });

    const step = new InlineStep({ clock });
    const result = await mailboxSyncHandler(deps, { orgId: DEMO_ORG_ID }, step);
    expect(result).toMatchObject({ checked: 2, fromSuppliers: 1, invoices: [], errors: [] });
    expect(result.replies).toEqual([{ poId, status: "confirmed" }]);
    expect(step.sent).toEqual([
      { name: "resto/po.reply.recorded", data: { orgId: DEMO_ORG_ID, poId, status: "confirmed" } },
    ]);

    const order = await getOrder(ctx, poId);
    expect(order.status).toBe("confirmed");
    const inbound = await handle.db
      .select()
      .from(supplierMessages)
      .where(eq(supplierMessages.direction, "in"));
    expect(inbound).toHaveLength(1);
    expect(inbound[0]!.body).toBe("Confirmed, all good. Driver there by 7am.");
    expect(inbound[0]).toMatchObject({
      channel: "email",
      provider: "gmail",
      threadId: thread.threadId,
    });

    // Nothing new: nothing read twice.
    expect(await syncMailbox(deps, DEMO_ORG_ID)).toMatchObject({ checked: 0, fromSuppliers: 0 });
  });

  it("takes in an emailed invoice and links it to the thread's order", async () => {
    const order = await getOrder(ctx, poId);
    const lines = order.lines.filter((l) => l.qtyOrdered > 0);
    const total = lines.reduce((s, l) => s + l.qtyOrdered * l.unitPrice, 0);
    const text = [
      "Coastal Dairy",
      "Invoice INV-77",
      ...lines.map(
        (l) =>
          `${l.description} ${l.qtyOrdered} x $${l.unitPrice.toFixed(2)} $${(l.qtyOrdered * l.unitPrice).toFixed(2)}`,
      ),
      `Total $${total.toFixed(2)}`,
    ].join("\n");
    google.receive({
      from: SUPPLIER,
      subject: "Invoice INV-77 for your delivery",
      threadId: (await emailThreadFor(ctx, poId))!.threadId,
      text,
    });

    const result = await syncMailboxNow(deps, DEMO_ORG_ID);
    expect(result.invoices).toHaveLength(1);
    expect(result.replies).toEqual([]);
    expect(await getInvoice(ctx, result.invoices[0]!)).toMatchObject({
      poId,
      source: "email",
      number: "INV-77",
    });
    // An invoice email doesn't move the order along.
    expect((await getOrder(ctx, poId)).status).toBe("confirmed");
  });

  it("asks for a reconnect when Google access is revoked", async () => {
    await handle.db
      .update(mailboxConnections)
      .set({ accessTokenExpiresAt: new Date(0) })
      .where(eq(mailboxConnections.orgId, DEMO_ORG_ID));
    google.refreshFails = true;
    await expect(syncMailbox(deps, DEMO_ORG_ID)).rejects.toThrow(/invalid_grant/);
    expect(await getMailbox(ctx)).toMatchObject({ status: "error" });
    google.refreshFails = false;
  });

  it("disconnects and revokes Resto's access", async () => {
    await connectGmail(deps, ctx, { code: "again", memberId: DEMO_OWNER_ID });
    await disconnectGmail(deps, ctx, DEMO_OWNER_ID);
    expect(google.revoked).toEqual(["1//refresh"]);
    expect(await getMailbox(ctx)).toMatchObject({ status: "disconnected", refreshToken: "" });
    await expect(
      deps.messenger(DEMO_ORG_ID).send({ to: SUPPLIER, channel: "email", body: "x", subject: "x" }),
    ).rejects.toThrow(/Connect Gmail/);
  });
});
