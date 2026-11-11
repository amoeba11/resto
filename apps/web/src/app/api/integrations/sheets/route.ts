import { exportTable } from "@resto/domain";
import { sheetsAccessToken, sheetsMode, sheetsSpreadsheetId, syncSheet } from "@resto/integrations";
import { z } from "zod";
import { serviceContext } from "@/server/context";
import { body, route } from "@/server/http";
import { asExportKind } from "@/server/spreadsheets";

/** GET /api/integrations/sheets — mock unless a spreadsheet id and a Google token are set. */
export const GET = route(async () =>
  Response.json({ mode: sheetsMode(), spreadsheetId: sheetsSpreadsheetId() }),
);

const Input = z.object({ kind: z.string() });

/** POST /api/integrations/sheets { kind } — push an export. Mock mode does not call Google. */
export const POST = route(async (request: Request) => {
  const input = await body(request, Input);
  const kind = asExportKind(input.kind);
  const ctx = await serviceContext();
  const values = await exportTable(ctx, kind);
  const result = await syncSheet({
    spreadsheetId: sheetsSpreadsheetId(),
    accessToken: await sheetsAccessToken(),
    sheet: kind,
    values,
  });
  return Response.json(result);
});
