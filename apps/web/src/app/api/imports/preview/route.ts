import { previewImport } from "@resto/domain";
import { serviceContext } from "@/server/context";
import { route } from "@/server/http";
import { asImportKind, mappingFromForm, tabularFromForm } from "@/server/spreadsheets";

/** POST /api/imports/preview — validate every row. Invalid rows are listed; nothing is saved. */
export const POST = route(async (request: Request) => {
  const form = await request.formData();
  const kind = asImportKind(String(form.get("kind") ?? ""));
  const file = await tabularFromForm(form);
  const preview = await previewImport(await serviceContext(), {
    kind,
    file,
    mapping: mappingFromForm(form),
  });
  return Response.json({ preview });
});
