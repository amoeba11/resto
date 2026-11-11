# Inventory and promotions

How the Insights & Planning agent and the Promotions agent sit on the ordering path.
The ordering agent is unchanged: it still reads `forecasts`, `stock_levels` and `supplier_items`.

## Try the data

```bash
pnpm db:seed
```

No API keys. The seed is safe to run again; it will not duplicate rows or reset on-hand
quantities the ordering demo has already moved.

## What the seed planted

| Pattern | Where to look |
|---|---|
| Pastrami on rye trending up at the Deli | `pos_orders` / `pos_order_items` for menu item `pastrami-rye`, 56 days |
| Roadhouse strawberries overstocked and expiring | `stock_levels` id `stk_roadhouse_strawberries`: 28 qt on hand, par 6, `expires_on` two days out. No supplier, so ordering skips them. Forecast is 1 qt/day |
| Romaine is the high-waste item | `waste_logs`, mostly spoiled, expired and overprepped. Cost is stored on the row |
| Northbank cod price rise | `supplier_price_history` for `si_northbank_cod`: $9.40, then $10.45, then $11.50 (the current offer) |
| Roadhouse cheddar counts short | `stock_counts`: counted quantity is 4 below `expected_qty` every Sunday |

Recipes (`menu_items`, `recipes`, `recipe_lines`) tie those dishes to ingredients. Two completed
transfers are in `transfers` (cabbage Deli → Roadhouse, cheddar Roadhouse → Deli).

Sales are four checks per outlet per day (a service period each), not one row per guest.

## Not yet

- Import and export of spreadsheets.
- Replacing seeded forecasts with a moving average of sales × recipes.
- The Insights agent, its daily run, and wiring Count, Inventory, Waste Radar, Insights and Home.
- Customers, campaigns and the Promotions agent.
