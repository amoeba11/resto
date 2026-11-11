/**
 * Resto database schema (Drizzle, Postgres).
 *
 * Tables follow the data stores in the product spec (section 3, level 1):
 *   D1 sales and forecasts · D2 inventory, counts, waste and transfers
 *   D3 suppliers and orders · D4 recipes and menu · D7 invoices and matches
 *   D8 agent limits, agent actions, approvals and the audit log.
 *
 * Par lives on stock_levels (one current par per outlet and item). The ordering agent
 * already reads it there, so there is no separate par_levels table.
 *
 * Every row carries org_id so row-level security can scope queries per organisation
 * (and per outlet for outlet managers) once Supabase Auth is wired in.
 */
import { sql } from "drizzle-orm";
import {
  boolean,
  date,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";
import type {
  Agent,
  AgentActionStatus,
  ApprovalKind,
  ApprovalStatus,
  CampaignStatus,
  CountMethod,
  InvoiceSource,
  InvoiceStatus,
  OrderStatus,
  PosChannel,
  PosSource,
  Role,
  StorageArea,
  SupplierChannel,
  InsightAction,
  InsightKind,
  InsightStatus,
  TransferStatus,
  WasteReason,
} from "@resto/shared";
import { newId } from "./ids";

// ---------------------------------------------------------------------------
// Column helpers

const id = (prefix: string) =>
  text("id")
    .primaryKey()
    .$defaultFn(() => newId(prefix));

const orgId = () =>
  text("org_id")
    .notNull()
    .references(() => organisations.id, { onDelete: "cascade" });

/** Money in the organisation's currency, 2 decimal places. */
const money = (name: string) => numeric(name, { precision: 12, scale: 2, mode: "number" });

/** Stock and order quantities, which can be fractional (3.2 kg of spinach). */
const qty = (name: string) => numeric(name, { precision: 12, scale: 3, mode: "number" });

const createdAt = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();
const updatedAt = () =>
  timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date());
const ts = (name: string) => timestamp(name, { withTimezone: true });

// ---------------------------------------------------------------------------
// JSON column shapes

/** Why the agent suggested a quantity. Shown as "Why this quantity?" on the order page. */
export type LineExplanation = {
  /** Forecast usage on the delivery day(s) the order has to cover. */
  forecast: number;
  forecastDays: number;
  forecastSource: "forecast" | "par_only";
  /** Safety buffer on top of the forecast, e.g. 0.1 for 10%. */
  buffer: number;
  par: number;
  onHand: number;
  /** Already ordered and arriving by the delivery date. */
  onOrder: number;
  /** Expected usage between now and the delivery arriving. */
  usageBeforeDelivery: number;
  /** Stock expected when the delivery arrives: on hand, plus orders landing first, minus use before then. */
  projectedOnHand: number;
  /** max(par, forecast × (1 + buffer)). */
  target: number;
  rawNeed: number;
  packSize: number;
};

export type OrderFlagCode =
  | "short_confirmed"
  | "short_delivered"
  | "price_changed"
  | "substitution"
  | "late"
  | "missed_confirmation"
  | "below_supplier_minimum"
  | "declined";

export type OrderFlag = {
  code: OrderFlagCode;
  message: string;
  poLineId?: string;
  at: string;
};

export type GuardrailReasonJson = { code: string; message: string };

export type MessageAttachmentMeta = { filename: string; contentType: string; size: number };

export type MailboxProvider = "gmail";
export type MailboxStatus = "active" | "error" | "disconnected";

export type DeliveryChecklist = {
  countedAgainstOrder: boolean;
  temperaturesOk: boolean;
  damageNotes?: string;
};

export type MatchDiscrepancy = {
  code: "price_over" | "qty_over_delivered" | "not_ordered" | "total_mismatch" | "no_order";
  message: string;
  poLineId?: string;
  invoiceLineId?: string;
  /** What we should have been billed minus what we were billed, as a positive credit due. */
  creditDue: number;
};

// ---------------------------------------------------------------------------
// Organisation, outlets and people

export const organisations = pgTable("organisations", {
  id: id("org"),
  name: text("name").notNull(),
  currency: text("currency").notNull().default("USD"),
  timezone: text("timezone").notNull().default("America/New_York"),
  createdAt: createdAt(),
});

export const outlets = pgTable(
  "outlets",
  {
    id: id("out"),
    orgId: orgId(),
    name: text("name").notNull(),
    address: text("address"),
    createdAt: createdAt(),
  },
  (t) => [index("outlets_org_idx").on(t.orgId)],
);

export const teamMembers = pgTable(
  "team_members",
  {
    id: id("mem"),
    orgId: orgId(),
    name: text("name").notNull(),
    email: text("email"),
    role: text("role").$type<Role>().notNull(),
    /** Set for outlet managers and staff, who only see their own outlet. */
    outletId: text("outlet_id").references(() => outlets.id, { onDelete: "cascade" }),
    createdAt: createdAt(),
  },
  (t) => [index("team_members_org_idx").on(t.orgId)],
);

// ---------------------------------------------------------------------------
// D2 Inventory

export const items = pgTable(
  "items",
  {
    id: id("item"),
    orgId: orgId(),
    name: text("name").notNull(),
    category: text("category").notNull(),
    unit: text("unit").notNull(),
    /** Days the item keeps once received. Null for goods that don't spoil on a shelf-life clock. */
    shelfLifeDays: integer("shelf_life_days"),
    /** Latest unit cost for waste and "at risk" dollars. Ordering still prices from supplier_items. */
    unitCost: money("unit_cost"),
    createdAt: createdAt(),
  },
  (t) => [index("items_org_idx").on(t.orgId)],
);

/** Par level and current on-hand quantity for one item at one outlet. */
export const stockLevels = pgTable(
  "stock_levels",
  {
    id: id("stk"),
    orgId: orgId(),
    outletId: text("outlet_id")
      .notNull()
      .references(() => outlets.id, { onDelete: "cascade" }),
    itemId: text("item_id")
      .notNull()
      .references(() => items.id),
    par: qty("par").notNull().default(0),
    onHand: qty("on_hand").notNull().default(0),
    /** Next date the on-hand lot should be used by. Null when nothing is dated. */
    expiresOn: date("expires_on", { mode: "string" }),
    lastCountedAt: ts("last_counted_at"),
    updatedAt: updatedAt(),
  },
  (t) => [uniqueIndex("stock_levels_outlet_item_uq").on(t.outletId, t.itemId)],
);

export const stockCounts = pgTable(
  "stock_counts",
  {
    id: id("cnt"),
    orgId: orgId(),
    outletId: text("outlet_id")
      .notNull()
      .references(() => outlets.id, { onDelete: "cascade" }),
    itemId: text("item_id")
      .notNull()
      .references(() => items.id),
    qty: qty("qty").notNull(),
    /** Book quantity at count time. Variance is qty minus this. Null on older counts that didn't record it. */
    expectedQty: qty("expected_qty"),
    method: text("method").$type<CountMethod>().notNull().default("manual"),
    storageArea: text("storage_area").$type<StorageArea>(),
    countedBy: text("counted_by"),
    countedAt: ts("counted_at").notNull().defaultNow(),
  },
  (t) => [index("stock_counts_outlet_item_idx").on(t.outletId, t.itemId, t.countedAt)],
);

/** Food thrown out, with a reason and the cost at the time so waste reports don't move when prices do. */
export const wasteLogs = pgTable(
  "waste_logs",
  {
    id: id("wst"),
    orgId: orgId(),
    outletId: text("outlet_id")
      .notNull()
      .references(() => outlets.id, { onDelete: "cascade" }),
    itemId: text("item_id")
      .notNull()
      .references(() => items.id),
    qty: qty("qty").notNull(),
    unit: text("unit").notNull(),
    reason: text("reason").$type<WasteReason>().notNull(),
    unitCost: money("unit_cost").notNull().default(0),
    cost: money("cost").notNull().default(0),
    note: text("note"),
    loggedBy: text("logged_by"),
    loggedAt: ts("logged_at").notNull().defaultNow(),
  },
  (t) => [index("waste_logs_outlet_logged_idx").on(t.outletId, t.loggedAt)],
);

/** Stock moved from one outlet to another. Cross-outlet moves wait for approval before they complete. */
export const transfers = pgTable(
  "transfers",
  {
    id: id("xfer"),
    orgId: orgId(),
    fromOutletId: text("from_outlet_id")
      .notNull()
      .references(() => outlets.id, { onDelete: "cascade" }),
    toOutletId: text("to_outlet_id")
      .notNull()
      .references(() => outlets.id, { onDelete: "cascade" }),
    itemId: text("item_id")
      .notNull()
      .references(() => items.id),
    qty: qty("qty").notNull(),
    unit: text("unit").notNull(),
    status: text("status").$type<TransferStatus>().notNull().default("pending_approval"),
    note: text("note"),
    requestedBy: text("requested_by"),
    createdAt: createdAt(),
    completedAt: ts("completed_at"),
  },
  (t) => [index("transfers_org_status_idx").on(t.orgId, t.status)],
);

// ---------------------------------------------------------------------------
// D1 Forecasts

/** Expected usage of an ingredient per outlet and day. Written by the forecast step (4.0). */
export const forecasts = pgTable(
  "forecasts",
  {
    id: id("fc"),
    orgId: orgId(),
    outletId: text("outlet_id")
      .notNull()
      .references(() => outlets.id, { onDelete: "cascade" }),
    itemId: text("item_id")
      .notNull()
      .references(() => items.id),
    date: date("date", { mode: "string" }).notNull(),
    qty: qty("qty").notNull(),
    source: text("source").$type<"seed" | "baseline" | "service">().notNull().default("baseline"),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("forecasts_outlet_item_date_uq").on(t.outletId, t.itemId, t.date)],
);

// ---------------------------------------------------------------------------
// D4 Recipes and menu (declared before POS lines, which point at dishes)

export const menuItems = pgTable(
  "menu_items",
  {
    id: id("menu"),
    orgId: orgId(),
    /** Null means the dish is on every outlet's menu. The demo menu is outlet-specific. */
    outletId: text("outlet_id").references(() => outlets.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    category: text("category").notNull(),
    price: money("price").notNull(),
    active: boolean("active").notNull().default(true),
    createdAt: createdAt(),
  },
  (t) => [index("menu_items_org_idx").on(t.orgId)],
);

/** One recipe per menu item for the demo. yield is how many portions the lines produce. */
export const recipes = pgTable(
  "recipes",
  {
    id: id("rec"),
    orgId: orgId(),
    menuItemId: text("menu_item_id")
      .notNull()
      .references(() => menuItems.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    yieldQty: qty("yield_qty").notNull().default(1),
    yieldUnit: text("yield_unit").notNull().default("portion"),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("recipes_menu_item_uq").on(t.menuItemId)],
);

export const recipeLines = pgTable(
  "recipe_lines",
  {
    id: id("recl"),
    orgId: orgId(),
    recipeId: text("recipe_id")
      .notNull()
      .references(() => recipes.id, { onDelete: "cascade" }),
    itemId: text("item_id")
      .notNull()
      .references(() => items.id),
    qty: qty("qty").notNull(),
    unit: text("unit").notNull(),
  },
  (t) => [index("recipe_lines_recipe_idx").on(t.recipeId)],
);

// ---------------------------------------------------------------------------
// D6 Customers and consent

export const customers = pgTable(
  "customers",
  {
    id: id("cus"),
    orgId: orgId(),
    name: text("name").notNull(),
    phone: text("phone"),
    email: text("email"),
    /** The outlet they usually visit. */
    outletId: text("outlet_id").references(() => outlets.id, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  (t) => [index("customers_org_idx").on(t.orgId)],
);

export const tasteProfiles = pgTable(
  "taste_profiles",
  {
    id: id("taste"),
    orgId: orgId(),
    customerId: text("customer_id")
      .notNull()
      .references(() => customers.id, { onDelete: "cascade" }),
    segment: text("segment").notNull(),
    /** Menu item this segment is built from. */
    favoriteMenuItemId: text("favorite_menu_item_id").references(() => menuItems.id, {
      onDelete: "set null",
    }),
    visits: integer("visits").notNull().default(0),
    visitsPerWeek: qty("visits_per_week").notNull().default(0),
    lastVisit: date("last_visit", { mode: "string" }),
    averageSpend: money("average_spend").notNull().default(0),
    lifetimeSpend: money("lifetime_spend").notNull().default(0),
  },
  (t) => [uniqueIndex("taste_profiles_customer_uq").on(t.customerId)],
);

export const consents = pgTable(
  "consents",
  {
    id: id("con"),
    orgId: orgId(),
    customerId: text("customer_id")
      .notNull()
      .references(() => customers.id, { onDelete: "cascade" }),
    channel: text("channel").$type<"whatsapp" | "sms" | "email">().notNull(),
    optedIn: boolean("opted_in").notNull().default(false),
    updatedAt: updatedAt(),
  },
  (t) => [uniqueIndex("consents_customer_channel_uq").on(t.customerId, t.channel)],
);

/** A guest check. The demo seed writes one check per outlet per service period. */
export const posOrders = pgTable(
  "pos_orders",
  {
    id: id("chk"),
    orgId: orgId(),
    outletId: text("outlet_id")
      .notNull()
      .references(() => outlets.id, { onDelete: "cascade" }),
    businessDate: date("business_date", { mode: "string" }).notNull(),
    orderedAt: ts("ordered_at").notNull(),
    channel: text("channel").$type<PosChannel>().notNull().default("dine_in"),
    covers: integer("covers").notNull().default(1),
    subtotal: money("subtotal").notNull().default(0),
    source: text("source").$type<PosSource>().notNull().default("pos"),
    externalId: text("external_id"),
    customerId: text("customer_id").references(() => customers.id, { onDelete: "set null" }),
  },
  (t) => [index("pos_orders_outlet_date_idx").on(t.outletId, t.businessDate)],
);

export const posOrderItems = pgTable(
  "pos_order_items",
  {
    id: id("cli"),
    orgId: orgId(),
    posOrderId: text("pos_order_id")
      .notNull()
      .references(() => posOrders.id, { onDelete: "cascade" }),
    menuItemId: text("menu_item_id")
      .notNull()
      .references(() => menuItems.id),
    qty: qty("qty").notNull(),
    unitPrice: money("unit_price").notNull(),
    amount: money("amount").notNull(),
  },
  (t) => [index("pos_order_items_order_idx").on(t.posOrderId)],
);

// ---------------------------------------------------------------------------
// D3 Suppliers and orders

export const suppliers = pgTable(
  "suppliers",
  {
    id: id("sup"),
    orgId: orgId(),
    name: text("name").notNull(),
    category: text("category").notNull(),
    contactName: text("contact_name"),
    phone: text("phone"),
    whatsapp: text("whatsapp"),
    email: text("email"),
    preferredChannel: text("preferred_channel")
      .$type<SupplierChannel>()
      .notNull()
      .default("whatsapp"),
    leadTimeDays: integer("lead_time_days").notNull().default(1),
    minOrderValue: money("min_order_value").notNull().default(0),
    createdAt: createdAt(),
  },
  (t) => [index("suppliers_org_idx").on(t.orgId)],
);

/** What a supplier sells us: agreed unit price, pack size, and whether it is the primary or a backup. */
export const supplierItems = pgTable(
  "supplier_items",
  {
    id: id("si"),
    orgId: orgId(),
    supplierId: text("supplier_id")
      .notNull()
      .references(() => suppliers.id),
    itemId: text("item_id")
      .notNull()
      .references(() => items.id),
    sku: text("sku"),
    /** Units per case. Order quantities round up to whole cases. */
    packSize: qty("pack_size").notNull().default(1),
    /** Agreed price per unit. */
    unitPrice: money("unit_price").notNull(),
    /** 1 = primary supplier for this item, 2+ = backups in order of preference. */
    rank: integer("rank").notNull().default(1),
    updatedAt: updatedAt(),
  },
  (t) => [uniqueIndex("supplier_items_supplier_item_uq").on(t.supplierId, t.itemId)],
);

/** Agreed unit price on a given day. The row on supplier_items is the price in force now. */
export const supplierPriceHistory = pgTable(
  "supplier_price_history",
  {
    id: id("sph"),
    orgId: orgId(),
    supplierItemId: text("supplier_item_id")
      .notNull()
      .references(() => supplierItems.id, { onDelete: "cascade" }),
    unitPrice: money("unit_price").notNull(),
    effectiveOn: date("effective_on", { mode: "string" }).notNull(),
    note: text("note"),
  },
  (t) => [uniqueIndex("supplier_price_history_item_day_uq").on(t.supplierItemId, t.effectiveOn)],
);

export const purchaseOrders = pgTable(
  "purchase_orders",
  {
    id: id("po"),
    orgId: orgId(),
    outletId: text("outlet_id")
      .notNull()
      .references(() => outlets.id, { onDelete: "cascade" }),
    supplierId: text("supplier_id")
      .notNull()
      .references(() => suppliers.id),
    status: text("status").$type<OrderStatus>().notNull().default("drafted"),
    total: money("total").notNull().default(0),
    deliveryDate: date("delivery_date", { mode: "string" }).notNull(),
    /** Free text from the supplier, e.g. "10:45". */
    eta: text("eta"),
    channel: text("channel").$type<SupplierChannel>(),
    /** One-paragraph summary from the agent, shown in the order page callout. */
    reasoning: text("reasoning"),
    flags: jsonb("flags").$type<OrderFlag[]>().notNull().default([]),
    draftedBy: text("drafted_by").notNull().default("agent"),
    approvedAt: ts("approved_at"),
    sentAt: ts("sent_at"),
    confirmedAt: ts("confirmed_at"),
    deliveredAt: ts("delivered_at"),
    checkedAt: ts("checked_at"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index("purchase_orders_org_status_idx").on(t.orgId, t.status),
    index("purchase_orders_supplier_idx").on(t.supplierId, t.status),
  ],
);

export const poLines = pgTable(
  "po_lines",
  {
    id: id("pol"),
    orgId: orgId(),
    poId: text("po_id")
      .notNull()
      .references(() => purchaseOrders.id, { onDelete: "cascade" }),
    itemId: text("item_id")
      .notNull()
      .references(() => items.id),
    description: text("description").notNull(),
    unit: text("unit").notNull(),
    qtySuggested: qty("qty_suggested").notNull(),
    qtyOrdered: qty("qty_ordered").notNull(),
    qtyConfirmed: qty("qty_confirmed"),
    qtyDelivered: qty("qty_delivered"),
    /** Agreed price per unit at the time of ordering. */
    unitPrice: money("unit_price").notNull(),
    /** Price the supplier quoted back when confirming, if different. */
    confirmedUnitPrice: money("confirmed_unit_price"),
    explanation: jsonb("explanation").$type<LineExplanation>(),
  },
  (t) => [index("po_lines_po_idx").on(t.poId)],
);

export const deliveries = pgTable(
  "deliveries",
  {
    id: id("dlv"),
    orgId: orgId(),
    poId: text("po_id")
      .notNull()
      .references(() => purchaseOrders.id, { onDelete: "cascade" }),
    checkedBy: text("checked_by"),
    checkedAt: ts("checked_at").notNull().defaultNow(),
    checklist: jsonb("checklist").$type<DeliveryChecklist>().notNull(),
    notes: text("notes"),
  },
  (t) => [index("deliveries_po_idx").on(t.poId)],
);

export const supplierMessages = pgTable(
  "supplier_messages",
  {
    id: id("msg"),
    orgId: orgId(),
    supplierId: text("supplier_id")
      .notNull()
      .references(() => suppliers.id),
    poId: text("po_id").references(() => purchaseOrders.id, { onDelete: "set null" }),
    direction: text("direction").$type<"out" | "in">().notNull(),
    channel: text("channel").$type<SupplierChannel>().notNull(),
    body: text("body").notNull(),
    /** Structured reading of an inbound message (status, quantities, prices, ETA). */
    parsed: jsonb("parsed"),
    externalId: text("external_id"),
    /** Which adapter carried it: "twilio", "gmail", "mock", ... */
    provider: text("provider"),
    /** Email: subject line and the provider's conversation id. */
    subject: text("subject"),
    threadId: text("thread_id"),
    /** Email: Message-ID header, used for In-Reply-To when the agent answers in the same thread. */
    internetMessageId: text("internet_message_id"),
    attachments: jsonb("attachments").$type<MessageAttachmentMeta[]>().notNull().default([]),
    createdAt: createdAt(),
  },
  (t) => [
    index("supplier_messages_supplier_idx").on(t.supplierId, t.createdAt),
    index("supplier_messages_thread_idx").on(t.orgId, t.threadId),
    index("supplier_messages_external_idx").on(t.orgId, t.provider, t.externalId),
  ],
);

/**
 * A mailbox the owner connected (Gmail today) so the Ordering agent can email suppliers from the
 * restaurant's own address and read their replies and invoices. Tokens are encrypted at rest.
 */
export const mailboxConnections = pgTable(
  "mailbox_connections",
  {
    id: id("mbx"),
    orgId: orgId(),
    provider: text("provider").$type<MailboxProvider>().notNull(),
    emailAddress: text("email_address").notNull(),
    status: text("status").$type<MailboxStatus>().notNull().default("active"),
    refreshToken: text("refresh_token").notNull(),
    accessToken: text("access_token"),
    accessTokenExpiresAt: ts("access_token_expires_at"),
    scopes: text("scopes").notNull().default(""),
    /** Gmail history id up to which mail has been read. */
    syncCursor: text("sync_cursor"),
    /** When the provider stops pushing new-mail notifications unless renewed. */
    watchExpiresAt: ts("watch_expires_at"),
    lastSyncedAt: ts("last_synced_at"),
    lastError: text("last_error"),
    connectedBy: text("connected_by"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("mailbox_connections_org_provider_uq").on(t.orgId, t.provider),
    index("mailbox_connections_address_idx").on(t.emailAddress),
  ],
);

// ---------------------------------------------------------------------------
// D7 Finance ledger

export const invoices = pgTable(
  "invoices",
  {
    id: id("inv"),
    orgId: orgId(),
    supplierId: text("supplier_id")
      .notNull()
      .references(() => suppliers.id),
    poId: text("po_id").references(() => purchaseOrders.id, { onDelete: "set null" }),
    number: text("number"),
    invoiceDate: date("invoice_date", { mode: "string" }),
    total: money("total").notNull(),
    source: text("source").$type<InvoiceSource>().notNull(),
    fileUrl: text("file_url"),
    status: text("status").$type<InvoiceStatus>().notNull().default("uploaded"),
    /** Raw extraction output and which extractor produced it, kept for disputes. */
    extraction: jsonb("extraction"),
    externalBillId: text("external_bill_id"),
    postedAt: ts("posted_at"),
    createdAt: createdAt(),
  },
  (t) => [index("invoices_org_status_idx").on(t.orgId, t.status)],
);

export const invoiceLines = pgTable(
  "invoice_lines",
  {
    id: id("invl"),
    orgId: orgId(),
    invoiceId: text("invoice_id")
      .notNull()
      .references(() => invoices.id, { onDelete: "cascade" }),
    /** The order line this bill line was matched to, if any. */
    poLineId: text("po_line_id").references(() => poLines.id, { onDelete: "set null" }),
    description: text("description").notNull(),
    qty: qty("qty").notNull(),
    unitPrice: money("unit_price").notNull(),
    amount: money("amount").notNull(),
  },
  (t) => [index("invoice_lines_invoice_idx").on(t.invoiceId)],
);

/** Result of a 3-way match of order, delivery check and invoice. */
export const matches = pgTable(
  "matches",
  {
    id: id("mch"),
    orgId: orgId(),
    invoiceId: text("invoice_id")
      .notNull()
      .references(() => invoices.id, { onDelete: "cascade" }),
    poId: text("po_id")
      .notNull()
      .references(() => purchaseOrders.id, { onDelete: "cascade" }),
    result: text("result").$type<"matched" | "mismatch">().notNull(),
    discrepancies: jsonb("discrepancies").$type<MatchDiscrepancy[]>().notNull().default([]),
    creditAmount: money("credit_amount").notNull().default(0),
    createdAt: createdAt(),
  },
  (t) => [index("matches_invoice_idx").on(t.invoiceId)],
);

// ---------------------------------------------------------------------------
// D8 Approvals and audit

/**
 * Owner-set limits per agent. outlet_id null means the row applies to every outlet;
 * an outlet-specific row overrides it.
 */
export const agentLimits = pgTable(
  "agent_limits",
  {
    id: id("lim"),
    orgId: orgId(),
    agent: text("agent").$type<Agent>().notNull(),
    outletId: text("outlet_id").references(() => outlets.id, { onDelete: "cascade" }),
    enabled: boolean("enabled").notNull().default(true),
    spendCapPerOrder: money("spend_cap_per_order"),
    weeklySpendCap: money("weekly_spend_cap"),
    /** A unit price rise above this percentage needs the owner. */
    priceRiseThresholdPct: numeric("price_rise_threshold_pct", {
      precision: 5,
      scale: 2,
      mode: "number",
    }),
    approvedSupplierIds: jsonb("approved_supplier_ids").$type<string[]>().notNull().default([]),
    messageCapPerWeek: integer("message_cap_per_week"),
    updatedAt: updatedAt(),
  },
  (t) => [index("agent_limits_org_agent_idx").on(t.orgId, t.agent)],
);

/** Everything an agent did or proposed. Feeds "Done for you" and the agent activity log. */
export const agentActions = pgTable(
  "agent_actions",
  {
    id: id("act"),
    orgId: orgId(),
    outletId: text("outlet_id").references(() => outlets.id, { onDelete: "cascade" }),
    agent: text("agent").$type<Agent>().notNull(),
    kind: text("kind").notNull(),
    status: text("status").$type<AgentActionStatus>().notNull(),
    summary: text("summary").notNull(),
    input: jsonb("input"),
    reasoning: text("reasoning"),
    toolCalls: jsonb("tool_calls"),
    outcome: jsonb("outcome"),
    subjectType: text("subject_type"),
    subjectId: text("subject_id"),
    createdAt: createdAt(),
  },
  (t) => [index("agent_actions_org_created_idx").on(t.orgId, t.createdAt)],
);

export const approvals = pgTable(
  "approvals",
  {
    id: id("apr"),
    orgId: orgId(),
    outletId: text("outlet_id").references(() => outlets.id, { onDelete: "cascade" }),
    agent: text("agent").$type<Agent>().notNull(),
    kind: text("kind").$type<ApprovalKind>().notNull(),
    status: text("status").$type<ApprovalStatus>().notNull().default("pending"),
    title: text("title").notNull(),
    /** One line on why this needs the owner, shown under the title. */
    reason: text("reason").notNull(),
    /** Guardrail reasons that stopped the agent acting on its own. */
    reasons: jsonb("reasons").$type<GuardrailReasonJson[]>().notNull().default([]),
    value: money("value"),
    subjectType: text("subject_type").notNull(),
    subjectId: text("subject_id").notNull(),
    payload: jsonb("payload").$type<Record<string, unknown>>().notNull().default({}),
    edits: jsonb("edits"),
    requestedAt: ts("requested_at").notNull().defaultNow(),
    decidedAt: ts("decided_at"),
    decidedBy: text("decided_by"),
    /** Until this time the decision can be undone, and nothing is sent to suppliers. */
    undoUntil: ts("undo_until"),
  },
  (t) => [
    index("approvals_org_status_idx").on(t.orgId, t.status),
    index("approvals_subject_idx").on(t.subjectType, t.subjectId),
  ],
);

/** A finding from the Insights agent. Numbers are computed in code; the prose may be rewritten by Claude. */
export const insights = pgTable(
  "insights",
  {
    id: id("ins"),
    orgId: orgId(),
    outletId: text("outlet_id").references(() => outlets.id, { onDelete: "cascade" }),
    itemId: text("item_id").references(() => items.id, { onDelete: "set null" }),
    kind: text("kind").$type<InsightKind>().notNull(),
    /** Chip on the Insights page: Sales, Food cost, Suppliers, Waste. */
    typeLabel: text("type_label").notNull(),
    headline: text("headline").notNull(),
    detail: text("detail").notNull(),
    evidence: jsonb("evidence").$type<Record<string, unknown>>().notNull().default({}),
    /** Dollars at risk, or the weekly cost of the finding. Always from the detector, never the model. */
    impact: money("impact").notNull().default(0),
    action: text("action").$type<InsightAction>().notNull(),
    actionLabel: text("action_label").notNull(),
    chart: jsonb("chart").$type<number[]>().notNull().default([]),
    status: text("status").$type<InsightStatus>().notNull().default("open"),
    rank: integer("rank").notNull().default(0),
    createdAt: createdAt(),
  },
  (t) => [index("insights_org_status_idx").on(t.orgId, t.status, t.rank)],
);

export const campaigns = pgTable(
  "campaigns",
  {
    id: id("cmp"),
    orgId: orgId(),
    outletId: text("outlet_id").references(() => outlets.id, { onDelete: "cascade" }),
    insightId: text("insight_id").references(() => insights.id, { onDelete: "set null" }),
    name: text("name").notNull(),
    segment: text("segment").notNull(),
    audience: text("audience").notNull(),
    offer: text("offer").notNull(),
    message: text("message").notNull(),
    channel: text("channel").$type<"whatsapp" | "sms" | "email">().notNull(),
    sendAt: ts("send_at"),
    expectedUplift: money("expected_uplift").notNull().default(0),
    reasoning: text("reasoning").notNull(),
    status: text("status").$type<CampaignStatus>().notNull().default("drafted"),
    audienceCount: integer("audience_count").notNull().default(0),
    createdAt: createdAt(),
  },
  (t) => [index("campaigns_org_status_idx").on(t.orgId, t.status)],
);

export const campaignSends = pgTable(
  "campaign_sends",
  {
    id: id("send"),
    orgId: orgId(),
    campaignId: text("campaign_id")
      .notNull()
      .references(() => campaigns.id, { onDelete: "cascade" }),
    customerId: text("customer_id")
      .notNull()
      .references(() => customers.id, { onDelete: "cascade" }),
    channel: text("channel").notNull(),
    status: text("status").$type<"sent" | "blocked">().notNull(),
    reason: text("reason"),
    sentAt: ts("sent_at"),
  },
  (t) => [index("campaign_sends_campaign_idx").on(t.campaignId)],
);

/** Append-only. A trigger in the migration rejects UPDATE and DELETE. */
export const auditLog = pgTable(
  "audit_log",
  {
    id: id("aud"),
    orgId: orgId(),
    actorType: text("actor_type").$type<"agent" | "user" | "supplier" | "system">().notNull(),
    actorId: text("actor_id"),
    action: text("action").notNull(),
    subjectType: text("subject_type").notNull(),
    subjectId: text("subject_id").notNull(),
    data: jsonb("data").$type<Record<string, unknown>>().notNull().default({}),
    createdAt: ts("created_at")
      .notNull()
      .default(sql`clock_timestamp()`),
  },
  (t) => [
    index("audit_log_subject_idx").on(t.subjectType, t.subjectId, t.createdAt),
    index("audit_log_org_created_idx").on(t.orgId, t.createdAt),
  ],
);
