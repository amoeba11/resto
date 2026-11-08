"use client";

import { useEffect, useState } from "react";
import { ORDER_STATUSES } from "@resto/shared";
import { AgentCallout } from "@resto/ui/components/agent-callout";
import { AppButton } from "@resto/ui/components/app-button";
import { EmptyState } from "@resto/ui/components/empty-state";
import { PageContainer, CommandHint } from "@resto/ui/components/page-container";
import { Properties } from "@resto/ui/components/properties";
import { Tag } from "@resto/ui/components/tag";
import { Toggle } from "@resto/ui/components/toggle";
import { DatabaseHeader } from "@/components/database-header";
import { PageHeader } from "@/components/page-header";
import { useResto } from "@/components/resto-provider";
import {
  useCheckIn,
  useDecide,
  useIntegrations,
  useOrder,
  useOrders,
  useSendOrder,
  useSupplierReply,
  type OrderDetail,
  type OrderSummary,
} from "@/lib/api";
import { ago, clock, day, money, qty, statusLabel, statusTone } from "@/lib/format";
import { InvoiceUpload, errorMessage, undoLeft, useApprovalActions, useNow } from "./shared";
import { useRunNow } from "./today";

const IN_TRANSIT = ["sent", "confirmed", "out_for_delivery"];

function startOfWeek(): Date {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return d;
}

export function LiveOrders() {
  const { selectedOutlet, navigate, setPanel } = useResto();
  const orders = useOrders(selectedOutlet);
  const runNow = useRunNow();
  const [view, setView] = useState("Board");
  const [search, setSearch] = useState("");
  const rows = (orders.data ?? []).filter((o) =>
    o.supplierName.toLowerCase().includes(search.toLowerCase()),
  );
  const weekStart = startOfWeek();
  const weekSpend = rows
    .filter((o) => o.sentAt && new Date(o.sentAt) >= weekStart)
    .reduce((s, o) => s + o.total, 0);

  return (
    <PageContainer wide>
      <PageHeader
        icon="□"
        title="Orders"
        subtitle="Every supplier order, from first draft to delivery check."
        crumbs={["Purchasing", "Orders"]}
      >
        <button disabled={runNow.busy} onClick={() => void runNow.go()}>
          {runNow.busy ? "Drafting…" : "✦ Run Ordering agent"}
        </button>
      </PageHeader>
      <Properties
        items={[
          ["Open orders", rows.filter((o) => o.status !== "checked").length],
          [
            "In transit",
            <Tag tone="blue">{rows.filter((o) => IN_TRANSIT.includes(o.status)).length}</Tag>,
          ],
          ["Sent this week", money(weekSpend)],
        ]}
      />
      <section className="database">
        <DatabaseHeader
          title="Orders"
          views={["Board", "Table", "List", "Calendar"]}
          active={view}
          setActive={setView}
          openPanel={setPanel}
          search={search}
          setSearch={setSearch}
        />
        {orders.isLoading && <div className="empty-inline">Loading…</div>}
        {orders.data && rows.length === 0 && (
          <EmptyState
            title="No orders yet"
            detail="The Ordering agent drafts orders at 5:00 each morning. Run it now to see today’s."
            action={{ label: "Run Ordering agent", onClick: () => void runNow.go() }}
          />
        )}
        {rows.length > 0 && view === "Board" && (
          <div className="order-board">
            {ORDER_STATUSES.map((status) => {
              const column = rows.filter((o) => o.status === status);
              return (
                <div className="board-column" key={status}>
                  <h3>
                    <span>{statusLabel(status)}</span>
                    <b>{column.length}</b>
                  </h3>
                  {column.map((o) => (
                    <OrderCard order={o} key={o.id} onOpen={() => navigate(`order:${o.id}`)} />
                  ))}
                </div>
              );
            })}
          </div>
        )}
        {rows.length > 0 && view === "Table" && (
          <div className="data-table orders-table">
            <div className="tr th">
              <span>Supplier</span>
              <span>Outlet</span>
              <span>Status</span>
              <span>Delivery</span>
              <span>Value</span>
            </div>
            {rows.map((o) => (
              <button className="tr" onClick={() => navigate(`order:${o.id}`)} key={o.id}>
                <strong>{o.supplierName}</strong>
                <span>{o.outletName}</span>
                <span>
                  <Tag tone={statusTone(o.status)}>{statusLabel(o.status)}</Tag>
                  {o.flags.length > 0 && <Tag tone="red">⚑ {o.flags.length}</Tag>}
                </span>
                <span>
                  {day(o.deliveryDate)}
                  {o.eta ? ` · ${o.eta}` : ""}
                </span>
                <span>{money(o.total)}</span>
              </button>
            ))}
          </div>
        )}
        {rows.length > 0 && view === "List" && (
          <div className="order-list">
            {rows.map((o) => (
              <button onClick={() => navigate(`order:${o.id}`)} key={o.id}>
                <span>
                  <Tag tone={statusTone(o.status)}>{statusLabel(o.status)}</Tag>
                  <strong>{o.supplierName}</strong> · {o.outletName} · {o.reference}
                </span>
                <b>{money(o.total)}</b>
              </button>
            ))}
          </div>
        )}
        {rows.length > 0 && view === "Calendar" && <WeekCalendar orders={rows} />}
      </section>
      <CommandHint />
    </PageContainer>
  );
}

function OrderCard({ order, onOpen }: { order: OrderSummary; onOpen: () => void }) {
  return (
    <button onClick={onOpen} className="order-card">
      <span className="card-tags">
        <Tag tone={statusTone(order.status)}>{statusLabel(order.status)}</Tag>
        {order.flags.length > 0 && <Tag tone="red">⚑ {order.flags.length}</Tag>}
      </span>
      <strong>{order.supplierName}</strong>
      <span>
        {order.outletName} · {order.reference}
      </span>
      <div>
        <b>{money(order.total)}</b>
        <small>{order.eta ? `ETA ${order.eta}` : day(order.deliveryDate)}</small>
      </div>
    </button>
  );
}

function WeekCalendar({ orders }: { orders: OrderSummary[] }) {
  const { navigate } = useResto();
  const start = startOfWeek();
  const days = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(start);
    d.setDate(start.getDate() + i);
    return d.toLocaleDateString("en-CA");
  });
  return (
    <div className="calendar">
      {days.map((iso) => (
        <div key={iso}>
          <h3>{day(iso)}</h3>
          {orders
            .filter((o) => o.deliveryDate === iso)
            .map((o) => (
              <button onClick={() => navigate(`order:${o.id}`)} key={o.id}>
                <strong>{o.supplierName}</strong>
                <span>
                  {o.outletName} · {money(o.total)}
                </span>
              </button>
            ))}
        </div>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Order page

const FLAG_TITLES: Record<string, string> = {
  short_confirmed: "Supplier can't send the full amount",
  short_delivered: "Short delivery",
  price_changed: "Price change",
  substitution: "Substitution",
  missed_confirmation: "No confirmation from the supplier",
  below_supplier_minimum: "Under the supplier's minimum",
  declined: "Supplier declined",
  late: "Running late",
};

export function LiveOrderPage({ id }: { id: string }) {
  const { navigate, showToast } = useResto();
  const order = useOrder(id);
  const now = useNow();
  const actions = useApprovalActions();
  const decide = useDecide();
  const sendNow = useSendOrder();
  const [edits, setEdits] = useState<Record<string, number>>({});
  const [openWhy, setOpenWhy] = useState<string[]>([]);
  const [upload, setUpload] = useState(false);

  useEffect(() => setEdits({}), [order.data?.approval?.status]);

  if (order.isLoading)
    return (
      <PageContainer>
        <div className="empty-inline">Loading order…</div>
      </PageContainer>
    );
  if (order.error || !order.data) {
    return (
      <PageContainer>
        <EmptyState
          title="Order not found"
          detail={errorMessage(order.error)}
          action={{ label: "Back to orders", onClick: () => navigate("orders") }}
        />
      </PageContainer>
    );
  }
  const o = order.data;
  const approval = o.approval;
  const pending = approval?.status === "pending";
  const left = undoLeft(approval?.undoUntil, now);
  const editable = o.status === "drafted" && pending;
  const lineQty = (l: OrderDetail["lines"][number]) => edits[l.id] ?? l.qtyOrdered;
  const total = o.lines.reduce(
    (s, l) => s + Math.round(lineQty(l) * (l.confirmedUnitPrice ?? l.unitPrice) * 100) / 100,
    0,
  );
  const changed = Object.entries(edits).filter(
    ([lineId, q]) => o.lines.find((l) => l.id === lineId)?.qtyOrdered !== q,
  );

  async function approveWithEdits() {
    if (!approval) return;
    if (!changed.length) return actions.approve(approval);
    try {
      await decide.mutateAsync({
        id: approval.id,
        decision: "edit",
        edits: { lines: changed.map(([poLineId, q]) => ({ poLineId, qty: q })) },
      });
      showToast(
        `Approved with ${changed.length} change${changed.length === 1 ? "" : "s"} · goes out in 5 min`,
        () => void actions.undo(approval.id),
      );
    } catch (error) {
      showToast(errorMessage(error));
    }
  }

  async function trySendNow() {
    try {
      const result = await sendNow.mutateAsync(o.id);
      showToast(
        result.sent
          ? `Sent to ${o.supplier.name} on WhatsApp`
          : result.reason === "undo_window_open"
            ? "Still in the 5-minute undo window"
            : `Not sent: ${result.reason?.replace(/_/g, " ")}`,
      );
    } catch (error) {
      showToast(errorMessage(error));
    }
  }

  return (
    <PageContainer>
      <PageHeader
        icon="□"
        title={`${o.supplier.name} · ${day(o.deliveryDate)}`}
        subtitle={`Drafted by the Ordering agent ${ago(o.createdAt)} · ${o.reference}`}
        crumbs={["Purchasing", "Orders", o.supplier.name]}
      />
      <Properties
        items={[
          ["Supplier", o.supplier.name],
          ["Outlet", o.outlet.name],
          ["Value", money(editable ? total : o.total)],
          ["Status", <Tag tone={statusTone(o.status)}>{statusLabel(o.status)}</Tag>],
          ["Delivery", `${day(o.deliveryDate)}${o.eta ? ` · ETA ${o.eta}` : ""}`],
        ]}
      />

      {pending ? (
        <AgentCallout
          actions={{
            approve: () => void approveWithEdits(),
            edit: () =>
              document.getElementById("order-lines")?.scrollIntoView({ behavior: "smooth" }),
            skip: () => void actions.skip(approval),
          }}
        >
          {o.reasoning} I need you because{" "}
          {approval.reasons
            .map((r) => r.message.charAt(0).toLowerCase() + r.message.slice(1))
            .join(", and ")}
          .
          {changed.length > 0 &&
            ` Approving will apply your ${changed.length} quantity change${changed.length === 1 ? "" : "s"}.`}
        </AgentCallout>
      ) : (
        <AgentCallout>
          {o.reasoning}{" "}
          {approval && approval.status !== "pending" && left
            ? `${approval.status === "skipped" ? "Skipped" : "Approved"}. ${approval.status === "skipped" ? "" : `It goes to ${o.supplier.name} when the undo window closes (${left}).`}`
            : approval?.status === "skipped"
              ? "You skipped this order, so it stays a draft."
              : !approval && o.status !== "drafted"
                ? "It was inside your limits, so I sent it without asking."
                : ""}
        </AgentCallout>
      )}
      {approval && approval.status !== "pending" && left && (
        <div className="undo-banner">
          <span>
            {approval.status === "skipped" ? "Skipped" : "Approved"} · nothing has been sent yet
          </span>
          <button className="undo-chip" onClick={() => void actions.undo(approval.id)}>
            Undo · {left}
          </button>
        </div>
      )}
      {o.status === "approved" && !left && (
        <div className="undo-banner">
          <span>Approved and ready. The agent sends it automatically.</span>
          <AppButton disabled={sendNow.isPending} onClick={() => void trySendNow()}>
            Send now
          </AppButton>
        </div>
      )}

      {o.flags.map((flag, i) => (
        <div
          className={`alert-callout ${flag.code === "price_changed" ? "warn" : ""}`}
          key={`${flag.code}-${i}`}
        >
          <b>!</b>
          <div>
            <strong>{FLAG_TITLES[flag.code] ?? flag.code}</strong>
            <p>{flag.message}</p>
          </div>
        </div>
      ))}

      <div className="live-lines" id="order-lines">
        <div className="tr th">
          <span>Item</span>
          <span>On hand</span>
          <span>Forecast</span>
          <span>{editable ? "Order" : "Ordered"}</span>
          <span>Confirmed</span>
          <span>Delivered</span>
          <span>Price</span>
        </div>
        {o.lines.map((l) => {
          const why = openWhy.includes(l.id);
          const short = l.qtyConfirmed !== null && l.qtyConfirmed < l.qtyOrdered;
          const priceUp = l.confirmedUnitPrice !== null && l.confirmedUnitPrice > l.unitPrice;
          return (
            <div className="line-group" key={l.id}>
              <div className="tr">
                <span className="line-item">
                  <strong>{l.description}</strong>
                  <button
                    className={`why-button ${why ? "open" : ""}`}
                    onClick={() =>
                      setOpenWhy(why ? openWhy.filter((x) => x !== l.id) : [...openWhy, l.id])
                    }
                  >
                    <b>▸</b> Why this quantity?
                  </button>
                </span>
                <span>{qty(l.explanation?.onHand)}</span>
                <span>{qty(l.explanation?.forecast)}</span>
                <span>
                  {editable ? (
                    <input
                      aria-label={`${l.description} quantity`}
                      type="number"
                      min={0}
                      step={l.explanation?.packSize ?? 1}
                      value={lineQty(l)}
                      onChange={(e) => setEdits({ ...edits, [l.id]: Number(e.target.value) })}
                    />
                  ) : (
                    `${qty(l.qtyOrdered)} ${l.unit}`
                  )}
                </span>
                <span className={short ? "neg" : ""}>
                  {l.qtyConfirmed === null ? "—" : qty(l.qtyConfirmed)}
                </span>
                <span
                  className={
                    l.qtyDelivered !== null && l.qtyDelivered < (l.qtyConfirmed ?? l.qtyOrdered)
                      ? "neg"
                      : ""
                  }
                >
                  {l.qtyDelivered === null ? "—" : qty(l.qtyDelivered)}
                </span>
                <span className={priceUp ? "neg" : ""}>
                  {money(l.unitPrice)}
                  {priceUp && <small> → {money(l.confirmedUnitPrice)}</small>}
                </span>
              </div>
              {why && l.why && <p className="why-line">{l.why}</p>}
            </div>
          );
        })}
      </div>

      <StatusTimelineLive status={o.status} />

      <Conversation order={o} />

      {["sent", "confirmed", "out_for_delivery", "delivered"].includes(o.status) && (
        <CheckIn order={o} />
      )}
      {o.delivery && (
        <section className="delivery-check">
          <h2>Delivery check-in</h2>
          <p className="muted-line">
            Checked in at {clock(o.delivery.checkedAt)} · counted against the order and temperatures
            checked
            {o.delivery.notes ? ` · ${o.delivery.notes}` : ""}
          </p>
        </section>
      )}

      {["sent", "confirmed", "out_for_delivery", "delivered", "checked"].includes(o.status) && (
        <section className="delivery-check">
          <h2>Invoice</h2>
          {o.invoices.length === 0 && (
            <p className="muted-line">
              No invoice yet. Snap it when it arrives, or forward the email.
            </p>
          )}
          {o.invoices.map((inv) => (
            <button
              className="linked-row"
              key={inv.id}
              onClick={() => navigate(`invoice:${inv.id}`)}
            >
              <span>
                {inv.number ?? "Invoice"} · {money(inv.total)}
              </span>
              <Tag
                tone={
                  inv.status === "matched" || inv.status === "posted"
                    ? "green"
                    : inv.status === "mismatch"
                      ? "red"
                      : "orange"
                }
              >
                {inv.status.replace(/_/g, " ")}
              </Tag>
            </button>
          ))}
          <AppButton onClick={() => setUpload(true)}>▧ Snap invoice</AppButton>
        </section>
      )}

      <Toggle label="History">
        <ul className="audit-list">
          {o.timeline.map((t) => (
            <li key={t.id}>
              <span>{clock(t.createdAt)}</span>
              <span>{t.action.replace(/[._]/g, " ")}</span>
              <small>{t.actorType}</small>
            </li>
          ))}
        </ul>
      </Toggle>
      {upload && <InvoiceUpload poId={o.id} onClose={() => setUpload(false)} />}
      <CommandHint />
    </PageContainer>
  );
}

function StatusTimelineLive({ status }: { status: string }) {
  const index = ORDER_STATUSES.indexOf(status as (typeof ORDER_STATUSES)[number]);
  return (
    <section className="timeline">
      <h2>Status timeline</h2>
      <div>
        {ORDER_STATUSES.map((item, i) => (
          <button className={i <= index ? "complete" : ""} key={item} tabIndex={-1}>
            <i /> <span>{statusLabel(item)}</span>
          </button>
        ))}
      </div>
    </section>
  );
}

function Conversation({ order }: { order: OrderDetail }) {
  const integrations = useIntegrations();
  const reply = useSupplierReply();
  const { showToast } = useResto();
  const [text, setText] = useState("");
  const canSimulate =
    integrations.data?.messaging === "mock" &&
    ["sent", "confirmed", "out_for_delivery"].includes(order.status);
  // Suggest a short-delivery reply on the order's biggest line, the most telling one for a demo.
  const first = [...order.lines].sort(
    (a, b) => b.qtyOrdered * b.unitPrice - a.qtyOrdered * a.unitPrice,
  )[0];
  const contact = order.supplier.contactName ?? order.supplier.name;
  const suggestions = [
    "Confirmed, all good. See you in the morning.",
    first
      ? `Only ${Math.max(1, Math.floor(first.qtyOrdered * 0.8))} ${first.description.split(",")[0]!.toLowerCase()} today, rest is all good. Driver arriving 10:45.`
      : "",
    order.lines.find((l) => l.id !== first?.id)
      ? (() => {
          const other = order.lines.find((l) => l.id !== first?.id)!;
          return `All ok but ${other.description.split(",")[0]!.toLowerCase()} is $${(other.unitPrice * 1.13).toFixed(2)} now`;
        })()
      : "",
    "Driver just left, on the way",
  ].filter(Boolean);

  async function send() {
    try {
      await reply.mutateAsync({ supplierId: order.supplierId, body: text });
      setText("");
      showToast(`${contact}'s reply received · the agent is reading it`);
    } catch (error) {
      showToast(errorMessage(error));
    }
  }

  return (
    <section className="conversation">
      <h2>Conversation</h2>
      {order.messages.length === 0 && (
        <p className="muted-line">
          Nothing sent yet. The order goes out on WhatsApp once it’s approved.
        </p>
      )}
      {order.messages.map((m) => {
        const parsed = m.parsed as { summary?: string; status?: string } | null;
        return (
          <div className={`message ${m.direction === "in" ? "reply" : ""}`} key={m.id}>
            <small>
              {m.direction === "out"
                ? `✦ Resto · ${m.channel === "whatsapp" ? "WhatsApp" : m.channel}`
                : `${contact} · ${order.supplier.name}`}{" "}
              · {clock(m.createdAt)}
              {m.provider === "mock" ? " · demo" : ""}
            </small>
            <p className="message-body">{m.body}</p>
            {parsed?.summary && m.direction === "in" && (
              <p className="parsed">
                ✦ Read as <b>{parsed.status?.replace(/_/g, " ")}</b>
              </p>
            )}
          </div>
        );
      })}
      {canSimulate && (
        <div className="composer">
          <small>
            Demo: reply as {contact} (WhatsApp isn’t connected, so you play the supplier)
          </small>
          <div className="suggestion-row">
            {suggestions.map((s) => (
              <button key={s} onClick={() => setText(s)}>
                {s.length > 48 ? `${s.slice(0, 46)}…` : s}
              </button>
            ))}
          </div>
          <div className="composer-row">
            <input
              aria-label="Supplier reply"
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder={`Type ${contact}'s reply…`}
            />
            <AppButton
              primary
              disabled={!text.trim() || reply.isPending}
              onClick={() => void send()}
            >
              Send reply
            </AppButton>
          </div>
        </div>
      )}
    </section>
  );
}

function CheckIn({ order }: { order: OrderDetail }) {
  const { showToast } = useResto();
  const checkIn = useCheckIn();
  const [received, setReceived] = useState<Record<string, number>>({});
  const [counted, setCounted] = useState(false);
  const [temps, setTemps] = useState(false);

  async function complete() {
    try {
      const result = await checkIn.mutateAsync({
        id: order.id,
        lines: order.lines.map((l) => ({
          poLineId: l.id,
          qtyReceived: received[l.id] ?? l.qtyConfirmed ?? l.qtyOrdered,
        })),
        checklist: { countedAgainstOrder: counted, temperaturesOk: temps },
      });
      showToast(
        result.shortLines.length
          ? `Checked in · ${result.shortLines.length} item${result.shortLines.length === 1 ? "" : "s"} short`
          : "Checked in · everything arrived",
      );
    } catch (error) {
      showToast(errorMessage(error));
    }
  }

  return (
    <section className="delivery-check">
      <h2>Delivery check-in</h2>
      <div className="checkin-lines">
        {order.lines.map((l) => (
          <label key={l.id}>
            <span>{l.description}</span>
            <input
              type="number"
              min={0}
              aria-label={`${l.description} received`}
              value={received[l.id] ?? l.qtyConfirmed ?? l.qtyOrdered}
              onChange={(e) => setReceived({ ...received, [l.id]: Number(e.target.value) })}
            />
            <small>{l.unit}</small>
          </label>
        ))}
      </div>
      <label>
        <input type="checkbox" checked={counted} onChange={() => setCounted(!counted)} />
        Count items against order
      </label>
      <label>
        <input type="checkbox" checked={temps} onChange={() => setTemps(!temps)} />
        Check temperatures and damage
      </label>
      <AppButton
        primary
        disabled={!counted || !temps || checkIn.isPending}
        onClick={() => void complete()}
      >
        Complete check-in
      </AppButton>
    </section>
  );
}
