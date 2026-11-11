# Progress

Checklist for the inventory insights and promotions work. Each milestone is finished, verified
(`pnpm lint`, `pnpm typecheck`, `pnpm test`), committed and pushed on its own branch before the
next one starts. Demo path: `pnpm db:seed` with an empty `.env`.

## Milestones

- [x] **1. Inventory data foundation** — branch `feat/inventory-data`
- [x] **2. Spreadsheet integration** — branch `feat/spreadsheets`
- [x] **3. Forecast baseline** — branch `feat/forecast-baseline`
- [x] **4. Insights & Planning agent** — branch `feat/insights-agent`
- [x] **5. Promotions agent** — branch `feat/promotions-agent`
- [ ] **6. Remaining spec items** (suppliers page, agent limits editing, P&L, What-if, prep sheets)

## 1. Inventory data foundation

Done:

- Tables that were missing from D1, D2 and D4: `pos_orders`, `pos_order_items`, `waste_logs`,
  `transfers`, `menu_items`, `recipes`, `recipe_lines`. Items, par (on `stock_levels`), stock
  counts and forecasts were already there.
- `supplier_price_history`, item shelf life and unit cost, `stock_levels.expires_on`, and
  `stock_counts.expected_qty`.
- Seed for Zingerman's Deli and Roadhouse, 8 weeks, safe to run twice. Patterns an agent can
  find: pastrami on rye trending up, Roadhouse strawberries overstocked and expiring, romaine
  the high-waste item, Northbank cod price rising, Roadhouse cheddar counts short of the book.
- Migration `0003_inventory_sales_recipes`. Decisions in `docs/decisions.md`.

Mocked / not wired yet:

- No API and no screen reads this data. Count, Inventory, Waste and Insights still use fixtures.
- Forecasts are still the original seeded rows. The ordering agent is unchanged.
- No pending transfer approval. The two seeded transfers are already completed.
- Strawberries are not sold on the menu; the low forecast is seeded directly.

## 2. Spreadsheet integration

Done:

- Import inventory, stock counts and sales from CSV or XLSX. The flow is read columns, confirm
  the mapping, preview errors per row, then commit the valid rows. Templates download from
  `/api/imports/templates/:kind`.
- Export inventory, counts and waste to CSV or XLSX. Insights export is the header row only
  until the Insights agent writes findings.
- Google Sheets sync on the Integrations page. Mock when `GOOGLE_SHEETS_SPREADSHEET_ID` is unset
  (the demo). Live when that id and an access or refresh token are set. Gmail's scopes are unchanged.
- Inventory page has Import / export. The item table on that page is still the prototype fixture.

Mocked:

- Sheets does not call Google with an empty `.env`.
- Imported rows are in the database. The Inventory table does not show them yet.

Next: moving-average forecast baseline (milestone 3).

## 3. Forecast baseline

Done:

- `rebuildForecasts` averages sales by outlet, dish and weekday, multiplies by the recipe, and
  replaces the `forecasts` rows (source `baseline`). The function lives in `packages/db` so the
  seed can run it, and domain re-exports it. The ordering agent still only reads that table.
- Seed calls it. Items with no recipe usage, including the expiring strawberries, are forecast at 0.
- Friday Roadhouse milk now orders 12 gal to fill par, because the recipe-based average is under
  the par of 20. Northbank is still over the $500 cap.

Mocked:

- The Python forecast service is unused.

Next: Insights & Planning agent (milestone 4).

## 4. Insights & Planning agent

Done:

- Daily Inngest run at 5:30 America/Detroit, plus **Run now** on Insights (inline when Inngest isn't running).
- Detectors, all in code: low stock vs the next two days of forecast, expiring stock with dollars at risk, waste by item, count variance, supplier price rises, food-cost % drift after a price rise.
- Claude rewrites the sentences and the order when `ANTHROPIC_API_KEY` is set. Without it, the detector's sentences stay. Dollar amounts are never taken from the model.
- Take action: add to the next draft, lower par, transfer (owner approval, then the stock moves), or hand a special to Promotions (nothing is sent).
- Count, Inventory, Waste Radar, Insights and the Home brief read the API. Count accepts a typed line such as "2 heads romaine, spoiled". The camera viewfinder stays simulated.

Mocked:

- No Claude key: deterministic sentences.
- Promotions does not draft the special yet. The handoff is an agent-action record.

Next: Promotions agent (milestone 5).

## 5. Promotions agent

Done:

- Customers, taste profiles, per-channel consent, campaigns and campaign sends. Eight regulars are
  seeded from dishes that actually sold at the Deli and Roadhouse.
- Run now (Inngest at 6:00 America/Detroit, or inline) drafts a campaign from expiring and waste
  insights. The message is a fixed template when Claude is unset.
- Guardrails: opt-in for the channel, one message a week, quiet hours 9pm–9am Detroit, weekly
  buyers excluded. Send waits for an approval and the undo window, then uses the mock messenger
  unless Twilio is configured.
- Regulars and Campaigns read the API. On Campaigns, Run now drafts; opening an approved campaign
  sends it.

Mocked:

- Claude wording. Twilio. No holdout results yet.

Next: remaining spec pages if time (milestone 6).

## 6. Suppliers page

Done:

- Suppliers and the supplier page read live data: outlets they supply, lead time, last order, a price trend from `supplier_price_history` (Northbank cod rises), reliability from filled order lines (blank until a delivery is checked), and the real conversation log.

Not done yet:

- Agents page limit editing, P&L from real data, What-if driver math, prep sheets.
