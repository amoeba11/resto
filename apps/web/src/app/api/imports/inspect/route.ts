import { suggestMapping, IMPORT_COLUMNS } from "@resto/domain";
import { route } from "@/server/http";
import { asImportKind, tabularFromForm } from "@/server/spreadsheets";

/** POST /api/imports/inspect — headers, a sample, and a suggested column mapping. Nothing is saved. */
export const POST = route(async (request: Request) => {
  const form = await request.formData();
  const kind = asImportKind(String(form.get("kind") ?? ""));
  const file = await tabularFromForm(form);
  return Response.json({
    kind,
    headers: file.headers,
    rowCount: file.rows.length,
    sample: file.rows.slice(0, 5),
    columns: IMPORT_COLUMNS[kind],
    suggestedMapping: suggestMapping(kind, file.headers),
  });
});
