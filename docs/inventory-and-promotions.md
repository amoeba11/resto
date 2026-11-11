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

## Import and export

On Inventory, open **Import / export**.

1. Download a template (or export what's already there).
2. Upload CSV or XLSX, check the column mapping, preview. Bad rows are listed with a row number.
3. Commit writes the valid rows. Doing it again updates those rows.

Downloads:

| What | URL |
|---|---|
| Template | `GET /api/imports/templates/inventory?format=csv` (also `counts`, `sales`; `format=xlsx`) |
| Export | `GET /api/exports/inventory?format=csv` (also `counts`, `waste`, `insights`) |
| Sheets | `POST /api/integrations/sheets` `{ "kind": "inventory" }` — mock unless configured |

## Forecast

`rebuildForecasts` (in `packages/db`, re-exported from domain) replaces `forecasts` from sales × recipes: average portions of each dish by
weekday, then the recipe quantities. Source is `baseline`. The ordering agent only reads the table.
Strawberries have no recipe, so their forecast is 0.

## Insights

`POST /api/insights/run` detects findings and saves them. On Insights, **Run now** does that
without Inngest. Take action adds a draft line, lowers a par, asks approval for a transfer, or
hands a special to Promotions.

## Promotions

`POST /api/campaigns/run` drafts campaigns from expiring and waste insights. Approve one, then
`POST /api/campaigns/:id/send`. Without Twilio the messages stay in the mock outbox. Opt-in,
the weekly cap, quiet hours and weekly buyers are enforced in code.

## Not yet

Camera counting, the labor agent, payroll, Toast and the delivery apps. Those need credentials or hardware this demo does not have.
