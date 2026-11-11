import { exportDataset } from "@resto/domain";
import { serviceContext } from "@/server/context";
import { route } from "@/server/http";
import { asExportKind, download, fileFormat } from "@/server/spreadsheets";

/** GET /api/exports/:kind?format=csv|xlsx — inventory, counts, waste, or an insights header. */
export const GET = route(async (request: Request, ctx: RouteContext<"/api/exports/[kind]">) => {
  const { kind } = await ctx.params;
  const format = fileFormat(new URL(request.url).searchParams.get("format"));
  return download(await exportDataset(await serviceContext(), asExportKind(kind), format));
});
