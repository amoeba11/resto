/**
 * Turns an uploaded CSV or XLSX into a header row and string rows.
 * Numbers and dates from Excel are written as plain text so validation stays in one place.
 */
import ExcelJS from "exceljs";
import { DomainError } from "../errors";
import { parseCsv } from "./csv";

export const MAX_IMPORT_ROWS = 5000;

export type TabularFile = { headers: string[]; rows: string[][] };

function asText(value: ExcelJS.CellValue): string {
  if (value == null) return "";
  if (value instanceof Date) {
    const month = String(value.getUTCMonth() + 1).padStart(2, "0");
    const day = String(value.getUTCDate()).padStart(2, "0");
    return `${value.getUTCFullYear()}-${month}-${day}`;
  }
  if (typeof value === "number") return String(value);
  if (typeof value === "boolean") return value ? "true" : "false";
  if (typeof value === "object") {
    if ("text" in value && typeof value.text === "string") return value.text.trim();
    if ("result" in value) return asText(value.result as ExcelJS.CellValue);
    if ("richText" in value && Array.isArray(value.richText)) {
      return value.richText.map((part) => part.text).join("").trim();
    }
  }
  return String(value).trim();
}

function tableFromGrid(grid: string[][]): TabularFile {
  const [headerRow, ...rest] = grid;
  if (!headerRow || headerRow.every((cell) => cell === "")) {
    throw new DomainError("invalid_input", "The file needs a header row");
  }
  const headers = headerRow.map((cell, index) => cell || `Column ${index + 1}`);
  const rows = rest.filter((row) => row.some((cell) => cell !== ""));
  if (rows.length > MAX_IMPORT_ROWS) {
    throw new DomainError("invalid_input", `Imports are limited to ${MAX_IMPORT_ROWS} rows`);
  }
  return {
    headers,
    rows: rows.map((row) => headers.map((_, index) => (row[index] ?? "").trim())),
  };
}

export function readCsv(text: string): TabularFile {
  return tableFromGrid(parseCsv(text));
}

export async function readXlsx(data: Buffer): Promise<TabularFile> {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(data as unknown as ExcelJS.Buffer);
  const sheet = workbook.worksheets[0];
  if (!sheet) throw new DomainError("invalid_input", "The workbook has no sheets");
  const grid: string[][] = [];
  sheet.eachRow({ includeEmpty: false }, (row) => {
    const values = row.values;
    const cells = Array.isArray(values) ? values.slice(1) : [];
    grid.push(cells.map((cell) => asText(cell as ExcelJS.CellValue)));
  });
  return tableFromGrid(grid);
}

export async function readTabular(data: Buffer, filename: string): Promise<TabularFile> {
  const name = filename.toLowerCase();
  if (name.endsWith(".csv") || name.endsWith(".txt")) return readCsv(data.toString("utf8"));
  if (name.endsWith(".xlsx")) return readXlsx(data);
  throw new DomainError("invalid_input", "Upload a .csv or .xlsx file");
}

export async function writeXlsx(rows: string[][]): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet("Resto");
  for (const row of rows) sheet.addRow(row);
  const out = await workbook.xlsx.writeBuffer();
  return Buffer.from(out);
}
