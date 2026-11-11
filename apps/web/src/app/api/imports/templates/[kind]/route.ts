import { templateFile } from "@resto/domain";
import { route } from "@/server/http";
import { asImportKind, download, fileFormat } from "@/server/spreadsheets";

/** GET /api/imports/templates/:kind?format=csv|xlsx — a header row and one example. */
export const GET = route(async (request: Request, ctx: RouteContext<"/api/imports/templates/[kind]">) => {
  const { kind } = await ctx.params;
  const format = fileFormat(new URL(request.url).searchParams.get("format"));
  return download(await templateFile(asImportKind(kind), format));
});
