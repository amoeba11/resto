/**
 * Contracts shared by the agents (which produce these shapes, with Claude or a fallback parser),
 * the domain services (which act on them) and the integration adapters.
 */
import { z } from "zod";
import type { SupplierChannel } from "./enums";

// ---------------------------------------------------------------------------
// A supplier's reply to an order, read into structure (spec 5.4)

export const SUPPLIER_REPLY_STATUSES = [
  "confirmed",
  "partially_confirmed",
  "out_for_delivery",
  "delivered",
  "declined",
  "question",
  "unrelated",
] as const;

export const supplierReplyLineSchema = z.object({
  /** The item as the supplier named it, e.g. "whole milk". */
  item: z.string(),
  /** Quantity the supplier can deliver, if they stated one. */
  qty: z.number().nullable(),
  /** Unit price the supplier quoted, if they stated one. */
  unitPrice: z.number().nullable(),
  /** What they will send instead, if anything. */
  substitute: z.string().nullable(),
});

export const supplierReplySchema = z.object({
  status: z.enum(SUPPLIER_REPLY_STATUSES),
  /** Delivery time as written, e.g. "10:45" or "tomorrow 7am". */
  eta: z.string().nullable(),
  /** Only lines the supplier said something specific about. */
  lines: z.array(supplierReplyLineSchema),
  /** True when the supplier said everything else is fine ("rest is all good"). */
  allOtherLinesConfirmed: z.boolean(),
  /** One plain sentence for the order's conversation log. */
  summary: z.string(),
});

export type SupplierReply = z.infer<typeof supplierReplySchema>;
export type SupplierReplyLine = z.infer<typeof supplierReplyLineSchema>;

// ---------------------------------------------------------------------------
// An invoice read from a photo, PDF or email (spec 5.6)

export const invoiceLineSchema = z.object({
  description: z.string(),
  qty: z.number(),
  unitPrice: z.number(),
  amount: z.number(),
});

export const invoiceExtractionSchema = z.object({
  supplierName: z.string().nullable(),
  number: z.string().nullable(),
  /** ISO date, YYYY-MM-DD. */
  date: z.string().nullable(),
  /** Our order reference if printed on the invoice, e.g. "PO-7K2M9X". */
  poReference: z.string().nullable(),
  lines: z.array(invoiceLineSchema),
  total: z.number(),
});

export type InvoiceExtraction = z.infer<typeof invoiceExtractionSchema>;
export type InvoiceExtractionLine = z.infer<typeof invoiceLineSchema>;

// ---------------------------------------------------------------------------
// Adapter ports. Each has a real implementation and a mock used when keys are not set.

export type MessageAttachment = {
  filename: string;
  contentType: string;
  data: Uint8Array;
};

export type OutboundMessage = {
  to: string;
  channel: SupplierChannel;
  body: string;
  /** Email only. */
  subject?: string;
  /** Email only: continue an existing conversation instead of starting a new one. */
  thread?: { threadId?: string | null; inReplyTo?: string | null };
  /** Email only. */
  attachments?: MessageAttachment[];
};

export type SentMessage = {
  provider: string;
  externalId: string;
  /** Email: the provider's conversation id, so replies and follow-ups stay in one thread. */
  threadId?: string;
  /** Email: the RFC 5322 Message-ID header, for In-Reply-To on the next message. */
  internetMessageId?: string;
};

export interface SupplierMessenger {
  /** "twilio", "mock", ... recorded on every message for the audit trail. */
  readonly provider: string;
  send(message: OutboundMessage): Promise<SentMessage>;
}

export type BillToPost = {
  supplierId: string;
  supplierName: string;
  invoiceNumber: string | null;
  invoiceDate: string | null;
  currency: string;
  total: number;
  lines: { description: string; qty: number; unitPrice: number; amount: number }[];
};

export interface AccountingSystem {
  readonly provider: string;
  postBill(bill: BillToPost): Promise<{ externalId: string }>;
}

/** A short reference printed on every order message so supplier replies and invoices can be matched. */
export function orderReference(poId: string): string {
  return `PO-${poId.replace(/^po_/, "").slice(0, 6).toUpperCase()}`;
}
