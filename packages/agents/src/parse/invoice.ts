/**
 * Reads a supplier invoice (photo, PDF or email text) into an InvoiceExtraction.
 *
 * Photos and PDFs need Claude (vision). Plain text, such as an invoice pasted into an email,
 * can fall back to a rule-based reader for "description, qty, unit price, amount" lines.
 */
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { invoiceExtractionSchema, type InvoiceExtraction } from "@resto/shared";
import { MODELS, type ClaudeClient } from "../llm";

export type InvoiceInput =
  | {
      kind: "image";
      data: Buffer;
      mediaType: "image/jpeg" | "image/png" | "image/webp" | "image/gif";
    }
  | { kind: "pdf"; data: Buffer }
  | { kind: "text"; text: string };

export type ExtractedInvoice = { extraction: InvoiceExtraction; extractor: string };

export class ExtractionUnavailableError extends Error {
  constructor() {
    super(
      "Reading invoice photos and PDFs needs ANTHROPIC_API_KEY. Enter the lines by hand, or forward the invoice as text.",
    );
    this.name = "ExtractionUnavailableError";
  }
}

const INSTRUCTIONS = `Extract this supplier invoice for a restaurant.
- One entry in "lines" per billed item. qty and unitPrice as printed; amount is the line total.
- Leave out tax, delivery and deposit lines unless they are billed items.
- "total" is the amount due.
- "date" as YYYY-MM-DD, or null.
- "poReference" is a purchase-order reference such as "PO-7K2M9X" if one is printed, else null.
- Use null for anything you cannot read; never guess numbers.`;

export async function extractInvoice(
  input: InvoiceInput,
  claude: ClaudeClient | null,
): Promise<ExtractedInvoice> {
  if (claude) {
    try {
      const content =
        input.kind === "image"
          ? [
              {
                type: "image" as const,
                source: {
                  type: "base64" as const,
                  media_type: input.mediaType,
                  data: input.data.toString("base64"),
                },
              },
              { type: "text" as const, text: INSTRUCTIONS },
            ]
          : input.kind === "pdf"
            ? [
                {
                  type: "document" as const,
                  source: {
                    type: "base64" as const,
                    media_type: "application/pdf" as const,
                    data: input.data.toString("base64"),
                  },
                },
                { type: "text" as const, text: INSTRUCTIONS },
              ]
            : `${INSTRUCTIONS}\n\nInvoice:\n"""${input.text}"""`;
      const message = await claude.messages.parse({
        model: MODELS.parsing,
        max_tokens: 2048,
        messages: [{ role: "user", content }],
        output_config: { format: zodOutputFormat(invoiceExtractionSchema) },
      });
      if (message.parsed_output)
        return { extraction: message.parsed_output, extractor: MODELS.parsing };
    } catch (error) {
      if (input.kind !== "text") throw error;
      console.warn(
        `[resto] Claude invoice reading failed, using the text reader: ${(error as Error).message}`,
      );
    }
  }
  if (input.kind !== "text") throw new ExtractionUnavailableError();
  return { extraction: readInvoiceText(input.text), extractor: "rules" };
}

const MONEY = String.raw`\$?\s?(\d{1,3}(?:,\d{3})*(?:\.\d{1,2})?)`;
const toNumber = (s: string) => Number(s.replace(/,/g, ""));

/** Reads lines like "Whole milk 1 gal   20 x $3.40   $68.00" or "Oat milk, 18, 3.00, 54.00". */
export function readInvoiceText(text: string): InvoiceExtraction {
  const lines: InvoiceExtraction["lines"] = [];
  const lineRe = new RegExp(
    String.raw`^\s*(.+?)[\s,|]+(\d+(?:\.\d+)?)\s*(?:x|@|,|\|)?\s*${MONEY}[\s,|]+(?:=\s*)?${MONEY}\s*$`,
    "i",
  );
  let total: number | null = null;
  for (const raw of text.split(/\r?\n/)) {
    const totalMatch = raw.match(
      new RegExp(String.raw`\b(?:total|amount due|balance due)\b[^\d$]*${MONEY}`, "i"),
    );
    if (totalMatch && !/sub\s?total/i.test(raw)) {
      total = toNumber(totalMatch[1]!);
      continue;
    }
    const m = raw.match(lineRe);
    if (!m) continue;
    const description = m[1]!.replace(/[\s,|:-]+$/, "").trim();
    if (!description || /^(qty|item|description)\b/i.test(description)) continue;
    const qty = Number(m[2]);
    const unitPrice = toNumber(m[3]!);
    const amount = toNumber(m[4]!);
    lines.push({ description, qty, unitPrice, amount });
  }
  const sum = Math.round(lines.reduce((s, l) => s + l.amount, 0) * 100) / 100;
  return {
    supplierName: text.match(/^\s*(?:from:\s*)?([A-Z][\w&.' ]{2,40})\s*$/m)?.[1]?.trim() ?? null,
    number:
      text.match(/\binvoice\s*(?:no\.?|number|#)?\s*[:#]?\s*([A-Z]{1,4}-?\d{2,})/i)?.[1] ?? null,
    date: text.match(/\b(\d{4}-\d{2}-\d{2})\b/)?.[1] ?? null,
    poReference: text.match(/\b(PO-[A-Z0-9]{6})\b/i)?.[1]?.toUpperCase() ?? null,
    lines,
    total: total ?? sum,
  };
}
