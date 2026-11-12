/**
 * Drafts campaigns from inventory insights and customer segments, then sends only after
 * the owner approves and the undo window has closed. Guardrails run in code.
 */
import {
  agentLimits,
  approvals,
  campaignSends,
  campaigns,
  consents,
  customers,
  insights,
  menuItems,
  posOrderItems,
  posOrders,
  tasteProfiles,
} from "@resto/db";
import { inQuietHours, screenRecipient, sendGate } from "@resto/guardrails";
import type { SupplierMessenger } from "@resto/shared";
import { and, desc, eq, gte, sql } from "drizzle-orm";
import { audit, logAgentAction } from "./audit";
import { nowOf, type ServiceContext } from "./context";
import { addDays, isoDate } from "./dates";
import { DomainError, notFound } from "./errors";
import { round2 } from "./text";

const CAP_DEFAULT = 1;

export type CampaignDraft = {
  id: string;
  name: string;
  segment: string;
  audience: string;
  offer: string;
  message: string;
  channel: "whatsapp" | "sms" | "email";
  outletId: string | null;
  insightId: string | null;
  expectedUplift: number;
  reasoning: string;
  audienceCount: number;
};

async function capFor(ctx: ServiceContext): Promise<number> {
  const [row] = await ctx.db
    .select()
    .from(agentLimits)
    .where(and(eq(agentLimits.orgId, ctx.orgId), eq(agentLimits.agent, "promotions")));
  if (row && !row.enabled) return 0;
  return row?.messageCapPerWeek ?? CAP_DEFAULT;
}

export async function draftCampaigns(ctx: ServiceContext): Promise<CampaignDraft[]> {
  const cap = await capFor(ctx);
  if (cap === 0) return [];
  const today = isoDate(nowOf(ctx));
  const weekAgo = addDays(today, -7);
  const findings = await ctx.db
    .select()
    .from(insights)
    .where(and(eq(insights.orgId, ctx.orgId), eq(insights.status, "open")));
  const targets = findings.filter((row) => row.kind === "expiring" || row.kind === "waste");
  const people = await ctx.db
    .select({
      customer: customers,
      taste: tasteProfiles,
      consent: consents,
    })
    .from(customers)
    .innerJoin(tasteProfiles, eq(tasteProfiles.customerId, customers.id))
    .innerJoin(consents, eq(consents.customerId, customers.id))
    .where(eq(customers.orgId, ctx.orgId));

  const drafts: CampaignDraft[] = [];
  for (const finding of targets) {
    const channel = "whatsapp" as const;
    const eligible = people.filter((person) => {
      if (finding.outletId && person.customer.outletId !== finding.outletId) return false;
      if (person.consent.channel !== channel) return false;
      const weekly = Boolean(person.taste.lastVisit && person.taste.lastVisit >= weekAgo);
      return screenRecipient({
        optedIn: person.consent.optedIn,
        sendsThisWeek: 0,
        weeklyBuyer: weekly,
        quietHours: false,
        messageCapPerWeek: cap,
      }).ok;
    });
    if (!eligible.length) continue;
    const item = finding.headline.split(" at ")[0] ?? finding.headline;
    const segment = eligible[0]!.taste.segment;
    drafts.push({
      id: `cmp_${finding.id}`,
      name: `${item} special`,
      segment,
      audience: `${eligible.length} opted-in guests at this outlet who didn't visit this week`,
      offer: `A special built around ${item}`,
      message: `We set aside ${item} for regulars today. Ask for the special before it's gone.`,
      channel,
      outletId: finding.outletId,
      insightId: finding.id,
      expectedUplift: round2(finding.impact * 0.4),
      reasoning: `From the insight "${finding.headline}". ${finding.detail} Weekly buyers and anyone not opted into WhatsApp are left out.`,
      audienceCount: eligible.length,
    });
  }

  const saved: CampaignDraft[] = [];
  for (const draft of drafts) {
    const [existing] = await ctx.db.select().from(campaigns).where(eq(campaigns.id, draft.id));
    if (existing) continue;
    await ctx.db.insert(campaigns).values({
      id: draft.id,
      orgId: ctx.orgId,
      outletId: draft.outletId,
      insightId: draft.insightId,
      name: draft.name,
      segment: draft.segment,
      audience: draft.audience,
      offer: draft.offer,
      message: draft.message,
      channel: draft.channel,
      sendAt: new Date(`${addDays(today, 1)}T15:00:00Z`),
      expectedUplift: draft.expectedUplift,
      reasoning: draft.reasoning,
      status: "pending_approval",
      audienceCount: draft.audienceCount,
    });
    await ctx.db.insert(approvals).values({
      orgId: ctx.orgId,
      outletId: draft.outletId,
      agent: "promotions",
      kind: "campaign",
      title: draft.name,
      reason: draft.reasoning,
      value: draft.expectedUplift,
      subjectType: "campaign",
      subjectId: draft.id,
    });
    saved.push(draft);
  }
  if (saved.length) {
    await logAgentAction(ctx.db, ctx.orgId, {
      agent: "promotions",
      kind: "draft_campaigns",
      status: "pending_approval",
      summary: `Drafted ${saved.length} campaign${saved.length === 1 ? "" : "s"} for approval. Nothing was sent.`,
      outcome: { ids: saved.map((row) => row.id) },
    });
  }
  return saved;
}

export async function listCustomers(ctx: ServiceContext) {
  const rows = await ctx.db
    .select({ customer: customers, taste: tasteProfiles, consent: consents })
    .from(customers)
    .leftJoin(tasteProfiles, eq(tasteProfiles.customerId, customers.id))
    .leftJoin(consents, eq(consents.customerId, customers.id))
    .where(eq(customers.orgId, ctx.orgId));
  const byId = new Map<
    string,
    {
      id: string;
      name: string;
      outletId: string | null;
      segment: string;
      visits: number;
      visitsPerWeek: number;
      lastVisit: string | null;
      averageSpend: number;
      lifetimeSpend: number;
      channels: { channel: string; optedIn: boolean }[];
    }
  >();
  for (const row of rows) {
    const current = byId.get(row.customer.id) ?? {
      id: row.customer.id,
      name: row.customer.name,
      outletId: row.customer.outletId,
      segment: row.taste?.segment ?? "",
      visits: row.taste?.visits ?? 0,
      visitsPerWeek: row.taste?.visitsPerWeek ?? 0,
      lastVisit: row.taste?.lastVisit ?? null,
      averageSpend: row.taste?.averageSpend ?? 0,
      lifetimeSpend: row.taste?.lifetimeSpend ?? 0,
      channels: [],
    };
    if (row.consent) current.channels.push({ channel: row.consent.channel, optedIn: row.consent.optedIn });
    byId.set(row.customer.id, current);
  }
  return [...byId.values()];
}

export async function customerHistory(ctx: ServiceContext, customerId: string) {
  const [customer] = await ctx.db
    .select()
    .from(customers)
    .where(and(eq(customers.orgId, ctx.orgId), eq(customers.id, customerId)));
  if (!customer) throw notFound("Customer", customerId);
  const orders = await ctx.db
    .select()
    .from(posOrders)
    .where(and(eq(posOrders.orgId, ctx.orgId), eq(posOrders.customerId, customerId)))
    .orderBy(desc(posOrders.businessDate));
  if (orders.length === 0) return [];
  const lines = await ctx.db
    .select({ orderId: posOrderItems.posOrderId, name: menuItems.name, amount: posOrderItems.amount })
    .from(posOrderItems)
    .innerJoin(menuItems, eq(menuItems.id, posOrderItems.menuItemId))
    .where(eq(posOrderItems.orgId, ctx.orgId));
  return orders.map((order) => ({
    id: order.id,
    date: order.businessDate,
    total: order.subtotal,
    dishes: lines.filter((line) => line.orderId === order.id).map((line) => line.name),
  }));
}

export async function listCampaigns(ctx: ServiceContext) {
  return ctx.db.select().from(campaigns).where(eq(campaigns.orgId, ctx.orgId)).orderBy(desc(campaigns.createdAt));
}

export async function sendCampaign(
  ctx: ServiceContext,
  campaignId: string,
  messenger: SupplierMessenger,
): Promise<{ sent: number; blocked: number }> {
  const [campaign] = await ctx.db
    .select()
    .from(campaigns)
    .where(and(eq(campaigns.orgId, ctx.orgId), eq(campaigns.id, campaignId)));
  if (!campaign) throw notFound("Campaign", campaignId);
  const [approval] = await ctx.db
    .select()
    .from(approvals)
    .where(and(eq(approvals.subjectType, "campaign"), eq(approvals.subjectId, campaignId)))
    .orderBy(desc(approvals.requestedAt));
  const gate = sendGate(
    {
      autoApproved: false,
      approval: approval
        ? { status: approval.status, undoUntil: approval.undoUntil }
        : null,
    },
    nowOf(ctx),
  );
  if (!gate.allowed) throw new DomainError("conflict", `Can't send yet: ${gate.reason}`);

  const cap = await capFor(ctx);
  const today = isoDate(nowOf(ctx));
  const weekAgo = addDays(today, -7);
  const quiet = inQuietHours(nowOf(ctx));
  const people = await ctx.db
    .select({ customer: customers, taste: tasteProfiles, consent: consents })
    .from(customers)
    .innerJoin(tasteProfiles, eq(tasteProfiles.customerId, customers.id))
    .innerJoin(consents, eq(consents.customerId, customers.id))
    .where(and(eq(customers.orgId, ctx.orgId), eq(consents.channel, campaign.channel)));

  const recent = await ctx.db
    .select({ customerId: campaignSends.customerId, n: sql<number>`count(*)` })
    .from(campaignSends)
    .where(and(eq(campaignSends.orgId, ctx.orgId), eq(campaignSends.status, "sent"), gte(campaignSends.sentAt, new Date(`${weekAgo}T00:00:00Z`))))
    .groupBy(campaignSends.customerId);
  const sentCount = new Map(recent.map((row) => [row.customerId, Number(row.n)]));

  let sent = 0;
  let blocked = 0;
  for (const person of people) {
    if (campaign.outletId && person.customer.outletId !== campaign.outletId) continue;
    const weekly = Boolean(person.taste.lastVisit && person.taste.lastVisit >= weekAgo);
    const check = screenRecipient({
      optedIn: person.consent.optedIn,
      sendsThisWeek: sentCount.get(person.customer.id) ?? 0,
      weeklyBuyer: weekly,
      quietHours: quiet,
      messageCapPerWeek: cap || CAP_DEFAULT,
    });
    if (!check.ok) {
      blocked += 1;
      await ctx.db.insert(campaignSends).values({
        orgId: ctx.orgId,
        campaignId,
        customerId: person.customer.id,
        channel: campaign.channel,
        status: "blocked",
        reason: check.reason,
      });
      continue;
    }
    const to = campaign.channel === "email" ? person.customer.email : person.customer.phone;
    if (!to) continue;
    await messenger.send({
      to,
      channel: campaign.channel,
      body: campaign.message,
      subject: campaign.channel === "email" ? campaign.name : undefined,
    });
    await ctx.db.insert(campaignSends).values({
      orgId: ctx.orgId,
      campaignId,
      customerId: person.customer.id,
      channel: campaign.channel,
      status: "sent",
      sentAt: nowOf(ctx),
    });
    sent += 1;
  }
  await ctx.db.update(campaigns).set({ status: "sent" }).where(eq(campaigns.id, campaignId));
  await audit(ctx.db, ctx.orgId, { type: "agent", agent: "promotions" }, "campaign.sent", {
    type: "campaign",
    id: campaignId,
  }, { sent, blocked });
  return { sent, blocked };
}
