import { commitImport } from "@resto/domain";
import { withOutlet } from "@/server/scope";
import { route } from "@/server/http";
import { currentMemberId } from "@/server/session";
import { asImportKind, mappingFromForm, tabularFromForm } from "@/server/spreadsheets";

/** POST /api/imports/commit — write the valid rows and skip the ones with errors. */
export const POST = route(async (request: Request) => {
  const form = await request.formData();
  const kind = asImportKind(String(form.get("kind") ?? ""));
  const file = await tabularFromForm(form);
  const { ctx, outlet } = await withOutlet(request, null);
  const result = await commitImport(ctx, {
    kind,
    file,
    mapping: mappingFromForm(form),
    outletId: outlet,
    actor: { type: "user", memberId: currentMemberId(request) },
  });
  return Response.json({ result });
});
