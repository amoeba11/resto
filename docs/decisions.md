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
