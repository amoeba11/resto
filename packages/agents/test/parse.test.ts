import { describe, expect, it, vi } from "vitest";
import {
  extractInvoice,
  ExtractionUnavailableError,
  parseSupplierReply,
  readInvoiceText,
  readReplyWithRules,
  type ClaudeClient,
} from "../src";

const order = {
  reference: "PO-ABC123",
  lines: [
    { description: "Whole milk, 1 gal", unit: "gal", qtyOrdered: 20, unitPrice: 3.4 },
    { description: "Oat milk, 32 oz", unit: "carton", qtyOrdered: 18, unitPrice: 2.66 },
    { description: "Heavy cream, 1 qt", unit: "qt", qtyOrdered: 10, unitPrice: 4.2 },
  ],
};

describe("readReplyWithRules", () => {
  it("reads the prototype's Coastal Dairy reply", () => {
    const reply = readReplyWithRules(
      "Confirmed. We only have 18 whole milk today. Rest is all good. Driver arriving 10:45.",
      order,
    );
    expect(reply).toMatchObject({
      status: "partially_confirmed",
      eta: "10:45",
      allOtherLinesConfirmed: true,
      lines: [{ item: "Whole milk, 1 gal", qty: 18, unitPrice: null, substitute: null }],
    });
  });

  it("picks up a quoted price", () => {
    const reply = readReplyWithRules("All ok but oat milk is $3.00 now", order);
    expect(reply.lines).toEqual([
      { item: "Oat milk, 32 oz", qty: null, unitPrice: 3, substitute: null },
    ]);
    expect(reply.status).toBe("partially_confirmed");
  });

  it("knows a plain confirmation, a dispatch, a refusal and a question", () => {
    expect(readReplyWithRules("Confirmed 👍", order).status).toBe("confirmed");
    expect(readReplyWithRules("Driver just left, on the way", order).status).toBe(
      "out_for_delivery",
    );
    expect(readReplyWithRules("Sorry, can't do tomorrow", order).status).toBe("declined");
    expect(readReplyWithRules("Do you want the 2% instead?", order).status).toBe("question");
  });
});

describe("parseSupplierReply with Claude", () => {
  it("asks Haiku for a structured reply", async () => {
    const parsed = {
      status: "confirmed",
      eta: null,
      lines: [],
      allOtherLinesConfirmed: true,
      summary: "Confirmed",
    };
    const parse = vi.fn(async () => ({ parsed_output: parsed }));
    const claude = { messages: { parse } } as unknown as ClaudeClient;
    const result = await parseSupplierReply("yep all good", order, claude);
    expect(result).toEqual({ reply: parsed, parser: "claude-haiku-5-5" });
    const call = (parse.mock.calls[0] as unknown as [Record<string, unknown>])[0];
    expect(call.model).toBe("claude-haiku-5-5");
    expect(JSON.stringify(call.messages)).toContain("Whole milk, 1 gal: 20 gal at $3.40");
  });

  it("falls back to the rules when Claude fails", async () => {
    const claude = {
      messages: { parse: vi.fn(async () => Promise.reject(new Error("overloaded"))) },
    } as unknown as ClaudeClient;
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const result = await parseSupplierReply("Confirmed", order, claude);
    expect(result.parser).toBe("rules");
    warn.mockRestore();
  });
});

describe("invoices", () => {
  const text = `Coastal Dairy
Invoice #CD-1048
Date: 2026-03-13
Ref: PO-ABC123
Whole milk 1 gal    20 x $3.40    $68.00
Oat milk 32 oz      18 x $3.00    $54.00
Heavy cream 1 qt    10 x $4.20    $42.00
Subtotal $164.00
Total due $164.00`;

  it("reads invoice text without Claude", async () => {
    const { extraction, extractor } = await extractInvoice({ kind: "text", text }, null);
    expect(extractor).toBe("rules");
    expect(extraction).toMatchObject({
      supplierName: "Coastal Dairy",
      number: "CD-1048",
      date: "2026-03-13",
      poReference: "PO-ABC123",
      total: 164,
    });
    expect(extraction.lines).toEqual([
      { description: "Whole milk 1 gal", qty: 20, unitPrice: 3.4, amount: 68 },
      { description: "Oat milk 32 oz", qty: 18, unitPrice: 3, amount: 54 },
      { description: "Heavy cream 1 qt", qty: 10, unitPrice: 4.2, amount: 42 },
    ]);
  });

  it("needs Claude for photos and PDFs", async () => {
    await expect(
      extractInvoice({ kind: "pdf", data: Buffer.from("%PDF") }, null),
    ).rejects.toBeInstanceOf(ExtractionUnavailableError);
  });

  it("reads comma-separated lines too", () => {
    expect(readInvoiceText("Croissants, 36, 2.10, 75.60\nTotal 75.60").lines).toEqual([
      { description: "Croissants", qty: 36, unitPrice: 2.1, amount: 75.6 },
    ]);
  });
});
