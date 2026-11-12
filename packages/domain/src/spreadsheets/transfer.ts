/**
 * Import inventory, counts and sales after a column-mapping preview, and export the same
 * datasets (plus waste, and insights once that table exists). Writes go through one transaction
 * and one audit row.
 */
import {
  items,
  insights,
  menuItems,
  newId,
  outlets,
  posOrderItems,
  posOrders,
  stockCounts,
  stockLevels,
  wasteLogs,
  type Db,
} from "@resto/db";
import { COUNT_METHODS, POS_CHANNELS, STORAGE_AREAS, type CountMethod, type PosChannel, type StorageArea } from "@resto/shared";
import { and, asc, eq } from "drizzle-orm";
import { audit } from "../audit";
import { nowOf, type Actor, type ServiceContext } from "../context";
import { isoDate } from "../dates";
import { DomainError } from "../errors";
import {
  EXPORT_HEADERS,
  IMPORT_COLUMNS,
  suggestMapping,
  type ColumnMapping,
  type ExportKind,
  type ImportKind,
} from "./columns";
import { toCsv } from "./csv";
import { writeXlsx, type TabularFile } from "./read";

export type ImportError = { row: number; message: string };

export type ImportPreview = {
  kind: ImportKind;
  columns: (typeof IMPORT_COLUMNS)[ImportKind];
  mapping: ColumnMapping;
  preview: Record<string, string>[];
  errors: ImportError[];
  valid: number;
  invalid: number;
};

export type ImportCommit = ImportPreview & { written: number };

export type SpreadsheetFile = {
  filename: string;
  contentType: string;
  body: Buffer;
};

const round2 = (n: number) => Math.round(n * 100) / 100;
const round3 = (n: number) => Math.round(n * 1000) / 1000;

type OutletRow = { id: string; name: string };

function cell(headers: string[], row: string[], mapping: ColumnMapping, field: string): string {
  const header = mapping[field];
  if (!header) return "";
  const index = headers.indexOf(header);
  return index >= 0 ? (row[index] ?? "").trim() : "";
}

function parseNumber(value: string): number | null | "bad" {
  const trimmed = value.trim();
  if (!trimmed) return null;
  const n = Number(trimmed.replace(/[$,]/g, ""));
  if (!Number.isFinite(n) || n < 0) return "bad";
  return n;
}

function parseDate(value: string): string | null | "bad" {
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed;
  const match = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(trimmed);
  if (!match) return "bad";
  const month = match[1] ?? "";
  const day = match[2] ?? "";
  const year = match[3] ?? "";
  return `${year}-${month.padStart(2, "0")}-${day.padStart(2, "0")}`;
}

function parseEnum<T extends string>(value: string, allowed: readonly T[], aliases: Record<string, T>): T | null | "bad" {
  const trimmed = value.trim().toLowerCase().replace(/[_-]+/g, " ");
  if (!trimmed) return null;
  if ((allowed as readonly string[]).includes(trimmed.replace(/ /g, "_"))) {
    return trimmed.replace(/ /g, "_") as T;
  }
  return aliases[trimmed] ?? "bad";
}

const AREA_ALIASES: Record<string, StorageArea> = {
  "walk in": "walk_in",
  freezer: "freezer",
  dry: "dry",
  "dry store": "dry",
  bar: "bar",
};

const CHANNEL_ALIASES: Record<string, PosChannel> = {
  "dine in": "dine_in",
  takeout: "takeout",
  "take out": "takeout",
  delivery: "delivery",
};

function slug(name: string): string {
  const out = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 40);
  return out || "item";
}

async function loadOutlets(db: Db, orgId: string): Promise<Map<string, OutletRow>> {
  const rows = await db.select({ id: outlets.id, name: outlets.name }).from(outlets).where(eq(outlets.orgId, orgId));
  const map = new Map<string, OutletRow>();
  for (const row of rows) {
    map.set(row.id.toLowerCase(), row);
    map.set(row.name.toLowerCase(), row);
  }
  return map;
}

function mappingErrors(kind: ImportKind, mapping: ColumnMapping): ImportError[] {
  return IMPORT_COLUMNS[kind]
    .filter((column) => column.required && !mapping[column.field])
    .map((column) => ({ row: 0, message: `Map a column to ${column.label}` }));
}

function resolvedMapping(kind: ImportKind, file: TabularFile, mapping?: ColumnMapping): ColumnMapping {
  const suggested = suggestMapping(kind, file.headers);
  if (!mapping) return suggested;
  const merged: ColumnMapping = { ...suggested };
  for (const column of IMPORT_COLUMNS[kind]) {
    if (column.field in mapping) merged[column.field] = mapping[column.field] ?? null;
  }
  return merged;
}

type PlannedInventory = {
  row: number;
  name: string;
  outletId: string;
  category: string | null;
  unit: string | null;
  onHand: number | null;
  par: number | null;
  unitCost: number | null;
  shelfLifeDays: number | null;
  display: Record<string, string>;
};

async function planInventory(
  ctx: ServiceContext,
  file: TabularFile,
  mapping: ColumnMapping,
): Promise<{ planned: PlannedInventory[]; errors: ImportError[] }> {
  const outletsByName = await loadOutlets(ctx.db, ctx.orgId);
  const catalog = await ctx.db.select({ name: items.name }).from(items).where(eq(items.orgId, ctx.orgId));
  const known = new Set(catalog.map((item) => item.name.toLowerCase()));
  const planned: PlannedInventory[] = [];
  const errors: ImportError[] = [];
  file.rows.forEach((row, index) => {
    const rowNumber = index + 2;
    const name = cell(file.headers, row, mapping, "item_name");
    const outletName = cell(file.headers, row, mapping, "outlet");
    const outlet = outletsByName.get(outletName.toLowerCase());
    const onHand = parseNumber(cell(file.headers, row, mapping, "on_hand"));
    const par = parseNumber(cell(file.headers, row, mapping, "par"));
    const unitCost = parseNumber(cell(file.headers, row, mapping, "unit_cost"));
    const shelf = parseNumber(cell(file.headers, row, mapping, "shelf_life_days"));
    const problems: string[] = [];
    if (!name) problems.push("Item name is required");
    else if (!known.has(name.toLowerCase()) && !cell(file.headers, row, mapping, "unit")) {
      problems.push(`${name} is new and needs a unit`);
    }
    if (!outletName) problems.push("Outlet is required");
    else if (!outlet) problems.push(`${outletName} is not an outlet`);
    if (onHand === "bad") problems.push("On hand must be a number");
    if (par === "bad") problems.push("Par must be a number");
    if (unitCost === "bad") problems.push("Unit cost must be a number");
    if (shelf === "bad" || (typeof shelf === "number" && !Number.isInteger(shelf))) {
      problems.push("Shelf life days must be a whole number");
    }
    if (problems.length || !outlet) {
      errors.push({ row: rowNumber, message: problems.join(". ") || "This row can't be imported" });
      return;
    }
    planned.push({
      row: rowNumber,
      name,
      outletId: outlet.id,
      category: cell(file.headers, row, mapping, "category") || null,
      unit: cell(file.headers, row, mapping, "unit") || null,
      onHand: onHand === "bad" ? null : onHand,
      par: par === "bad" ? null : par,
      unitCost: unitCost === "bad" ? null : unitCost,
      shelfLifeDays: shelf === "bad" || shelf === null ? null : shelf,
      display: {
        "Item name": name,
        Outlet: outlet.name,
        "On hand": onHand === null || onHand === "bad" ? "" : String(onHand),
        Par: par === null || par === "bad" ? "" : String(par),
      },
    });
  });
  return { planned, errors };
}

async function writeInventory(ctx: ServiceContext, planned: PlannedInventory[]): Promise<number> {
  const { db, orgId } = ctx;
  const catalog = await db.select().from(items).where(eq(items.orgId, orgId));
  const byName = new Map(catalog.map((item) => [item.name.toLowerCase(), item]));
  let written = 0;
  for (const row of planned) {
    let item = byName.get(row.name.toLowerCase());
    if (!item) {
      if (!row.unit) continue;
      let id = `imp-${slug(row.name)}`;
      const [clash] = await db.select({ name: items.name }).from(items).where(eq(items.id, id));
      if (clash) id = newId("item");
      const [created] = await db
        .insert(items)
        .values({
          id,
          orgId,
          name: row.name,
          category: row.category ?? "General",
          unit: row.unit,
          unitCost: row.unitCost,
          shelfLifeDays: row.shelfLifeDays,
        })
        .returning();
      item = created!;
      byName.set(item.name.toLowerCase(), item);
    } else if (row.unitCost !== null || row.shelfLifeDays !== null || row.category || row.unit) {
      await db
        .update(items)
        .set({
          ...(row.category ? { category: row.category } : {}),
          ...(row.unit ? { unit: row.unit } : {}),
          ...(row.unitCost !== null ? { unitCost: row.unitCost } : {}),
          ...(row.shelfLifeDays !== null ? { shelfLifeDays: row.shelfLifeDays } : {}),
        })
        .where(eq(items.id, item.id));
    }
    const stockId = `stk_${row.outletId}_${item.id}`;
    await db
      .insert(stockLevels)
      .values({
        id: stockId,
        orgId,
        outletId: row.outletId,
        itemId: item.id,
        par: row.par ?? 0,
        onHand: row.onHand ?? 0,
      })
      .onConflictDoUpdate({
        target: [stockLevels.outletId, stockLevels.itemId],
        set: {
          ...(row.par !== null ? { par: row.par } : {}),
          ...(row.onHand !== null ? { onHand: row.onHand } : {}),
          updatedAt: nowOf(ctx),
        },
      });
    written += 1;
  }
  return written;
}

type PlannedCount = {
  row: number;
  outletId: string;
  itemId: string;
  qty: number;
  expectedQty: number | null;
  countedAt: Date;
  storageArea: StorageArea | null;
  method: CountMethod;
  display: Record<string, string>;
};

async function planCounts(
  ctx: ServiceContext,
  file: TabularFile,
  mapping: ColumnMapping,
): Promise<{ planned: PlannedCount[]; errors: ImportError[] }> {
  const outletsByName = await loadOutlets(ctx.db, ctx.orgId);
  const catalog = await ctx.db.select().from(items).where(eq(items.orgId, ctx.orgId));
  const byName = new Map(catalog.map((item) => [item.name.toLowerCase(), item]));
  const today = isoDate(nowOf(ctx));
  const planned: PlannedCount[] = [];
  const errors: ImportError[] = [];
  file.rows.forEach((row, index) => {
    const rowNumber = index + 2;
    const name = cell(file.headers, row, mapping, "item_name");
    const outletName = cell(file.headers, row, mapping, "outlet");
    const outlet = outletsByName.get(outletName.toLowerCase());
    const item = byName.get(name.toLowerCase());
    const qty = parseNumber(cell(file.headers, row, mapping, "qty"));
    const expected = parseNumber(cell(file.headers, row, mapping, "expected_qty"));
    const counted = parseDate(cell(file.headers, row, mapping, "counted_at"));
    const area = parseEnum(cell(file.headers, row, mapping, "storage_area"), STORAGE_AREAS, AREA_ALIASES);
    const method = parseEnum(cell(file.headers, row, mapping, "method"), COUNT_METHODS, {
      manual: "manual",
      camera: "camera",
      voice: "voice",
    });
    const problems: string[] = [];
    if (!name) problems.push("Item name is required");
    else if (!item) problems.push(`${name} isn't in the catalog`);
    if (!outletName) problems.push("Outlet is required");
    else if (!outlet) problems.push(`${outletName} is not an outlet`);
    if (qty === null) problems.push("Counted quantity is required");
    else if (qty === "bad") problems.push("Counted quantity must be a number");
    if (expected === "bad") problems.push("Expected quantity must be a number");
    if (counted === "bad") problems.push("Counted at must be a date (YYYY-MM-DD)");
    if (area === "bad") problems.push("Storage area must be walk-in, freezer, dry or bar");
    if (method === "bad") problems.push("Method must be manual, camera or voice");
    if (problems.length || !outlet || !item || typeof qty !== "number") {
      errors.push({ row: rowNumber, message: problems.join(". ") || "This row can't be imported" });
      return;
    }
    const date = counted && counted !== "bad" ? counted : today;
    planned.push({
      row: rowNumber,
      outletId: outlet.id,
      itemId: item.id,
      qty,
      expectedQty: typeof expected === "number" ? expected : null,
      countedAt: new Date(`${date}T12:00:00Z`),
      storageArea: area && area !== "bad" ? area : null,
      method: method && method !== "bad" ? method : "manual",
      display: { "Item name": item.name, Outlet: outlet.name, Counted: String(qty), "Counted at": date },
    });
  });
  return { planned, errors };
}

async function writeCounts(ctx: ServiceContext, planned: PlannedCount[]): Promise<number> {
  let written = 0;
  for (const row of planned) {
    const date = isoDate(row.countedAt);
    const id = `cnt_imp_${row.outletId}_${row.itemId}_${date}`;
    await ctx.db
      .insert(stockCounts)
      .values({
        id,
        orgId: ctx.orgId,
        outletId: row.outletId,
        itemId: row.itemId,
        qty: row.qty,
        expectedQty: row.expectedQty,
        method: row.method,
        storageArea: row.storageArea,
        countedAt: row.countedAt,
        countedBy: "import",
      })
      .onConflictDoUpdate({
        target: stockCounts.id,
        set: {
          qty: row.qty,
          expectedQty: row.expectedQty,
          method: row.method,
          storageArea: row.storageArea,
          countedAt: row.countedAt,
        },
      });
    await ctx.db
      .update(stockLevels)
      .set({ onHand: row.qty, lastCountedAt: row.countedAt })
      .where(and(eq(stockLevels.outletId, row.outletId), eq(stockLevels.itemId, row.itemId)));
    written += 1;
  }
  return written;
}

type PlannedSale = {
  row: number;
  outletId: string;
  outletName: string;
  date: string;
  channel: PosChannel;
  menuName: string;
  qty: number;
  unitPrice: number | null;
  display: Record<string, string>;
};

async function planSales(
  ctx: ServiceContext,
  file: TabularFile,
  mapping: ColumnMapping,
): Promise<{ planned: PlannedSale[]; errors: ImportError[] }> {
  const outletsByName = await loadOutlets(ctx.db, ctx.orgId);
  const planned: PlannedSale[] = [];
  const errors: ImportError[] = [];
  file.rows.forEach((row, index) => {
    const rowNumber = index + 2;
    const menuName = cell(file.headers, row, mapping, "menu_item");
    const outletName = cell(file.headers, row, mapping, "outlet");
    const outlet = outletsByName.get(outletName.toLowerCase());
    const date = parseDate(cell(file.headers, row, mapping, "business_date"));
    const qty = parseNumber(cell(file.headers, row, mapping, "qty"));
    const price = parseNumber(cell(file.headers, row, mapping, "unit_price"));
    const channel = parseEnum(cell(file.headers, row, mapping, "channel"), POS_CHANNELS, CHANNEL_ALIASES);
    const problems: string[] = [];
    if (!menuName) problems.push("Menu item is required");
    if (!outletName) problems.push("Outlet is required");
    else if (!outlet) problems.push(`${outletName} is not an outlet`);
    if (date === null) problems.push("Date is required");
    else if (date === "bad") problems.push("Date must be YYYY-MM-DD");
    if (qty === null) problems.push("Qty is required");
    else if (qty === "bad" || qty === 0) problems.push("Qty must be a number greater than 0");
    if (price === "bad") problems.push("Unit price must be a number");
    if (channel === "bad") problems.push("Channel must be dine-in, takeout or delivery");
    if (problems.length || !outlet || typeof date !== "string" || typeof qty !== "number") {
      errors.push({ row: rowNumber, message: problems.join(". ") || "This row can't be imported" });
      return;
    }
    planned.push({
      row: rowNumber,
      outletId: outlet.id,
      outletName: outlet.name,
      date,
      channel: channel && channel !== "bad" ? channel : "dine_in",
      menuName,
      qty,
      unitPrice: typeof price === "number" ? price : null,
      display: { "Menu item": menuName, Outlet: outlet.name, Date: date, Qty: String(qty) },
    });
  });
  return { planned, errors };
}

async function writeSales(ctx: ServiceContext, planned: PlannedSale[]): Promise<number> {
  const { db, orgId } = ctx;
  const existingMenus = await db.select().from(menuItems).where(eq(menuItems.orgId, orgId));
  const menuKey = (outletId: string, name: string) => `${outletId}:${name.toLowerCase()}`;
  const menus = new Map(existingMenus.map((dish) => [menuKey(dish.outletId ?? "", dish.name), dish]));
  const combined = new Map<string, PlannedSale>();
  for (const row of planned) {
    const key = `${row.outletId}|${row.date}|${row.channel}|${row.menuName.toLowerCase()}`;
    const previous = combined.get(key);
    if (!previous) combined.set(key, { ...row });
    else previous.qty += row.qty;
  }
  const touched = new Set<string>();
  let written = 0;
  for (const row of combined.values()) {
    let dish = menus.get(menuKey(row.outletId, row.menuName));
    if (!dish) {
      const id = `menu_${slug(row.menuName)}_${row.outletId}`;
      const [created] = await db
        .insert(menuItems)
        .values({
          id,
          orgId,
          outletId: row.outletId,
          name: row.menuName,
          category: "Imported",
          price: row.unitPrice ?? 0,
          active: true,
        })
        .onConflictDoNothing()
        .returning();
      dish =
        created ??
        (
          await db
            .select()
            .from(menuItems)
            .where(and(eq(menuItems.orgId, orgId), eq(menuItems.id, id)))
        )[0];
      if (!dish) throw new DomainError("conflict", `Couldn't save menu item ${row.menuName}`);
      menus.set(menuKey(row.outletId, dish.name), dish);
    }
    const orderId = `chk_imp_${row.outletId}_${row.date}_${row.channel}`;
    const unitPrice = row.unitPrice ?? dish.price;
    const amount = round2(row.qty * unitPrice);
    await db
      .insert(posOrders)
      .values({
        id: orderId,
        orgId,
        outletId: row.outletId,
        businessDate: row.date,
        orderedAt: new Date(`${row.date}T16:00:00Z`),
        channel: row.channel,
        covers: row.qty,
        subtotal: amount,
        source: "import",
      })
      .onConflictDoNothing();
    await db
      .insert(posOrderItems)
      .values({
        id: `cli_imp_${orderId}_${dish.id}`,
        orgId,
        posOrderId: orderId,
        menuItemId: dish.id,
        qty: round3(row.qty),
        unitPrice,
        amount,
      })
      .onConflictDoUpdate({
        target: posOrderItems.id,
        set: { qty: round3(row.qty), unitPrice, amount },
      });
    touched.add(orderId);
    written += 1;
  }
  for (const orderId of touched) {
    const lines = await db.select().from(posOrderItems).where(eq(posOrderItems.posOrderId, orderId));
    const subtotal = round2(lines.reduce((sum, line) => sum + line.amount, 0));
    const covers = lines.reduce((sum, line) => sum + line.qty, 0);
    await db.update(posOrders).set({ subtotal, covers: covers > 0 ? covers : 1 }).where(eq(posOrders.id, orderId));
  }
  return written;
}

function previewOf(rows: { display: Record<string, string> }[]): Record<string, string>[] {
  return rows.slice(0, 8).map((row) => row.display);
}

export async function previewImport(
  ctx: ServiceContext,
  input: { kind: ImportKind; file: TabularFile; mapping?: ColumnMapping; outletId?: string | null },
): Promise<ImportPreview> {
  const mapping = resolvedMapping(input.kind, input.file, input.mapping);
  const missing = mappingErrors(input.kind, mapping);
  if (missing.length) {
    return {
      kind: input.kind,
      columns: IMPORT_COLUMNS[input.kind],
      mapping,
      preview: [],
      errors: missing,
      valid: 0,
      invalid: input.file.rows.length,
    };
  }
  const raw = await plan(ctx, input.kind, input.file, mapping);
  const result =
    input.kind === "inventory"
      ? gateOutlet(raw.planned as PlannedInventory[], raw.errors, input.outletId)
      : input.kind === "counts"
        ? gateOutlet(raw.planned as PlannedCount[], raw.errors, input.outletId)
        : gateOutlet(raw.planned as PlannedSale[], raw.errors, input.outletId);
  return {
    kind: input.kind,
    columns: IMPORT_COLUMNS[input.kind],
    mapping,
    preview: previewOf(result.planned),
    errors: result.errors,
    valid: result.planned.length,
    invalid: result.errors.length,
  };
}

async function plan(ctx: ServiceContext, kind: ImportKind, file: TabularFile, mapping: ColumnMapping) {
  if (kind === "inventory") return planInventory(ctx, file, mapping);
  if (kind === "counts") return planCounts(ctx, file, mapping);
  return planSales(ctx, file, mapping);
}

function gateOutlet<T extends { row: number; outletId: string }>(
  planned: T[],
  errors: ImportError[],
  outletId?: string | null,
) {
  if (!outletId) return { planned, errors };
  const kept: T[] = [];
  const next = [...errors];
  for (const row of planned) {
    if (row.outletId === outletId) kept.push(row);
    else next.push({ row: row.row, message: "That outlet is outside your access" });
  }
  return { planned: kept, errors: next };
}

export async function commitImport(
  ctx: ServiceContext,
  input: { kind: ImportKind; file: TabularFile; mapping?: ColumnMapping; actor?: Actor; outletId?: string | null },
): Promise<ImportCommit> {
  const preview = await previewImport(ctx, input);
  if (preview.errors.some((error) => error.row === 0)) {
    return { ...preview, written: 0 };
  }
  const mapping = preview.mapping;
  const written = await ctx.db.transaction(async (tx) => {
    const txCtx = { ...ctx, db: tx };
    const raw = await plan(txCtx, input.kind, input.file, mapping);
    if (input.kind === "inventory") {
      return writeInventory(txCtx, gateOutlet(raw.planned as PlannedInventory[], [], input.outletId).planned);
    }
    if (input.kind === "counts") {
      return writeCounts(txCtx, gateOutlet(raw.planned as PlannedCount[], [], input.outletId).planned);
    }
    return writeSales(txCtx, gateOutlet(raw.planned as PlannedSale[], [], input.outletId).planned);
  });
  await audit(
    ctx.db,
    ctx.orgId,
    input.actor ?? { type: "user", memberId: "import" },
    "import.commit",
    { type: "import", id: input.kind },
    { written, skipped: preview.invalid, kind: input.kind },
  );
  return { ...preview, written };
}

const TEMPLATES: Record<ImportKind, string[][]> = {
  inventory: [
    IMPORT_COLUMNS.inventory.map((column) => column.label),
    ["Whole milk, 1 gal", "Deli", "Dairy", "gal", "6", "12", "3.40", "10"],
    ["Romaine", "Roadhouse", "Produce", "head", "10", "24", "1.80", "4"],
  ],
  counts: [
    IMPORT_COLUMNS.counts.map((column) => column.label),
    ["Whole milk, 1 gal", "Deli", "6", "8", "2026-03-13", "walk-in", "manual"],
  ],
  sales: [
    IMPORT_COLUMNS.sales.map((column) => column.label),
    ["Pastrami on rye", "Deli", "2026-03-13", "4", "17.50", "dine-in"],
  ],
};

export async function templateFile(kind: ImportKind, format: "csv" | "xlsx"): Promise<SpreadsheetFile> {
  return fileFor(`resto-${kind}-template`, TEMPLATES[kind], format);
}

function textCell(value: unknown): string {
  if (value == null) return "";
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  return String(value);
}

export async function exportDataset(
  ctx: ServiceContext,
  kind: ExportKind,
  format: "csv" | "xlsx",
  outletId?: string | null,
): Promise<SpreadsheetFile> {
  const headers = EXPORT_HEADERS[kind];
  const body = await exportRows(ctx, kind, outletId);
  return fileFor(`resto-${kind}`, [headers, ...body], format);
}

export async function exportRows(ctx: ServiceContext, kind: ExportKind, outletId?: string | null): Promise<string[][]> {
  const { db, orgId } = ctx;
  if (kind === "insights") {
    const rows = await db
      .select({
        kind: insights.kind,
        headline: insights.headline,
        outletId: insights.outletId,
        impact: insights.impact,
        detail: insights.detail,
        createdAt: insights.createdAt,
      })
      .from(insights)
      .where(and(eq(insights.orgId, orgId), outletId ? eq(insights.outletId, outletId) : undefined))
      .orderBy(asc(insights.rank));
    return rows.map((row) => [
      row.kind,
      row.headline,
      row.outletId ?? "",
      textCell(row.impact),
      row.detail,
      textCell(row.createdAt),
    ]);
  }
  if (kind === "inventory") {
    const rows = await db
      .select({
        name: items.name,
        outlet: outlets.name,
        category: items.category,
        unit: items.unit,
        onHand: stockLevels.onHand,
        par: stockLevels.par,
        unitCost: items.unitCost,
        shelfLifeDays: items.shelfLifeDays,
        expiresOn: stockLevels.expiresOn,
        lastCountedAt: stockLevels.lastCountedAt,
      })
      .from(stockLevels)
      .innerJoin(items, eq(items.id, stockLevels.itemId))
      .innerJoin(outlets, eq(outlets.id, stockLevels.outletId))
      .where(and(eq(stockLevels.orgId, orgId), outletId ? eq(stockLevels.outletId, outletId) : undefined))
      .orderBy(asc(outlets.name), asc(items.name));
    return rows.map((row) => [
      row.name,
      row.outlet,
      row.category,
      row.unit,
      textCell(row.onHand),
      textCell(row.par),
      textCell(row.unitCost),
      textCell(row.shelfLifeDays),
      textCell(row.expiresOn),
      textCell(row.lastCountedAt),
    ]);
  }
  if (kind === "counts") {
    const rows = await db
      .select({
        name: items.name,
        outlet: outlets.name,
        qty: stockCounts.qty,
        expectedQty: stockCounts.expectedQty,
        countedAt: stockCounts.countedAt,
        storageArea: stockCounts.storageArea,
        method: stockCounts.method,
      })
      .from(stockCounts)
      .innerJoin(items, eq(items.id, stockCounts.itemId))
      .innerJoin(outlets, eq(outlets.id, stockCounts.outletId))
      .where(and(eq(stockCounts.orgId, orgId), outletId ? eq(stockCounts.outletId, outletId) : undefined))
      .orderBy(asc(stockCounts.countedAt));
    return rows.map((row) => [
      row.name,
      row.outlet,
      textCell(row.qty),
      textCell(row.expectedQty),
      textCell(row.countedAt),
      textCell(row.storageArea),
      textCell(row.method),
    ]);
  }
  const rows = await db
    .select({
      name: items.name,
      outlet: outlets.name,
      qty: wasteLogs.qty,
      unit: wasteLogs.unit,
      reason: wasteLogs.reason,
      cost: wasteLogs.cost,
      loggedAt: wasteLogs.loggedAt,
      note: wasteLogs.note,
    })
    .from(wasteLogs)
    .innerJoin(items, eq(items.id, wasteLogs.itemId))
    .innerJoin(outlets, eq(outlets.id, wasteLogs.outletId))
      .where(and(eq(wasteLogs.orgId, orgId), outletId ? eq(wasteLogs.outletId, outletId) : undefined))
    .orderBy(asc(wasteLogs.loggedAt));
  return rows.map((row) => [
    row.name,
    row.outlet,
    textCell(row.qty),
    row.unit,
    row.reason,
    textCell(row.cost),
    textCell(row.loggedAt),
    row.note ?? "",
  ]);
}

async function fileFor(name: string, rows: string[][], format: "csv" | "xlsx"): Promise<SpreadsheetFile> {
  if (format === "csv") {
    return {
      filename: `${name}.csv`,
      contentType: "text/csv; charset=utf-8",
      body: Buffer.from(toCsv(rows), "utf8"),
    };
  }
  return {
    filename: `${name}.xlsx`,
    contentType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    body: await writeXlsx(rows),
  };
}

/** Used by the Google Sheets sync so it pushes the same rows as the file export. */
export async function exportTable(ctx: ServiceContext, kind: ExportKind): Promise<string[][]> {
  const rows = await exportRows(ctx, kind);
  return [EXPORT_HEADERS[kind], ...rows];
}
