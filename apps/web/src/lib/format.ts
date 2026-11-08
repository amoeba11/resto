import { ORDER_STATUS_LABELS, type OrderStatus } from "@resto/shared";
import { outlets } from "@resto/shared/fixtures";

export const money = (n: number | null | undefined) =>
  `$${(n ?? 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export const qty = (n: number | null | undefined) =>
  n === null || n === undefined ? "—" : `${Math.round(n * 1000) / 1000}`;

export const statusLabel = (status: string) => ORDER_STATUS_LABELS[status as OrderStatus] ?? status;

export const outletName = (id: string | null | undefined) =>
  id ? (outlets.find((o) => o.id === id)?.name ?? id) : "All outlets";

export function statusTone(status: string): string {
  if (status === "drafted") return "yellow";
  if (status === "delivered" || status === "checked") return "green";
  return "blue";
}

/** "9:42 AM", or "Mon 9:42 AM" when not today. */
export function clock(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  const sameDay = d.toDateString() === new Date().toDateString();
  const time = d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
  return sameDay ? time : `${d.toLocaleDateString("en-US", { weekday: "short" })} ${time}`;
}

/** "Sun, Nov 8" from an ISO date. */
export const day = (isoDate: string) =>
  new Date(`${isoDate}T12:00:00Z`).toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });

export function ago(iso: string | null | undefined): string {
  if (!iso) return "";
  const mins = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins} min ago`;
  const hours = Math.round(mins / 60);
  return hours < 24 ? `${hours} h ago` : `${Math.round(hours / 24)} d ago`;
}

/** The prototype's approval type labels and tag colours. */
export const APPROVAL_TYPE: Record<string, { label: string; tone: string }> = {
  purchase_order: { label: "ORDERING", tone: "blue" },
  new_supplier: { label: "ORDERING", tone: "blue" },
  price_change: { label: "PRICE", tone: "orange" },
  credit_request: { label: "FINANCE", tone: "grey" },
  campaign: { label: "CAMPAIGN", tone: "green" },
};

/** Where an approval lives in the app. */
export function approvalRoute(a: { subjectType: string; subjectId: string }): string {
  if (a.subjectType === "purchase_order") return `order:${a.subjectId}`;
  if (a.subjectType === "invoice") return `invoice:${a.subjectId}`;
  return "approvals";
}
