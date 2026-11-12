import { DEMO_ORG_ID, createDb, seedDemo, stockLevels, type DbHandle } from "@resto/db";
import { and, eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { suggestMapping, type ImportKind } from "../src/spreadsheets/columns";
import { parseCsv, toCsv } from "../src/spreadsheets/csv";
import { readCsv, readTabular } from "../src/spreadsheets/read";
import {
  commitImport,
  exportDataset,
  exportRows,
  previewImport,
  templateFile,
} from "../src/spreadsheets/transfer";

let handle: DbHandle;
const today = new Date("2026-03-13T12:00:00Z");

beforeAll(async () => {
  handle = await createDb();
  await handle.migrate();
  await seedDemo(handle.db, { today });
});

afterAll(async () => {
  await handle.close();
});

const ctx = () => ({ db: handle.db, orgId: DEMO_ORG_ID, now: () => today });

describe("csv", () => {
  it("keeps commas and quotes inside a cell", () => {
    const text = toCsv([
      ["Item name", "Note"],
      ['Whole milk, 1 gal', 'He said "fresh"'],
    ]);
    expect(parseCsv(text)).toEqual([
      ["Item name", "Note"],
      ["Whole milk, 1 gal", 'He said "fresh"'],
    ]);
  });
});

describe("column mapping", () => {
  it("suggests a mapping from everyday headers", () => {
    const mapping = suggestMapping("inventory", ["Product", "Store", "Qty on hand", "PAR"]);
    expect(mapping.item_name).toBe("Product");
    expect(mapping.outlet).toBe("Store");
    expect(mapping.on_hand).toBe("Qty on hand");
    expect(mapping.par).toBe("PAR");
    expect(mapping.unit).toBeNull();
  });
});

describe("import and export", () => {
  it("previews row errors and commits the valid inventory rows", async () => {
    const file = readCsv(
      [
        "Product,Store,Unit,On hand,Par",
        '"Whole milk, 1 gal",Deli,gal,4,12',
        "Mystery berry,Nowhere,qt,3,3",
        "Spring peas,Deli,,9,4",
      ].join("\n"),
    );
    const preview = await previewImport(ctx(), { kind: "inventory", file });
    expect(preview.valid).toBe(1);
    expect(preview.invalid).toBe(2);
    expect(preview.errors.map((error) => error.row).sort()).toEqual([3, 4]);
    expect(preview.preview[0]).toMatchObject({ "Item name": "Whole milk, 1 gal", "On hand": "4" });

    const committed = await commitImport(ctx(), { kind: "inventory", file });
    expect(committed.written).toBe(1);
    const [milk] = await handle.db
      .select()
      .from(stockLevels)
      .where(and(eq(stockLevels.outletId, "deli"), eq(stockLevels.itemId, "whole-milk")));
    expect(milk?.onHand).toBe(4);
    expect(milk?.par).toBe(12);

    const again = await commitImport(ctx(), { kind: "inventory", file });
    expect(again.written).toBe(1);
    const [still] = await handle.db
      .select()
      .from(stockLevels)
      .where(eq(stockLevels.id, "stk_deli_whole-milk"));
    expect(still?.onHand).toBe(4);
  });

  it("rejects a count for an unknown item and records a real one", async () => {
    const file = readCsv(
      ["Item,Outlet,Counted,Expected,Date", "Pastrami,Deli,11,14,2026-03-08", "Not a thing,Deli,1,1,2026-03-08"].join(
        "\n",
      ),
    );
    const result = await commitImport(ctx(), { kind: "counts", file });
    expect(result.written).toBe(1);
    expect(result.errors[0]?.message).toMatch(/isn't in the catalog/);
    const [pastrami] = await handle.db
      .select()
      .from(stockLevels)
      .where(and(eq(stockLevels.outletId, "deli"), eq(stockLevels.itemId, "pastrami")));
    expect(pastrami?.onHand).toBe(11);
  });

  it("imports a day of sales onto the existing dish", async () => {
    const file = readCsv("Dish,Outlet,Business date,Sold,Price\nPastrami on rye,Deli,2026-03-12,3,17.5\n".trim());
    const result = await commitImport(ctx(), {
      kind: "sales",
      file,
      mapping: suggestMapping("sales", file.headers),
    });
    expect(result.errors).toEqual([]);
    expect(result.written).toBe(1);
  });

  it("round-trips an inventory export through the template headers", async () => {
    const file = await exportDataset(ctx(), "inventory", "csv");
    const table = readCsv(file.body.toString("utf8"));
    expect(table.headers[0]).toBe("Item name");
    expect(table.rows.some((row) => row[0] === "Strawberries" && row[1] === "Roadhouse")).toBe(true);
    const waste = await exportDataset(ctx(), "waste", "csv");
    expect(waste.body.toString("utf8")).toMatch(/Romaine/);
    const insights = await exportDataset(ctx(), "insights", "csv");
    expect(insights.body.toString("utf8").split("\n")[0]).toMatch(/Kind,Title/);
  });

  it("builds a workbook template the importer can read", async () => {
    for (const kind of ["inventory", "counts", "sales"] as ImportKind[]) {
      const template = await templateFile(kind, "xlsx");
      const table = await readTabular(template.body, template.filename);
      const mapping = suggestMapping(kind, table.headers);
      const required = Object.entries(mapping).filter(([, header]) => header);
      expect(required.length).toBeGreaterThan(0);
      expect(table.rows.length).toBeGreaterThan(0);
    }
  });

  it("exports inventory for one outlet", async () => {
    const rows = await exportRows(ctx(), "inventory", "deli");
    expect(rows.length).toBeGreaterThan(3);
    expect(rows.every((row) => row[1] === "Deli")).toBe(true);
    const all = await exportRows(ctx(), "inventory");
    expect(all.length).toBeGreaterThan(rows.length);
  });

  it("does not write another outlet when access is limited to the Deli", async () => {
    const [before] = await handle.db
      .select()
      .from(stockLevels)
      .where(and(eq(stockLevels.outletId, "roadhouse"), eq(stockLevels.itemId, "whole-milk")));
    const file = readCsv(
      ["Product,Store,Unit,On hand,Par", '"Whole milk, 1 gal",Roadhouse,gal,1,20'].join("\n"),
    );
    const result = await commitImport(ctx(), { kind: "inventory", file, outletId: "deli" });
    expect(result.written).toBe(0);
    expect(result.errors[0]?.message).toMatch(/outside your access/);
    const [after] = await handle.db
      .select()
      .from(stockLevels)
      .where(and(eq(stockLevels.outletId, "roadhouse"), eq(stockLevels.itemId, "whole-milk")));
    expect(after?.onHand).toBe(before?.onHand);
  });
});
