/**
 * Eight weeks of sales, counts, waste and a supplier price rise for the demo.
 *
 * Sales are one check per outlet per service period (not every guest ticket) so the database
 * stays small while day-of-week and trend are still visible. The patterns are deliberate:
 *   - Pastrami on rye at the Deli climbs across the eight weeks.
 *   - Roadhouse strawberries are over par and expire in two days (seeded on stock_levels).
 *   - Romaine is the high-waste item, mostly spoiled.
 *   - Northbank's cod price steps up; the latest step matches supplier_items.
 *   - Roadhouse cheddar counts come in under the book quantity.
 *
 * Historical counts use today's on-hand as the book, so the shrink stands out. They are not a
 * reconstructed perpetual inventory.
 */
import type { PosChannel, WasteReason } from "@resto/shared";
import type { Tx } from "./client";
import { DEMO_ORG_ID } from "./demo";
import {
  menuItems,
  posOrderItems,
  posOrders,
  recipeLines,
  recipes,
  stockCounts,
  supplierPriceHistory,
  transfers,
  wasteLogs,
} from "./schema";

export const HISTORY_DAYS = 56;

export const DEMO_PATTERNS = {
  trendingDish: "pastrami-rye",
  expiringItem: "strawberries",
  expiringOutlet: "roadhouse",
  wasteItem: "romaine",
  varianceItem: "cheddar",
  varianceOutlet: "roadhouse",
  /** Counted quantity is this many below the book on every Roadhouse cheddar count. */
  cheddarShortBy: 4,
  priceRiseSupplierItem: "si_northbank_cod",
} as const;

type OutletId = "deli" | "roadhouse";

type Dish = {
  id: string;
  outlet: OutletId;
  name: string;
  category: string;
  price: number;
  /** Typical daily portions before the weekday factor and any trend. */
  base: number;
  /** Portion multiplier on the first and last day of the window. Omit for a flat dish. */
  trendFrom?: number;
  trendTo?: number;
  lines: [itemId: string, qty: number, unit: string][];
};

const MENU: Dish[] = [
  {
    id: "reuben",
    outlet: "deli",
    name: "Reuben",
    category: "Sandwiches",
    price: 18.5,
    base: 42,
    lines: [
      ["corned-beef", 0.35, "lb"],
      ["swiss", 0.12, "lb"],
      ["rye", 0.2, "loaf"],
      ["sauerkraut", 0.08, "lb"],
    ],
  },
  {
    id: "pastrami-rye",
    outlet: "deli",
    name: "Pastrami on rye",
    category: "Sandwiches",
    price: 17.5,
    base: 20,
    trendFrom: 0.55,
    trendTo: 1.9,
    lines: [
      ["pastrami", 0.33, "lb"],
      ["rye", 0.2, "loaf"],
      ["pickles", 0.02, "gal"],
    ],
  },
  {
    id: "turkey-sandwich",
    outlet: "deli",
    name: "Turkey sandwich",
    category: "Sandwiches",
    price: 15,
    base: 28,
    lines: [
      ["turkey", 0.28, "lb"],
      ["rye", 0.18, "loaf"],
      ["romaine", 0.08, "head"],
      ["tomatoes", 0.06, "lb"],
    ],
  },
  {
    id: "potato-salad",
    outlet: "deli",
    name: "Potato salad",
    category: "Sides",
    price: 6,
    base: 22,
    lines: [
      ["potatoes", 0.35, "lb"],
      ["eggs", 0.08, "dozen"],
      ["onions", 0.04, "lb"],
    ],
  },
  {
    id: "deli-slaw",
    outlet: "deli",
    name: "Deli slaw",
    category: "Sides",
    price: 5,
    base: 16,
    lines: [
      ["cabbage", 0.18, "head"],
      ["onions", 0.02, "lb"],
    ],
  },
  {
    id: "deli-coffee",
    outlet: "deli",
    name: "House coffee",
    category: "Drinks",
    price: 3.5,
    base: 55,
    lines: [
      ["coffee", 0.04, "lb"],
      ["whole-milk", 0.02, "gal"],
    ],
  },
  {
    id: "brisket-plate",
    outlet: "roadhouse",
    name: "Brisket plate",
    category: "Plates",
    price: 24,
    base: 36,
    lines: [
      ["brisket", 0.45, "lb"],
      ["potatoes", 0.4, "lb"],
      ["onions", 0.05, "lb"],
    ],
  },
  {
    id: "ribs-plate",
    outlet: "roadhouse",
    name: "Ribs",
    category: "Plates",
    price: 26,
    base: 30,
    lines: [
      ["ribs", 0.9, "lb"],
      ["cabbage", 0.12, "head"],
    ],
  },
  {
    id: "fried-chicken",
    outlet: "roadhouse",
    name: "Fried chicken",
    category: "Plates",
    price: 19,
    base: 34,
    lines: [
      ["chicken", 0.45, "bird"],
      ["buttermilk", 0.08, "qt"],
      ["potatoes", 0.25, "lb"],
    ],
  },
  {
    id: "fish-fry",
    outlet: "roadhouse",
    name: "Fish fry",
    category: "Plates",
    price: 21,
    base: 18,
    lines: [
      ["cod", 0.4, "lb"],
      ["potatoes", 0.3, "lb"],
    ],
  },
  {
    id: "roadhouse-burger",
    outlet: "roadhouse",
    name: "Roadhouse burger",
    category: "Sandwiches",
    price: 17,
    base: 40,
    lines: [
      ["ground-beef", 0.4, "lb"],
      ["brioche-buns", 1, "bun"],
      ["cheddar", 0.08, "lb"],
      ["tomatoes", 0.08, "lb"],
      ["romaine", 0.06, "head"],
      ["onions", 0.03, "lb"],
    ],
  },
  {
    id: "mac-cheese",
    outlet: "roadhouse",
    name: "Mac and cheese",
    category: "Sides",
    price: 8,
    base: 48,
    lines: [
      ["macaroni", 0.2, "lb"],
      ["cheddar", 0.12, "lb"],
      ["whole-milk", 0.08, "gal"],
      ["butter", 0.04, "lb"],
    ],
  },
  {
    id: "cheesy-grits",
    outlet: "roadhouse",
    name: "Cheesy grits",
    category: "Sides",
    price: 7,
    base: 20,
    lines: [
      ["grits", 0.18, "lb"],
      ["cheddar", 0.06, "lb"],
      ["butter", 0.03, "lb"],
      ["whole-milk", 0.05, "gal"],
    ],
  },
  {
    id: "rh-coffee",
    outlet: "roadhouse",
    name: "House coffee",
    category: "Drinks",
    price: 3.5,
    base: 70,
    lines: [
      ["coffee", 0.04, "lb"],
      ["whole-milk", 0.015, "gal"],
      ["oat-milk", 0.02, "carton"],
      ["cream", 0.01, "qt"],
    ],
  },
];

const PERIODS: Record<OutletId, { hour: number; weight: number; channel: PosChannel }[]> = {
  deli: [
    { hour: 11, weight: 0.22, channel: "dine_in" },
    { hour: 13, weight: 0.4, channel: "dine_in" },
    { hour: 15, weight: 0.13, channel: "takeout" },
    { hour: 18, weight: 0.25, channel: "dine_in" },
  ],
  roadhouse: [
    { hour: 12, weight: 0.16, channel: "dine_in" },
    { hour: 17, weight: 0.24, channel: "takeout" },
    { hour: 19, weight: 0.42, channel: "dine_in" },
    { hour: 21, weight: 0.18, channel: "dine_in" },
  ],
};

const WEEKDAY_FACTOR = [0.95, 0.85, 0.95, 1, 1.05, 1.15, 1.15];

const WASTE_COST: Record<string, number> = {
  romaine: 1.8,
  macaroni: 1.6,
  eggs: 5.5,
};

export type StockSnapshot = { outletId: string; itemId: string; onHand: number };

const round2 = (n: number) => Math.round(n * 100) / 100;

function isoDate(d: Date): string {
  return d.toISOString().slice(0, 10);
}

function addDays(iso: string, days: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function atHour(iso: string, hour: number): Date {
  return new Date(`${iso}T${String(hour).padStart(2, "0")}:00:00Z`);
}

function weekdayOf(iso: string): number {
  return new Date(`${iso}T00:00:00Z`).getUTCDay();
}

/** Split an integer across weights. The parts sum back to total. */
function splitQty(total: number, weights: number[]): number[] {
  if (total <= 0) return weights.map(() => 0);
  const sum = weights.reduce((a, b) => a + b, 0);
  const raw = weights.map((w) => (total * w) / sum);
  const floors = raw.map((n) => Math.floor(n));
  let left = total - floors.reduce((a, b) => a + b, 0);
  const order = raw
    .map((n, i) => ({ i, frac: n - Math.floor(n) }))
    .sort((a, b) => b.frac - a.frac || a.i - b.i);
  for (const slot of order) {
    if (left <= 0) break;
    floors[slot.i] = (floors[slot.i] ?? 0) + 1;
    left -= 1;
  }
  return floors;
}

function dailyQty(dish: Dish, dayIndex: number, weekday: number): number {
  const trend =
    dish.trendFrom === undefined || dish.trendTo === undefined
      ? 1
      : dish.trendFrom + ((dish.trendTo - dish.trendFrom) * dayIndex) / (HISTORY_DAYS - 1);
  const factor = WEEKDAY_FACTOR[weekday] ?? 1;
  return Math.max(0, Math.round(dish.base * factor * trend));
}

async function insertChunks<T>(rows: T[], write: (batch: T[]) => Promise<unknown>): Promise<void> {
  const size = 250;
  for (let i = 0; i < rows.length; i += size) await write(rows.slice(i, i + size));
}

function storageArea(itemId: string): "walk_in" | "freezer" | "dry" {
  if (["coffee", "grits", "macaroni", "rye", "brioche-buns"].includes(itemId)) return "dry";
  if (
    ["brisket", "ribs", "chicken", "ground-beef", "cod", "pastrami", "corned-beef"].includes(itemId)
  )
    return "freezer";
  return "walk_in";
}

export async function seedHistory(db: Tx, today: Date, stock: StockSnapshot[]): Promise<void> {
  const end = isoDate(today);
  const start = addDays(end, -(HISTORY_DAYS - 1));

  await db
    .insert(menuItems)
    .values(
      MENU.map((dish) => ({
        id: dish.id,
        orgId: DEMO_ORG_ID,
        outletId: dish.outlet,
        name: dish.name,
        category: dish.category,
        price: dish.price,
        active: true,
      })),
    )
    .onConflictDoNothing();

  await db
    .insert(recipes)
    .values(
      MENU.map((dish) => ({
        id: `rec_${dish.id}`,
        orgId: DEMO_ORG_ID,
        menuItemId: dish.id,
        name: dish.name,
        yieldQty: 1,
        yieldUnit: "portion",
      })),
    )
    .onConflictDoNothing();

  await db
    .insert(recipeLines)
    .values(
      MENU.flatMap((dish) =>
        dish.lines.map(([itemId, qty, unit], index) => ({
          id: `recl_${dish.id}_${index}`,
          orgId: DEMO_ORG_ID,
          recipeId: `rec_${dish.id}`,
          itemId,
          qty,
          unit,
        })),
      ),
    )
    .onConflictDoNothing();

  const orderRows: (typeof posOrders.$inferInsert)[] = [];
  const lineRows: (typeof posOrderItems.$inferInsert)[] = [];

  for (let dayIndex = 0; dayIndex < HISTORY_DAYS; dayIndex += 1) {
    const date = addDays(start, dayIndex);
    const weekday = weekdayOf(date);
    for (const outlet of ["deli", "roadhouse"] as const) {
      const periods = PERIODS[outlet];
      const dishes = MENU.filter((dish) => dish.outlet === outlet);
      const portions = dishes.map((dish) =>
        splitQty(
          dailyQty(dish, dayIndex, weekday),
          periods.map((p) => p.weight),
        ),
      );
      periods.forEach((period, periodIndex) => {
        const mains = new Set(
          dishes
            .filter((dish) => dish.category === "Sandwiches" || dish.category === "Plates")
            .map((dish) => dish.id),
        );
        const lines = dishes.flatMap((dish, dishIndex) => {
          const qty = portions[dishIndex]?.[periodIndex] ?? 0;
          if (qty <= 0) return [];
          return [
            {
              id: `cli_${outlet}_${date}_${period.hour}_${dish.id}`,
              orgId: DEMO_ORG_ID,
              posOrderId: `chk_${outlet}_${date}_${period.hour}`,
              menuItemId: dish.id,
              qty,
              unitPrice: dish.price,
              amount: round2(qty * dish.price),
            },
          ];
        });
        if (!lines.length) return;
        const subtotal = round2(lines.reduce((sum, line) => sum + line.amount, 0));
        const covers = lines
          .filter((line) => mains.has(line.menuItemId))
          .reduce((sum, line) => sum + line.qty, 0);
        orderRows.push({
          id: `chk_${outlet}_${date}_${period.hour}`,
          orgId: DEMO_ORG_ID,
          outletId: outlet,
          businessDate: date,
          orderedAt: atHour(date, period.hour),
          channel: period.channel,
          covers: covers > 0 ? covers : 1,
          subtotal,
          source: "seed",
        });
        lineRows.push(...lines);
      });
    }
  }

  await insertChunks(orderRows, (batch) =>
    db.insert(posOrders).values(batch).onConflictDoNothing(),
  );
  await insertChunks(lineRows, (batch) =>
    db.insert(posOrderItems).values(batch).onConflictDoNothing(),
  );

  const wasteRows: (typeof wasteLogs.$inferInsert)[] = [];
  for (let dayIndex = 0; dayIndex < HISTORY_DAYS; dayIndex += 1) {
    const date = addDays(start, dayIndex);
    const weekday = weekdayOf(date);
    if (weekday === 1 || weekday === 3 || weekday === 5) {
      const reason: WasteReason =
        weekday === 1 ? "spoiled" : weekday === 3 ? "expired" : "overprepped";
      wasteRows.push(
        wasteRow(
          "deli",
          "romaine",
          date,
          5,
          "head",
          reason,
          "Walk-in romaine turned before service",
        ),
      );
      wasteRows.push(
        wasteRow("roadhouse", "romaine", date, 1, "head", "spoiled", "Burger line lettuce"),
      );
    }
    if (weekday === 2) {
      wasteRows.push(
        wasteRow(
          "roadhouse",
          "macaroni",
          date,
          2,
          "lb",
          "overprepped",
          "Mac and cheese left from dinner",
        ),
      );
    }
    if (weekday === 0) {
      wasteRows.push(
        wasteRow("deli", "eggs", date, 1, "dozen", "dropped", "Dropped on the prep table"),
      );
    }
  }
  await insertChunks(wasteRows, (batch) =>
    db.insert(wasteLogs).values(batch).onConflictDoNothing(),
  );

  const countRows: (typeof stockCounts.$inferInsert)[] = [];
  for (let dayIndex = 0; dayIndex < HISTORY_DAYS; dayIndex += 1) {
    const date = addDays(start, dayIndex);
    if (weekdayOf(date) !== 0) continue;
    for (const row of stock) {
      const cheddarGap =
        row.outletId === DEMO_PATTERNS.varianceOutlet && row.itemId === DEMO_PATTERNS.varianceItem
          ? DEMO_PATTERNS.cheddarShortBy
          : 0;
      const expected =
        row.itemId === DEMO_PATTERNS.expiringItem ? 8 : round2(row.onHand + cheddarGap);
      countRows.push({
        id: `cnt_${row.outletId}_${row.itemId}_${date}`,
        orgId: DEMO_ORG_ID,
        outletId: row.outletId,
        itemId: row.itemId,
        qty: row.onHand,
        expectedQty: expected,
        method: "manual",
        storageArea: storageArea(row.itemId),
        countedBy: row.outletId === "deli" ? "mem_ana" : "mem_daniel",
        countedAt: atHour(date, 8),
      });
    }
  }
  await insertChunks(countRows, (batch) =>
    db.insert(stockCounts).values(batch).onConflictDoNothing(),
  );

  const completed = (daysAgo: number) => atHour(addDays(end, -daysAgo), 16);
  await db
    .insert(transfers)
    .values([
      {
        id: "xfer_cabbage_deli_roadhouse",
        orgId: DEMO_ORG_ID,
        fromOutletId: "deli",
        toOutletId: "roadhouse",
        itemId: "cabbage",
        qty: 6,
        unit: "head",
        status: "completed",
        note: "Roadhouse slaw ran ahead of the Deli.",
        requestedBy: "mem_daniel",
        createdAt: completed(18),
        completedAt: completed(18),
      },
      {
        id: "xfer_cheddar_roadhouse_deli",
        orgId: DEMO_ORG_ID,
        fromOutletId: "roadhouse",
        toOutletId: "deli",
        itemId: "cheddar",
        qty: 4,
        unit: "lb",
        status: "completed",
        note: "Deli was short on cheddar for the sandwich board.",
        requestedBy: "mem_ana",
        createdAt: completed(9),
        completedAt: completed(9),
      },
    ])
    .onConflictDoNothing();

  await db
    .insert(supplierPriceHistory)
    .values(
      [
        { daysAgo: 56, unitPrice: 9.4, note: "Contract price at the start of the window." },
        { daysAgo: 28, unitPrice: 10.45, note: "Northbank raised cod." },
        {
          daysAgo: 7,
          unitPrice: 11.5,
          note: "Second rise. Matches the price on the supplier item.",
        },
      ].map((step) => {
        const effectiveOn = addDays(end, -step.daysAgo);
        return {
          id: `sph_northbank_cod_${effectiveOn}`,
          orgId: DEMO_ORG_ID,
          supplierItemId: DEMO_PATTERNS.priceRiseSupplierItem,
          unitPrice: step.unitPrice,
          effectiveOn,
          note: step.note,
        };
      }),
    )
    .onConflictDoNothing();
}

function wasteRow(
  outletId: OutletId,
  itemId: string,
  date: string,
  qty: number,
  unit: string,
  reason: WasteReason,
  note: string,
): typeof wasteLogs.$inferInsert {
  const unitCost = WASTE_COST[itemId] ?? 0;
  return {
    id: `wst_${outletId}_${itemId}_${date}`,
    orgId: DEMO_ORG_ID,
    outletId,
    itemId,
    qty,
    unit,
    reason,
    unitCost,
    cost: round2(qty * unitCost),
    note,
    loggedBy: outletId === "deli" ? "mem_ana" : "mem_daniel",
    loggedAt: atHour(date, 21),
  };
}
