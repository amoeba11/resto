# Order to invoice (P0 backend)

The P0 demo path from the product spec (section 3, level 2): the Ordering agent works out what to
order, sends it within the owner's limits or after approval, tracks the supplier's replies, and
matches the invoice against the order and the delivery check before posting a bill or asking for
a credit.

```
5.1 Calculate need → 5.2 Draft → Within limits? ─yes→ 5.3 Send → 5.4 Track → 5.5 Delivery check
                                       │no                ▲                                │
                                       └→ Owner approves ─┘ (after a 5-minute undo window) ▼
                    5.8 Credit request ←no─ Match? ─yes→ 5.7 Post bill  ←── 5.6 Match invoice
                    (owner approves first)
```

## Try it

```bash
pnpm install
pnpm demo:order-to-invoice   # the whole path in memory, narrated, no keys needed
```

Run the app with the agent:

```bash
pnpm dev            # web app and API on :3000, local database in .pglite/ (seeded on first use)
pnpm dev:inngest    # Inngest dev server on :8288, which runs the agent's workflows
```

Without `pnpm dev:inngest` the API still works: steps that don't wait (checking limits, sending
in-limit orders, reading replies, matching invoices) run in-process. Anything that waits on the
owner or the clock (sending after an approval's undo window, chasing an unconfirmed order) needs
Inngest, or use the "send now" endpoints once the window has passed.

## Where things live

| Package                 | What it holds                                                                                           |
| ----------------------- | ------------------------------------------------------------------------------------------------------- |
| `packages/db`           | Drizzle schema, migrations, demo seed. PGlite locally, Postgres/Supabase with `DATABASE_URL`.           |
| `packages/guardrails`   | Hard limits in code: spend caps, approved suppliers, price-rise threshold, supplier minimum, send gate. |
| `packages/domain`       | Steps 5.1–5.8 as services, approvals with undo, read models. Every step writes the audit log.           |
| `packages/integrations` | Twilio WhatsApp/SMS, webhook signature checks, mock messenger and accounting.                           |
| `packages/agents`       | Claude parsing of replies and invoices (with rule-based fallbacks) and the Inngest workflows.           |
| `apps/web/src/app/api`  | REST routes and webhooks.                                                                               |

## API

Calls act as the demo owner (Daniel). Send `x-resto-member: ana` (or a `resto_member=ana`
cookie) to act as Ana, the Downtown outlet manager.

| Method       | Path                                                                          | Does                                                                                 |
| ------------ | ----------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| POST         | `/api/orders/draft` `{ outletId }`                                            | Runs 5.1–5.2 and hands each draft to the agent                                       |
| GET          | `/api/orders?outlet=&status=sent,confirmed`                                   | Orders board                                                                         |
| GET          | `/api/orders/:id`                                                             | Lines with "Why this quantity?", messages, approval, delivery, invoices, audit trail |
| POST         | `/api/orders/:id/check-in` `{ checklist, lines? }`                            | 5.5 delivery check (both checklist ticks required)                                   |
| POST         | `/api/orders/:id/send`                                                        | Send now, if the guardrails allow it                                                 |
| GET          | `/api/approvals?status=&agent=&outlet=&kind=&minValue=&since=`                | Approvals queue and history                                                          |
| POST         | `/api/approvals/:id/decision` `{ decision: approve \| edit \| skip, edits? }` | Owner decision; starts the undo window                                               |
| POST         | `/api/approvals/:id/undo`                                                     | Undo within 5 minutes                                                                |
| POST         | `/api/invoices`                                                               | Upload a photo or PDF (`file`), or JSON `{ text }` or `{ extraction }`               |
| GET          | `/api/invoices/:id`                                                           | Bill lines beside ordered and delivered, the match, the credit request               |
| POST         | `/api/invoices/:id/credit-request`                                            | Send an approved credit request now, after the undo window                           |
| GET          | `/api/agents/activity?agent=ordering`                                         | "Done for you" and the agent activity log                                            |
| GET          | `/api/integrations/status`                                                    | Which integrations are live and which are mocked                                     |
| POST         | `/api/webhooks/twilio`                                                        | Inbound WhatsApp/SMS from suppliers (signature checked)                              |
| POST         | `/api/dev/supplier-reply` `{ supplierId, body }`                              | Pretend a supplier replied (mock messaging only)                                     |
| GET/POST/PUT | `/api/inngest`                                                                | Inngest's endpoint for the agent workflows                                           |

## Real vs mocked

Each integration switches on when its keys are set (see `.env.example`):

- **Claude** (`ANTHROPIC_API_KEY`): reads supplier replies and invoices (Haiku). Without it, a
  rule-based reader handles common replies and invoice text; photos and PDFs need Claude.
- **WhatsApp/SMS** (`TWILIO_*`): sends orders and credit requests. Without it, messages go to a
  mock outbox. Point the Twilio sender's inbound webhook at `/api/webhooks/twilio`.
- **Accounting**: bills post to a mock ledger until QuickBooks/Xero OAuth lands with the
  Integrations page.
- **Database** (`DATABASE_URL`): Supabase Postgres in place of the local PGlite database. Run
  `pnpm db:migrate` and `pnpm db:seed` against it.

## Not yet

- Supabase Auth and row-level security (requests act on the demo organisation).
- The screens still use fixture data; they move to these endpoints one page at a time.
- Voice calls to suppliers (the spec's open question; this starts with WhatsApp).
- The forecast service: 5.1 reads the `forecasts` table, which the seed fills for now.
