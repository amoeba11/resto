/**
 * Google Sheets sync. With no spreadsheet id or access token this is a mock: nothing is sent.
 * When both are set, values are written with the Sheets API using the same Google OAuth client
 * as Gmail (a refresh token, or a ready access token).
 */
import { refreshGoogleToken, type GoogleOAuthConfig } from "./gmail/oauth";

type Fetch = typeof fetch;
type Env = Record<string, string | undefined>;

export type SheetsSync = {
  mode: "mock" | "google";
  rows: number;
  spreadsheetId: string | null;
  range: string;
};

export function sheetsSpreadsheetId(env: Env = process.env): string | null {
  const id = env.GOOGLE_SHEETS_SPREADSHEET_ID?.trim();
  return id || null;
}

/** Live only when we both know the spreadsheet and can sign the request. */
export function sheetsMode(env: Env = process.env): "mock" | "google" {
  if (!sheetsSpreadsheetId(env)) return "mock";
  if (env.GOOGLE_SHEETS_ACCESS_TOKEN?.trim()) return "google";
  if (env.GOOGLE_SHEETS_REFRESH_TOKEN?.trim() && env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET) {
    return "google";
  }
  return "mock";
}

export async function sheetsAccessToken(env: Env = process.env, fetchImpl: Fetch = fetch): Promise<string | null> {
  const ready = env.GOOGLE_SHEETS_ACCESS_TOKEN?.trim();
  if (ready) return ready;
  const refresh = env.GOOGLE_SHEETS_REFRESH_TOKEN?.trim();
  if (!refresh || !env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET) return null;
  const oauth: Pick<GoogleOAuthConfig, "clientId" | "clientSecret"> = {
    clientId: env.GOOGLE_CLIENT_ID,
    clientSecret: env.GOOGLE_CLIENT_SECRET,
  };
  const tokens = await refreshGoogleToken(oauth, refresh, fetchImpl);
  return tokens.accessToken;
}

export async function pushSheetValues(
  input: {
    spreadsheetId: string;
    accessToken: string;
    range: string;
    values: string[][];
    fetchImpl?: Fetch;
  },
): Promise<void> {
  const fetchImpl = input.fetchImpl ?? fetch;
  const url =
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(input.spreadsheetId)}` +
    `/values/${encodeURIComponent(input.range)}?valueInputOption=RAW`;
  const response = await fetchImpl(url, {
    method: "PUT",
    headers: {
      Authorization: `Bearer ${input.accessToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ range: input.range, majorDimension: "ROWS", values: input.values }),
  });
  if (!response.ok) {
    const text = await response.text();
    throw new Error(`Google Sheets rejected the update (${response.status}): ${text.slice(0, 180)}`);
  }
}

/** Pushes a table, or returns a mock result when Sheets is not configured. */
export async function syncSheet(input: {
  spreadsheetId?: string | null;
  accessToken?: string | null;
  sheet: string;
  values: string[][];
  fetchImpl?: Fetch;
}): Promise<SheetsSync> {
  const range = `${input.sheet}!A1`;
  const rows = Math.max(0, input.values.length - 1);
  if (!input.spreadsheetId || !input.accessToken) {
    return { mode: "mock", rows, spreadsheetId: input.spreadsheetId ?? null, range };
  }
  await pushSheetValues({
    spreadsheetId: input.spreadsheetId,
    accessToken: input.accessToken,
    range,
    values: input.values,
    fetchImpl: input.fetchImpl,
  });
  return { mode: "google", rows, spreadsheetId: input.spreadsheetId, range };
}
