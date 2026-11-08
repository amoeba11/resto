/**
 * Reads a supplier's WhatsApp/SMS reply into a structured SupplierReply.
 *
 * With ANTHROPIC_API_KEY set, Claude (Haiku) reads the message against the order it answers.
 * Without it, or if the call fails, a rule-based reader handles the common shapes:
 * "Confirmed", "only have 18 whole milk", "oat milk is $3.00 now", "driver arriving 10:45".
 */
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { bestMatch, nameScore } from "@resto/domain";
import { supplierReplySchema, type SupplierReply, type SupplierReplyLine } from "@resto/shared";
import { MODELS, type ClaudeClient } from "../llm";

export type OrderForReply = {
  reference: string;
  lines: { description: string; unit: string; qtyOrdered: number; unitPrice: number }[];
};

export type ParsedReply = { reply: SupplierReply; parser: string };

const SYSTEM = `You read replies from food suppliers to a restaurant's purchase order and turn them into structured data.
Rules:
- Only include a line when the supplier says something specific about that item (a quantity they can send, a price, or a substitute).
- "qty" is the quantity the supplier says they will deliver, in the order's units. Use null when they did not state one.
- "unitPrice" is a per-unit price the supplier quoted. Use null unless a price is stated.
- Use the order's item names for "item" when you can tell which order line they mean.
- status: "confirmed" when they accept everything; "partially_confirmed" when they accept with changes (short quantities, substitutes, new prices); "out_for_delivery" when the driver has left; "delivered" when it has arrived; "declined" when they cannot fill the order; "question" when they ask something; "unrelated" otherwise.
- allOtherLinesConfirmed is true when they accept everything they did not mention ("rest is all good").
- eta is the delivery time exactly as they wrote it, or null.
- summary is one short plain sentence a restaurant owner would understand.`;

export async function parseSupplierReply(
  body: string,
  order: OrderForReply | null,
  claude: ClaudeClient | null,
): Promise<ParsedReply> {
  if (claude) {
    try {
      const orderText = order
        ? `Order ${order.reference}:\n${order.lines
            .map(
              (l) => `- ${l.description}: ${l.qtyOrdered} ${l.unit} at $${l.unitPrice.toFixed(2)}`,
            )
            .join("\n")}`
        : "No open order was found for this supplier.";
      const message = await claude.messages.parse({
        model: MODELS.parsing,
        max_tokens: 1024,
        system: SYSTEM,
        messages: [{ role: "user", content: `${orderText}\n\nSupplier's reply:\n"""${body}"""` }],
        output_config: { format: zodOutputFormat(supplierReplySchema) },
      });
      if (message.parsed_output) return { reply: message.parsed_output, parser: MODELS.parsing };
    } catch (error) {
      console.warn(
        `[resto] Claude reply parsing failed, using the fallback reader: ${(error as Error).message}`,
      );
    }
  }
  return { reply: readReplyWithRules(body, order), parser: "rules" };
}

const NUMBER = /(\d+(?:\.\d+)?)/;
const PRICE = /\$\s?(\d+(?:\.\d{1,2})?)/;
const TIME = /\b(\d{1,2}(?::\d{2})?\s*(?:am|pm)?)\b/i;

/** Rule-based reader for the common reply shapes. Deliberately conservative. */
export function readReplyWithRules(body: string, order: OrderForReply | null): SupplierReply {
  const text = body.trim();
  const lower = text.toLowerCase();
  const clauses = text
    .split(/(?<=[.!;\n])\s+|,\s+(?=[a-z])/i)
    .map((c) => c.trim())
    .filter(Boolean);

  const lines: SupplierReplyLine[] = [];
  if (order) {
    for (const clause of clauses) {
      if (/\b(arriv|driver|eta|deliver(y|ing) at|be there)\b/i.test(clause) && !PRICE.test(clause))
        continue;
      const line = bestMatch(clause, order.lines, (l) => l.description, 0.5);
      if (!line || nameScore(clause, line.description) < 0.5) continue;
      const price = clause.match(PRICE);
      const withoutPrice = clause.replace(PRICE, " ");
      const qtyMatch = withoutPrice.match(NUMBER);
      const qty = qtyMatch ? Number(qtyMatch[1]) : null;
      const substitute =
        clause
          .match(/\b(?:instead of|substitut\w*|replace\w* with|sending)\s+([a-z][a-z\s]+)/i)?.[1]
          ?.trim() ?? null;
      if (qty === null && !price && !substitute) continue;
      lines.push({
        item: line.description,
        qty,
        unitPrice: price ? Number(price[1]) : null,
        substitute,
      });
    }
  }

  const etaClause = clauses.find((c) =>
    /\b(arriv|driver|eta|there by|deliver(y|ing)? (at|by)|by)\b/i.test(c),
  );
  const eta = etaClause?.match(TIME)?.[1]?.trim() ?? null;
  const allOtherLinesConfirmed =
    /\b(rest|everything else|all else|other items?)\b.*\b(good|fine|ok|okay|confirmed)\b/i.test(
      lower,
    );

  let status: SupplierReply["status"];
  if (
    /\b(can'?t|cannot|unable to|won'?t be able|declin|no stock|out of stock)\b/.test(lower) &&
    !lines.length
  )
    status = "declined";
  else if (/\b(delivered|dropped off|left it|all in)\b/.test(lower)) status = "delivered";
  else if (
    /\b(on (its|the) way|out for delivery|driver (has )?left|just left|en route)\b/.test(lower)
  )
    status = "out_for_delivery";
  else if (lines.some((l) => l.qty !== null || l.unitPrice !== null || l.substitute))
    status = "partially_confirmed";
  else if (
    /\b(confirm|confirmed|ok|okay|all good|sounds good|yes|will do|no problem|got it|done)\b|👍/.test(
      lower,
    )
  )
    status = "confirmed";
  else if (text.includes("?")) status = "question";
  else status = "unrelated";

  const summary = text.length > 140 ? `${text.slice(0, 137)}…` : text;
  return { status, eta, lines, allOtherLinesConfirmed, summary };
}
