# Resto Product Spec

Nov 7, 2026 · @Amartya Parmar

Resto is an AI operations platform for restaurant owners. Four agents run ordering, planning, labor and promotions, and the owner approves anything outside set limits. This spec covers the modules, the tech stack, the repository structure and how data flows.

---

## 1. Modules and features

Resto has 8 modules and 22 pages, run by 4 agents. Priority sets build order: **P0** is built for real in the demo, **P1** is a clickable prototype first, and **P2** comes later.

### Agents

| Agent | Owns | Auto-acts within | Always asks before |
|---|---|---|---|
| Ordering agent | Orders, suppliers, delivery checks, invoice matching | Spend cap per order and outlet; approved suppliers | New supplier, order over the cap, price rise over threshold, credit requests |
| Insights & Planning agent | Forecasts, insights, waste callouts, What-if, menu engineering, prep sheets, P&L commentary | Read-only analysis; drafting prep sheets | Menu price changes, transfers between outlets |
| Labor agent | Schedules, timesheets, payroll prep | Drafting schedules | Publishing a schedule, approving timesheets, sending payroll |
| Promotions agent | Customer profiles, campaigns, offers | Nothing sends automatically | Every campaign send |

### Today

| Page | Features | Agent | Main user | Priority |
|---|---|---|---|---|
| Home (Morning Brief) | Agent summary callout; KPI blocks (food cost %, waste $, orders in transit); "Done for you" log; approvals queue with Approve / Edit / Skip and "Why?" | All | Daniel, Leila | P0 |
| Approvals | Full queue filtered by agent, outlet and value; bulk approve; history of approved, edited and skipped items; undo within 5 minutes | All | Daniel, Leila | P0 |

### Purchasing

| Page | Features | Agent | Main user | Priority |
|---|---|---|---|---|
| Orders | Board, table, list and calendar views by status (Drafted, Approved, Sent, Confirmed, Out for delivery, Delivered, Checked); outlet filter; weekly spend | Ordering | Daniel, Leila, Ana | P0 |
| Order page | Forecast-based line items with "Why this quantity?"; editable quantities; status timeline; WhatsApp thread and call summary with recording; short-delivery and price flags; delivery check-in checklist; snap invoice | Ordering | Leila, Ana | P0 |
| Suppliers | Supplier directory; reliability %, lead time, minimums, price trend; full conversation log; backup supplier per item | Ordering | Daniel | P1 |

### Stock & Waste

| Page | Features | Agent | Main user | Priority |
|---|---|---|---|---|
| Count | Camera count by storage area; voice count; review table against par; "Add low items to next order"; voice waste log with reason tags | Insights & Planning | Ana | P0 |
| Inventory | Items, units, par levels, on hand, unit cost, last counted; stock history; variance (expected vs counted) | Insights & Planning | Ana, Daniel | P1 |
| Waste Radar | "Use it or lose it" list with days left and $ at risk; one-tap actions (special, cut prep, lower par, transfer, promote to fans); waste by week, outlet and reason | Insights & Planning | Daniel, Leila | P1 |

### Insights & Planning

| Page | Features | Agent | Main user | Priority |
|---|---|---|---|---|
| Insights | Feed of agent findings (sales, food cost, suppliers, waste, labor) with "Take action" links; dismiss and feedback | Insights & Planning | Daniel | P1 |
| What-if Studio | Plain-language scenario prompt; driver sliders (covers, supplier price, menu price, hours); baseline vs scenario table; recommended moves; saved scenarios | Insights & Planning | Daniel | P1 |
| Menu Engineering | Popularity × margin matrix (Stars, Plowhorses, Puzzles, Dogs); recipe cost per dish; suggestions to reprice, re-portion or remove | Insights & Planning | Daniel, Leila | P2 |
| Prep Sheets | Daily prep list per outlet and station from forecast, recipes and stock on hand; progress checkboxes; print or send to kitchen tablet | Insights & Planning | Ana | P1 |

### Labor

| Page | Features | Agent | Main user | Priority |
|---|---|---|---|---|
| Schedule | Weekly shift calendar by staff and role; agent-drafted schedule from forecast demand, availability and labor rules; coverage gaps; drag to edit; publish to staff | Labor | Daniel, Ana | P2 |
| Timesheets | Scheduled vs actual hours; late, missed and overtime flags; bulk approve | Labor | Ana, Daniel | P2 |

### Finance

| Page | Features | Agent | Main user | Priority |
|---|---|---|---|---|
| P&L | Live P&L per outlet and period; revenue, COGS, labor, prime cost, net margin; agent commentary on the biggest change | Insights & Planning | Daniel | P1 |
| Invoices | Invoice capture (photo, email forward, PDF); line extraction; 3-way match of order, delivery and invoice; mismatch flags; draft credit request | Ordering | Daniel, Leila | P0 |
| Payroll | Pay period summary from approved timesheets; overtime and tips; export or sync to payroll provider | Labor | Daniel | P2 |

### Customers

| Page | Features | Agent | Main user | Priority |
|---|---|---|---|---|
| Regulars | Customer database; taste-based segments (e.g. matcha regulars); profile with order history, favourites, visit frequency, opt-in status | Promotions | Leila, Daniel | P1 |
| Campaigns | Agent-drafted campaigns (audience, offer, message, channel, timing); guardrails (frequency cap, quiet hours, exclude weekly buyers); add-on recommendations; results vs holdout | Promotions | Leila, Daniel | P1 |

### System

| Page | Features | Agent | Main user | Priority |
|---|---|---|---|---|
| Agents | Per-agent on/off; limits and spend caps; approved suppliers; message caps; activity log of every agent action | All | Daniel | P0 |
| Integrations | Connect POS, delivery, messaging, accounting and payroll; sync status and errors | None | Daniel | P0 |
| Settings | Outlets, team and roles (owner, outlet manager, staff), notifications, billing | None | Daniel | P1 |

### Cross-cutting features

- ⌘K search and command palette
- "Ask Resto" chat that answers questions and starts actions
- Outlet switcher that filters every page
- Role-based access (Ana sees her outlet only; Finance is owner-only)
- Notifications by push, WhatsApp and email
- Audit log
- Mobile layout with Home, Approvals, Count, Regulars and Search tabs

---

## 2. Tech stack

TypeScript end to end, with Postgres as the single source of truth and one Python service for forecasting. Agents run on the Claude API inside durable workflows, so an order can wait hours for approval or a supplier reply without being lost. This keeps the team on one language for the Figma-to-Cursor build and lets the Figma Make React code be reused.

**Decisions made on 8 Nov 2026** (rows marked **Decided** below):

- The web app and the API are one Next.js app. There is no separate API service.
- The Figma Make prototype (a Vite single-page app) has been ported into that Next.js app; its React code is reused as-is.
- Data access uses Drizzle ORM on Supabase Postgres, with Supabase Auth so login and row-level security share one user identity.
- Code lives in one pnpm + Turborepo monorepo (see section 3).

### Architecture: one TypeScript API in front of agents, data and integrations

> Redrawn from the PDF diagram.

```mermaid
flowchart TD
  W[Web app<br/>Next.js, owners] --> API
  M[Mobile PWA<br/>counts, approvals] --> API
  K[Kitchen tablet<br/>prep sheets, waste] --> API
  API[API - Next.js route handlers<br/>auth, roles, REST, webhooks]
  API --> AW[Agent workflows - Inngest<br/>4 agents, approvals, retries]
  API --> DB[(Postgres + file storage<br/>Supabase, row-level security, pgvector)]
  AW <-->|read / write| DB
  AW --> CL[Claude API<br/>reasoning, vision]
  AW --> FC[Forecast service<br/>Python, LightGBM]
  AW --> INT[Integrations<br/>POS + delivery apps<br/>WhatsApp, SMS, voice, email<br/>Accounting + payroll]
  INT -->|webhooks in| AW
```

Agent workflows call Claude and the forecast service, act through integrations, and receive supplier replies and POS updates back as webhooks.

### Languages and frameworks

| Layer | Choice | Why | Alternative |
|---|---|---|---|
| Web app | **Decided:** Next.js 16 (App Router) + React 19 + TypeScript, Tailwind CSS 4, the Figma Make stylesheet, shadcn/ui for new components | Matches the Notion-like design; the Figma Make React code is ported from its Vite single-page app into App Router routes, with prototype state in a client context until each page moves to the API | Remix, Vite + React |
| Mobile | Responsive PWA first (camera and mic through the browser); Expo (React Native) later for offline counts | One codebase for the demo; native only when offline matters | Native iOS/Android |
| API | **Decided:** Next.js route handlers inside `apps/web` (REST + webhooks + the Inngest endpoint). No separate API service for the demo | Same language and deploy as the front end; shared types | Separate NestJS or Hono service, Python FastAPI |
| Data access | **Decided:** Drizzle ORM over Supabase Postgres; migrations managed with the Supabase CLI; RLS enforced by running user requests as the `authenticated` role | Typed queries without hiding SQL; works with RLS | Prisma, Supabase JS client only |
| Agent workflows | Inngest v4 durable functions (steps, retries, `waitForEvent` for approvals), served from a Next.js route | Orders and campaigns pause for humans and suppliers; workflows survive restarts | Temporal (more power, more setup) |
| Agent reasoning | Claude API with tool use: Sonnet 5.5 for the agents, Haiku 5.5 for high-volume parsing (messages, invoice lines), Opus 5.5 for What-if and P&L analysis | Tool calls map cleanly to Resto actions (draft order, flag price, draft campaign) | Other LLM providers |
| Forecasting and ML | Python service (FastAPI) with LightGBM or Prophet; features from POS history, weather, holidays and local events | Python has the best forecasting libraries | Managed forecasting (AWS Forecast) |
| Vision | Claude vision for camera counts and invoice extraction in the demo; a dedicated document parser as a fallback | Fast to start; no model training | Google Document AI, AWS Textract |
| Voice agent | Twilio Voice with a voice-agent layer (speech-to-text, Claude, text-to-speech) | Calls suppliers on their normal phone line | Vapi, Retell |

The repository layout and tooling versions are in section 3.

### Data and infrastructure

| Need | Recommendation | Notes |
|---|---|---|
| Main database | PostgreSQL (Supabase) | Row-level security per organisation and outlet; one schema for all modules |
| Search over text | pgvector in the same Postgres | Supplier chats, menu items, past insights for "Ask Resto" |
| Analytics | Postgres materialised views to start; a warehouse (BigQuery or ClickHouse) once data grows | Powers KPIs, P&L, waste trends |
| Queue and cache | Redis (Upstash) | Rate limits, sync jobs, short-lived cache |
| Files | Supabase Storage or S3 | Count photos, invoice images and PDFs, call recordings |
| Auth and roles | **Decided:** Supabase Auth (Clerk was the alternative) | Roles: owner, outlet manager, staff; outlet-scoped access. Same user id is used by row-level security policies |
| Hosting | Vercel (web and API), Railway or Render (Python service, workers), Supabase (database) | Low ops for a small team |
| Monitoring | Sentry (errors), PostHog (product analytics), Langfuse (agent traces and cost) | Every agent step is traceable |
| Billing | Stripe | Per-outlet subscriptions |

### Third-party integrations

| Category | Provider | Data | Direction | Used by | Access notes |
|---|---|---|---|---|---|
| POS | Square | Sales by item, menu, customers, time of day | In | All agents | Open API with sandbox; best for the demo |
| POS | Toast, Clover, Lightspeed | Same as above | In | All agents | Toast needs partner approval; plan for it early |
| Delivery | Uber Eats, DoorDash | Delivery orders and customers | In | Insights, Promotions | APIs are partner-gated; often easier through the POS or a delivery aggregator |
| Messaging | WhatsApp Business Platform (Meta Cloud API or Twilio) | Supplier orders, customer offers | Out and in | Ordering, Promotions | Business-started messages need approved templates and customer opt-in |
| SMS | Twilio | Supplier orders, offers, alerts | Out and in | Ordering, Promotions | Opt-in and quiet hours required |
| Voice | Twilio Voice | Supplier calls and recordings | Out and in | Ordering | Disclose AI calls; check recording-consent rules by state |
| Email | Resend or SendGrid (outbound), Postmark inbound | Campaigns; invoices forwarded by email | Out and in | Promotions, Ordering | A per-restaurant inbox address for invoices |
| Accounting | QuickBooks Online, Xero | Bills, expenses, chart of accounts | Out and in | Finance | Push matched invoices as bills; pull expenses for P&L |
| Payroll | Gusto, ADP | Hours, rates, pay runs | Out | Labor | Send approved hours; Gusto has the more open API |
| Weather and events | OpenWeather (or similar); an events feed is optional | Forecast inputs | In | Insights & Planning | Improves forecasts for patios and event days |
| Push notifications | Web push, Expo push later | Approvals, alerts | Out | All | Approvals on the phone are core to the product |

### Security and trust

- Row-level security, so every query is scoped to the organisation, and to the outlet for outlet managers.
- Every agent action writes to an append-only audit log: input, reasoning summary, tool calls, outcome and approver.
- Hard limits are enforced in code, not in the prompt: spend caps, approved suppliers, message caps and quiet hours.
- Customer data is minimised: only what promotions need, with opt-in records kept per channel.
- Secrets and OAuth tokens are encrypted; integration access can be revoked from the Integrations page.

---

## 3. Repository structure

All code lives in one pnpm + Turborepo monorepo. Internal packages are imported as `@resto/*`. The front end is ported from the Figma Make prototype and runs on fixture data; the back-end packages exist as empty placeholders with their dependencies installed.

```
BreakERP/
├── apps/
│   └── web/                          Next.js app: front end now, API later
│       ├── src/app/layout.tsx        Root layout; loads the global stylesheet
│       ├── src/app/(app)/            One folder per page, each with a page.tsx (30 routes)
│       │   ├── layout.tsx            Wraps every page in RestoProvider + AppShell
│       │   ├── page.tsx              Home (/)
│       │   ├── approvals/            /approvals
│       │   ├── orders/  orders/[id]/ /orders, /orders/:id
│       │   └── ...                   suppliers, count, inventory, waste, insights, whatif, menu,
│       │                             prep, schedule, timesheets, staff, pnl, invoices, payroll,
│       │                             regulars, campaigns, agents, integrations, settings
│       ├── src/screens/              Ported page components, one file per nav section
│       │                             (today, purchasing, stock, planning, labor, finance,
│       │                             customers, system)
│       ├── src/components/           App shell: sidebar, page header, overlays (side panel,
│       │                             ⌘K palette, Ask Resto), resto-provider (prototype state)
│       ├── src/lib/navigation.ts     Page list, nav groups, route key ↔ URL mapping
│       └── src/app/api/              (to add) route handlers, webhooks, Inngest endpoint
├── packages/
│   ├── ui/                           globals.css from Figma Make + shared primitives
│   │                                 (Tag, AppButton, Toggle, Properties, AgentCallout, charts)
│   ├── shared/                       Enums (order statuses, roles, agents) and demo fixtures
│   │                                 (@resto/shared/fixtures = the Figma Make data.ts)
│   ├── db/                           (to build) Drizzle schema and database client
│   ├── domain/                       (to build) business logic per module; agents call it as tools
│   ├── guardrails/                   (to build) spend caps, approved suppliers, message caps, quiet hours
│   ├── agents/                       (to build) Claude client, tool loop, Inngest functions per agent
│   └── integrations/                 (to build) Square, Twilio/WhatsApp, QuickBooks adapters + mocks
├── services/
│   └── forecast/                     Python FastAPI service; pyproject.toml only so far
├── supabase/                         Supabase CLI config.toml; migrations/ and seed.sql to come
├── docs/
│   ├── resto-product-spec.md         This spec
│   ├── tij-restaurants-context.md    Customer research and agent context
│   └── figma-make-export/            Untouched Figma Make export, kept as the design reference
│                                     (not part of the workspace)
├── .github/workflows/ci.yml          Lint, typecheck, test on every PR; uv sync for the forecast service
└── package.json, pnpm-workspace.yaml, turbo.json, tsconfig.base.json,
    eslint.config.mjs, .prettierrc.json, .env.example
```

### Dependency rules

- Apps import packages; packages never import from `apps/`.
- `packages/ui` stays front-end only (no database or agent code).
- `domain` depends on `db`, `shared` and `guardrails`. `agents` depends on `domain`, `integrations` and `guardrails`. Route handlers in `apps/web` call `domain` for reads and writes, and send Inngest events to start agent work.
- Limits are checked in `guardrails`, never only in a prompt.

### How the prototype becomes the product

The ported screens receive their data as props from `RestoProvider` (`apps/web/src/components/resto-provider.tsx`), which holds the Figma Make fixtures in memory, the same way the prototype's `App()` did. Each page moves to real data on its own: replace the fixture value it reads from `useResto()` with an API call, and keep the screen component unchanged. P0 pages move first.

The fixture shapes are display-ready (for example `value: "$640"`, status `"Out for delivery"`), while the database will store cents and status codes (`out_for_delivery`, see `packages/shared/src/enums.ts`). Map between the two in the API layer or a small adapter per page, not inside the screen components.

### Build status

| Area | Status |
|---|---|
| Monorepo, tooling, CI | Done |
| Front end: all 22 pages + detail pages, sidebar, ⌘K, Ask Resto shell, mobile layout | Done as a clickable prototype. Home, Approvals, Orders, the Order page, Invoices, Count, Inventory, Waste Radar, Insights, Menu Engineering, Regulars, Campaigns, Suppliers, Agents settings, P&L, What-if and Prep Sheets read the API. Ask Resto, the camera and the side-panel forms are still fixtures |
| Database schema, migrations, RLS, seed data | Ordering tables plus D1 sales, D2 waste and transfers, D4 recipes and menu, D6 customers and campaigns, insights, and supplier price history. Row-level security not started. Demo seed includes 8 weeks of sales, counts and waste |
| Auth (Supabase) and role-based access | Not started; requests act as the demo organisation. The sidebar role switcher is a demo control |
| API route handlers and webhooks | Ordering, approvals, invoices, suppliers, inventory, insights, promotions, planning, Gmail |
| Approvals, guardrails, audit log | Ordering spend cap, approved suppliers, price rise, undo window, transfer approval, campaign approval, promotions opt-in and quiet hours |
| Agents (Inngest workflows + Claude) | Ordering, Insights and Promotions agents, each with an inline fallback when Inngest is not running. Insights narration uses Claude when a key is set |
| Forecast service | The ordering agent reads `forecasts`, filled by a TypeScript weekday moving average of sales × recipes. The Python service is still dependencies only |
| Integrations (Square, Twilio/WhatsApp, QuickBooks) | Gmail and Twilio when configured, mock otherwise. Accounting posts to a mock ledger. CSV and XLSX import/export work with no keys. Google Sheets sync is mock unless a spreadsheet id and token are set |

Parts of the front end are visual stand-ins that need real implementations, not just data: there is no login page; the camera count viewfinder, voice count and call recording are simulated; charts are static SVG drawn from fixture arrays; the side panel's Filter, Sort, New and Edit forms are generic placeholders; Ask Resto only shows a toast; and there is no PWA manifest or offline support yet.

### Tooling

| Tool | Version | Note |
|---|---|---|
| Node.js | 24 (22 minimum) | |
| pnpm | 12 | Enabled through Corepack (`packageManager` in `package.json`) |
| TypeScript | 5.9 | Pinned below 7.0 because typescript-eslint does not support TypeScript 7 yet |
| Turborepo | 2 | `pnpm dev`, `build`, `lint`, `typecheck`, `test` run across all packages |
| Next.js | 16 (Turbopack) | `pnpm dev` serves the app at http://localhost:3000 |
| Python | 3.12 with uv | For `services/forecast` |
| Supabase CLI | 3 | `pnpm exec supabase start` needs Docker |
| CI | GitHub Actions | Lint, typecheck and test on every PR |

There is no separate `apps/api` (route handlers cover it), no orchestrator agent (Inngest orchestrates; limits live in `packages/guardrails`), and no Labor agent package until it moves up from P2.

---

## 4. Data flow diagrams

Data enters Resto from the POS, staff and suppliers, lands in 8 shared data stores, and leaves only through the owner's approval step. Three levels follow: the whole system (level 0), its 8 processes (level 1), and the ordering-to-invoice path used in the demo (level 2).

### Level 0: context

Resto exchanges data with six outside parties. Owners and staff feed decisions and counts in. Suppliers, customers and accounting receive only what an agent has drafted and the limits allow.

> Redrawn from the PDF diagram. Square boxes are outside parties; the shaded box is the Resto system.

```mermaid
flowchart LR
  O[Owner / manager<br/>Daniel, Leila] -->|approvals, limits| R((Process 0<br/>Resto platform))
  R -->|brief, requests| O
  S[Outlet staff<br/>Ana, kitchen team] -->|counts, waste logs| R
  R -->|prep sheets, shifts| S
  P[POS + delivery<br/>Square, Toast, apps] -->|sales, menu, hours| R
  R -->|orders, calls| SU[Suppliers<br/>WhatsApp, phone]
  SU -->|confirms, invoices| R
  R -->|targeted offers| C[Customers<br/>opted-in regulars]
  C -->|opt-ins, replies| R
  R -->|bills, approved hours| A[Accounting<br/>QuickBooks, Gusto]
  A -->|expenses| R
```

### Level 1: processes and data stores

Processes 1.0 to 3.0 only capture data. Processes 4.0 to 7.0 are the agents, and the forecast from 4.0 also feeds labor (6.0) and promotions (7.0). Nothing reaches an outside party without passing 8.0.

> Redrawn from the PDF diagram. Every agent reads the same stores and acts only through one approval step.

```mermaid
flowchart TD
  POS[POS + delivery apps] --> P1[1.0 Sync POS data<br/>writes D1, D4, D5, D6]
  STAFF[Outlet staff] --> P2[2.0 Capture stock, waste<br/>writes D2, D3]
  SUP[Suppliers] --> P3[3.0 Capture supplier docs<br/>writes D3, D7]
  P1 --> STORES
  P2 --> STORES
  P3 --> STORES
  STORES[(Shared data stores - Postgres<br/>D1 Sales & forecasts, D2 Inventory & waste<br/>D3 Suppliers & orders, D4 Recipes & menu<br/>D5 Staff & shifts, D6 Customers & consent<br/>D7 Finance ledger, D8 Approvals & audit)]
  STORES --> P4[4.0 Forecast & plan<br/>Insights agent<br/>reads D1 D2 D4 D7]
  STORES --> P5[5.0 Order & match<br/>Ordering agent<br/>reads D1 D2 D3 D4]
  STORES --> P6[6.0 Schedule labor<br/>Labor agent<br/>reads D1 D5]
  STORES --> P7[7.0 Run promotions<br/>Promotions agent<br/>reads D1 D2 D6]
  P4 -->|forecast| P5
  P4 --> P8
  P5 --> P8
  P6 --> P8
  P7 --> P8
  P8[8.0 Approve and control<br/>limits in code, owner signs off, every action logged]
  P8 --> OWN[Owner<br/>brief, requests]
  P8 --> SUPO[Suppliers<br/>orders, calls]
  P8 --> STF[Outlet staff<br/>prep, shifts]
  P8 --> CUS[Customers<br/>targeted offers]
  P8 --> ACC[Accounting<br/>bills, hours]
```

#### Data stores

| Store | Holds | Main tables |
|---|---|---|
| D1 Sales & forecasts | POS orders and items, covers, demand forecasts by item and day | pos_orders, pos_order_items, forecasts |
| D2 Inventory & waste | Items, units, par levels, stock counts, waste logs, transfers | items, par_levels, stock_counts, waste_logs, transfers |
| D3 Suppliers & orders | Suppliers, prices, minimums, lead times, purchase orders, deliveries, messages and calls | suppliers, supplier_items, purchase_orders, po_lines, deliveries, supplier_messages |
| D4 Recipes & menu | Menu items, recipes and ingredient quantities | menu_items, recipes, recipe_lines |
| D5 Staff & shifts | Staff, roles, availability, shifts, clock-ins, timesheets | staff, availability, shifts, timesheets |
| D6 Customers & consent | Customer profiles, taste profiles, opt-ins per channel, campaigns, sends, redemptions | customers, taste_profiles, consents, campaigns, campaign_sends |
| D7 Finance ledger | Invoices, invoice lines, 3-way matches, expenses, P&L snapshots, pay periods | invoices, invoice_lines, matches, expenses, pnl_snapshots, pay_periods |
| D8 Approvals & audit | Agent actions, approvals, limits, insights, scenarios, audit log | agent_actions, approvals, agent_limits, insights, scenarios, audit_log |

#### Read (R) and write (W) access by process

> The PDF table lost its column alignment when extracted, so the "as printed" column is the sequence of values in the original order. The "per diagram" column is what the level 1 diagram states. **Check this table against the original PDF before building the schema permissions.**

| Process | Access values as printed | Per level 1 diagram |
|---|---|---|
| 1.0 Sync POS data | W W W W | Writes D1, D4, D5, D6 |
| 2.0 Capture stock and waste | W W | Writes D2, D3 |
| 3.0 Capture supplier docs | W W | Writes D3, D7 |
| 4.0 Forecast and plan | R/W R R R R W | Reads D1 (also writes the forecast), D2, D4, D7; writes D8 |
| 5.0 Order and match | R R R/W R W W | Reads D1, D2, D4; reads and writes D3; writes D7 and D8 |
| 6.0 Schedule labor | R R/W W W | Reads D1; reads and writes D5; writes D7 (payroll prep) and D8 |
| 7.0 Run promotions | R R R/W W | Reads D1, D2; reads and writes D6; writes D8 |
| 8.0 Approve and control | W W W R/W | Reads and writes D8; the other writes are not identifiable from the PDF text |

### Level 2: order to invoice (process 5.0)

This is the P0 demo path. Every step writes to D8 Approvals & audit; 5.2 to 5.5 write D3 Suppliers & orders; 5.6 to 5.8 write D7 Finance ledger. A mismatch never posts a bill: the credit request waits for the owner, the same as an over-limit order.

> Redrawn from the PDF diagram. 8 steps, 2 decisions.

```mermaid
flowchart TD
  A[5.1 Calculate need<br/>stock, forecast, par] --> B[5.2 Draft order<br/>qty, supplier, price]
  B --> D1{Within limits?}
  D1 -->|yes| C[5.3 Send order<br/>WhatsApp or call]
  D1 -->|no| OA[Owner approves<br/>Approve, Edit or Skip]
  OA --> C
  C --> SUP[Supplier<br/>confirms, delivers]
  SUP -->|reply| D[5.4 Track order<br/>confirm, ETA, flags]
  D --> E[5.5 Delivery check<br/>staff tick items]
  E -->|+ invoice photo| F[5.6 Match invoice<br/>order, delivery, bill]
  F --> D2{Match?}
  D2 -->|yes| G[5.7 Post bill<br/>to QuickBooks, Xero]
  D2 -->|no| H[5.8 Credit request<br/>owner approves first]
```

---

## 5. Open questions

- [ ] Which POS do the 4 interviewed restaurants use? This decides whether Square alone is enough for the pilot.
- [ ] Do we apply for Toast and delivery-platform partner access now, given approval lead times?
- [ ] Should the first ordering agent use WhatsApp only, or include voice calls?
- [ ] Where do recipes come from for restaurants that have none written down? This blocks prep sheets, menu engineering and accurate forecasts.
- [ ] What are the default auto-approve limits per agent, and who in a group can change them?
- [ ] Is payroll a sync to Gusto or ADP only, or do we ever run payroll ourselves? (Recommended: sync only.)
- [ ] Should the voice agent start in one US state, to keep call-recording consent rules simple?

**Sources:** the module list follows the Resto navigation agreed on 7 Nov 2026. The benchmark against Marble comes from its public site and A&W case study. Integration access notes are general guidance; confirm each provider's current partner terms before building.
