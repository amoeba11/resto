export const ROLES = ["owner", "manager", "staff"] as const;
export type Role = (typeof ROLES)[number];

export const ROLE_LABELS: Record<Role, string> = {
  owner: "Owner",
  manager: "Outlet manager",
  staff: "Staff",
};

export const ORDER_STATUSES = [
  "drafted",
  "approved",
  "sent",
  "confirmed",
  "out_for_delivery",
  "delivered",
  "checked",
] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

export const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
  drafted: "Drafted",
  approved: "Approved",
  sent: "Sent",
  confirmed: "Confirmed",
  out_for_delivery: "Out for delivery",
  delivered: "Delivered",
  checked: "Checked",
};

export const IN_TRANSIT_STATUSES: OrderStatus[] = ["sent", "confirmed", "out_for_delivery"];

export const AGENTS = ["ordering", "insights", "promotions", "labor"] as const;
export type Agent = (typeof AGENTS)[number];

export const AGENT_LABELS: Record<Agent, string> = {
  ordering: "Ordering agent",
  insights: "Insights & Planning agent",
  promotions: "Promotions agent",
  labor: "Labor agent",
};

export const APPROVAL_KINDS = [
  "purchase_order",
  "credit_request",
  "new_supplier",
  "price_change",
  "menu_price",
  "campaign",
  "transfer",
] as const;
export type ApprovalKind = (typeof APPROVAL_KINDS)[number];

export const APPROVAL_STATUSES = ["pending", "approved", "edited", "skipped"] as const;
export type ApprovalStatus = (typeof APPROVAL_STATUSES)[number];

export const APPROVAL_DECISIONS = ["approve", "edit", "skip"] as const;
export type ApprovalDecision = (typeof APPROVAL_DECISIONS)[number];

export const UNDO_WINDOW_MS = 5 * 60 * 1000;

export const STORAGE_AREAS = ["walk_in", "freezer", "dry", "bar"] as const;
export type StorageArea = (typeof STORAGE_AREAS)[number];

export const STORAGE_AREA_LABELS: Record<StorageArea, string> = {
  walk_in: "Walk-in",
  freezer: "Freezer",
  dry: "Dry store",
  bar: "Bar",
};

export const COUNT_METHODS = ["manual", "camera", "voice"] as const;
export type CountMethod = (typeof COUNT_METHODS)[number];

export const WASTE_REASONS = ["spoiled", "overprepped", "dropped", "returned", "expired", "other"] as const;
export type WasteReason = (typeof WASTE_REASONS)[number];

/** A transfer between outlets waits for the owner, then completes or is cancelled. */
export const TRANSFER_STATUSES = ["pending_approval", "completed", "cancelled"] as const;
export type TransferStatus = (typeof TRANSFER_STATUSES)[number];

export const POS_CHANNELS = ["dine_in", "takeout", "delivery"] as const;
export type PosChannel = (typeof POS_CHANNELS)[number];

/** Where a POS row came from. Imports land as "import"; the demo seed uses "seed". */
export const POS_SOURCES = ["seed", "import", "pos"] as const;
export type PosSource = (typeof POS_SOURCES)[number];

export const SUPPLIER_CHANNELS = ["whatsapp", "sms", "email", "voice"] as const;
export type SupplierChannel = (typeof SUPPLIER_CHANNELS)[number];

export const INVOICE_STATUSES = [
  "uploaded",
  "extracted",
  "matched",
  "mismatch",
  "posted",
  "credit_requested",
] as const;
export type InvoiceStatus = (typeof INVOICE_STATUSES)[number];

export const INVOICE_SOURCES = ["photo", "email", "pdf"] as const;
export type InvoiceSource = (typeof INVOICE_SOURCES)[number];

export const INSIGHT_KINDS = [
  "low_stock",
  "expiring",
  "waste",
  "count_variance",
  "price_change",
  "food_cost",
] as const;
export type InsightKind = (typeof INSIGHT_KINDS)[number];

export const INSIGHT_ACTIONS = ["add_to_order", "lower_par", "transfer", "suggest_special"] as const;
export type InsightAction = (typeof INSIGHT_ACTIONS)[number];

export const INSIGHT_STATUSES = ["open", "dismissed", "acted"] as const;
export type InsightStatus = (typeof INSIGHT_STATUSES)[number];

export const CAMPAIGN_STATUSES = ["drafted", "pending_approval", "approved", "sent", "skipped"] as const;
export type CampaignStatus = (typeof CAMPAIGN_STATUSES)[number];

export const AGENT_ACTION_STATUSES = ["done", "pending_approval", "failed"] as const;
export type AgentActionStatus = (typeof AGENT_ACTION_STATUSES)[number];

export const INTEGRATION_CATEGORIES = ["pos", "delivery", "messaging", "accounting", "payroll"] as const;
export type IntegrationCategory = (typeof INTEGRATION_CATEGORIES)[number];

export const INTEGRATION_STATUSES = ["connected", "mock", "disconnected", "error"] as const;
export type IntegrationStatus = (typeof INTEGRATION_STATUSES)[number];
