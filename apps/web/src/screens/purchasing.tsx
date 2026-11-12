"use client";

import { useState } from "react";
import { initialOrders, invoices, orderLineItems, outlets, suppliers, type OrderStatus } from "@resto/shared/fixtures";
import { DatabaseHeader } from "@/components/database-header";
import { PageHeader } from "@/components/page-header";
import { type Panel } from "@/lib/navigation";
import { AgentCallout } from "@resto/ui/components/agent-callout";
import { AppButton } from "@resto/ui/components/app-button";
import { Sparkline } from "@resto/ui/components/charts";
import { EmptyState } from "@resto/ui/components/empty-state";
import { PageContainer, CommandHint } from "@resto/ui/components/page-container";
import { Properties } from "@resto/ui/components/properties";
import { Tag } from "@resto/ui/components/tag";
import { Toggle } from "@resto/ui/components/toggle";

export const statusOrder: OrderStatus[] = [
  "Drafted",
  "Approved",
  "Sent",
  "Confirmed",
  "Out for delivery",
  "Delivered",
  "Checked",
]

export function OrdersPage({
  orders,
  setOrders,
  selectedOutlet,
  navigate,
  openPanel,
}: {
  orders: typeof initialOrders
  setOrders: React.Dispatch<React.SetStateAction<typeof initialOrders>>
  selectedOutlet: string
  navigate: (r: string) => void
  openPanel: (p: Panel) => void
}) {
  const [view, setView] = useState("Board")
  const [search, setSearch] = useState("")
  const [dragId, setDragId] = useState("")
  const filtered = orders.filter(
    (order) =>
      (selectedOutlet === "all" ||
        order.outlet === selectedOutlet ||
        order.outlet === "all") &&
      order.supplier.toLowerCase().includes(search.toLowerCase()),
  )
  function moveOrder(id: string, status: OrderStatus) {
    setOrders((current) =>
      current.map((order) => (order.id === id ? { ...order, status } : order)),
    )
  }
  return (
    <PageContainer wide>
      <PageHeader
        icon="□"
        title="Orders"
        subtitle="Every supplier order, from first draft to delivery check."
        crumbs={["Purchasing", "Orders"]}
      >
        <button
          onClick={() =>
            openPanel({ type: "new", title: "New supplier order" })
          }
        >
          New order
        </button>
        <button
          onClick={() =>
            openPanel({ type: "edit", title: "Order page options" })
          }
        >
          •••
        </button>
      </PageHeader>
      <Properties
        items={[
          ["Open orders", "12"],
          ["In transit", <Tag tone="blue">3</Tag>],
          ["This week", "$8,426"],
        ]}
      />
      <section className="database">
        <DatabaseHeader
          title="Orders"
          views={["Table", "Board", "List", "Calendar"]}
          active={view}
          setActive={setView}
          openPanel={openPanel}
          search={search}
          setSearch={setSearch}
        />
        {filtered.length === 0 && (
          <EmptyState
            title="No orders in this view"
            detail="Try another outlet or clear your search."
            action={{
              label: "Create order",
              onClick: () =>
                openPanel({ type: "new", title: "New supplier order" }),
            }}
          />
        )}
        {filtered.length > 0 && view === "Board" && (
          <div className="order-board">
            {statusOrder.map((status) => (
              <div
                className="board-column"
                key={status}
                onDragOver={(e) => e.preventDefault()}
                onDrop={() => {
                  if (dragId) moveOrder(dragId, status)
                  setDragId("")
                }}
              >
                <h3>
                  <span>{status}</span>
                  <b>{filtered.filter((o) => o.status === status).length}</b>
                </h3>
                {filtered
                  .filter((o) => o.status === status)
                  .map((order) => (
                    <button
                      draggable
                      onDragStart={() => setDragId(order.id)}
                      onClick={() => navigate(`order:${order.id}`)}
                      className="order-card"
                      key={order.id}
                    >
                      <Tag
                        tone={
                          status === "Drafted"
                            ? "yellow"
                            : ["Delivered", "Checked"].includes(status)
                              ? "green"
                              : "blue"
                        }
                      >
                        {status}
                      </Tag>
                      <strong>{order.supplier}</strong>
                      <span>
                        {outlets.find((o) => o.id === order.outlet)?.name ||
                          "All outlets"}
                      </span>
                      <div>
                        <b>${order.value.toLocaleString()}</b>
                        <small>{order.eta}</small>
                      </div>
                    </button>
                  ))}
                <button
                  className="column-new"
                  onClick={() =>
                    openPanel({
                      type: "new",
                      title: `New ${status.toLowerCase()} order`,
                    })
                  }
                >
                  ＋ New
                </button>
              </div>
            ))}
          </div>
        )}
        {filtered.length > 0 && view === "Table" && (
          <OrderTable orders={filtered} navigate={navigate} />
        )}
        {filtered.length > 0 && view === "List" && (
          <div className="order-list">
            {filtered.map((order) => (
              <button
                onClick={() => navigate(`order:${order.id}`)}
                key={order.id}
              >
                <span>
                  <Tag tone="blue">{order.status}</Tag>
                  <strong>{order.supplier}</strong> ·{" "}
                  {outlets.find((o) => o.id === order.outlet)?.name}
                </span>
                <b>${order.value}</b>
              </button>
            ))}
          </div>
        )}
        {filtered.length > 0 && view === "Calendar" && (
          <Calendar orders={filtered} navigate={navigate} />
        )}
        <button
          className="new-row"
          onClick={() =>
            openPanel({ type: "new", title: "New supplier order" })
          }
        >
          ＋ New
        </button>
      </section>
      <CommandHint />
    </PageContainer>
  )
}

export function OrderTable({
  orders,
  navigate,
}: {
  orders: typeof initialOrders
  navigate: (r: string) => void
}) {
  return (
    <div className="data-table orders-table">
      <div className="tr th">
        <span>Supplier</span>
        <span>Outlet</span>
        <span>Status</span>
        <span>ETA</span>
        <span>Value</span>
      </div>
      {orders.map((order) => (
        <button
          className="tr"
          onClick={() => navigate(`order:${order.id}`)}
          key={order.id}
        >
          <strong>{order.supplier}</strong>
          <span>{outlets.find((o) => o.id === order.outlet)?.name}</span>
          <Tag tone="blue">{order.status}</Tag>
          <span>{order.eta}</span>
          <span>${order.value}</span>
        </button>
      ))}
    </div>
  )
}

export function Calendar({
  orders,
  navigate,
}: {
  orders: typeof initialOrders
  navigate: (r: string) => void
}) {
  const days = [
    "Mon 11",
    "Tue 12",
    "Wed 13",
    "Thu 14",
    "Fri 15",
    "Sat 16",
    "Sun 17",
  ]
  return (
    <div className="calendar">
      {days.map((day) => (
        <div key={day}>
          <h3>{day}</h3>
          {orders
            .filter((o) => o.date.endsWith(day.split(" ")[1]))
            .map((order) => (
              <button
                onClick={() => navigate(`order:${order.id}`)}
                key={order.id}
              >
                <strong>{order.supplier}</strong>
                <span>${order.value}</span>
              </button>
            ))}
        </div>
      ))}
    </div>
  )
}

export function OrderPage({
  id,
  orders,
  setOrders,
  lineItems,
  setLineItems,
  navigate,
  showToast,
  openPanel,
  invoiceRecords,
  setInvoiceRecords,
  foodCost,
  setFoodCost,
}: {
  id: string
  orders: typeof initialOrders
  setOrders: React.Dispatch<React.SetStateAction<typeof initialOrders>>
  lineItems: typeof orderLineItems
  setLineItems: React.Dispatch<React.SetStateAction<typeof orderLineItems>>
  navigate: (r: string) => void
  showToast: (t: string, undo?: () => void) => void
  openPanel: (p: Panel) => void
  invoiceRecords: typeof invoices
  setInvoiceRecords: React.Dispatch<React.SetStateAction<typeof invoices>>
  foodCost: number
  setFoodCost: (value: number) => void
}) {
  const order = orders.find((item) => item.id === id) || orders[0]
  const [checks, setChecks] = useState([false, false])
  const [playing, setPlaying] = useState(false)
  const value = lineItems.reduce(
    (sum, item) => sum + item.suggested * item.unitPrice,
    0,
  )
  function approve() {
    const oldOrder = order
    setOrders((items) =>
      items.map((item) =>
        item.id === order.id
          ? { ...item, status: "Sent" as OrderStatus, value: Math.round(value) }
          : item,
      ),
    )
    showToast(`Approved · sent to ${order.supplier}`, () =>
      setOrders((items) =>
        items.map((item) => (item.id === oldOrder.id ? oldOrder : item)),
      ),
    )
  }
  function completeCheckIn() {
    const oldOrder = order
    const oldInvoice = invoiceRecords.find(
      (invoice) => invoice.orderId === order.id,
    )
    setOrders((items) =>
      items.map((item) =>
        item.id === order.id
          ? {
              ...item,
              status: "Checked" as OrderStatus,
              eta: "Checked · just now",
            }
          : item,
      ),
    )
    setInvoiceRecords((items) =>
      items.map((invoice) =>
        invoice.orderId === order.id
          ? { ...invoice, status: "Matched" }
          : invoice,
      ),
    )
    const nextFoodCost = order.id === "freshfields-mar15" ? 29.1 : foodCost
    setFoodCost(nextFoodCost)
    showToast("Delivery checked · invoice matched", () => {
      setOrders((items) =>
        items.map((item) => (item.id === oldOrder.id ? oldOrder : item)),
      )
      if (oldInvoice)
        setInvoiceRecords((items) =>
          items.map((invoice) =>
            invoice.id === oldInvoice.id ? oldInvoice : invoice,
          ),
        )
      setFoodCost(foodCost)
    })
    navigate("invoices")
  }
  return (
    <PageContainer>
      <PageHeader
        icon="□"
        title={`${order.supplier} · ${order.date}`}
        subtitle="Drafted by the Ordering agent 12 minutes ago."
        crumbs={["Purchasing", "Orders", order.supplier]}
      >
        <button
          onClick={() => openPanel({ type: "edit", title: "Share order" })}
        >
          Share
        </button>
        <button
          onClick={() => openPanel({ type: "edit", title: "Order options" })}
        >
          •••
        </button>
      </PageHeader>
      <Properties
        items={[
          [
            "Supplier",
            <button
              className="property-link"
              onClick={() => navigate(`supplier:${order.supplierId}`)}
            >
              {order.supplier}
            </button>,
          ],
          ["Outlet", outlets.find((o) => o.id === order.outlet)?.name],
          ["Value", `$${value.toFixed(2)}`],
          [
            "Status",
            <Tag tone={order.status === "Drafted" ? "yellow" : "blue"}>
              {order.status}
            </Tag>,
          ],
          ["ETA", order.eta],
        ]}
      />
      <AgentCallout
        actions={{
          approve,
          edit: () =>
            openPanel({ type: "edit", title: "Edit order recommendation" }),
          skip: () => showToast("Skipped · draft kept for later"),
        }}
      >
        Demand is 14% higher than a typical Friday. I added two cases of oat
        milk for the local event and stayed within your $500 limit.
      </AgentCallout>
      <div className="line-items">
        <div className="line tr th">
          <span>Item</span>
          <span>On hand</span>
          <span>Forecast</span>
          <span>Suggested</span>
          <span>Price</span>
        </div>
        {lineItems.map((item) => (
          <div className="line tr" key={item.id}>
            <strong>{item.item}</strong>
            <span>{item.onHand}</span>
            <span>{item.forecast}</span>
            <input
              aria-label={`${item.item} suggested quantity`}
              type="number"
              value={item.suggested}
              onChange={(e) =>
                setLineItems((items) =>
                  items.map((x) =>
                    x.id === item.id
                      ? { ...x, suggested: Number(e.target.value) }
                      : x,
                  ),
                )
              }
            />
            <span>${(item.suggested * item.unitPrice).toFixed(2)}</span>
          </div>
        ))}
      </div>
      <Toggle label="Why this quantity?">
        <p className="toggle-copy">
          Friday forecast + current on-hand stock + 10% safety buffer − expected
          waste. Supplier case sizes are applied automatically.
        </p>
      </Toggle>
      {order.shortDelivered && (
        <div className="alert-callout">
          <b>!</b>
          <div>
            <strong>Short-delivered: 2 cases milk</strong>
            <p>
              Invoice says 20 cases; Ana checked in 18. I asked Coastal Dairy
              for a credit.
            </p>
          </div>
        </div>
      )}
      <StatusTimeline
        status={order.status}
        onChange={(status) =>
          setOrders((items) =>
            items.map((x) => (x.id === order.id ? { ...x, status } : x)),
          )
        }
      />
      <section className="conversation">
        <h2>Conversation</h2>
        <div className="message">
          <small>✦ Resto · WhatsApp · 9:02 AM</small>
          <p>
            Hi Marco — confirming today’s delivery: 20 whole milk, 18 oat milk,
            10 cream, and 10 butter. ETA 10:30?
          </p>
        </div>
        <div className="message reply">
          <small>Marco · {order.supplier} · 9:08 AM</small>
          <p>
            Confirmed. We only have 18 whole milk today. Rest is all good.
            Driver arriving 10:45.
          </p>
        </div>
        <div className="call-card">
          <div>
            <span>◉</span>
            <div>
              <strong>Call summary · 1m 42s</strong>
              <small>AI call with Marco at 9:11 AM</small>
            </div>
            <AppButton
              onClick={() => {
                setPlaying(!playing)
                showToast(
                  playing ? "Recording paused" : "Playing call recording",
                )
              }}
            >
              {playing ? "Ⅱ Pause" : "▶ Play recording"}
            </AppButton>
          </div>
          <ul>
            <li>18 cases whole milk confirmed</li>
            <li>All other quantities accepted</li>
            <li>New ETA: 10:45 AM</li>
          </ul>
        </div>
      </section>
      <section className="delivery-check">
        <h2>Delivery check-in</h2>
        {["Count items against order", "Check temperatures and damage"].map(
          (label, i) => (
            <label key={label}>
              <input
                type="checkbox"
                checked={checks[i]}
                onChange={() =>
                  setChecks((x) => x.map((v, n) => (n === i ? !v : v)))
                }
              />
              {label}
            </label>
          ),
        )}
        <AppButton
          onClick={() =>
            openPanel({
              type: "new",
              title: "Snap invoice",
              body: `Ready to attach invoice ${invoices[0].id.toUpperCase()}`,
            })
          }
        >
          ▧ Snap invoice
        </AppButton>
        <AppButton
          primary
          disabled={!checks.every(Boolean)}
          onClick={completeCheckIn}
        >
          Complete check-in
        </AppButton>
      </section>
      <CommandHint />
    </PageContainer>
  )
}

export function StatusTimeline({
  status,
  onChange,
}: {
  status: OrderStatus
  onChange: (s: OrderStatus) => void
}) {
  const index = statusOrder.indexOf(status)
  return (
    <section className="timeline">
      <h2>Status timeline</h2>
      <div>
        {statusOrder.map((item, i) => (
          <button
            className={i <= index ? "complete" : ""}
            onClick={() => onChange(item)}
            key={item}
          >
            <i /> <span>{item}</span>
          </button>
        ))}
      </div>
    </section>
  )
}

function averageReliability(rows: { reliability: number | null }[]) {
  const scored = rows.filter((row) => row.reliability != null)
  if (!scored.length) return "—"
  return `${Math.round(scored.reduce((sum, row) => sum + (row.reliability ?? 0), 0) / scored.length)}%`
}

export function SuppliersPage({
  selectedOutlet,
  navigate,
  openPanel,
  directory,
}: {
  selectedOutlet: string
  navigate: (r: string) => void
  openPanel: (p: Panel) => void
  directory?: {
    id: string
    name: string
    category: string
    outlets: string[]
    reliability: number | null
    trend: number[]
    lead: string
    lastOrder: string | null
    contact: string
  }[]
}) {
  const [view, setView] = useState("Table")
  const [search, setSearch] = useState("")
  const source = directory ?? suppliers
  const rows = source.filter(
    (s) =>
      (selectedOutlet === "all" || s.outlets.includes(selectedOutlet)) &&
      s.name.toLowerCase().includes(search.toLowerCase()),
  )
  return (
    <PageContainer>
      <PageHeader
        icon="◇"
        title="Suppliers"
        subtitle="Contacts, performance, pricing, and order history."
        crumbs={["Purchasing", "Suppliers"]}
      >
        <button
          onClick={() => openPanel({ type: "new", title: "New supplier" })}
        >
          New supplier
        </button>
        <button
          onClick={() =>
            openPanel({ type: "edit", title: "Supplier page options" })
          }
        >
          •••
        </button>
      </PageHeader>
      <Properties
        items={[
          ["Active suppliers", source.length],
          ["Avg. reliability", averageReliability(source)],
          ["Price alerts", <Tag tone="orange">2</Tag>],
        ]}
      />
      <section className="database">
        <DatabaseHeader
          title="Suppliers"
          views={["Table", "List"]}
          active={view}
          setActive={setView}
          openPanel={openPanel}
          search={search}
          setSearch={setSearch}
        />
        {rows.length === 0 && (
          <EmptyState
            title="No suppliers found"
            detail="Try another outlet or clear your search."
          />
        )}
        <div
          className={`data-table supplier-table ${
            view === "List" ? "list" : ""
          }`}
        >
          <div className="tr th">
            <span>Supplier</span>
            <span>Category</span>
            <span>Outlets</span>
            <span>Reliability</span>
            <span>Price trend</span>
            <span>Lead time</span>
            <span>Last order</span>
          </div>
          {rows.map((supplier) => (
            <button
              className="tr"
              onClick={() => navigate(`supplier:${supplier.id}`)}
              key={supplier.id}
            >
              <strong>{supplier.name}</strong>
              <Tag
                tone={
                  supplier.category === "Produce"
                    ? "green"
                    : supplier.category === "Dairy"
                      ? "blue"
                      : "brown"
                }
              >
                {supplier.category}
              </Tag>
              <span>
                {supplier.outlets.length === 2
                  ? "Both"
                  : `${supplier.outlets.length} outlets`}
              </span>
              <span>{supplier.reliability == null ? "—" : `${supplier.reliability}%`}</span>
              <Sparkline values={supplier.trend} />
              <span>{supplier.lead}</span>
              <span>{supplier.lastOrder ?? "—"}</span>
            </button>
          ))}
        </div>
        <button
          className="new-row"
          onClick={() => openPanel({ type: "new", title: "New supplier" })}
        >
          ＋ New
        </button>
      </section>
      <CommandHint />
    </PageContainer>
  )
}

export function SupplierPage({
  id,
  navigate,
  openPanel,
  showToast,
  orders,
  profile,
}: {
  id: string
  navigate: (r: string) => void
  openPanel: (p: Panel) => void
  showToast: (t: string) => void
  orders: typeof initialOrders
  profile?: {
    name: string
    category: string
    reliability: number | null
    lead: string
    contact: string
    outlets: string[]
    trend: number[]
    priceNote: string
    reliabilityNote: string
    messages: { id: string; direction: string; channel: string; body: string; at: string }[]
    orders: { id: string; outletId: string; status: string; total: number; date: string }[]
    backups?: { itemName: string; role: "primary" | "backup"; otherName: string; otherPrice: number; price: number }[]
    minimum?: number
  }
}) {
  const supplier = profile
    ? {
        id,
        name: profile.name,
        category: profile.category,
        reliability: profile.reliability ?? 0,
        lead: profile.lead,
        contact: profile.contact,
        outlets: profile.outlets,
        trend: profile.trend,
      }
    : suppliers.find((s) => s.id === id) || suppliers[0]
  const supplierOrders = profile
    ? profile.orders.map((order) => ({
        id: order.id,
        date: order.date,
        outlet: order.outletId,
        status: order.status as OrderStatus,
        value: order.total,
        supplierId: id,
      }))
    : orders.filter((o) => o.supplierId === supplier.id)
  return (
    <PageContainer>
      <PageHeader
        icon="◇"
        title={supplier.name}
        subtitle={`${supplier.category} supplier for Zingerman's.`}
        crumbs={["Purchasing", "Suppliers", supplier.name]}
      >
        <button
          onClick={() =>
            openPanel({ type: "edit", title: `Edit ${supplier.name}` })
          }
        >
          Edit
        </button>
        <button
          onClick={() => openPanel({ type: "edit", title: "Supplier options" })}
        >
          •••
        </button>
      </PageHeader>
      <Properties
        items={[
          ["Category", <Tag tone="green">{supplier.category}</Tag>],
          ["Reliability", `${supplier.reliability}%`],
          ["Lead time", supplier.lead],
          ["Minimum order", profile?.minimum != null ? `$${profile.minimum.toFixed(2)}` : "—"],
          ["Contact", supplier.contact],
          [
            "Outlets",
            supplier.outlets.length === 2
              ? "Both"
              : `${supplier.outlets.length} outlets`,
          ],
        ]}
      />
      <section className="supplier-detail-grid">
        <div>
          <h2>Price history</h2>
          <div className="price-chart">
            {profile ? (
              <Sparkline values={profile.trend.length ? profile.trend : [0, 0]} />
            ) : (
              <svg viewBox="0 0 430 150">
                <polyline points="5,120 80,108 150,116 220,79 300,70 420,35" />
              </svg>
            )}
            {profile ? null : (
            <div>
              <span>Dec</span>
              <span>Jan</span>
              <span>Feb</span>
              <span>Mar</span>
            </div>
            )}
          </div>
        </div>
        <div>
          <h2>Supplier health</h2>
          <AgentCallout>
            {profile
              ? `${profile.priceNote} ${profile.reliabilityNote}`
              : "Prices are up 8.4% over 90 days. Reliability remains above your 92% target."}
            {profile?.backups?.length ? (
              <span>
                {" "}
                {profile.backups
                  .map((row) =>
                    row.role === "primary"
                      ? `${row.otherName} backs up ${row.itemName} at $${row.otherPrice.toFixed(2)}.`
                      : `Backs up ${row.otherName} on ${row.itemName} at $${row.price.toFixed(2)}.`,
                  )
                  .join(" ")}
              </span>
            ) : null}
          </AgentCallout>
        </div>
      </section>
      <section className="database simple-db">
        <h2>Recent orders</h2>
        {supplierOrders.map((order) => (
          <button onClick={() => navigate(`order:${order.id}`)} key={order.id}>
            <span>
              {order.date} · {outlets.find((o) => o.id === order.outlet)?.name}
            </span>
            <Tag tone="blue">{order.status}</Tag>
            <strong>${order.value}</strong>
          </button>
        ))}
        <button
          className="new-row"
          onClick={() =>
            openPanel({ type: "new", title: `New ${supplier.name} order` })
          }
        >
          ＋ New order
        </button>
      </section>
      <section className="conversation full-log">
        <h2>Conversation log</h2>
        {profile ? (
          profile.messages.length ? (
            profile.messages.map((message) => (
              <div className={message.direction === "in" ? "message reply" : "message"} key={message.id}>
                <small>
                  {message.direction === "in" ? supplier.name : "Resto"} · {message.channel}
                  {message.at ? ` · ${message.at.slice(0, 16).replace("T", " ")}` : ""}
                </small>
                <p>{message.body}</p>
              </div>
            ))
          ) : (
            <p>No messages yet.</p>
          )
        ) : (
          <>
            <div className="message">
              <small>Resto · WhatsApp</small>
              <p>Confirming today’s order and delivery window. Please reply with any substitutions.</p>
            </div>
            <div className="message reply">
              <small>{supplier.name}</small>
              <p>Order confirmed. Driver is scheduled and we’ll message again when they leave.</p>
            </div>
          </>
        )}
        <AppButton onClick={() => showToast("Conversation exported")}>
          Export conversation
        </AppButton>
      </section>
      <CommandHint />
    </PageContainer>
  )
}
