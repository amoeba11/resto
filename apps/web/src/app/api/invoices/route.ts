import {
  claudeFromEnv,
  EVENTS,
  extractInvoice,
  processInvoice,
  type InvoiceInput,
} from "@resto/agents";
import { DomainError, ingestInvoice, listInvoices } from "@resto/domain";
import { invoiceExtractionSchema, type InvoiceSource } from "@resto/shared";
import { z } from "zod";
import { agentDeps, dispatch } from "@/server/agent";
import { serviceContext } from "@/server/context";
import { withOutlet } from "@/server/scope";
import { route } from "@/server/http";

export const GET = route(async (request: Request) => {
  const { ctx, outlet } = await withOutlet(request, null);
  return Response.json({ invoices: await listInvoices(ctx, outlet) });
});

const JsonInput = z.object({
  supplierId: z.string().optional(),
  poId: z.string().optional(),
  /** Invoice text, e.g. forwarded from email. */
  text: z.string().min(1).optional(),
  /** Lines entered by hand. */
  extraction: invoiceExtractionSchema.optional(),
});

const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif"] as const;
const MAX_UPLOAD_BYTES = 15 * 1024 * 1024;

/**
 * POST /api/invoices — step 5.6. Send a photo or PDF as multipart form data (`file`, optional
 * `poId`, `supplierId`), or JSON with `text` or hand-entered `extraction`. The invoice is read,
 * linked to its order, and handed to the agent to match, post or raise a credit request.
 */
export const POST = route(async (request: Request) => {
  const ctx = await serviceContext();
  let input: InvoiceInput | null = null;
  let manual: z.infer<typeof invoiceExtractionSchema> | undefined;
  let source: InvoiceSource;
  let ids: { supplierId?: string; poId?: string };

  if (request.headers.get("content-type")?.includes("multipart/form-data")) {
    const form = await request.formData();
    const file = form.get("file");
    if (!(file instanceof File))
      throw new DomainError("invalid_input", "Attach the invoice as `file`");
    if (file.size > MAX_UPLOAD_BYTES)
      throw new DomainError("invalid_input", "Invoices must be under 15 MB");
    const data = Buffer.from(await file.arrayBuffer());
    if (file.type === "application/pdf") input = { kind: "pdf", data };
    else if ((IMAGE_TYPES as readonly string[]).includes(file.type)) {
      input = { kind: "image", data, mediaType: file.type as (typeof IMAGE_TYPES)[number] };
    } else
      throw new DomainError(
        "invalid_input",
        "Invoices must be a PDF or a JPEG, PNG, WebP or GIF photo",
      );
    source = input.kind === "pdf" ? "pdf" : "photo";
    ids = {
      supplierId: (form.get("supplierId") as string) || undefined,
      poId: (form.get("poId") as string) || undefined,
    };
  } else {
    const json = JsonInput.parse(await request.json());
    if (!json.text && !json.extraction)
      throw new DomainError("invalid_input", "Send `text` or `extraction`, or upload a file");
    if (json.text) input = { kind: "text", text: json.text };
    manual = json.extraction;
    source = "email";
    ids = { supplierId: json.supplierId, poId: json.poId };
  }

  const extracted = manual
    ? { extraction: manual, extractor: "manual" }
    : await extractInvoice(input!, claudeFromEnv());
  const invoice = await ingestInvoice(ctx, { ...extracted, ...ids, source });
  const agent = await dispatch(
    EVENTS.invoiceReceived,
    { orgId: ctx.orgId, invoiceId: invoice.id },
    () => processInvoice(agentDeps, ctx, invoice.id),
  );
  return Response.json(
    { invoice, extractor: extracted.extractor, agent: agent.mode, result: agent.result ?? null },
    { status: 201 },
  );
});
