"use client";

import { useRef, useState } from "react";
import { initialApprovals, outlets, roles, type ApprovalStatus, type ApprovalType } from "@resto/shared/fixtures";
import { DatabaseHeader } from "@/components/database-header";
import { PageHeader } from "@/components/page-header";
import { type Panel } from "@/lib/navigation";
import { AgentCallout } from "@resto/ui/components/agent-callout";
import { AppButton } from "@resto/ui/components/app-button";
import { PageContainer, CommandHint } from "@resto/ui/components/page-container";
import { Properties } from "@resto/ui/components/properties";
import { Tag } from "@resto/ui/components/tag";
import { Toggle } from "@resto/ui/components/toggle";

export function Home({
  approvals,
  role,
  updateApproval,
  openRecord,
  navigate,
  openPanel,
  foodCost,
  selectedOutlet,
}: {
  approvals: typeof initialApprovals
  role: typeof roles[number]
  updateApproval: (id: string, s: ApprovalStatus) => void
  openRecord: (a: typeof initialApprovals[number]) => void
  navigate: (r: string) => void
  openPanel: (p: Panel) => void
  foodCost: number
  selectedOutlet: string
}) {
  const [view, setView] = useState("List")
  const [search, setSearch] = useState("")
  return (
    <PageContainer>
      <PageHeader
        icon="☀️"
        title={`Good morning, ${role.greeting}`}
        subtitle="Here’s what changed while you were away."
        crumbs={["Today", "Home"]}
      >
        <button
          onClick={() =>
            openPanel({ type: "edit", title: "Share morning brief" })
          }
        >
          Share
        </button>
        <button
          onClick={() => openPanel({ type: "edit", title: "Page options" })}
        >
          •••
        </button>
      </PageHeader>
      <Properties
        items={[
          ["Date", "Thursday, March 14"],
          [
            "Outlets",
            outlets.find((outlet) => outlet.id === selectedOutlet)?.name ||
              (role.id === "leila" ? "Downtown" : "All outlets"),
          ],
          ["Needs you", <Tag tone="red">{approvals.length} approvals</Tag>],
        ]}
      />
      <AgentCallout>
        Downtown is set for a busier lunch. I raised its produce draft by 8%.
        Riverside’s avocado price jumped, so I found an approved backup. Waste
        is down at three outlets.
      </AgentCallout>
      <div className="stats">
        <button onClick={() => navigate("pnl")}>
          <span>Food cost</span>
          <strong>{foodCost.toFixed(1)}%</strong>
          <small className="positive">
            ↓ {(30.6 - foodCost).toFixed(1)}% vs last week
          </small>
        </button>
        <button onClick={() => navigate("waste")}>
          <span>Waste this week</span>
          <strong>$412</strong>
          <small className="negative">↑ $38 needs attention</small>
        </button>
        <button onClick={() => navigate("orders")}>
          <span>Orders in transit</span>
          <strong>3</strong>
          <small>Next arrives 10:30 AM</small>
        </button>
      </div>
      <Toggle label="Done for you" count={6}>
        <ul className="done-list">
          <li>Confirmed Baker & Co. delivery</li>
          <li>Lowered Midtown salmon par by 4</li>
          <li>Sent supplier follow-up to FreshFields</li>
          <li>Checked Airport invoice totals</li>
          <li>Updated Riverside Friday forecast</li>
          <li>Closed completed matcha campaign</li>
        </ul>
      </Toggle>
      <section className="database">
        <DatabaseHeader
          title="Needs your approval"
          views={["List", "Table"]}
          active={view}
          setActive={setView}
          openPanel={openPanel}
          search={search}
          setSearch={setSearch}
        />
        <ApprovalList
          approvals={approvals.filter((a) =>
            a.title.toLowerCase().includes(search.toLowerCase()),
          )}
          updateApproval={updateApproval}
          openRecord={openRecord}
          table={view === "Table"}
        />
        <button
          className="new-row"
          onClick={() =>
            openPanel({ type: "new", title: "New approval request" })
          }
        >
          ＋ New
        </button>
      </section>
      <CommandHint />
    </PageContainer>
  )
}

export function ApprovalList({
  approvals,
  updateApproval,
  openRecord,
  table = false,
}: {
  approvals: typeof initialApprovals
  updateApproval: (id: string, s: ApprovalStatus) => void
  openRecord: (a: typeof initialApprovals[number]) => void
  table?: boolean
}) {
  const [openWhy, setOpenWhy] = useState<string[]>([])
  const touchStart = useRef<{ id: string; x: number } | null>(null)
  const tone: Record<ApprovalType, string> = {
    ORDERING: "blue",
    PRICE: "orange",
    CAMPAIGN: "green",
    WASTE: "brown",
    LABOR: "purple",
    FINANCE: "grey",
  }
  return (
    <div className={`approval-list ${table ? "table-view" : ""}`}>
      {approvals.length === 0 && (
        <div className="empty-inline">No approvals in this view.</div>
      )}
      {approvals.map((item) => (
        <article
          className="approval-row"
          key={item.id}
          onTouchStart={(event) =>
            (touchStart.current = {
              id: item.id,
              x: event.touches[0].clientX,
            })
          }
          onTouchEnd={(event) => {
            if (!touchStart.current || touchStart.current.id !== item.id) return
            const distance =
              event.changedTouches[0].clientX - touchStart.current.x
            if (distance > 60) updateApproval(item.id, "approved")
            if (distance < -60) updateApproval(item.id, "skipped")
            touchStart.current = null
          }}
        >
          <div className="approval-copy">
            <Tag type tone={tone[item.type]}>
              {item.type}
            </Tag>
            <div>
              <button className="record-title" onClick={() => openRecord(item)}>
                {item.title}
              </button>
              <span>{item.reason}</span>
              <button
                className={`why-button ${
                  openWhy.includes(item.id) ? "open" : ""
                }`}
                onClick={() =>
                  setOpenWhy(
                    openWhy.includes(item.id)
                      ? openWhy.filter((x) => x !== item.id)
                      : [...openWhy, item.id],
                  )
                }
              >
                <b>▸</b> Why?
              </button>
              {openWhy.includes(item.id) && (
                <p>
                  Based on current stock, the 7-day demand forecast, supplier
                  minimums, and the limits you approved.
                </p>
              )}
            </div>
          </div>
          <strong className="approval-value">{item.value}</strong>
          <div className="row-actions">
            <AppButton
              primary
              onClick={() => updateApproval(item.id, "approved")}
            >
              Approve
            </AppButton>
            <button onClick={() => openRecord(item)}>Edit</button>
            <button onClick={() => updateApproval(item.id, "skipped")}>
              Skip
            </button>
          </div>
        </article>
      ))}
    </div>
  )
}

export function ApprovalsPage({
  approvals,
  selectedOutlet,
  updateApproval,
  openRecord,
  openPanel,
}: {
  approvals: typeof initialApprovals
  selectedOutlet: string
  updateApproval: (id: string, s: ApprovalStatus) => void
  openRecord: (a: typeof initialApprovals[number]) => void
  openPanel: (p: Panel) => void
}) {
  const [view, setView] = useState("List")
  const [type, setType] = useState("ALL")
  const [search, setSearch] = useState("")
  const pendingTotal = approvals.filter(
    (a) =>
      a.status === "pending" &&
      (selectedOutlet === "all" ||
        a.outlet === selectedOutlet ||
        a.outlet === "all"),
  ).length
  const current = approvals.filter(
    (a) =>
      a.status === "pending" &&
      (type === "ALL" || a.type === type) &&
      (selectedOutlet === "all" ||
        a.outlet === selectedOutlet ||
        a.outlet === "all"),
  )
  const history = approvals.filter((a) => a.status === "approved")
  return (
    <PageContainer>
      <PageHeader
        icon="✓"
        title="Approvals"
        subtitle="The decisions waiting for you, in one place."
        crumbs={["Today", "Approvals"]}
      >
        <button
          onClick={() => openPanel({ type: "edit", title: "Approval rules" })}
        >
          Rules
        </button>
        <button
          onClick={() =>
            openPanel({ type: "edit", title: "Approval page options" })
          }
        >
          •••
        </button>
      </PageHeader>
      <Properties
        items={[
          ["Pending", <Tag tone="red">{pendingTotal} need you</Tag>],
          ["Approved today", history.length],
          ["Owner", "Daniel Brooks"],
        ]}
      />
      <div className="filter-chips">
        {[
          "ALL",
          "ORDERING",
          "PRICE",
          "CAMPAIGN",
          "WASTE",
          "LABOR",
          "FINANCE",
        ].map((item) => (
          <button
            className={type === item ? "active" : ""}
            onClick={() => setType(item)}
            key={item}
          >
            {item}
          </button>
        ))}
      </div>
      <section className="database">
        <DatabaseHeader
          title="Needs your approval"
          views={["List", "Table"]}
          active={view}
          setActive={setView}
          openPanel={openPanel}
          search={search}
          setSearch={setSearch}
        />
        <ApprovalList
          approvals={current.filter((a) =>
            a.title.toLowerCase().includes(search.toLowerCase()),
          )}
          updateApproval={updateApproval}
          openRecord={openRecord}
          table={view === "Table"}
        />
        <button
          className="new-row"
          onClick={() =>
            openPanel({ type: "new", title: "New approval request" })
          }
        >
          ＋ New
        </button>
      </section>
      <section className="history">
        <h2>Approved today</h2>
        {history.length ? (
          history.map((item) => (
            <button onClick={() => openRecord(item)} key={item.id}>
              <span>✓　{item.title}</span>
              <small>{item.value}　·　Today</small>
            </button>
          ))
        ) : (
          <p>No approvals completed yet.</p>
        )}
      </section>
      <CommandHint />
    </PageContainer>
  )
}
