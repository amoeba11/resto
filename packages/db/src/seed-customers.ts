/**
 * Customers synthesized from the sales history. Visit counts follow how often their favorite
 * dish actually sold. Last-visit is then nudged so the guardrail demo has both a weekly buyer
 * and someone who has not been in for more than a week.
 */
import { and, eq } from "drizzle-orm";
import type { Tx } from "./client";
import { DEMO_ORG_ID } from "./demo";
import { consents, customers, posOrderItems, posOrders, tasteProfiles } from "./schema";

type Person = {
  id: string;
  name: string;
  phone: string;
  email: string;
  outletId: "deli" | "roadhouse";
  menuId: string;
  segment: string;
  channel: "whatsapp" | "sms" | "email";
  optedIn: boolean;
  /** When true, last visit is inside the last 7 days and the send guardrail excludes them. */
  weekly: boolean;
};

const PEOPLE: Person[] = [
  {
    id: "cus_lena",
    name: "Lena Berg",
    phone: "+17345551001",
    email: "lena@example.com",
    outletId: "deli",
    menuId: "pastrami-rye",
    segment: "Pastrami regulars",
    channel: "whatsapp",
    optedIn: true,
    weekly: false,
  },
  {
    id: "cus_omar",
    name: "Omar Shah",
    phone: "+17345551002",
    email: "omar@example.com",
    outletId: "deli",
    menuId: "pastrami-rye",
    segment: "Pastrami regulars",
    channel: "whatsapp",
    optedIn: true,
    weekly: true,
  },
  {
    id: "cus_iris",
    name: "Iris Patel",
    phone: "+17345551003",
    email: "iris@example.com",
    outletId: "deli",
    menuId: "reuben",
    segment: "Reuben regulars",
    channel: "sms",
    optedIn: true,
    weekly: false,
  },
  {
    id: "cus_noah",
    name: "Noah Klein",
    phone: "+17345551004",
    email: "noah@example.com",
    outletId: "deli",
    menuId: "reuben",
    segment: "Reuben regulars",
    channel: "sms",
    optedIn: false,
    weekly: false,
  },
  {
    id: "cus_mia",
    name: "Mia Cole",
    phone: "+17345551005",
    email: "mia@example.com",
    outletId: "roadhouse",
    menuId: "ribs-plate",
    segment: "Ribs regulars",
    channel: "whatsapp",
    optedIn: true,
    weekly: false,
  },
  {
    id: "cus_leo",
    name: "Leo Park",
    phone: "+17345551006",
    email: "leo@example.com",
    outletId: "roadhouse",
    menuId: "roadhouse-burger",
    segment: "Burger regulars",
    channel: "email",
    optedIn: true,
    weekly: true,
  },
  {
    id: "cus_sofia",
    name: "Sofia Reyes",
    phone: "+17345551007",
    email: "sofia@example.com",
    outletId: "roadhouse",
    menuId: "fried-chicken",
    segment: "Fried chicken regulars",
    channel: "whatsapp",
    optedIn: true,
    weekly: false,
  },
  {
    id: "cus_theo",
    name: "Theo Martin",
    phone: "+17345551008",
    email: "theo@example.com",
    outletId: "roadhouse",
    menuId: "mac-cheese",
    segment: "Mac and cheese regulars",
    channel: "sms",
    optedIn: true,
    weekly: false,
  },
];

function addDays(iso: string, days: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export async function seedCustomers(db: Tx, today: Date): Promise<void> {
  const end = today.toISOString().slice(0, 10);
  const sales = await db
    .select({
      date: posOrders.businessDate,
      outletId: posOrders.outletId,
      menuId: posOrderItems.menuItemId,
      amount: posOrderItems.amount,
      orderId: posOrders.id,
    })
    .from(posOrderItems)
    .innerJoin(posOrders, eq(posOrders.id, posOrderItems.posOrderId))
    .where(eq(posOrders.orgId, DEMO_ORG_ID));

  await db
    .insert(customers)
    .values(
      PEOPLE.map((person) => ({
        id: person.id,
        orgId: DEMO_ORG_ID,
        name: person.name,
        phone: person.phone,
        email: person.email,
        outletId: person.outletId,
      })),
    )
    .onConflictDoNothing();

  const claimed = new Set<string>();
  for (const person of PEOPLE) {
    const theirs = sales.filter((row) => row.outletId === person.outletId && row.menuId === person.menuId);
    const dates = [...new Set(theirs.map((row) => row.date))].sort();
    const peers = PEOPLE.filter((other) => other.menuId === person.menuId);
    const index = peers.findIndex((other) => other.id === person.id);
    const mine = dates.filter((_, i) => i % peers.length === index);
    const spend = theirs
      .filter((row) => mine.includes(row.date))
      .reduce((sum, row) => sum + row.amount, 0);
    const lastVisit = person.weekly ? addDays(end, -1) : addDays(end, -12);
    await db
      .insert(tasteProfiles)
      .values({
        id: `taste_${person.id}`,
        orgId: DEMO_ORG_ID,
        customerId: person.id,
        segment: person.segment,
        favoriteMenuItemId: person.menuId,
        visits: mine.length,
        visitsPerWeek: Math.round((mine.length / 8) * 10) / 10,
        lastVisit,
        averageSpend: mine.length ? Math.round((spend / mine.length) * 100) / 100 : 0,
        lifetimeSpend: Math.round(spend * 100) / 100,
      })
      .onConflictDoNothing();

    await db
      .insert(consents)
      .values(
        (["whatsapp", "sms", "email"] as const).map((channel) => ({
          id: `con_${person.id}_${channel}`,
          orgId: DEMO_ORG_ID,
          customerId: person.id,
          channel,
          optedIn: person.optedIn && person.channel === channel,
        })),
      )
      .onConflictDoNothing();

    const stamp = theirs.find((row) => mine.includes(row.date) && !claimed.has(row.orderId));
    if (stamp) {
      claimed.add(stamp.orderId);
      await db
        .update(posOrders)
        .set({ customerId: person.id })
        .where(and(eq(posOrders.id, stamp.orderId), eq(posOrders.orgId, DEMO_ORG_ID)));
    }
  }
}
