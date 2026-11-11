# Decisions

Short notes on choices made while building, so a later pass can change them on purpose.
Newest first.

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
