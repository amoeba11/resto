"use client";

/**
 * Typed client for the Resto API. Response types come from the domain read models, with dates
 * as they arrive over JSON (strings). Queries poll so agent work shows up without a refresh.
 */
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { mailboxStatus } from "@resto/agents";
import type {
  getInvoice,
  getOrder,
  listAgentActions,
  listApprovals,
  listInvoices,
  listOrders,
  MatchResult,
} from "@resto/domain";

type Json<T> = T extends Date
  ? string
  : T extends (infer U)[]
    ? Json<U>[]
    : T extends object
      ? { [K in keyof T]: Json<T[K]> }
      : T;

export type OrderSummary = Json<Awaited<ReturnType<typeof listOrders>>[number]>;
export type OrderDetail = Json<Awaited<ReturnType<typeof getOrder>>>;
export type OrderLine = OrderDetail["lines"][number];
export type Approval = Json<Awaited<ReturnType<typeof listApprovals>>[number]>;
export type InvoiceSummary = Json<Awaited<ReturnType<typeof listInvoices>>[number]>;
export type InvoiceDetail = Json<Awaited<ReturnType<typeof getInvoice>>>;
export type AgentAction = Json<Awaited<ReturnType<typeof listAgentActions>>[number]>;
export type Integrations = {
  messaging: "connected" | "mock";
  email: "gmail" | "mock";
  accounting: "connected" | "mock";
  claude: "connected" | "mock";
  sheets: "google" | "mock";
};
export type Mailbox = Awaited<ReturnType<typeof mailboxStatus>>;

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly body: unknown,
  ) {
    super(message);
  }
}

/** The person acting, from the role switcher: "daniel" (owner), "leila" (owner) or "ana" (manager). */
let member = "daniel";
export function setApiMember(next: string) {
  member = next;
}

export async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const isForm = init.body instanceof FormData;
  const res = await fetch(path, {
    ...init,
    headers: {
      ...(isForm ? {} : { "Content-Type": "application/json" }),
      "x-resto-member": member,
      ...init.headers,
    },
  });
  const body = (await res.json().catch(() => null)) as (T & { message?: string }) | null;
  if (!res.ok && res.status !== 409) {
    throw new ApiError(res.status, body?.message ?? `Request failed (${res.status})`, body);
  }
  if (res.status === 409 && body?.message) throw new ApiError(409, body.message, body);
  return body as T;
}

const POLL_MS = 4000;
const qs = (params: Record<string, string | number | undefined>) => {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(params))
    if (v !== undefined && v !== "" && v !== "all") q.set(k, String(v));
  const s = q.toString();
  return s ? `?${s}` : "";
};

// ---------------------------------------------------------------------------
// Queries

export const useOrders = (outlet?: string) =>
  useQuery({
    queryKey: ["orders", outlet ?? "all"],
    queryFn: () =>
      api<{ orders: OrderSummary[] }>(`/api/orders${qs({ outlet })}`).then((r) => r.orders),
    refetchInterval: POLL_MS,
  });

export const useOrder = (id: string) =>
  useQuery({
    queryKey: ["order", id],
    queryFn: () =>
      api<{ order: OrderDetail }>(`/api/orders/${encodeURIComponent(id)}`).then((r) => r.order),
    refetchInterval: POLL_MS,
  });

export type ApprovalQuery = {
  status?: string;
  kind?: string;
  outlet?: string;
  minValue?: number;
  since?: string;
};
export const useApprovals = (query: ApprovalQuery = {}) =>
  useQuery({
    queryKey: ["approvals", query],
    queryFn: () =>
      api<{ approvals: Approval[] }>(
        `/api/approvals${qs({ status: query.status ?? "pending", kind: query.kind, outlet: query.outlet, minValue: query.minValue, since: query.since })}`,
      ).then((r) => r.approvals),
    refetchInterval: POLL_MS,
  });

export const useInvoices = () =>
  useQuery({
    queryKey: ["invoices"],
    queryFn: () => api<{ invoices: InvoiceSummary[] }>("/api/invoices").then((r) => r.invoices),
    refetchInterval: POLL_MS,
  });

export const useInvoice = (id: string) =>
  useQuery({
    queryKey: ["invoice", id],
    queryFn: () =>
      api<{ invoice: InvoiceDetail }>(`/api/invoices/${encodeURIComponent(id)}`).then(
        (r) => r.invoice,
      ),
    refetchInterval: POLL_MS,
  });

export const useActivity = (limit = 20) =>
  useQuery({
    queryKey: ["activity", limit],
    queryFn: () =>
      api<{ actions: AgentAction[] }>(`/api/agents/activity${qs({ limit })}`).then(
        (r) => r.actions,
      ),
    refetchInterval: POLL_MS,
  });

export const useIntegrations = () =>
  useQuery({
    queryKey: ["integrations"],
    queryFn: () =>
      api<{ integrations: Integrations }>("/api/integrations/status").then((r) => r.integrations),
    staleTime: 60_000,
  });

export const useMailbox = () =>
  useQuery({
    queryKey: ["mailbox"],
    queryFn: () => api<Mailbox>("/api/integrations/gmail"),
    refetchInterval: 30_000,
  });

// ---------------------------------------------------------------------------
// Mutations. Each refreshes everything the agent might have touched.

function useRefreshAll() {
  const client = useQueryClient();
  return () => {
    for (const key of [
      "orders",
      "order",
      "approvals",
      "invoices",
      "invoice",
      "activity",
      "mailbox",
    ]) {
      void client.invalidateQueries({ queryKey: [key] });
    }
  };
}

function useAction<TInput, TResult>(fn: (input: TInput) => Promise<TResult>) {
  const refresh = useRefreshAll();
  return useMutation({ mutationFn: fn, onSettled: refresh });
}

export type Decision =
  | { decision: "approve" | "skip" }
  | {
      decision: "edit";
      edits: { lines: { poLineId: string; qty: number }[] } | { message: string };
    };

export const useDecide = () =>
  useAction(({ id, ...input }: Decision & { id: string }) =>
    api<{ approval: Approval; agent: string }>(`/api/approvals/${id}/decision`, {
      method: "POST",
      body: JSON.stringify(input),
    }),
  );

export const useUndo = () =>
  useAction((id: string) =>
    api<{ approval: Approval }>(`/api/approvals/${id}/undo`, { method: "POST" }),
  );

export const useRunOrdering = () =>
  useAction((outletId: string) =>
    api<{ drafts: { poId: string; supplierName: string; total: number }[]; agent: string[] }>(
      "/api/orders/draft",
      {
        method: "POST",
        body: JSON.stringify({ outletId }),
      },
    ),
  );

export type SendResult = { sent: boolean; reason?: string; retryAt?: string };
export const useSendOrder = () =>
  useAction((id: string) => api<SendResult>(`/api/orders/${id}/send`, { method: "POST" }));

export const useCheckIn = () =>
  useAction(
    ({
      id,
      ...input
    }: {
      id: string;
      lines: { poLineId: string; qtyReceived: number }[];
      checklist: { countedAgainstOrder: boolean; temperaturesOk: boolean };
    }) =>
      api<{ shortLines: { description: string; expected: number; received: number }[] }>(
        `/api/orders/${id}/check-in`,
        {
          method: "POST",
          body: JSON.stringify(input),
        },
      ),
  );

export type MailCheck = {
  agent: string;
  result: { checked: number; fromSuppliers: number; invoices: string[]; errors: string[] } | null;
};
export const useCheckMail = () =>
  useAction(() => api<MailCheck>("/api/integrations/gmail/sync", { method: "POST" }));

export const useDisconnectGmail = () =>
  useAction(() => api<Mailbox>("/api/integrations/gmail", { method: "DELETE" }));

export const useSupplierReply = () =>
  useAction((input: { supplierId: string; body: string }) =>
    api<{ agent: string }>("/api/dev/supplier-reply", {
      method: "POST",
      body: JSON.stringify(input),
    }),
  );

export type UploadResult = {
  invoice: { id: string };
  extractor: string;
  agent: string;
  result: (MatchResult & { outcome?: string }) | { outcome: string } | null;
};
export const useUploadInvoice = () =>
  useAction((input: { file?: File; text?: string; poId?: string }) => {
    if (input.file) {
      const form = new FormData();
      form.set("file", input.file);
      if (input.poId) form.set("poId", input.poId);
      return api<UploadResult>("/api/invoices", { method: "POST", body: form });
    }
    return api<UploadResult>("/api/invoices", {
      method: "POST",
      body: JSON.stringify({ text: input.text, poId: input.poId }),
    });
  });

export const useSendCredit = () =>
  useAction((invoiceId: string) =>
    api<SendResult>(`/api/invoices/${invoiceId}/credit-request`, { method: "POST" }),
  );

export type ImportColumn = { field: string; label: string; required: boolean };
export type ImportInspect = {
  headers: string[];
  rowCount: number;
  columns: ImportColumn[];
  suggestedMapping: Record<string, string | null>;
};
export type ImportRun = {
  mapping: Record<string, string | null>;
  preview: Record<string, string>[];
  errors: { row: number; message: string }[];
  valid: number;
  invalid: number;
  written?: number;
};

const importForm = (kind: string, file: File, mapping?: Record<string, string | null>) => {
  const form = new FormData();
  form.set("kind", kind);
  form.set("file", file);
  if (mapping) form.set("mapping", JSON.stringify(mapping));
  return form;
};

export const useInspectImport = () =>
  useAction((input: { kind: string; file: File }) =>
    api<ImportInspect>("/api/imports/inspect", { method: "POST", body: importForm(input.kind, input.file) }),
  );

export const usePreviewImport = () =>
  useAction((input: { kind: string; file: File; mapping: Record<string, string | null> }) =>
    api<{ preview: ImportRun }>("/api/imports/preview", {
      method: "POST",
      body: importForm(input.kind, input.file, input.mapping),
    }),
  );

export const useCommitImport = () =>
  useAction((input: { kind: string; file: File; mapping: Record<string, string | null> }) =>
    api<{ result: ImportRun }>("/api/imports/commit", {
      method: "POST",
      body: importForm(input.kind, input.file, input.mapping),
    }),
  );

export const useSyncSheet = () =>
  useAction((kind: string) =>
    api<{ mode: "mock" | "google"; rows: number }>("/api/integrations/sheets", {
      method: "POST",
      body: JSON.stringify({ kind }),
    }),
  );

export type LiveInsight = {
  id: string;
  outletId: string | null;
  itemId: string | null;
  kind: string;
  typeLabel: string;
  headline: string;
  detail: string;
  impact: number;
  action: string;
  actionLabel: string;
  chart: number[];
  status: string;
  evidence: Record<string, unknown>;
};
const TONE: Record<string, string> = {
  "Food cost": "orange",
  Waste: "brown",
  Sales: "green",
  Suppliers: "blue",
};

export const useInsights = (outlet?: string) =>
  useQuery({
    queryKey: ["insights", outlet ?? "all"],
    queryFn: () => api<{ insights: LiveInsight[] }>(`/api/insights${outlet && outlet !== "all" ? `?outlet=${outlet}` : ""}`).then((r) => r.insights),
  });

export const useRunInsights = () => useAction(() => api<{ count?: number; mode: string }>("/api/insights/run", { method: "POST" }));

export const useInsightAction = () =>
  useAction((input: { id: string; action: "dismiss" | "act" | "up" | "down" }) =>
    api<{ summary?: string }>(`/api/insights/${input.id}`, {
      method: "POST",
      body: JSON.stringify({ action: input.action }),
    }),
  );

export type LiveInventoryItem = {
  id: string;
  itemId: string;
  outletId: string;
  name: string;
  category: string;
  unit: string;
  onHand: number;
  par: number;
  unitCost: number;
  lastCountedAt: string | null;
  history: number[];
  variance: number | null;
  supplierId: string | null;
  backupSupplier: string | null;
};

export const useInventory = () =>
  useQuery({
    queryKey: ["inventory"],
    queryFn: () => api<{ items: LiveInventoryItem[] }>("/api/inventory").then((r) => r.items),
  });

export type LiveWaste = {
  id: string;
  itemId: string;
  item: string;
  qty: number;
  unit: string;
  reason: string;
  outletId: string;
  cost: number;
  loggedAt: string;
};

export type WasteBreakdown = {
  byOutlet: { name: string; cost: number }[];
  byReason: { reason: string; cost: number }[];
  byWeek: { week: string; cost: number }[];
};

export const useWasteReport = () =>
  useQuery({
    queryKey: ["waste"],
    queryFn: () => api<{ logs: LiveWaste[]; breakdown: WasteBreakdown }>("/api/waste"),
  });

export const useWaste = () => {
  const report = useWasteReport();
  return { ...report, data: report.data?.logs };
};

export const useSaveCounts = () =>
  useAction((input: { outletId: string; counts: { itemId: string; qty: number }[] }) =>
    api("/api/counts", { method: "POST", body: JSON.stringify(input) }),
  );

export const useAddToOrder = () =>
  useAction((input: { outletId: string; lines: { itemId: string; qty: number }[] }) =>
    api<{ summaries: string[] }>("/api/orders/add-items", { method: "POST", body: JSON.stringify(input) }),
  );

export const useLogWaste = () =>
  useAction((input: { outletId: string; itemId: string; qty: number; reason: string; note?: string }) =>
    api("/api/waste", { method: "POST", body: JSON.stringify(input) }),
  );

export { TONE };

export type LiveCustomer = {
  id: string;
  name: string;
  outletId: string | null;
  segment: string;
  visits: number;
  visitsPerWeek: number;
  lastVisit: string | null;
  averageSpend: number;
  lifetimeSpend: number;
  channels: { channel: string; optedIn: boolean }[];
};

export const useCustomers = () =>
  useQuery({
    queryKey: ["customers"],
    queryFn: () => api<{ customers: LiveCustomer[] }>("/api/customers").then((r) => r.customers),
  });

export const useCustomerOrders = (id: string) =>
  useQuery({
    queryKey: ["customer-orders", id],
    queryFn: () =>
      api<{ orders: { id: string; date: string; total: number; dishes: string[] }[] }>(`/api/customers/${id}`).then(
        (r) => r.orders,
      ),
  });

export type LiveCampaign = {
  id: string;
  name: string;
  outletId: string | null;
  audience: string;
  audienceCount: number;
  channel: string;
  status: string;
  expectedUplift: number;
  segment: string;
  offer: string;
  message: string;
  reasoning: string;
};

export const useCampaigns = () =>
  useQuery({
    queryKey: ["campaigns"],
    queryFn: () => api<{ campaigns: LiveCampaign[] }>("/api/campaigns").then((r) => r.campaigns),
  });

export const useRunPromotions = () =>
  useAction(() => api<{ drafted?: number; mode: string }>("/api/campaigns/run", { method: "POST" }));

export const useSendCampaign = () =>
  useAction((id: string) => api<{ sent: number; blocked: number }>(`/api/campaigns/${id}/send`, { method: "POST" }));

export const useSuppliers = () =>
  useQuery({
    queryKey: ["suppliers"],
    queryFn: () =>
      api<{
        suppliers: {
          id: string;
          name: string;
          category: string;
          outlets: string[];
          reliability: number | null;
          trend: number[];
          lead: string;
          lastOrder: string | null;
          contact: string;
        }[];
      }>("/api/suppliers").then((r) => r.suppliers),
  });

export const useSupplier = (id: string) =>
  useQuery({
    queryKey: ["supplier", id],
    queryFn: () =>
      api<{
        supplier: {
          name: string;
          category: string;
          reliability: number | null;
          lead: string;
          minimum: number;
          contact: string;
          outlets: string[];
          trend: number[];
          priceNote: string;
          reliabilityNote: string;
          messages: { id: string; direction: string; channel: string; body: string; at: string }[];
          orders: { id: string; outletId: string; status: string; total: number; date: string }[];
          backups: { itemName: string; role: "primary" | "backup"; otherName: string; otherPrice: number; price: number }[];
        };
      }>(`/api/suppliers/${id}`).then((r) => r.supplier),
  });

export type AgentLimit = {
  agent: string;
  enabled: boolean;
  spendCapPerOrder: number | null;
  priceRiseThresholdPct: number | null;
  messageCapPerWeek: number | null;
  approvedSupplierIds: string[];
};

export const useAgentSettings = () =>
  useQuery({
    queryKey: ["agent-settings"],
    queryFn: () =>
      api<{
        limits: AgentLimit[];
        activity: { id: string; agent: string; summary: string; status: string; at: string }[];
      }>("/api/agents/limits"),
  });

export const useSaveAgentSettings = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: {
      agent: string;
      enabled: boolean;
      spendCapPerOrder: number | null;
      messageCapPerWeek: number | null;
    }) => api("/api/agents/limits", { method: "PATCH", body: JSON.stringify(input) }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["agent-settings"] }),
  });
};

export type Pnl = {
  revenue: number;
  cogs: number;
  waste: number;
  gross: number;
  covers: number;
  foodCostPct: number;
  revenueChangePct: number;
  priorRevenue: number;
  priorCogs: number;
  cogsChangePct: number;
  commentary: string;
  note: string;
};

export const useWorkspace = () =>
  useQuery({
    queryKey: ["workspace"],
    queryFn: () =>
      api<{
        outlets: { id: string; name: string; address: string | null }[];
        members: { id: string; name: string; email: string | null; role: string; outletId: string | null }[];
      }>("/api/settings"),
  });

export const useBaseline = (outlet: string) =>
  useQuery({
    queryKey: ["baseline", outlet],
    queryFn: () =>
      api<{ baseline: { covers: number; weeklySpend: number; foodCostPct: number } }>(
        `/api/planning/baseline?outlet=${outlet}`,
      ).then((r) => r.baseline),
  });

export const usePnl = (outlet: string, days = 7) =>
  useQuery({
    queryKey: ["pnl", outlet, days],
    queryFn: () => api<{ pnl: Pnl }>(`/api/planning/pnl?outlet=${outlet}&days=${days}`).then((r) => r.pnl),
  });

export type PrepLine = { id: string; station: string; item: string; qty: number; unit: string; toPrep: number };

export const useMenu = (outlet: string) =>
  useQuery({
    queryKey: ["menu", outlet],
    queryFn: () =>
      api<{ dishes: MenuDish[] }>(`/api/menu?outlet=${outlet}`).then((r) => r.dishes),
  });

export const useMenuDish = (id: string) =>
  useQuery({
    queryKey: ["menu-dish", id],
    queryFn: () => api<{ dish: MenuDish }>(`/api/menu/${id}`).then((r) => r.dish),
  });

export const useAskMenuPrice = (id: string) => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => api<{ approvalId: string; title: string }>(`/api/menu/${id}`, { method: "POST" }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["approvals"] }),
  });
};

export type MenuDish = {
  id: string;
  outletId: string | null;
  name: string;
  category: string;
  price: number;
  soldPerWeek: number;
  trendPct: number;
  recipeCost: number;
  foodCostPct: number;
  margin: number;
  quadrant: string;
  suggestion: string;
  action: string;
  x: number;
  y: number;
  recipe: { name: string; cost: number }[];
  suggestedPrice: number | null;
};

export const usePrep = (outlet: string, date?: string) =>
  useQuery({
    queryKey: ["prep", outlet, date ?? ""],
    queryFn: () => {
      const params = new URLSearchParams({ outlet: outlet === "all" ? "deli" : outlet })
      if (date) params.set("date", date)
      return api<{ prep: { date: string; items: PrepLine[] } }>(`/api/planning/prep?${params}`).then((r) => r.prep)
    },
  });
