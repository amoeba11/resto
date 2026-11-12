"use client";

import { useEffect, useState } from "react";
import { initialOrders, invoices, outlets, staff, suppliers, timesheets as initialTimesheets } from "@resto/shared/fixtures";
import { DatabaseHeader } from "@/components/database-header";
import { PageHeader } from "@/components/page-header";
import { type Panel } from "@/lib/navigation";
import { usePnl } from "@/lib/api";
import { AgentCallout } from "@resto/ui/components/agent-callout";
import { AppButton } from "@resto/ui/components/app-button";
import { EmptyState } from "@resto/ui/components/empty-state";
import { PageContainer, CommandHint } from "@resto/ui/components/page-container";
import { Properties } from "@resto/ui/components/properties";
import { Tag } from "@resto/ui/components/tag";
import { Toggle } from "@resto/ui/components/toggle";

function sparkline(values: number[], width: number, height: number) {
  const min = Math.min(...values)
  const max = Math.max(...values)
  const span = Math.max(max - min, 1)
  return values
    .map((value, index) => {
      const x = values.length === 1 ? width / 2 : (index / (values.length - 1)) * width
      const y = height - 16 - ((value - min) / span) * (height - 36)
      return `${x},${y}`
    })
    .join(" ")
}

export function PnlPage({
  selectedOutlet,
  openPanel,
  foodCost,
  statement,
}: {
  selectedOutlet: string
  openPanel: (p: Panel) => void
  foodCost: number
  statement?: {
    revenue: number
    cogs: number
    waste: number
    gross: number
    foodCostPct: number
  revenueChangePct: number
  priorRevenue?: number
  priorCogs?: number
  commentary?: string
  covers?: number
  note: string
  }
}) {
  const [period, setPeriod] = useState("This month")
  const [outlet, setOutlet] = useState(selectedOutlet)
  useEffect(() => setOutlet(selectedOutlet), [selectedOutlet])
  const days = period === "This week" ? 7 : 28
  const pnlQuery = usePnl(outlet, days)
  const denied = pnlQuery.error instanceof Error ? pnlQuery.error.message : null
  const live = denied ? undefined : pnlQuery.data ?? (days === 7 ? statement : undefined)
  const money = (n: number) => `$${Math.round(n).toLocaleString()}`
  const pct = (n: number) => `${n > 0 ? "+" : ""}${n.toFixed(1)}%`
  const rows = live
    ? [
        ["Revenue", money(live.revenue), pct(live.revenueChangePct)],
        ["COGS", money(live.cogs), `${live.foodCostPct.toFixed(1)}% of sales`],
        ["Waste", money(live.waste), "Logged, not in COGS"],
        ["Gross profit", money(live.gross), "After food"],
      ]
    : [
        ["Revenue", "$184,620", "+8.4%"],
        ["COGS", `$${Math.round(184620 * (foodCost / 100)).toLocaleString()}`, foodCost < 29.4 ? "−0.3%" : "+5.1%"],
        ["Labor", "$50,216", "+9.8%"],
        ["Operating expenses", "$42,180", "+2.2%"],
        ["Net profit", "$37,945", "+12.6%"],
      ]
  const shownFood = live?.foodCostPct ?? foodCost
  const stats = live
    ? [
        ["Revenue", money(live.revenue), pct(live.revenueChangePct)],
        ["Food cost", `${live.foodCostPct.toFixed(1)}%`, "of sales"],
        ["Waste", money(live.waste), "logged"],
        ["Gross profit", money(live.gross), "after food"],
      ]
    : [
        ["Revenue", "$184.6k", "+8.4%"],
        ["Food cost", `${foodCost.toFixed(1)}%`, `${foodCost < 29.4 ? "−1.5%" : "−1.2%"}`],
        ["Labor cost", "27.2%", "+0.4%"],
        ["Prime cost", "56.6%", "−0.8%"],
        ["Net margin", "20.6%", "+1.1%"],
      ]
  if (denied) {
    return (
      <PageContainer>
        <PageHeader
          icon="$"
          title="P&L"
          subtitle="A clear view of margin across Zingerman's."
          crumbs={["Finance", "P&L"]}
        />
        <p>{denied}</p>
      </PageContainer>
    )
  }
  return (
    <PageContainer>
      <PageHeader
        icon="$"
        title="P&L"
        subtitle="A clear view of margin across Zingerman's."
        crumbs={["Finance", "P&L"]}
      >
        <button
          onClick={() => openPanel({ type: "edit", title: "Export P&L" })}
        >
          Export
        </button>
        <button
          onClick={() => openPanel({ type: "edit", title: "P&L settings" })}
        >
          •••
        </button>
      </PageHeader>
      <div className="finance-filters">
        <label>
          Period
          <select value={period} onChange={(e) => setPeriod(e.target.value)}>
            <option>This week</option>
            <option>This month</option>
            <option>Custom</option>
          </select>
        </label>
        <label>
          Outlet
          <select value={outlet} onChange={(e) => setOutlet(e.target.value)}>
            <option value="all">All outlets</option>
            {outlets.slice(1).map((o) => (
              <option value={o.id} key={o.id}>
                {o.name}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="finance-stats">
        {stats.map((stat) => (
          <button
            onClick={() =>
              openPanel({ type: "edit", title: `${stat[0]} detail` })
            }
            key={stat[0]}
          >
            <span>{stat[0]}</span>
            <strong>{stat[1]}</strong>
            <small>{stat[2]} vs last period</small>
          </button>
        ))}
      </div>
      <AgentCallout>
        {live
          ? `${live.commentary ?? `Last 7 days brought in ${money(live.revenue)} across ${(live.covers ?? 0).toLocaleString()} covers.`} Food cost is ${shownFood.toFixed(1)}% of sales. ${live.note}`
          : `Revenue grew 8.4%, led by weekend brunch. Labor grew faster than sales at Roadhouse, but matched delivery invoices moved food cost to ${foodCost.toFixed(1)}% and kept net margin above last month.`}
      </AgentCallout>
      <section className="pnl-grid">
        <div>
          <h2>Profit & loss</h2>
          <div className="pnl-table">
            <div className="tr th">
              <span>Account</span>
              <span>{period}</span>
              <span>vs last period</span>
            </div>
            {rows.map((row) => (
              <button
                className="tr"
                onClick={() =>
                  openPanel({ type: "edit", title: `${row[0]} breakdown` })
                }
                key={row[0]}
              >
                <strong>{row[0]}</strong>
                <span>{row[1]}</span>
                <Tag
                  tone={
                    row[2].startsWith("+") &&
                    row[0] !== "Revenue" &&
                    row[0] !== "Net profit"
                      ? "orange"
                      : "green"
                  }
                >
                  {row[2]}
                </Tag>
              </button>
            ))}
          </div>
        </div>
        <div>
          <h2>Revenue & cost trend</h2>
          <div className="trend-chart">
            <svg viewBox="0 0 420 190">
              <line x1="0" y1="170" x2="420" y2="170" />
              <polyline
                className="revenue"
                points={
                  live?.priorRevenue != null
                    ? sparkline([live.priorRevenue, live.revenue], 420, 160)
                    : "0,110 70,98 140,103 210,72 280,82 350,48 420,34"
                }
              />
              <polyline
                className="cost"
                points={
                  live?.priorCogs != null
                    ? sparkline([live.priorCogs, live.cogs], 420, 160)
                    : "0,142 70,139 140,135 210,122 280,119 350,105 420,98"
                }
              />
            </svg>
            <div>
              <span>
                <i className="rev" />
                Revenue
              </span>
              <span>
                <i />
                Costs
              </span>
            </div>
          </div>
        </div>
      </section>
      <CommandHint />
    </PageContainer>
  )
}

export function InvoicesPage({
  records,
  selectedOutlet,
  navigate,
  openPanel,
}: {
  records: typeof invoices
  selectedOutlet: string
  navigate: (r: string) => void
  openPanel: (p: Panel) => void
}) {
  const [view, setView] = useState("Table")
  const [search, setSearch] = useState("")
  const visible = records.filter((invoice) => {
    const supplier = suppliers.find((s) => s.id === invoice.supplierId)!
    const order = initialOrders.find((item) => item.id === invoice.orderId)
    return (
      supplier.name.toLowerCase().includes(search.toLowerCase()) &&
      (selectedOutlet === "all" ||
        order?.outlet === selectedOutlet ||
        order?.outlet === "all")
    )
  })
  const tone = (status: string) =>
    status === "Matched" ? "green" : status === "Missing" ? "red" : "orange"
  return (
    <PageContainer>
      <PageHeader
        icon="▧"
        title="Invoices"
        subtitle="Match every supplier bill to what was ordered and delivered."
        crumbs={["Finance", "Invoices"]}
      >
        <button
          onClick={() => openPanel({ type: "new", title: "Upload invoice" })}
        >
          Upload
        </button>
        <button
          onClick={() => openPanel({ type: "edit", title: "Invoice settings" })}
        >
          •••
        </button>
      </PageHeader>
      <Properties
        items={[
          [
            "This month",
            `$${records.reduce((sum, r) => sum + r.amount, 0).toLocaleString()}`,
          ],
          ["Matched", records.filter((r) => r.status === "Matched").length],
          [
            "Needs review",
            <Tag tone="orange">
              {records.filter((r) => r.status !== "Matched").length}
            </Tag>,
          ],
        ]}
      />
      <AgentCallout>
        Three invoices need review. Coastal Dairy billed $6 above the agreed oat
        milk price, and Baker & Co. billed four extra croissants.
      </AgentCallout>
      <section className="database">
        <DatabaseHeader
          title="Invoices"
          views={["Table"]}
          active={view}
          setActive={setView}
          openPanel={openPanel}
          search={search}
          setSearch={setSearch}
        />
        {visible.length === 0 && (
          <EmptyState
            title="No invoices found"
            detail="Try another outlet or clear your search."
          />
        )}
        <div className="data-table invoice-table">
          <div className="tr th">
            <span>Supplier</span>
            <span>Invoice #</span>
            <span>Date</span>
            <span>Amount</span>
            <span>Matched order</span>
            <span>Match status</span>
          </div>
          {visible.map((invoice) => (
            <button
              className="tr"
              onClick={() => navigate(`invoice:${invoice.id}`)}
              key={invoice.id}
            >
              <strong>
                {suppliers.find((s) => s.id === invoice.supplierId)?.name}
              </strong>
              <span>{invoice.number}</span>
              <span>{invoice.date}</span>
              <span>${invoice.amount.toLocaleString()}</span>
              <span>{invoice.orderId || "—"}</span>
              <Tag tone={tone(invoice.status)}>{invoice.status}</Tag>
            </button>
          ))}
        </div>
        <button
          className="new-row"
          onClick={() => openPanel({ type: "new", title: "Upload invoice" })}
        >
          ＋ New
        </button>
      </section>
      <CommandHint />
    </PageContainer>
  )
}

export function InvoicePage({
  id,
  records,
  setRecords,
  showToast,
  openPanel,
}: {
  id: string
  records: typeof invoices
  setRecords: React.Dispatch<React.SetStateAction<typeof invoices>>
  showToast: (t: string) => void
  openPanel: (p: Panel) => void
}) {
  const invoice = records.find((r) => r.id === id) || records[0]
  const supplier = suppliers.find((s) => s.id === invoice.supplierId)!
  const mismatch = invoice.status !== "Matched"
  function accept() {
    setRecords((all) =>
      all.map((r) => (r.id === invoice.id ? { ...r, status: "Matched" } : r)),
    )
    showToast("Invoice accepted and marked as matched")
  }
  return (
    <PageContainer wide>
      <PageHeader
        icon="▧"
        title={`${supplier.name} · ${invoice.number}`}
        subtitle="Invoice extraction compared with the order and delivery check."
        crumbs={["Finance", "Invoices", invoice.number]}
      >
        <button
          onClick={() => openPanel({ type: "edit", title: "Download invoice" })}
        >
          Download
        </button>
        <button
          onClick={() => openPanel({ type: "edit", title: "Invoice options" })}
        >
          •••
        </button>
      </PageHeader>
      <Properties
        items={[
          ["Supplier", supplier.name],
          ["Date", invoice.date],
          ["Amount", `$${invoice.amount.toFixed(2)}`],
          ["Matched order", invoice.orderId || "Missing"],
          [
            "Status",
            <Tag tone={mismatch ? "orange" : "green"}>{invoice.status}</Tag>,
          ],
        ]}
      />
      {mismatch && (
        <AgentCallout>
          Billed $54 for oat milk, agreed $48. The delivered quantity matches,
          but the unit price is $0.34 higher on 18 cartons.
        </AgentCallout>
      )}
      <div className="invoice-compare">
        <div className="invoice-image">
          <span>{supplier.name}</span>
          <h2>INVOICE</h2>
          <p>
            {invoice.number} · {invoice.date}
          </p>
          <div />
          <strong>Total　${invoice.amount.toFixed(2)}</strong>
          <small>Scanned invoice image</small>
        </div>
        <div>
          <h2>Extracted line items</h2>
          <div className="invoice-lines">
            <div className="tr th">
              <span>Item</span>
              <span>Invoice</span>
              <span>Agreed</span>
              <span>Delivered</span>
            </div>
            {[
              ["Whole milk", "$68", "$68", "18"],
              ["Oat milk", "$54", "$48", "18"],
              ["Heavy cream", "$42", "$42", "10"],
              ["Salted butter", "$38", "$38", "10"],
            ].map((row, i) => (
              <div
                className={`tr ${i === 1 && mismatch ? "mismatch" : ""}`}
                key={row[0]}
              >
                {row.map((value, column) => (
                  <span key={column}>{value}</span>
                ))}
              </div>
            ))}
          </div>
          {mismatch && (
            <div className="invoice-actions">
              <AppButton
                onClick={() =>
                  openPanel({
                    type: "edit",
                    title: `Draft credit request to ${supplier.name}`,
                    body: "Hi Marco — invoice CD-1048 bills oat milk at $3.00 per carton. We agreed $2.66. Please issue a $6 credit.",
                  })
                }
              >
                Request credit
              </AppButton>
              <AppButton primary onClick={accept}>
                Accept
              </AppButton>
            </div>
          )}
        </div>
      </div>
      <Toggle label="Comparison details">
        <p className="toggle-copy">
          Compared against purchase order {invoice.orderId || "not found"}, the
          confirmed supplier message, and Ana’s delivery check.
        </p>
      </Toggle>
      <CommandHint />
    </PageContainer>
  )
}

export function PayrollPage({
  records,
  showToast,
  openPanel,
  selectedOutlet,
}: {
  records: typeof initialTimesheets
  showToast: (t: string) => void
  openPanel: (p: Panel) => void
  selectedOutlet: string
}) {
  const [confirm, setConfirm] = useState(false)
  const [sent, setSent] = useState(false)
  const rows = records
    .map((record) => {
      const person = staff.find((p) => p.id === record.staffId)!
      return {
        ...record,
        person,
        tips: person.role === "FOH" || person.role === "Barista" ? 284 : 0,
        gross:
          record.actual * person.rate + record.overtime * person.rate * 0.5,
      }
    })
    .filter(
      (record) =>
        selectedOutlet === "all" || record.person.outlet === selectedOutlet,
    )
  const hours = rows.reduce((sum, row) => sum + row.actual, 0)
  const gross = rows.reduce((sum, row) => sum + row.gross + row.tips, 0)
  return (
    <PageContainer>
      <PageHeader
        icon="◎"
        title="Payroll"
        subtitle="Approved time, tips, and gross pay ready for payroll."
        crumbs={["Finance", "Payroll"]}
      >
        <button
          onClick={() => openPanel({ type: "edit", title: "Payroll export" })}
        >
          Export
        </button>
        <button
          onClick={() => openPanel({ type: "edit", title: "Payroll settings" })}
        >
          •••
        </button>
      </PageHeader>
      <div className="pay-period">
        <div>
          <Tag type tone="grey">
            FINANCE
          </Tag>
          <h2>Mar 11–17 payroll</h2>
          <p>Pay date · Friday, March 22</p>
        </div>
        <Properties
          items={[
            ["Total hours", `${hours.toFixed(1)}h`],
            [
              "Gross pay",
              `$${gross.toLocaleString(undefined, { maximumFractionDigits: 0 })}`,
            ],
            [
              "Status",
              <Tag tone={sent ? "green" : "yellow"}>
                {sent ? "Sent" : "Ready for review"}
              </Tag>,
            ],
          ]}
        />
      </div>
      <AgentCallout>
        Leo has 4.5 overtime hours and two timesheets are still pending
        approval. Review these before sending payroll.
      </AgentCallout>
      <div className="payroll-warnings">
        <button
          onClick={() =>
            openPanel({ type: "edit", title: "Leo Park overtime" })
          }
        >
          <Tag type tone="purple">
            LABOR
          </Tag>
          <span>Leo Park · 4.5 overtime hours</span>
          <b>Review ›</b>
        </button>
        <button
          onClick={() =>
            openPanel({ type: "edit", title: "Pending timesheets" })
          }
        >
          <Tag type tone="grey">
            FINANCE
          </Tag>
          <span>2 timesheets pending approval</span>
          <b>Review ›</b>
        </button>
      </div>
      <section className="database">
        <div className="database-title">
          <span>▦</span>
          <h2>Payroll by staff</h2>
        </div>
        <div className="data-table payroll-table">
          <div className="tr th">
            <span>Staff</span>
            <span>Hours</span>
            <span>Rate</span>
            <span>Overtime</span>
            <span>Tips</span>
            <span>Gross</span>
          </div>
          {rows.map((row) => (
            <button
              className="tr"
              onClick={() =>
                openPanel({
                  type: "edit",
                  title: `${row.person.name} payroll detail`,
                })
              }
              key={row.id}
            >
              <strong>{row.person.name}</strong>
              <span>{row.actual}h</span>
              <span>${row.person.rate}/hr</span>
              <span>{row.overtime ? `${row.overtime}h` : "—"}</span>
              <span>${row.tips}</span>
              <strong>${row.gross.toFixed(2)}</strong>
            </button>
          ))}
        </div>
      </section>
      <div className="payroll-send">
        <AppButton primary disabled={sent} onClick={() => setConfirm(true)}>
          {sent ? "Sent to Gusto" : "Send to Gusto"}
        </AppButton>
      </div>
      <CommandHint />
      {confirm && (
        <div className="modal-backdrop" onMouseDown={() => setConfirm(false)}>
          <div
            className="confirm-modal"
            onMouseDown={(e) => e.stopPropagation()}
          >
            <Tag type tone="grey">
              FINANCE
            </Tag>
            <h2>Send payroll to Gusto?</h2>
            <p>
              This will send {hours.toFixed(1)} approved hours and $
              {gross.toLocaleString(undefined, { maximumFractionDigits: 0 })} in
              gross pay for {rows.length} staff.
            </p>
            <div>
              <AppButton onClick={() => setConfirm(false)}>Cancel</AppButton>
              <AppButton
                primary
                onClick={() => {
                  setSent(true)
                  setConfirm(false)
                  showToast("Payroll sent to Gusto")
                }}
              >
                Confirm & send
              </AppButton>
            </div>
          </div>
        </div>
      )}
    </PageContainer>
  )
}
