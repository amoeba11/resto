/**
 * Answers a short set of owner questions from the database. Anything outside that set is refused
 * instead of guessed.
 */
import { listApprovals } from "./approvals";
import { nowOf, type ServiceContext } from "./context";
import { isoDate } from "./dates";
import { listInsights } from "./insights/store";
import { listWaste } from "./insights/stock";
import { listOrders, scopeOutlet } from "./queries";
import { round2 } from "./text";

const IN_TRANSIT = new Set(["sent", "confirmed", "out_for_delivery"]);

export async function answerQuestion(ctx: ServiceContext, memberId: string, question: string) {
  const outlet = await scopeOutlet(ctx, memberId, null);
  const q = question.toLowerCase();
  if (q.includes("waste")) return { answer: await wasteAnswer(ctx, outlet) };
  if (q.includes("late")) return { answer: await lateAnswer(ctx, outlet) };
  if (q.includes("need") || q.includes("today")) return { answer: await todayAnswer(ctx, outlet) };
  return {
    answer: "I can answer what needs you today, which orders are late, and where waste is highest. I won't guess past those.",
  };
}

async function wasteAnswer(ctx: ServiceContext, outlet: string | null) {
  const logs = (await listWaste(ctx)).filter((log) => !outlet || log.outletId === outlet);
  const totals = new Map<string, { name: string; outlet: string; cost: number }>();
  for (const log of logs) {
    const key = `${log.outletId}:${log.itemId}`;
    const current = totals.get(key) ?? { name: log.item, outlet: log.outletName, cost: 0 };
    current.cost = round2(current.cost + log.cost);
    totals.set(key, current);
  }
  const top = [...totals.values()].sort((a, b) => b.cost - a.cost || a.name.localeCompare(b.name))[0];
  if (!top) return "No waste is logged.";
  return `Waste is highest on ${top.name} at the ${top.outlet}: $${top.cost.toFixed(2)} logged.`;
}

async function lateAnswer(ctx: ServiceContext, outlet: string | null) {
  const today = isoDate(nowOf(ctx));
  const late = (await listOrders(ctx, { outletId: outlet ?? undefined })).filter(
    (order) => IN_TRANSIT.has(order.status) && order.deliveryDate < today,
  );
  if (!late.length) return "No orders are past their delivery date.";
  return late
    .slice(0, 3)
    .map((order) => `${order.supplierName} for the ${order.outletName} was due ${order.deliveryDate}.`)
    .join(" ");
}

async function todayAnswer(ctx: ServiceContext, outlet: string | null) {
  const waiting = await listApprovals(ctx, { status: "pending", outletId: outlet ?? undefined });
  const findings = await listInsights(ctx, outlet);
  const parts = [
    waiting.length
      ? `${waiting.length} approval${waiting.length === 1 ? "" : "s"} waiting, including ${waiting[0]!.title}.`
      : "No approvals are waiting.",
  ];
  if (findings[0]) parts.push(`Top finding: ${findings[0].headline}.`);
  return parts.join(" ");
}
