# TIJ for Restaurants — Context

Nov 1, 2026 · @Amartya Parmar

## Summary

TIJ is now an AI operations layer for restaurant owners. Three agents buy the right quantities, cut food waste, and bring regulars back with offers they actually want. Earlier work (BreakERP) targeted non-technical managers at small and mid-sized retailers. We moved to restaurants because 4 restaurant interviews (2 multi-outlet, 2 single-outlet) showed the same problems more sharply: perishable stock, ordering by phone and chat, and no time to analyse anything.

What we keep from the retail work: owners want AI that does the legwork, stays inside approved limits, and asks before it spends money or messages customers. What changes: the product is no longer a tool for building apps. It is three agents that run specific jobs end to end.

Every use case below came from a pain point raised in the interviews.

| Agent | Job | Main output |
|---|---|---|
| 1. Ordering agent | Manage suppliers: work out what to order, place orders by call or message, track them to delivery | Purchase orders placed, confirmed and tracked |
| 2. Insights + anti-waste agent | Analyse sales, stock and waste on its own; flag problems; suggest anti-waste moves; run what-if scenarios | Insight feed, waste callouts, scenario builder |
| 3. Promotions agent | Plan and run campaigns personalised to each customer's order history | Targeted offers and recommendations that raise average order value (AOV) |

---

## Customer research

We interviewed 4 restaurants: 2 multi-outlet groups and 2 single-outlet restaurants. Unlike the retail personas, which drew on secondary research only, these needs come from direct conversations. Each pain point below maps to one agent.

| Pain point we heard | What it costs the restaurant | Sharper for | TIJ response |
|---|---|---|---|
| Ordering is done by phone calls, WhatsApp and texts to many suppliers, often late at night | Owner or chef hours every week; missed or wrong orders; no record of what was agreed | Both | Ordering agent places and confirms orders and keeps a log |
| No tracking once an order is placed | Late or short deliveries are found at service time; price changes go unnoticed | Both | Ordering agent tracks each order to delivery and flags gaps |
| Quantities are guessed from habit, not data | Over-ordering perishables leads to waste; under-ordering leads to 86'd dishes | Both | Insights agent forecasts demand and sets par levels |
| Food waste is high and not measured | Margin lost on stock that is thrown away; no idea which items or outlets cause it | Multi-outlet (outlets differ and are hard to compare) | Anti-waste agent tracks waste and suggests specials, prep changes and smaller orders |
| No time or skill to analyse POS and stock data | Decisions on menu, pricing and suppliers are made on gut feel | Single-outlet (the owner is also chef, buyer and manager) | Insights agent posts findings on its own, in plain words |
| Promotions are blasted to everyone | Customers tune out or unsubscribe; discounts go to people who would have ordered anyway | Both | Promotions agent targets each customer by what they order (matcha offers only to matcha regulars) |
| Spend per order is flat | Revenue growth depends on footfall alone | Both | Promotions agent recommends add-ons and bundles based on history to lift AOV |

The "Sharper for" column is our reading of where each pain hurts most; confirm it against the interview notes before external use.

---

## Problem statement

Restaurant owners and operators of single- and multi-outlet restaurants spend hours each week ordering stock by phone and chat. They order by habit rather than data, so perishables are wasted and margin is lost. They have no time to analyse their sales or waste, and their only marketing tool is a blast sent to every customer. They need agents that buy the right quantities, track every order, point out where waste and money are leaking, and bring regulars back with offers that fit, while the owner stays in control of spend and customer messages.

| Part | Our answer |
|---|---|
| Who | Owners and operations heads of independent restaurants and small groups (1 to about 10 outlets), plus the outlet managers and head chefs who run the kitchen day to day. They know food and their customers deeply, but have no analyst, buyer or marketer on staff. |
| What (the job) | Keep the right stock at the lowest waste. Place, confirm and track supplier orders without making calls. Know what is selling, what is wasted and what to change. Run promotions that reach the right customer with the right item. |
| Why (the emotional benefit) | Feel in control of food cost instead of finding out at month-end. Get evenings back from late-night ordering. Feel proud of a tight, low-waste kitchen and of guests who feel known, not spammed. |

**Supporting statement (secondary persona):** Outlet managers and head chefs need ordering, stock and waste tools that fit around service, so they can keep the kitchen supplied and waste low without chasing suppliers or filling spreadsheets.

---

## Solution: three agents

The three agents share one view of sales, stock, suppliers and customers, so one agent's finding becomes another's action. The owner sets limits once (spend caps, approved suppliers, message frequency), and anything outside them waits for approval.

### 1. Ordering agent (manages suppliers)

It replaces the nightly round of calls and messages to suppliers.

- **Works out the order:** combines current stock, par levels, the demand forecast from agent 2, supplier minimums and lead times into a draft order per supplier and outlet.
- **Places the order:** calls the supplier with a voice agent, or sends it by WhatsApp, SMS or email, in whatever way each supplier already works.
- **Confirms and tracks:** records what the supplier agreed (items, quantity, price, delivery slot), then follows up until delivery.
- **Flags exceptions:** price increases, substitutions, short or late deliveries, and missed confirmations, with a suggested fix such as a backup supplier.
- **Keeps a record:** every call, message and order in one log per supplier, so disputes and price history are easy to check.
- **Control:** orders within the owner's limits go out automatically; new suppliers, large orders and price jumps need one-tap approval.

### 2. Insights + anti-waste agent

It analyses the data without being asked and posts short, specific findings to the owner.

- **Proactive insights:** what is selling or slowing down, food cost by dish, margin by item, outlet against outlet, and supplier price trends. Example: "Avocado cost rose 18% in 3 weeks; the avocado toast margin is now below target." (Illustrative.)
- **Demand forecast:** expected covers and item sales by day, which feeds the ordering agent's quantities.
- **Anti-waste callouts:** items at risk of spoiling, over-prepped dishes, and outlets whose waste is out of line, each with a suggested action: a daily special, a smaller prep batch, a lower par level, or a stock transfer between outlets.
- **Dynamic scenario builder:** the owner asks "what if" in plain words and sees the effect on orders, waste and margin. Examples: a 10% supplier price rise, a new menu item, a rainy weekend, a holiday rush, or a new outlet.

### 3. Promotions agent

It plans and runs campaigns aimed at individual customers, based on what they order.

- **Personalisation:** builds a taste profile per customer from order history (favourite items, time of day, frequency, spend). Matcha regulars get matcha offers and nothing else.
- **Less spam:** frequency caps, no offers on items a customer never orders, and no discounts for people who would have ordered anyway.
- **Higher AOV:** suggests add-ons and bundles from what similar customers buy (a pastry with the matcha latte, for example).
- **Waste-aware offers:** when agent 2 flags surplus stock, it targets customers who like dishes made from it, turning likely waste into sales.
- **Ideate and execute:** drafts the campaign (audience, offer, message, channel, timing), sends it once approved, and reports redemptions, AOV change and unsubscribes.

The three agents connect in loops: the forecast sets order quantities, waste signals trigger targeted promos, and promo results improve the next forecast.

---

## How it works end to end

TIJ pulls four kinds of restaurant data into one shared layer. The three agents read from it, and every action passes the owner's limits before it reaches a supplier or a customer.

> Redrawn from the PDF diagram: "Every agent action passes the owner's limits first". 4 data sources, 3 agents, 1 approval gate.

```mermaid
flowchart TD
  D1[POS + delivery apps<br/>sales, items, covers] --> L
  D2[Stock + waste logs<br/>counts, par levels, waste] --> L
  D3[Supplier records<br/>prices, minimums, lead times] --> L
  D4[Customer history<br/>orders, frequency, consent] --> L
  L[TIJ shared data layer<br/>one view of sales, stock, suppliers and customers]
  L --> A1[1. Ordering agent<br/>drafts orders per supplier<br/>calls or messages suppliers<br/>tracks delivery, flags gaps]
  L --> A2[2. Insights + anti-waste<br/>forecasts demand<br/>flags waste, suggests fixes<br/>what-if scenario builder]
  L --> A3[3. Promotions agent<br/>taste profile per customer<br/>targeted offers and add-ons<br/>frequency caps, no blasts]
  A2 -->|forecast| A1
  A2 -->|surplus stock| A3
  A1 --> G
  A2 --> G
  A3 --> G
  G[Owner approval<br/>limits set once, anything outside them waits for one tap]
  G --> O1[Orders placed + tracked<br/>supplier log, price alerts]
  G --> O2[Insight feed<br/>findings, waste callouts]
  G --> O3[Targeted campaigns<br/>WhatsApp, SMS, email]
```

The forecast from agent 2 sets the ordering agent's quantities, and surplus stock it flags becomes a targeted offer from agent 3.

### Data and channels

| Data or channel | Used by | Source today | Notes |
|---|---|---|---|
| Sales by item, covers, time of day | All three | POS, delivery apps | The most important integration; confirm which POS the interviewees use |
| Recipes and portion sizes | Ordering, Insights | Chef's notes or POS menu | Needed to turn dish sales into ingredient needs |
| Stock counts and par levels | Ordering, Insights | Paper, spreadsheets | Light capture needed: photo, voice or quick count in the app |
| Waste logs | Insights | Mostly not tracked | New habit; keep it to seconds per entry |
| Supplier contacts, prices, minimums, lead times | Ordering | Owner's phone, WhatsApp, invoices | Built up from past invoices and chats |
| Customer order history and contact consent | Promotions | Loyalty, online ordering, delivery apps | Only customers who opted in are messaged |
| Voice calls, WhatsApp, SMS, email | Ordering, Promotions | Owner's own phone | Agents use the channel each supplier or customer already uses |

**Guardrails:** spend caps and approved-supplier lists per outlet; approval for new suppliers, large orders and every new campaign; a full log of every call, message and order; and an opt-in plus frequency cap for every customer message.

---

## Success metrics, scope and open questions

We measure TIJ by money saved on stock, time saved on ordering, and revenue gained per customer. Baselines and targets are set per restaurant during the pilot.

| Metric | Agent | How we measure |
|---|---|---|
| Food waste as % of purchases | Insights + anti-waste | Waste logs and stock counts, before and after |
| Food cost % of revenue | Ordering, Insights | POS sales against purchase invoices |
| Stockouts (dishes 86'd) per week | Ordering | POS item availability, staff reports |
| Owner or chef hours on ordering per week | Ordering | Self-reported baseline, then the agent's activity log |
| Order accuracy (delivered vs agreed) | Ordering | Order log against delivery receipts |
| Promo redemption rate | Promotions | Redemptions over offers sent |
| AOV uplift for targeted customers | Promotions | Targeted group against a holdout group |
| Unsubscribe and opt-out rate | Promotions | Channel opt-outs per campaign |
| Share of agent actions approved without edits | All | Approval log; a proxy for trust |

### Scope

**In scope for the first version:** independent restaurants and groups of 1 to about 10 outlets; the three agents; POS, supplier and customer-history data; approvals in a mobile app or WhatsApp.

**Out of scope for now:** payroll and staff scheduling, accounting, building a POS, and enterprise chains.

> Note: the later Resto Product Spec (Nov 7) adds a fourth Labor agent (schedules, timesheets, payroll prep) and Finance pages, which this context sheet lists as out of scope.

### Open questions

- [ ] Which POS and delivery platforms do the 4 interviewed restaurants use, and do they offer data access?
- [ ] Will suppliers accept orders from a voice agent, or should the first version start with messages?
- [ ] How do restaurants log waste today, if at all, and what is the lightest way to capture it?
- [ ] Where does customer identity come from (loyalty, delivery apps, online ordering), and what consent do we need to message customers?
- [ ] Who approves agent actions in a multi-outlet group: the owner, ops head or outlet manager?
- [ ] Pricing: per outlet, per agent, or a share of savings?
- [ ] Which of the 4 restaurants will pilot, and with which agent first?
