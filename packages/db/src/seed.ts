/**
 * Demo data for Grove & Grain, the four-outlet group the prototype screens are built around.
 * Names, prices and contacts follow packages/shared/src/fixtures so the API and the screens
 * describe the same restaurant. Safe to run more than once.
 */
import type { Db } from "./client";
import {
  agentLimits,
  forecasts,
  items,
  organisations,
  outlets,
  stockLevels,
  supplierItems,
  suppliers,
  teamMembers,
} from "./schema";

export const DEMO_ORG_ID = "grove-grain";
export const DEMO_OWNER_ID = "mem_daniel";
export const DEMO_MANAGER_ID = "mem_ana";

const OUTLETS = [
  { id: "downtown", name: "Downtown", address: "112 Market St" },
  { id: "riverside", name: "Riverside", address: "28 River Ave" },
  { id: "midtown", name: "Midtown", address: "440 6th St" },
  { id: "airport", name: "Airport", address: "Terminal 2" },
] as const;

type OutletId = (typeof OUTLETS)[number]["id"];

const ITEMS = [
  { id: "whole-milk", name: "Whole milk, 1 gal", category: "Dairy", unit: "gal" },
  { id: "oat-milk", name: "Oat milk, 32 oz", category: "Dairy", unit: "carton" },
  { id: "cream", name: "Heavy cream, 1 qt", category: "Dairy", unit: "qt" },
  { id: "butter", name: "Salted butter, 1 lb", category: "Dairy", unit: "lb" },
  { id: "eggs", name: "Free-range eggs, dozen", category: "Pantry", unit: "dozen" },
  { id: "yogurt", name: "Greek yogurt, 2 lb", category: "Pantry", unit: "tub" },
  { id: "spinach", name: "Spinach", category: "Produce", unit: "kg" },
  { id: "avocado", name: "Avocado", category: "Produce", unit: "each" },
  { id: "tomatoes", name: "Tomatoes", category: "Produce", unit: "kg" },
  { id: "salmon", name: "Salmon portions", category: "Protein", unit: "portion" },
  { id: "croissants", name: "Croissants", category: "Bakery", unit: "each" },
  { id: "coffee", name: "House coffee beans", category: "Coffee", unit: "kg" },
] as const;

type ItemId = (typeof ITEMS)[number]["id"];

const SUPPLIERS = [
  {
    id: "freshfields",
    name: "FreshFields",
    category: "Produce",
    contactName: "Maya",
    phone: "+14155550132",
    leadTimeDays: 1,
    minOrderValue: 100,
  },
  {
    id: "coastal-dairy",
    name: "Coastal Dairy",
    category: "Dairy",
    contactName: "Marco",
    phone: "+14155550188",
    leadTimeDays: 0,
    minOrderValue: 75,
  },
  {
    id: "baker-co",
    name: "Baker & Co.",
    category: "Bakery",
    contactName: "Noah",
    phone: "+14155550191",
    leadTimeDays: 2,
    minOrderValue: 50,
  },
  {
    id: "bean-works",
    name: "Bean Works",
    category: "Coffee",
    contactName: "Lina",
    phone: "+14155550144",
    leadTimeDays: 3,
    minOrderValue: 200,
  },
  {
    id: "good-eggs",
    name: "Good Eggs",
    category: "Pantry",
    contactName: "Sam",
    phone: "+14155550155",
    leadTimeDays: 1,
    minOrderValue: 60,
  },
  {
    id: "meadow-co",
    name: "Meadow Co.",
    category: "Dairy",
    contactName: "Priya",
    phone: "+14155550177",
    leadTimeDays: 1,
    minOrderValue: 100,
  },
] as const;

/** [supplier, item, unit price, pack size, rank]. Rank 2 marks a backup supplier. */
const SUPPLIER_ITEMS: [string, ItemId, number, number, number][] = [
  ["coastal-dairy", "whole-milk", 3.4, 1, 1],
  ["coastal-dairy", "oat-milk", 2.66, 6, 1],
  ["coastal-dairy", "cream", 4.2, 1, 1],
  ["coastal-dairy", "butter", 3.8, 1, 1],
  ["meadow-co", "whole-milk", 3.55, 1, 2],
  ["meadow-co", "oat-milk", 2.45, 6, 2],
  ["good-eggs", "eggs", 5.5, 1, 1],
  ["good-eggs", "yogurt", 5.25, 1, 1],
  ["good-eggs", "salmon", 9, 1, 1],
  ["freshfields", "spinach", 4.2, 1, 1],
  ["freshfields", "avocado", 2.57, 12, 1],
  ["freshfields", "tomatoes", 3.4, 1, 1],
  ["baker-co", "croissants", 2.1, 12, 1],
  ["bean-works", "coffee", 18.5, 1, 1],
];

/** [outlet, item, par, on hand, daily usage]. */
const STOCK: [OutletId, ItemId, number, number, number][] = [
  ["riverside", "whole-milk", 20, 8, 18],
  ["riverside", "oat-milk", 18, 9, 16],
  ["riverside", "cream", 10, 4, 7],
  ["riverside", "butter", 12, 7, 6],
  ["riverside", "eggs", 12, 6, 10],
  ["riverside", "yogurt", 8, 3, 6],
  ["riverside", "croissants", 28, 36, 30],
  ["riverside", "coffee", 6, 4.5, 2.5],
  ["downtown", "whole-milk", 24, 16, 22],
  ["downtown", "oat-milk", 24, 20, 20],
  ["downtown", "cream", 10, 8, 6],
  ["downtown", "butter", 12, 10, 5],
  ["downtown", "spinach", 5, 3.2, 4],
  ["downtown", "avocado", 24, 28, 30],
  ["downtown", "tomatoes", 10, 6, 7],
  ["downtown", "eggs", 14, 9, 12],
  ["downtown", "coffee", 6, 5, 3],
  ["midtown", "tomatoes", 12, 14, 8],
  ["midtown", "croissants", 28, 20, 26],
  ["midtown", "coffee", 5, 2, 2],
  ["airport", "salmon", 20, 22, 14],
  ["airport", "croissants", 36, 30, 34],
  ["airport", "coffee", 8, 6, 3.5],
];

const FORECAST_DAYS = 14;

/** Busier on Fridays and Saturdays, quieter on Mondays. */
const WEEKDAY_FACTOR = [0.95, 0.85, 0.95, 1, 1.05, 1.15, 1.15];

function isoDate(d: Date): string {
  return d.toISOString().slice(0, 10);
}

export async function seedDemo(db: Db, options: { today?: Date } = {}): Promise<void> {
  const today = options.today ?? new Date();

  await db.transaction(async (tx) => {
    await tx
      .insert(organisations)
      .values({
        id: DEMO_ORG_ID,
        name: "Grove & Grain",
        currency: "USD",
        timezone: "America/Los_Angeles",
      })
      .onConflictDoNothing();

    await tx
      .insert(outlets)
      .values(OUTLETS.map((o) => ({ ...o, orgId: DEMO_ORG_ID })))
      .onConflictDoNothing();

    await tx
      .insert(teamMembers)
      .values([
        {
          id: DEMO_OWNER_ID,
          orgId: DEMO_ORG_ID,
          name: "Daniel Brooks",
          email: "daniel@groveandgrain.com",
          role: "owner",
        },
        {
          id: DEMO_MANAGER_ID,
          orgId: DEMO_ORG_ID,
          name: "Ana Ruiz",
          email: "ana@groveandgrain.com",
          role: "manager",
          outletId: "downtown",
        },
      ])
      .onConflictDoNothing();

    await tx
      .insert(items)
      .values(ITEMS.map((i) => ({ ...i, orgId: DEMO_ORG_ID })))
      .onConflictDoNothing();

    await tx
      .insert(suppliers)
      .values(
        SUPPLIERS.map((s) => ({
          ...s,
          orgId: DEMO_ORG_ID,
          whatsapp: s.phone,
          preferredChannel: "whatsapp" as const,
        })),
      )
      .onConflictDoNothing();

    await tx
      .insert(supplierItems)
      .values(
        SUPPLIER_ITEMS.map(([supplierId, itemId, unitPrice, packSize, rank]) => ({
          id: `si_${supplierId}_${itemId}`,
          orgId: DEMO_ORG_ID,
          supplierId,
          itemId,
          unitPrice,
          packSize,
          rank,
        })),
      )
      .onConflictDoNothing();

    await tx
      .insert(stockLevels)
      .values(
        STOCK.map(([outletId, itemId, par, onHand]) => ({
          id: `stk_${outletId}_${itemId}`,
          orgId: DEMO_ORG_ID,
          outletId,
          itemId,
          par,
          onHand,
          lastCountedAt: today,
        })),
      )
      .onConflictDoNothing();

    const forecastRows = STOCK.flatMap(([outletId, itemId, , , daily]) =>
      Array.from({ length: FORECAST_DAYS }, (_, offset) => {
        const day = new Date(today);
        day.setUTCDate(day.getUTCDate() + offset);
        const factor = WEEKDAY_FACTOR[day.getUTCDay()] ?? 1;
        return {
          orgId: DEMO_ORG_ID,
          outletId,
          itemId,
          date: isoDate(day),
          qty: Math.round(daily * factor * 10) / 10,
          source: "seed" as const,
        };
      }),
    );
    await tx.insert(forecasts).values(forecastRows).onConflictDoNothing();

    await tx
      .insert(agentLimits)
      .values([
        {
          id: "lim_ordering_all",
          orgId: DEMO_ORG_ID,
          agent: "ordering",
          enabled: true,
          spendCapPerOrder: 500,
          priceRiseThresholdPct: 5,
          approvedSupplierIds: ["freshfields", "coastal-dairy", "baker-co"],
        },
        { id: "lim_insights_all", orgId: DEMO_ORG_ID, agent: "insights", enabled: true },
        { id: "lim_labor_all", orgId: DEMO_ORG_ID, agent: "labor", enabled: true },
        {
          id: "lim_promotions_all",
          orgId: DEMO_ORG_ID,
          agent: "promotions",
          enabled: false,
          messageCapPerWeek: 1,
        },
      ])
      .onConflictDoNothing();
  });
}
