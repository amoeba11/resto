import { exportDataset } from "@resto/domain";
import { withOutlet } from "@/server/scope";
import { route } from "@/server/http";
import { asExportKind, download, fileFormat } from "@/server/spreadsheets";

/** GET /api/exports/:kind?format=csv|xlsx — inventory, counts, waste, or insights. A manager only gets their outlet. */
export const GET = route(async (request: Request, ctx: RouteContext<"/api/exports/[kind]">) => {
  const { kind } = await ctx.params;
  const format = fileFormat(new URL(request.url).searchParams.get("format"));
  const { ctx: service, outlet } = await withOutlet(request, null);
  return download(await exportDataset(service, asExportKind(kind), format, outlet));
});
