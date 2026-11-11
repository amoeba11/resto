import {
  DomainError,
  readTabular,
  type ColumnMapping,
  type ImportKind,
  type TabularFile,
  IMPORT_KINDS,
  EXPORT_KINDS,
  type ExportKind,
} from "@resto/domain";

const MAX_BYTES = 8 * 1024 * 1024;

export function asImportKind(value: string | null): ImportKind {
  if (value && (IMPORT_KINDS as readonly string[]).includes(value)) return value as ImportKind;
  throw new DomainError("invalid_input", "kind must be inventory, counts or sales");
}

export function asExportKind(value: string | null): ExportKind {
  if (value && (EXPORT_KINDS as readonly string[]).includes(value)) return value as ExportKind;
  throw new DomainError("invalid_input", "kind must be inventory, counts, waste or insights");
}

export function fileFormat(value: string | null): "csv" | "xlsx" {
  if (value === "xlsx") return "xlsx";
  if (value === "csv" || value === null || value === "") return "csv";
  throw new DomainError("invalid_input", "format must be csv or xlsx");
}

export async function tabularFromForm(form: FormData): Promise<TabularFile> {
  const upload = form.get("file");
  if (!(upload instanceof File)) throw new DomainError("invalid_input", "Attach a CSV or XLSX as file");
  if (upload.size > MAX_BYTES) throw new DomainError("invalid_input", "Files must be under 8 MB");
  return readTabular(Buffer.from(await upload.arrayBuffer()), upload.name || "upload.csv");
}

export function mappingFromForm(form: FormData): ColumnMapping | undefined {
  const raw = form.get("mapping");
  if (typeof raw !== "string" || raw.trim() === "") return undefined;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new DomainError("invalid_input", "mapping must be JSON");
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new DomainError("invalid_input", "mapping must be an object of field to column header");
  }
  const mapping: ColumnMapping = {};
  for (const [field, header] of Object.entries(parsed)) {
    mapping[field] = typeof header === "string" && header ? header : null;
  }
  return mapping;
}

export function download(file: { filename: string; contentType: string; body: Buffer }): Response {
  return new Response(new Uint8Array(file.body), {
    headers: {
      "Content-Type": file.contentType,
      "Content-Disposition": `attachment; filename="${file.filename}"`,
    },
  });
}
