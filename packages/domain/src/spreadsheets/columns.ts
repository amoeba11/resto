/** Columns the importer understands. Headers are matched loosely; the owner confirms the mapping. */

export const IMPORT_KINDS = ["inventory", "counts", "sales"] as const;
export type ImportKind = (typeof IMPORT_KINDS)[number];

export const EXPORT_KINDS = ["inventory", "counts", "waste", "insights"] as const;
export type ExportKind = (typeof EXPORT_KINDS)[number];

export type ColumnSpec = {
  field: string;
  label: string;
  required: boolean;
  aliases: string[];
};

export const IMPORT_COLUMNS: Record<ImportKind, ColumnSpec[]> = {
  inventory: [
    { field: "item_name", label: "Item name", required: true, aliases: ["item", "name", "product"] },
    { field: "outlet", label: "Outlet", required: true, aliases: ["location", "store"] },
    { field: "category", label: "Category", required: false, aliases: ["group"] },
    { field: "unit", label: "Unit", required: false, aliases: ["uom"] },
    { field: "on_hand", label: "On hand", required: false, aliases: ["onhand", "qty", "quantity", "qty on hand", "stock"] },
    { field: "par", label: "Par", required: false, aliases: ["par level"] },
    { field: "unit_cost", label: "Unit cost", required: false, aliases: ["cost", "price"] },
    {
      field: "shelf_life_days",
      label: "Shelf life days",
      required: false,
      aliases: ["shelf life", "shelf_life_days"],
    },
  ],
  counts: [
    { field: "item_name", label: "Item name", required: true, aliases: ["item", "name", "product"] },
    { field: "outlet", label: "Outlet", required: true, aliases: ["location", "store"] },
    { field: "qty", label: "Counted", required: true, aliases: ["qty", "quantity", "count"] },
    { field: "expected_qty", label: "Expected", required: false, aliases: ["expected qty", "book"] },
    { field: "counted_at", label: "Counted at", required: false, aliases: ["date", "counted_at"] },
    { field: "storage_area", label: "Storage area", required: false, aliases: ["area", "location area"] },
    { field: "method", label: "Method", required: false, aliases: ["count method"] },
  ],
  sales: [
    { field: "menu_item", label: "Menu item", required: true, aliases: ["dish", "item", "product", "name"] },
    { field: "outlet", label: "Outlet", required: true, aliases: ["location", "store"] },
    { field: "business_date", label: "Date", required: true, aliases: ["business date", "business_date"] },
    { field: "qty", label: "Qty", required: true, aliases: ["quantity", "sold"] },
    { field: "unit_price", label: "Unit price", required: false, aliases: ["price"] },
    { field: "channel", label: "Channel", required: false, aliases: ["service"] },
  ],
};

export const EXPORT_HEADERS: Record<ExportKind, string[]> = {
  inventory: [
    "Item name",
    "Outlet",
    "Category",
    "Unit",
    "On hand",
    "Par",
    "Unit cost",
    "Shelf life days",
    "Expires on",
    "Last counted",
  ],
  counts: ["Item name", "Outlet", "Counted", "Expected", "Counted at", "Storage area", "Method"],
  waste: ["Item name", "Outlet", "Qty", "Unit", "Reason", "Cost", "Logged at", "Note"],
  insights: ["Kind", "Title", "Outlet", "Impact", "Summary", "Created at"],
};

export type ColumnMapping = Record<string, string | null>;

export function normHeader(value: string): string {
  return value
    .toLowerCase()
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** First unused header that looks like each field. The owner can override this before commit. */
export function suggestMapping(kind: ImportKind, headers: string[]): ColumnMapping {
  const used = new Set<number>();
  const mapping: ColumnMapping = {};
  for (const column of IMPORT_COLUMNS[kind]) {
    const aliases = new Set([
      normHeader(column.field),
      normHeader(column.label),
      ...column.aliases.map(normHeader),
    ]);
    const index = headers.findIndex((header, i) => !used.has(i) && aliases.has(normHeader(header)));
    if (index >= 0) {
      used.add(index);
      mapping[column.field] = headers[index] ?? null;
    } else mapping[column.field] = null;
  }
  return mapping;
}
