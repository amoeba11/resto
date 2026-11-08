/**
 * Runs the P0 order-to-invoice path end to end in memory and narrates it.
 *   pnpm demo:order-to-invoice
 * Uses Claude to read the supplier's reply if ANTHROPIC_API_KEY is set; otherwise the rule-based reader.
 */
import { createDb, DEMO_MANAGER_ID, DEMO_ORG_ID, DEMO_OWNER_ID, seedDemo } from "@resto/db";
import {
  checkInDelivery,
  decideApproval,
  getInvoice,
  getOrder,
  ingestInvoice,
  usd,
} from "@resto/domain";
import { MockAccounting, MockMessenger } from "@resto/integrations";
import { orderReference } from "@resto/shared";
import {
  claudeFromEnv,
  extractInvoice,
  InlineStep,
  invoiceHandler,
  orderingRunHandler,
  orderLifecycleHandler,
  supplierMessageHandler,
  type AgentDeps,
} from "../src";

const clock = { now: new Date() };
const messenger = new MockMessenger();
const accounting = new MockAccounting();
const handle = await createDb();
await handle.migrate();
await seedDemo(handle.db, { today: clock.now });
const deps: AgentDeps = {
  db: async () => handle.db,
  messenger: () => messenger,
  accounting: () => accounting,
  claude: () => claudeFromEnv(),
  now: () => clock.now,
};
const ctx = { db: handle.db, orgId: DEMO_ORG_ID, now: () => clock.now };
const say = (heading: string, ...lines: string[]) => {
  console.log(`\n▸ ${heading}`);
  for (const line of lines) console.log(`  ${line.replace(/\n/g, "\n  ")}`);
};
const approve = async (opts: { if?: string }) => {
  const approvalId = opts.if?.match(/"(apr_[a-z0-9]+)"/)?.[1];
  if (!approvalId) return null;
  await decideApproval(ctx, { approvalId, decision: "approve", memberId: DEMO_OWNER_ID });
  say("Daniel taps Approve", "Nothing goes out for 5 minutes, so he can still undo.");
  return { data: { approvalId } };
};

say("5.1–5.2 The Ordering agent drafts Roadhouse's orders");
const run = new InlineStep({ clock });
await orderingRunHandler(deps, { orgId: DEMO_ORG_ID, outletId: "roadhouse" }, run);
const drafted = run.sent.map((e) => e.data as { orgId: string; poId: string });
for (const d of drafted) {
  const o = await getOrder(ctx, d.poId);
  console.log(
    `  ${o.supplier.name.padEnd(16)} ${usd(o.total).padStart(10)}  ${o.lines.length} item${o.lines.length === 1 ? "" : "s"}`,
  );
}
const coastal = (await Promise.all(drafted.map((d) => getOrder(ctx, d.poId)))).find(
  (o) => o.supplierId === "coastal-dairy",
)!;
const eggs = (await Promise.all(drafted.map((d) => getOrder(ctx, d.poId)))).find(
  (o) => o.supplierId === "good-eggs",
)!;
say(
  "Why this quantity? (whole milk)",
  coastal.lines.find((l) => l.itemId === "whole-milk")!.why ?? "",
);

say("Within limits? Coastal Dairy is approved and under $500, so it goes straight out");
await orderLifecycleHandler(
  deps,
  { orgId: DEMO_ORG_ID, poId: coastal.id },
  new InlineStep({
    clock,
    answer: async (id) => {
      if (id !== "wait-for-confirmation") return null;
      say("5.3 Sent on WhatsApp", messenger.outbox.at(-1)!.body);
      const milk = coastal.lines.find((l) => l.itemId === "whole-milk")!;
      const body = `Confirmed. We only have ${milk.qtyOrdered - 2} whole milk today. Rest is all good. Driver arriving 10:45.`;
      say("5.4 Marco replies", body);
      const inbound = new InlineStep({ clock });
      const result = (await supplierMessageHandler(
        deps,
        {
          orgId: DEMO_ORG_ID,
          from: coastal.supplier.whatsapp!,
          body,
          channel: "whatsapp",
          provider: "mock",
        },
        inbound,
      )) as { parser?: string; flags?: { message: string }[] };
      say(`Read by ${result.parser}`, ...(result.flags ?? []).map((f) => `⚑ ${f.message}`));
      return inbound.sent[0] ?? null;
    },
  }),
);

say("Within limits? Good Eggs isn't an approved supplier, so Daniel is asked");
await orderLifecycleHandler(
  deps,
  { orgId: DEMO_ORG_ID, poId: eggs.id },
  new InlineStep({
    clock,
    answer: async (id, opts) => (id.startsWith("wait-for-owner") ? approve(opts) : { data: {} }),
  }),
);
say("…5 minutes later it's sent", messenger.outbox.at(-1)!.body.split("\n")[1]!);

clock.now = new Date(clock.now.getTime() + 3 * 3600_000);
say("5.5 Ana checks in the Coastal Dairy delivery");
await checkInDelivery(ctx, {
  poId: coastal.id,
  memberId: DEMO_MANAGER_ID,
  checklist: { countedAgainstOrder: true, temperaturesOk: true },
});

const order = await getOrder(ctx, coastal.id);
const q = (id: string) => order.lines.find((l) => l.itemId === id)!.qtyOrdered;
const invoiceText = [
  "Coastal Dairy",
  "Invoice #CD-1048",
  `Ref: ${orderReference(order.id)}`,
  `Whole milk 1 gal  ${q("whole-milk")} x $3.40  $${(q("whole-milk") * 3.4).toFixed(2)}`,
  `Oat milk 32 oz  ${q("oat-milk")} x $3.00  $${(q("oat-milk") * 3).toFixed(2)}`,
  `Heavy cream 1 qt  ${q("cream")} x $4.20  $${(q("cream") * 4.2).toFixed(2)}`,
  `Salted butter 1 lb  ${q("butter")} x $3.80  $${(q("butter") * 3.8).toFixed(2)}`,
].join("\n");
say("5.6 The invoice arrives by email", invoiceText);
const { extraction, extractor } = await extractInvoice(
  { kind: "text", text: invoiceText },
  claudeFromEnv(),
);
const invoice = await ingestInvoice(ctx, { extraction, extractor, source: "email" });
await invoiceHandler(
  deps,
  { orgId: DEMO_ORG_ID, invoiceId: invoice.id },
  new InlineStep({ clock, answer: async (_id, opts) => approve(opts) }),
);
const detail = await getInvoice(ctx, invoice.id);
say(
  `3-way match: ${detail.match!.result}, ${usd(detail.match!.creditAmount)} to claim back`,
  ...detail.match!.discrepancies.map((d) => `• ${d.message} (${usd(d.creditDue)})`),
);
say("5.8 No bill posted; credit request sent after approval", messenger.outbox.at(-1)!.body);
say(
  "Done",
  `${messenger.outbox.length} messages sent, ${accounting.bills.length} bills posted, invoice ${detail.status}.`,
);
await handle.close();
