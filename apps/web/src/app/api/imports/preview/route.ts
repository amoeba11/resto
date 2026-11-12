import { previewImport } from "@resto/domain";
import { withOutlet } from "@/server/scope";
import { route } from "@/server/http";
import { asImportKind, mappingFromForm, tabularFromForm } from "@/server/spreadsheets";

/** POST /api/imports/preview — validate every row. Invalid rows are listed; nothing is saved. */
export const POST = route(async (request: Request) => {
  const form = await request.formData();
  const kind = asImportKind(String(form.get("kind") ?? ""));
  const file = await tabularFromForm(form);
  const { ctx, outlet } = await withOutlet(request, null);
  const preview = await previewImport(ctx, {
    kind,
    file,
    mapping: mappingFromForm(form),
    outletId: outlet,
  });
  return Response.json({ preview });
});
