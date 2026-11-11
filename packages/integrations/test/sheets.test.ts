import { describe, expect, it, vi } from "vitest";
import { sheetsMode, syncSheet } from "../src/sheets";

describe("Google Sheets", () => {
  it("stays mock when nothing is configured", async () => {
    expect(sheetsMode({})).toBe("mock");
    const fetchImpl = vi.fn();
    const result = await syncSheet({
      sheet: "inventory",
      values: [
        ["Item", "On hand"],
        ["Milk", "4"],
      ],
      fetchImpl,
    });
    expect(result).toMatchObject({ mode: "mock", rows: 1, spreadsheetId: null });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("writes the table when a spreadsheet and token are set", async () => {
    expect(sheetsMode({ GOOGLE_SHEETS_SPREADSHEET_ID: "sheet_1", GOOGLE_SHEETS_ACCESS_TOKEN: "ya29" })).toBe(
      "google",
    );
    const fetchImpl = vi.fn(async (...args: Parameters<typeof fetch>) => {
      void args;
      return new Response("{}", { status: 200 });
    });
    const result = await syncSheet({
      spreadsheetId: "sheet_1",
      accessToken: "ya29",
      sheet: "inventory",
      values: [["Item"], ["Milk"]],
      fetchImpl,
    });
    expect(result.mode).toBe("google");
    expect(fetchImpl).toHaveBeenCalledOnce();
    const call = fetchImpl.mock.calls[0];
    expect(String(call?.[0])).toContain("/spreadsheets/sheet_1/values/inventory");
    expect(call?.[1]?.method).toBe("PUT");
  });
});
