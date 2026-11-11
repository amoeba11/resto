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
Inngest, or use the "Send now" buttons once the window has passed.

## Demo walkthrough (Zingerman's Deli and Roadhouse)

The demo restaurant is two real Ann Arbor restaurants, Zingerman's Deli (422 Detroit St) and
Zingerman's Roadhouse (2501 Jackson Rd). Suppliers, contacts, prices and stock are made up.

1. **Orders → ✦ Run Ordering agent.** It drafts 12 orders across both outlets. In-limit orders
   (dairy, produce, bread) go out on WhatsApp at once; the rest land in Approvals.
2. **Approvals.** Each row says why the agent stopped (the $1,074.50 Roadhouse meat order is
   over the $500 limit; Good Eggs isn't an approved supplier). Approve one: it shows an Undo
   countdown, and nothing is sent until it reaches zero.
3. **Open the Roadhouse Coastal Dairy order.** "Why this quantity?" explains each line. In the
   Conversation, play the supplier with a demo reply such as a short delivery or a price rise; the
   agent reads it and flags the order.
4. **Delivery check-in.** Enter what arrived, tick both checks, complete.
5. **Snap invoice.** Paste the invoice text (or upload a photo with a Claude key). The agent
   matches it against the order and the check-in, refuses to post a bill that doesn't match, and
   drafts a credit request for the owner.
6. **Home** sums it up: what went out, what needs you, orders in transit and what the agent did.

Switch to Ana (outlet manager, Deli) in the sidebar to see the manager's view: she can approve
Deli orders, not Roadhouse ones or credit requests.

## Where things live

| Package                 | What it holds                                                                                           |
| ----------------------- | ------------------------------------------------------------------------------------------------------- |
| `packages/db`           | Drizzle schema, migrations, demo seed. PGlite locally, Postgres/Supabase with `DATABASE_URL`.           |
| `packages/guardrails`   | Hard limits in code: spend caps, approved suppliers, price-rise threshold, supplier minimum, send gate. |
| `packages/domain`       | Steps 5.1–5.8 as services, approvals with undo, read models. Every step writes the audit log.           |
| `packages/integrations` | Twilio WhatsApp/SMS, Gmail (OAuth, send, read, push), webhook checks, mock messenger and accounting.    |
| `packages/agents`       | Claude parsing of replies and invoices (with rule-based fallbacks), the mailbox sync, Inngest workflows. |
| `apps/web/src/app/api`  | REST routes and webhooks.                                                                               |

## API

Calls act as the demo owner (Daniel). Send `x-resto-member: ana` (or a `resto_member=ana`
cookie) to act as Ana, the Deli outlet manager.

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
| GET/DELETE   | `/api/integrations/gmail`                                                     | The connected Gmail; DELETE disconnects and revokes access                           |
| GET          | `/api/integrations/gmail/connect`                                             | Starts "Connect Gmail" (browser redirect to Google)                                  |
| POST         | `/api/integrations/gmail/sync`                                                | Read new supplier email now                                                          |
| GET          | `/api/suppliers`                                                              | Suppliers with contact details and preferred channel                                 |
| PATCH        | `/api/suppliers/:id` `{ email?, phone?, whatsapp?, preferredChannel? }`       | Change where and how the agent contacts a supplier                                   |
| POST         | `/api/webhooks/twilio`                                                        | Inbound WhatsApp/SMS from suppliers (signature checked)                              |
| POST         | `/api/webhooks/gmail`                                                         | Gmail push through Pub/Sub (Google-signed token checked)                             |
| POST         | `/api/dev/supplier-reply` `{ supplierId, body }`                              | Pretend a supplier replied (mock messaging only)                                     |
| GET/POST/PUT | `/api/inngest`                                                                | Inngest's endpoint for the agent workflows                                           |

## Real vs mocked

Each integration switches on when its keys are set (see `.env.example`):

- **Claude** (`ANTHROPIC_API_KEY`): reads supplier replies and invoices (Haiku). Without it, a
  rule-based reader handles common replies and invoice text; photos and PDFs need Claude.
- **WhatsApp/SMS** (`TWILIO_*`): sends orders and credit requests. Without it, messages go to a
  mock outbox. Point the Twilio sender's inbound webhook at `/api/webhooks/twilio`.
- **Email** (`GOOGLE_*`, `RESTO_ENCRYPTION_KEY`): the owner connects their Gmail on the
  Integrations page. Orders, follow-ups and credit requests to suppliers whose preferred channel
  is email go out from that address, in one thread per order. Supplier replies and emailed
  invoices (PDF, photo, or invoice text) come back into 5.4 and 5.6; other mail is ignored and
  never stored. Without Gmail, email goes to the mock outbox. Setup: `docs/gmail-setup.md`.
- **Accounting**: bills post to a mock ledger until QuickBooks/Xero OAuth lands with the
  Integrations page.
- **Database** (`DATABASE_URL`): Supabase Postgres in place of the local PGlite database. Run
  `pnpm db:migrate` and `pnpm db:seed` against it.

## Not yet

- Supabase Auth and row-level security (requests act on the demo organisation).
- Home, Approvals, Orders, the Order page and Invoices run on live data. The other screens still
  use the prototype's fixture data.
- Voice calls to suppliers (the spec's open question; this starts with WhatsApp and email).
- Outlook / Microsoft 365 mailboxes (Gmail only), and WhatsApp template messages for writing to
  suppliers outside WhatsApp's 24-hour window.
- The forecast service: 5.1 reads the `forecasts` table. The seed fills it with a moving
  average of the last eight weeks of sales, by outlet, ingredient and day of week, using recipes.
  The Python service is not wired in. An item with no recipe usage is forecast as 0, so par still
  sets the order.
