/**
 * Demo data for two Zingerman's restaurants in Ann Arbor: the Deli (422 Detroit St) and the
 * Roadhouse (2501 Jackson Rd). The restaurants and addresses are real; suppliers, contacts,
 * prices and stock levels are made up for the demo. The menus give a wide spread of
 * ingredients: deli meats, cheese and rye at the Deli; barbecue, fried chicken, fish, mac and
 * cheese and grits at the Roadhouse. Safe to run more than once.
 */
import { sql } from "drizzle-orm";
import type { Db } from "./client";
import { DEMO_MANAGER_ID, DEMO_ORG_ID, DEMO_OWNER_ID } from "./demo";
import { seedHistory } from "./seed-history";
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

export { DEMO_MANAGER_ID, DEMO_ORG_ID, DEMO_OWNER_ID };

const OUTLETS = [
  { id: "deli", name: "Deli", address: "422 Detroit St" },
  { id: "roadhouse", name: "Roadhouse", address: "2501 Jackson Rd" },
] as const;

type OutletId = (typeof OUTLETS)[number]["id"];

const ITEMS = [
  // Dairy and cheese
  { id: "whole-milk", name: "Whole milk, 1 gal", category: "Dairy", unit: "gal" },
  { id: "oat-milk", name: "Oat milk, 32 oz", category: "Dairy", unit: "carton" },
  { id: "cream", name: "Heavy cream, 1 qt", category: "Dairy", unit: "qt" },
  { id: "butter", name: "Salted butter, 1 lb", category: "Dairy", unit: "lb" },
  { id: "buttermilk", name: "Buttermilk, 1 qt", category: "Dairy", unit: "qt" },
  { id: "swiss", name: "Swiss cheese", category: "Dairy", unit: "lb" },
  { id: "cheddar", name: "Sharp cheddar", category: "Dairy", unit: "lb" },
  { id: "cream-cheese", name: "Cream cheese", category: "Dairy", unit: "lb" },
  // Meat and fish
  { id: "corned-beef", name: "Corned beef", category: "Meat", unit: "lb" },
  { id: "pastrami", name: "Pastrami", category: "Meat", unit: "lb" },
  { id: "turkey", name: "Roast turkey breast", category: "Meat", unit: "lb" },
  { id: "brisket", name: "Beef brisket", category: "Meat", unit: "lb" },
  { id: "ribs", name: "Pork spare ribs", category: "Meat", unit: "lb" },
  { id: "chicken", name: "Whole chicken", category: "Meat", unit: "bird" },
  { id: "ground-beef", name: "Ground beef", category: "Meat", unit: "lb" },
  { id: "cod", name: "Cod fillet", category: "Fish", unit: "lb" },
  // Produce
  { id: "potatoes", name: "Russet potatoes", category: "Produce", unit: "lb" },
  { id: "onions", name: "Yellow onions", category: "Produce", unit: "lb" },
  { id: "tomatoes", name: "Tomatoes", category: "Produce", unit: "lb" },
  { id: "romaine", name: "Romaine", category: "Produce", unit: "head" },
  { id: "cabbage", name: "Green cabbage", category: "Produce", unit: "head" },
  // Bakery
  { id: "rye", name: "Jewish rye loaf", category: "Bakery", unit: "loaf" },
  { id: "brioche-buns", name: "Brioche buns", category: "Bakery", unit: "bun" },
  // Pantry
  { id: "eggs", name: "Free-range eggs, dozen", category: "Pantry", unit: "dozen" },
  { id: "grits", name: "Stone-ground grits", category: "Pantry", unit: "lb" },
  { id: "macaroni", name: "Elbow macaroni", category: "Pantry", unit: "lb" },
  { id: "sauerkraut", name: "Sauerkraut", category: "Pantry", unit: "lb" },
  { id: "pickles", name: "Dill pickles", category: "Pantry", unit: "gal" },
  // Coffee
  { id: "coffee", name: "House coffee beans", category: "Coffee", unit: "lb" },
  // No supplier. The ordering agent skips it; Insights uses it as the expiring overstock.
  { id: "strawberries", name: "Strawberries", category: "Produce", unit: "qt" },
] as const;

type ItemId = (typeof ITEMS)[number]["id"];

/** Days the item keeps. Omitted for pantry goods that don't drive a use-by insight. */
const SHELF_LIFE: Partial<Record<ItemId, number>> = {
  "whole-milk": 10,
  "oat-milk": 30,
  cream: 7,
  butter: 60,
  buttermilk: 10,
  swiss: 21,
  cheddar: 21,
  "cream-cheese": 21,
  "corned-beef": 5,
  pastrami: 5,
  turkey: 4,
  brisket: 4,
  ribs: 4,
  chicken: 2,
  "ground-beef": 2,
  cod: 2,
  potatoes: 21,
  onions: 21,
  tomatoes: 5,
  romaine: 4,
  cabbage: 10,
  rye: 2,
  "brioche-buns": 2,
  eggs: 21,
  strawberries: 3,
};

const SUPPLIERS = [
  {
    id: "freshfields",
    name: "FreshFields",
    category: "Produce",
    contactName: "Maya",
    phone: "+17345550132",
    leadTimeDays: 1,
    minOrderValue: 100,
  },
  {
    id: "coastal-dairy",
    name: "Coastal Dairy",
    category: "Dairy",
    contactName: "Marco",
    phone: "+17345550188",
    leadTimeDays: 0,
    minOrderValue: 75,
  },
  {
    id: "northbank",
    name: "Northbank Meats",
    category: "Meat & fish",
    contactName: "Jerome",
    phone: "+17345550161",
    leadTimeDays: 1,
    minOrderValue: 150,
  },
  {
    id: "baker-co",
    name: "Baker & Co.",
    category: "Bakery",
    contactName: "Noah",
    phone: "+17345550191",
    leadTimeDays: 2,
    minOrderValue: 50,
  },
  {
    id: "bean-works",
    name: "Bean Works",
    category: "Coffee",
    contactName: "Lina",
    phone: "+17345550144",
    leadTimeDays: 3,
    minOrderValue: 200,
  },
  {
    id: "good-eggs",
    name: "Good Eggs",
    category: "Pantry",
    contactName: "Sam",
    phone: "+17345550155",
    leadTimeDays: 1,
    minOrderValue: 60,
  },
  {
    id: "meadow-co",
    name: "Meadow Co.",
    category: "Dairy",
    contactName: "Priya",
    phone: "+17345550177",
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
  ["coastal-dairy", "buttermilk", 1.95, 1, 1],
  ["coastal-dairy", "swiss", 7.4, 5, 1],
  ["coastal-dairy", "cheddar", 6.2, 5, 1],
  ["coastal-dairy", "cream-cheese", 3.9, 3, 1],
  ["meadow-co", "whole-milk", 3.55, 1, 2],
  ["meadow-co", "oat-milk", 2.45, 6, 2],
  ["meadow-co", "cheddar", 5.95, 5, 2],
  ["northbank", "corned-beef", 7.8, 10, 1],
  ["northbank", "pastrami", 9.2, 10, 1],
  ["northbank", "turkey", 6.5, 10, 1],
  ["northbank", "brisket", 6.4, 10, 1],
  ["northbank", "ribs", 4.1, 10, 1],
  ["northbank", "chicken", 9.5, 6, 1],
  ["northbank", "ground-beef", 5.2, 10, 1],
  ["northbank", "cod", 11.5, 5, 1],
  ["freshfields", "potatoes", 0.75, 50, 1],
  ["freshfields", "onions", 0.9, 25, 1],
  ["freshfields", "tomatoes", 2.4, 10, 1],
  ["freshfields", "romaine", 1.8, 12, 1],
  ["freshfields", "cabbage", 1.6, 6, 1],
  ["baker-co", "rye", 5.25, 6, 1],
  ["baker-co", "brioche-buns", 2.1, 12, 1],
  ["good-eggs", "eggs", 5.5, 1, 1],
  ["good-eggs", "grits", 5.25, 1, 1],
  ["good-eggs", "macaroni", 1.6, 10, 1],
  ["good-eggs", "sauerkraut", 2.2, 5, 1],
  ["good-eggs", "pickles", 14, 1, 1],
  ["bean-works", "coffee", 18.5, 1, 1],
];

function primaryUnitCost(itemId: ItemId): number | null {
  if (itemId === "strawberries") return 4.5;
  const offer = SUPPLIER_ITEMS.find((row) => row[1] === itemId && row[4] === 1);
  return offer ? offer[2] : null;
}

/** [outlet, item, par, on hand, daily usage]. */
const STOCK: [OutletId, ItemId, number, number, number][] = [
  // Roadhouse: barbecue, fried chicken, fish, burgers, mac and cheese, grits, coffee
  ["roadhouse", "whole-milk", 20, 8, 18],
  ["roadhouse", "oat-milk", 18, 9, 16],
  ["roadhouse", "cream", 10, 4, 7],
  ["roadhouse", "butter", 12, 7, 6],
  ["roadhouse", "buttermilk", 8, 3, 5],
  ["roadhouse", "cheddar", 15, 6, 8],
  ["roadhouse", "brisket", 40, 18, 22],
  ["roadhouse", "ribs", 50, 20, 28],
  ["roadhouse", "chicken", 30, 12, 16],
  ["roadhouse", "ground-beef", 30, 15, 18],
  ["roadhouse", "cod", 15, 6, 8],
  ["roadhouse", "potatoes", 60, 25, 35],
  ["roadhouse", "onions", 30, 12, 15],
  ["roadhouse", "tomatoes", 20, 9, 12],
  ["roadhouse", "romaine", 24, 10, 14],
  ["roadhouse", "brioche-buns", 28, 36, 30],
  ["roadhouse", "eggs", 12, 6, 10],
  ["roadhouse", "grits", 8, 3, 6],
  ["roadhouse", "macaroni", 25, 8, 12],
  ["roadhouse", "coffee", 6, 4.5, 2.5],
  // Deli: Reubens, pastrami and turkey sandwiches, potato salad, slaw, bagels
  ["deli", "corned-beef", 45, 20, 30],
  ["deli", "pastrami", 35, 14, 22],
  ["deli", "turkey", 25, 12, 15],
  ["deli", "swiss", 20, 9, 12],
  ["deli", "cream-cheese", 10, 4, 5],
  ["deli", "rye", 30, 12, 18],
  ["deli", "sauerkraut", 20, 8, 10],
  ["deli", "pickles", 6, 2, 3],
  ["deli", "potatoes", 40, 15, 20],
  ["deli", "onions", 20, 8, 9],
  ["deli", "tomatoes", 15, 7, 9],
  ["deli", "romaine", 12, 5, 6],
  ["deli", "cabbage", 10, 4, 5],
  ["deli", "whole-milk", 12, 6, 8],
  ["deli", "eggs", 15, 7, 9],
  ["deli", "coffee", 6, 3, 2],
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
        name: "Zingerman's",
        currency: "USD",
        timezone: "America/Detroit",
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
          email: "daniel@example.com",
          role: "owner",
        },
        {
          id: DEMO_MANAGER_ID,
          orgId: DEMO_ORG_ID,
          name: "Ana Ruiz",
          email: "ana@example.com",
          role: "manager",
          outletId: "deli",
        },
      ])
      .onConflictDoNothing();

    await tx
      .insert(items)
      .values(
        ITEMS.map((i) => ({
          ...i,
          orgId: DEMO_ORG_ID,
          shelfLifeDays: SHELF_LIFE[i.id] ?? null,
          unitCost: primaryUnitCost(i.id),
        })),
      )
      .onConflictDoUpdate({
        target: items.id,
        set: {
          shelfLifeDays: sql`excluded.shelf_life_days`,
          unitCost: sql`excluded.unit_cost`,
        },
      });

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

    const strawberriesExpire = isoDate(addUtcDays(today, 2));
    await tx
      .insert(stockLevels)
      .values({
        id: "stk_roadhouse_strawberries",
        orgId: DEMO_ORG_ID,
        outletId: "roadhouse",
        itemId: "strawberries",
        par: 6,
        onHand: 28,
        expiresOn: strawberriesExpire,
        lastCountedAt: today,
      })
      .onConflictDoUpdate({
        target: stockLevels.id,
        set: { expiresOn: sql`excluded.expires_on`, par: sql`excluded.par` },
      });

    const strawberryForecasts = Array.from({ length: FORECAST_DAYS }, (_, offset) => {
      const day = new Date(today);
      day.setUTCDate(day.getUTCDate() + offset);
      return {
        orgId: DEMO_ORG_ID,
        outletId: "roadhouse" as const,
        itemId: "strawberries",
        date: isoDate(day),
        qty: 1,
        source: "seed" as const,
      };
    });
    await tx.insert(forecasts).values(strawberryForecasts).onConflictDoNothing();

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
          approvedSupplierIds: ["freshfields", "coastal-dairy", "baker-co", "northbank"],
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

    await seedHistory(tx, today, [
      ...STOCK.map(([outletId, itemId, , onHand]) => ({ outletId, itemId, onHand })),
      { outletId: "roadhouse" as const, itemId: "strawberries" as const, onHand: 28 },
    ]);
  });
}

function addUtcDays(d: Date, days: number): Date {
  const next = new Date(d);
  next.setUTCDate(next.getUTCDate() + days);
  return next;
}
