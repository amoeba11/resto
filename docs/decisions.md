# Decisions

Short notes on choices made while building, so a later pass can change them on purpose.
Newest first.

## 11 Nov 2026 — Menu engineering

- **Quadrants use the menu's own medians.** A dish is popular when its last-28-day sales are at or above the median, and profitable when contribution margin (menu price minus recipe cost at the current supplier price) is at or above the median. The four weeks before that are the trend.
- **One suggestion, and only from a number.** A supplier price rise of at least 5% that adds $0.25 or more to the plate says reprice (the fish fry, after cod). An expiring surplus the dish actually uses says run a special. A top waste ingredient that is at least 15% of a weak plate says cut the portion. Anything else follows the quadrant: feature a puzzle or a rising star, reprice a plowhorse, remove a dog. Strawberries expire in the seed and are on no recipe, so no dish is told to special them.
- **A manager only sees their outlet.** Ana's requests for inventory, orders, waste, customers, insights, the menu, and prep are pinned to the Deli. Asking for the Roadhouse is refused. Daniel can still ask for either outlet or both.
- **A menu price moves only after the owner approves.** The fish fry's suggested price is the current price plus the cod increase, $21.42. Asking creates an approval and leaves the menu price at $21. A manager cannot approve it. Undo inside five minutes puts the old price back. A plowhorse "reprice" line has no suggested price, because there is no cost increase to justify a number.
- **A waste-radar click uses the insight action.** It no longer inserts a fake transfer approval. The count review lists the outlet's book, not only the eight lowest items. The P&L period is 7 or 28 days against the window before it.

## 11 Nov 2026 — Remaining owner pages

- **P&L stops at gross profit.** Revenue is POS subtotals. COGS is recipe quantity times the supplier price on the sale date. Logged waste is shown beside that and is not added again. Labor and operating expenses are not in the database, so net profit is not invented.
- **What-if scales the last week.** Covers, recipe cost and food-cost % come from that P&L. The sliders multiply spend by covers and supplier price, and move food cost by a small amount per point of supplier or menu price. Saved scenarios stay in the browser and restore those three drivers. Opening hours is not a live driver, because labor is not in the seed. A supplier rise states the dollar change in weekly recipe cost and does not invent a menu-price offset.
- **Prep is tomorrow's forecast.** Each line is the forecast quantity for the outlet, and "to prep" is what is still short of on hand. Stations are item categories. Checkboxes are not stored. Print opens the browser print dialog. There is no kitchen-tablet share. Notification checkboxes are not stored.
- **Agent settings write the org-wide limit row.** Enabled, spend cap per order, and messages per week. Approved suppliers stay as seeded; editing that list from a text box was too easy to break the ordering demo.

## 11 Nov 2026 — Inventory data foundation

- **Par stays on `stock_levels`.** The spec names a `par_levels` table. The ordering agent
  already reads one current par per outlet and item from `stock_levels.par`. A second table
  would have to stay in sync with that column, so it was not added. Par history is not stored.

- **Unit cost lives on `items`; the order price stays on `supplier_items`.** Waste dollars and
  "at risk" dollars use `items.unit_cost`, snapshotted onto each waste row. Ordering still
  prices from the supplier offer, so a catalog cost change does not move an open order.

- **Strawberries have no supplier.** Roadhouse strawberries are the overstocked, expiring item
  (28 qt on hand, par 6, use-by two days out, about 1 qt/day of forecast). With no
  `supplier_items` row, step 5.1 skips them, so the ordering demo's drafts and totals stay
  as they were.

- **`supplier_price_history` is extra.** The spec's supplier price is the current
  `supplier_items.unit_price`. A history table holds the cod rise ($9.40 → $10.45 → $11.50)
  without planting old purchase orders on the Orders board. The latest step matches the
  price the ordering agent still uses.

- **Sales are service-period checks.** Each outlet gets four checks a day (lunch, mid, takeout,
  dinner) for 56 days, not one row per guest. That is enough for a day-of-week demand baseline
  and keeps the seed to a few thousand lines. Guest-level tickets can replace them when a real
  POS is connected.

- **Sunday counts are anchored to today's on-hand.** They show a stable book-vs-count gap
  (Roadhouse cheddar is 4 under the book every week). They are not a reconstructed perpetual
  inventory of the past eight weeks.

- **Transfers are a real table, and `transfer` is an approval kind.** Nothing creates a
  pending transfer yet. The Insights agent will ask the owner before one is applied. Until
  that workflow lands, the seed only contains two transfers that already completed.

- **Forecasts are still the seeded rows.** The ordering agent keeps reading `forecasts`.
  Replacing them with a moving average of sales × recipes is the next milestone, not this one.

## 11 Nov 2026 — Spreadsheets

- **Import is map, preview, then commit.** The file is parsed on the server. The owner maps
  columns (a guess is filled in), sees errors per row, and commit writes only the valid rows.
  Uploading the same inventory or count file again updates those rows instead of duplicating them.
  A new inventory item needs a unit. Counts must name an item already in the catalog. A sales row
  for an unknown dish creates the dish without a recipe.

- **Insights export is headers only for now.** There is no `insights` table until the Insights
  agent. The download is the column row the agent will fill.

- **Google Sheets is mock unless both a spreadsheet and a token are set.** `GOOGLE_SHEETS_SPREADSHEET_ID`
  plus `GOOGLE_SHEETS_ACCESS_TOKEN`, or a refresh token with the same Google client as Gmail.
  Gmail's OAuth scopes are unchanged, so connecting Gmail does not by itself grant Sheets.
  With an empty `.env`, sync returns the row count and does not call Google.

## 11 Nov 2026 — Forecast baseline

- **The baseline is a weekday moving average in TypeScript, not the Python service.** For each
  dish, average portions sold on that day of week across the sales history, then multiply by the
  recipe. Rows are written to `forecasts` with source `baseline`. The ordering agent still only
  reads that table.

- **The baseline lives in `packages/db` and is re-exported from domain.** The seed has to run
  it. A dependency from db back to domain loaded the spreadsheet parser into the db tests and
  the worker was killed. The ordering agent still only reads `forecasts`.

- **No recipe usage means a forecast of 0.** Roadhouse strawberries are the example. Par still
  drives an order for items that have a supplier. The eight-week pastrami rise is averaged into
  the weekday figure; the trend itself stays in the sales history for the Insights agent.

## 11 Nov 2026 — Insights agent

- **Numbers are computed, then optionally phrased.** Detectors write the evidence and the dollar
  impact. Claude may replace the headline and detail and reorder the feed. A bad or missing model
  reply leaves the detector's text in place.

- **Take action is a click, not an automatic send.** Add-to-order drops a line on a draft.
  Lower-par updates the par. A transfer creates an approval and moves stock only after the owner
  approves (undo puts it back). Suggest-a-special records a handoff for the Promotions agent and
  sends nothing.

- **Food-cost drift is measured from the latest supplier price rise**, not from a flat unit cost,
  so the cod increase shows up. The threshold is 0.05 percentage points because one ingredient is
  a small share of the check.

## 11 Nov 2026 — Promotions agent

- **Customers are synthesized from real sale dates.** Each regular is tied to a dish that actually
  sold. Visit counts follow that dish's days. Last-visit is then set so the demo includes both a
  weekly buyer (excluded) and someone who has not been in for 12 days.

- **Nothing sends without approval.** Drafting creates a campaign and an approval. Send uses the
  same undo window as orders, then the existing messenger (mock unless Twilio is configured).
  Opt-in, the weekly message cap, quiet hours (9pm–9am Detroit), and weekly buyers are enforced
  in `screenRecipient`, not in the prompt.

- **Supplier reliability is blank until a delivery is checked.** A percentage from no orders would look like a perfect score. The price sparkline still comes from price history, so Northbank shows the cod rise immediately.
