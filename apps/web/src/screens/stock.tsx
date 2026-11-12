"use client";

import { useState } from "react";
import { initialApprovals, initialOrders, items as initialItems, orderLineItems, outlets, suppliers, wasteLogs as initialWasteLogs } from "@resto/shared/fixtures";
import { DatabaseHeader } from "@/components/database-header";
import { PageHeader } from "@/components/page-header";
import { SpreadsheetPanel } from "@/components/spreadsheet-panel";
import { type Panel } from "@/lib/navigation";
import { AgentCallout } from "@resto/ui/components/agent-callout";
import { AppButton } from "@resto/ui/components/app-button";
import { MiniLine } from "@resto/ui/components/charts";
import { EmptyState } from "@resto/ui/components/empty-state";
import { PageContainer, CommandHint } from "@resto/ui/components/page-container";
import { Properties } from "@resto/ui/components/properties";
import { Tag } from "@resto/ui/components/tag";

export function CountPage({
  inventory,
  setInventory,
  setOrders,
  setLineItems,
  addWaste,
  showToast,
  openPanel,
  selectedOutlet,
  onOrderLow,
  onSaveCount,
  onSaveWaste,
}: {
  inventory: typeof initialItems
  setInventory: React.Dispatch<React.SetStateAction<typeof initialItems>>
  setOrders: React.Dispatch<React.SetStateAction<typeof initialOrders>>
  setLineItems: React.Dispatch<React.SetStateAction<typeof orderLineItems>>
  addWaste: (entry: typeof initialWasteLogs[number]) => void
  showToast: (t: string) => void
  openPanel: (p: Panel) => void
  selectedOutlet: string
  onOrderLow?: (lines: { itemId: string; qty: number }[]) => Promise<void> | void
  onSaveCount?: (lines: { itemId: string; qty: number }[]) => Promise<void> | void
  onSaveWaste?: (entry: { itemId: string; qty: number; reason: string }) => Promise<void> | void
}) {
  const [area, setArea] = useState("Walk-in")
  const [step, setStep] =
    useState<"home" | "camera" | "review" | "complete" | "listen" | "waste">(
      "home",
    )
  const [transcript, setTranscript] = useState("2 heads romaine, spoiled")
  const [reason, setReason] = useState("Spoiled")
  const [wasteItem, setWasteItem] = useState({ id: "romaine", name: "Romaine", qty: 2, unit: "heads" })
  const activeOutlet = selectedOutlet === "all" ? "deli" : selectedOutlet
  const countItems = inventory
    .filter((item) => item.outlet === activeOutlet || item.outlet === "all")
    .slice()
    .sort((a, b) => a.count / Math.max(a.par, 0.001) - b.count / Math.max(b.par, 0.001))
  const low = countItems.filter((item) => item.count < item.par)
  function addLowToOrder() {
    const lines = low.flatMap((item) => {
      const itemId = item.id.includes(":") ? item.id.split(":")[1]! : item.id
      const qty = item.par - item.count
      return qty > 0 ? [{ itemId, qty }] : []
    })
    if (onOrderLow) {
      void Promise.resolve(onOrderLow(lines)).then(() => showToast("Low items added to the next draft"))
      return
    }
    setOrders((orders) =>
      orders.map((order) =>
        order.id === "freshfields-mar15"
          ? { ...order, value: order.value + 58 }
          : order,
      ),
    )
    setLineItems((lines) => {
      const next = lines.map((line) =>
        line.id === "oat-milk"
          ? { ...line, suggested: line.suggested + 9 }
          : line,
      )
      return next.some((line) => line.id === "spinach")
        ? next
        : [
            ...next,
            {
              id: "spinach",
              item: "Spinach, fresh",
              onHand: 3.2,
              forecast: 5,
              suggested: 2,
              unitPrice: 4.2,
            },
          ]
    })
    showToast("2 low items added to the FreshFields draft")
  }
  function saveWaste() {
    const reasonCode =
      reason === "Over-prep" ? "overprepped" : reason === "Dropped" ? "dropped" : reason === "Plate waste" ? "other" : "spoiled"
    if (onSaveWaste) {
      void Promise.resolve(onSaveWaste({ itemId: wasteItem.id, qty: wasteItem.qty, reason: reasonCode })).then(() => {
        showToast("Waste entry saved")
        setStep("home")
      })
      return
    }
    addWaste({
      id: `w${Date.now()}`,
      item: "Spinach",
      qty: "2 kg",
      reason,
      outlet: activeOutlet,
      loggedBy: "Ana Ruiz",
      value: 17,
      date: "Mar 14",
    })
    showToast("Waste entry saved · Waste Radar updated")
    setStep("home")
  }
  return (
    <PageContainer>
      <PageHeader
        icon="◉"
        title="Count"
        subtitle="Fast stock counts built for the middle of service."
        crumbs={["Stock & Waste", "Count"]}
      >
        <button
          onClick={() => openPanel({ type: "edit", title: "Count history" })}
        >
          History
        </button>
        <button
          onClick={() => openPanel({ type: "edit", title: "Count settings" })}
        >
          •••
        </button>
      </PageHeader>
      {step === "home" && (
        <>
          <Properties
            items={[
              [
                "Outlet",
                outlets.find((outlet) => outlet.id === activeOutlet)?.name,
              ],
              ["Last count", "Today · 10:42 AM"],
              ["Counted by", "Ana Ruiz"],
            ]}
          />
          <div className="area-tabs">
            {["Walk-in", "Dry store", "Bar"].map((tab) => (
              <button
                className={area === tab ? "active" : ""}
                onClick={() => setArea(tab)}
                key={tab}
              >
                {tab}
              </button>
            ))}
          </div>
          <AgentCallout>
            {area} has {countItems.length} priority items due for a count. Oat
            milk and spinach were below par last time.
          </AgentCallout>
          <div className="count-actions">
            <button onClick={() => setStep("camera")}>
              <span>▣</span>
              <div>
                <strong>Start count</strong>
                <small>Use the camera to detect items and quantities</small>
              </div>
            </button>
            <button onClick={() => setStep("listen")}>
              <span>⌁</span>
              <div>
                <strong>Log waste</strong>
                <small>Speak naturally — “2 kg spinach, wilted”</small>
              </div>
            </button>
          </div>
          <section className="database simple-db">
            <h2>Recent counts</h2>
            {[
              "Today · Walk-in · 5 items",
              "Yesterday · Bar · 12 items",
              "Mar 12 · Dry store · 28 items",
            ].map((row) => (
              <button onClick={() => setStep("review")} key={row}>
                <span>{row}</span>
                <Tag tone="green">Complete</Tag>
                <strong>›</strong>
              </button>
            ))}
          </section>
        </>
      )}
      {step === "camera" && (
        <div className="snap-flow">
          <div className="flow-top">
            <button onClick={() => setStep("home")}>← Cancel</button>
            <strong>{area} count</strong>
            <button onClick={() => setStep("review")}>Review</button>
          </div>
          <div className="viewfinder">
            <i className="corner one" />
            <i className="corner two" />
            <span className="detect d1">Spinach · 3.2 kg</span>
            <span className="detect d2">Oat milk · 9</span>
            <span className="detect d3">Avocado · 28</span>
            <small>Keep labels in view</small>
          </div>
          <div className="capture-row">
            <button onClick={() => showToast("Photo library opened")}>▧</button>
            <button className="capture" onClick={() => setStep("review")}>
              <i />
            </button>
            <button className="speak" onClick={() => setStep("listen")}>
              ⌁<small>Speak</small>
            </button>
          </div>
        </div>
      )}
      {step === "review" && (
        <div className="count-review">
          <div className="flow-top">
            <button onClick={() => setStep("camera")}>← Retake</button>
            <strong>Review count</strong>
            <button onClick={() => setStep("complete")}>Done</button>
          </div>
          <AgentCallout>
            I found {countItems.length} items. Check anything highlighted.
          </AgentCallout>
          <div className="count-table">
            <div className="tr th">
              <span>Item</span>
              <span>Count</span>
              <span>Par</span>
              <span>Status</span>
            </div>
            {countItems.map((item) => {
              const status =
                item.count < item.par
                  ? "Low"
                  : item.count > item.par * 1.15
                    ? "Over"
                    : "OK"
              return (
                <div className="tr" key={item.id}>
                  <strong>{item.name}</strong>
                  <input
                    type="number"
                    value={item.count}
                    onChange={(e) =>
                      setInventory((all) =>
                        all.map((x) =>
                          x.id === item.id
                            ? { ...x, count: Number(e.target.value) }
                            : x,
                        ),
                      )
                    }
                  />
                  <span>
                    {item.par} {item.unit}
                  </span>
                  <Tag
                    tone={
                      status === "Low"
                        ? "red"
                        : status === "Over"
                          ? "orange"
                          : "green"
                    }
                  >
                    {status}
                  </Tag>
                </div>
              )
            })}
          </div>
          <div className="flow-actions">
            <AppButton onClick={() => setStep("camera")}>Retake</AppButton>
            <AppButton
              primary
              onClick={() => {
                if (onSaveCount) {
                  const lines = countItems.map((item) => ({
                    itemId: item.id.includes(":") ? item.id.split(":")[1]! : item.id,
                    qty: item.count,
                  }))
                  void Promise.resolve(onSaveCount(lines)).then(() => setStep("complete"))
                  return
                }
                setStep("complete")
              }}
            >
              Count complete
            </AppButton>
          </div>
        </div>
      )}
      {step === "complete" && (
        <div className="count-complete">
          <span>✓</span>
          <h2>Count complete</h2>
          <p>
            {low.length} items are below par and ready to add to the next order.
          </p>
          {low.map((item) => (
            <div key={item.id}>
              <strong>{item.name}</strong>
              <span>
                {item.count} {item.unit} on hand · par {item.par}
              </span>
              <Tag tone="red">
                {item.par - item.count} {item.unit} low
              </Tag>
            </div>
          ))}
          <AppButton primary onClick={addLowToOrder}>
            Add to next order
          </AppButton>
          <AppButton onClick={() => setStep("home")}>Back to Count</AppButton>
        </div>
      )}
      {step === "listen" && (
        <div className="voice-flow">
          <div className="voice-orb">
            ⌁<span>Listening…</span>
          </div>
          <blockquote>“{transcript}”</blockquote>
          <input
            value={transcript}
            onChange={(event) => setTranscript(event.target.value)}
            aria-label="Waste transcript"
          />
          <p>Type it the way you’d say it, for example “2 heads romaine, spoiled”.</p>
          <AppButton
            primary
            onClick={() => {
              const match = /^(\d+(?:\.\d+)?)\s+(\w+)\s+(.+?)(?:,\s*(\w+))?$/.exec(transcript.trim())
              if (match) {
                const qty = Number(match[1])
                const name = (match[3] ?? "").trim()
                const found = inventory.find((item) => item.name.toLowerCase().includes(name.toLowerCase()))
                setWasteItem({
                  id: found ? (found.id.includes(":") ? found.id.split(":")[1]! : found.id) : name.toLowerCase(),
                  name: found?.name ?? name,
                  qty,
                  unit: match[2] ?? found?.unit ?? "",
                })
                const spoken = (match[4] ?? "spoiled").toLowerCase()
                setReason(spoken.startsWith("over") ? "Over-prep" : spoken.startsWith("drop") ? "Dropped" : "Spoiled")
              }
              setStep("waste")
            }}
          >
            Use transcript
          </AppButton>
          <AppButton onClick={() => setStep("home")}>Cancel</AppButton>
        </div>
      )}
      {step === "waste" && (
        <div className="waste-entry">
          <h2>New waste entry</h2>
          <Properties
            items={[
              ["Item", wasteItem.name],
              ["Quantity", `${wasteItem.qty} ${wasteItem.unit}`],
              [
                "Outlet",
                outlets.find((outlet) => outlet.id === activeOutlet)?.name,
              ],
              ["Logged by", "Ana Ruiz"],
            ]}
          />
          <label>Reason</label>
          <div className="reason-picker">
            {["Spoiled", "Over-prep", "Plate waste", "Dropped"].map((item) => (
              <button
                onClick={() => setReason(item)}
                className={reason === item ? "active" : ""}
                key={item}
              >
                {item}
              </button>
            ))}
          </div>
          <div className="flow-actions">
            <AppButton onClick={() => setStep("home")}>Discard</AppButton>
            <AppButton primary onClick={saveWaste}>
              Save entry
            </AppButton>
          </div>
        </div>
      )}
    </PageContainer>
  )
}

export function InventoryPage({
  inventory,
  selectedOutlet,
  navigate,
  openPanel,
}: {
  inventory: typeof initialItems
  selectedOutlet: string
  navigate: (r: string) => void
  openPanel: (p: Panel) => void
}) {
  const [view, setView] = useState("Table")
  const [search, setSearch] = useState("")
  const rows = inventory.filter(
    (item) =>
      (selectedOutlet === "all" ||
        item.outlet === selectedOutlet ||
        item.outlet === "all") &&
      item.name.toLowerCase().includes(search.toLowerCase()),
  )
  return (
    <PageContainer>
      <PageHeader
        icon="▦"
        title="Inventory"
        subtitle="What is on hand, where it is, and what needs attention."
        crumbs={["Stock & Waste", "Inventory"]}
      >
        <button
          onClick={() =>
            openPanel({ type: "new", title: "New inventory item" })
          }
        >
          New item
        </button>
        <button
          onClick={() =>
            openPanel({ type: "edit", title: "Inventory options" })
          }
        >
          •••
        </button>
      </PageHeader>
      <SpreadsheetPanel />
      <Properties
        items={[
          ["Items tracked", inventory.length],
          [
            "Below par",
            <Tag tone="red">
              {inventory.filter((i) => i.status === "Low").length}
            </Tag>,
          ],
          ["Last sync", "Live"],
        ]}
      />
      <section className="database">
        <DatabaseHeader
          title="Inventory"
          views={["Table", "Board"]}
          active={view}
          setActive={setView}
          openPanel={openPanel}
          search={search}
          setSearch={setSearch}
        />
        {rows.length === 0 && (
          <EmptyState
            title="No inventory items found"
            detail="Try another outlet or clear your search."
          />
        )}
        {view === "Table" ? (
          <div className="data-table inventory-table">
            <div className="tr th">
              <span>Item</span>
              <span>Category</span>
              <span>On hand</span>
              <span>Par</span>
              <span>Status</span>
              <span>Unit cost</span>
              <span>Last counted</span>
              <span>Outlet</span>
            </div>
            {rows.map((item) => (
              <button
                className="tr"
                onClick={() => navigate(`item:${item.id}`)}
                key={item.id}
              >
                <strong>{item.name}</strong>
                <span>{item.category}</span>
                <span>
                  {item.count} {item.unit}
                </span>
                <span>{item.par}</span>
                <Tag
                  tone={
                    item.status === "Low"
                      ? "red"
                      : item.status === "Over"
                        ? "orange"
                        : "green"
                  }
                >
                  {item.status}
                </Tag>
                <span>${item.unitCost.toFixed(2)}</span>
                <span>{item.lastCounted}</span>
                <span>
                  {outlets.find((o) => o.id === item.outlet)?.name || "All"}
                </span>
              </button>
            ))}
          </div>
        ) : (
          <div className="inventory-board">
            {["Low", "OK", "Over"].map((status) => (
              <div key={status}>
                <h3>
                  {status}{" "}
                  <b>{rows.filter((i) => i.status === status).length}</b>
                </h3>
                {rows
                  .filter((i) => i.status === status)
                  .map((item) => (
                    <button
                      onClick={() => navigate(`item:${item.id}`)}
                      key={item.id}
                    >
                      <Tag
                        tone={
                          status === "Low"
                            ? "red"
                            : status === "Over"
                              ? "orange"
                              : "green"
                        }
                      >
                        {status}
                      </Tag>
                      <strong>{item.name}</strong>
                      <span>
                        {item.count} {item.unit} · Par {item.par}
                      </span>
                      <small>
                        {outlets.find((o) => o.id === item.outlet)?.name}
                      </small>
                    </button>
                  ))}
              </div>
            ))}
          </div>
        )}
        <button
          className="new-row"
          onClick={() =>
            openPanel({ type: "new", title: "New inventory item" })
          }
        >
          ＋ New
        </button>
      </section>
      <CommandHint />
    </PageContainer>
  )
}

export function ItemPage({
  id,
  inventory,
  navigate,
  openPanel,
}: {
  id: string
  inventory: typeof initialItems
  navigate: (r: string) => void
  openPanel: (p: Panel) => void
}) {
  const item = inventory.find((x) => x.id === id)
  if (!item) {
    return (
      <PageContainer>
        <PageHeader icon="▦" title="Item" subtitle="Loading this stock record." crumbs={["Stock & Waste", "Inventory"]} />
      </PageContainer>
    )
  }
  const supplier = suppliers.find((x) => x.id === item.supplierId)
  const variance = "variance" in item ? (item as { variance?: number | null }).variance : null
  const backup = "backupSupplier" in item ? (item as { backupSupplier?: string | null }).backupSupplier : null
  return (
    <PageContainer>
      <PageHeader
        icon="▦"
        title={item.name}
        subtitle={`${item.category} inventory record.`}
        crumbs={["Stock & Waste", "Inventory", item.name]}
      >
        <button
          onClick={() =>
            openPanel({ type: "edit", title: `Edit ${item.name}` })
          }
        >
          Edit
        </button>
        <button
          onClick={() => openPanel({ type: "edit", title: "Item options" })}
        >
          •••
        </button>
      </PageHeader>
      <Properties
        items={[
          ["On hand", `${item.count} ${item.unit}`],
          ["Par", `${item.par} ${item.unit}`],
          [
            "Status",
            <Tag
              tone={
                item.status === "Low"
                  ? "red"
                  : item.status === "Over"
                    ? "orange"
                    : "green"
              }
            >
              {item.status}
            </Tag>,
          ],
          ["Unit cost", `$${item.unitCost.toFixed(2)}`],
          ["Last variance", variance == null ? "No counted book" : `${variance > 0 ? "+" : ""}${variance} ${item.unit}`],
          ["Backup supplier", backup || "None on file"],
          [
            "Outlet",
            outlets.find((o) => o.id === item.outlet)?.name || "All outlets",
          ],
        ]}
      />
      <div className="item-grid">
        <section>
          <h2>Stock history</h2>
          <MiniLine values={item.history} />
          <div className="chart-labels">
            <span>{variance == null ? "Mar 10" : "Earlier"}</span>
            <span>{variance == null ? "Mar 14" : "Latest"}</span>
          </div>
        </section>
        <section>
          <h2>Supplier</h2>
          {supplier ? (
          <button
            className="supplier-link-card"
            onClick={() => navigate(`supplier:${supplier.id}`)}
          >
            <strong>{supplier.name}</strong>
            <span>
              {supplier.category} · {supplier.lead} lead time
            </span>
            <b>{supplier.reliability}% reliable　›</b>
          </button>
          ) : (
            <p>No supplier is linked to this item, so it stays off the order drafts.</p>
          )}
        </section>
      </div>
      <AgentCallout>
        {item.status === "Low"
          ? `${item.name} is below par. Add ${item.par - item.count} ${item.unit} to the next supplier order.`
          : `${item.name} is within the range you set. No action is needed.`}
      </AgentCallout>
      <CommandHint />
    </PageContainer>
  )
}

export function WastePage({
  logs,
  approvals: _approvals,
  setApprovals: _setApprovals,
  showToast,
  openPanel,
  selectedOutlet,
  riskItems,
  callout,
  onAct,
  breakdown,
}: {
  logs: typeof initialWasteLogs
  approvals: typeof initialApprovals
  setApprovals: React.Dispatch<React.SetStateAction<typeof initialApprovals>>
  showToast: (t: string) => void
  openPanel: (p: Panel) => void
  selectedOutlet: string
  riskItems?: [string, string, string, string, string, string?][]
  callout?: string
  onAct?: (insightId: string) => Promise<string | void> | string | void
  breakdown?: {
    byOutlet: { name: string; cost: number }[]
    byReason: { reason: string; cost: number }[]
    byWeek: { week: string; cost: number }[]
  }
}) {
  const [special, setSpecial] = useState(false)
  const [promote, setPromote] = useState(true)
  const risk = riskItems ?? [
    ["Spinach", "1 day", "$84", "Make a special", "deli"],
    ["Strawberries", "2 days", "$68", "Promote to fans", "roadhouse"],
    ["Salmon portions", "1 day", "$54", "Transfer", "roadhouse"],
    ["Avocado", "3 days", "$42", "Lower par", "deli"],
    ["Croissants", "Today", "$36", "Cut prep", "roadhouse"],
  ]
  const visibleRisk =
    selectedOutlet === "all"
      ? risk
      : risk.filter((item) => item[4] === selectedOutlet)
  const visibleLogs =
    selectedOutlet === "all"
      ? logs
      : logs.filter((log) => log.outlet === selectedOutlet)
  function action(name: string, insightId?: string) {
    if (insightId && onAct) {
      void Promise.resolve(onAct(insightId)).then(
        (summary) => showToast(summary || name),
        (error: unknown) => showToast(error instanceof Error ? error.message : "Could not take that action"),
      )
      return
    }
    if (name === "Make a special") setSpecial(true)
    else showToast(`${name} noted`)
  }
  return (
    <PageContainer>
      <PageHeader
        icon="♧"
        title="Waste Radar"
        subtitle="Find the leaks before they hit your margin."
        crumbs={["Stock & Waste", "Waste Radar"]}
      >
        <button onClick={() => openPanel({ type: "new", title: "Log waste" })}>
          Log waste
        </button>
        <button
          onClick={() => openPanel({ type: "edit", title: "Waste settings" })}
        >
          •••
        </button>
      </PageHeader>
      <Properties
        items={[
          ["Period", "Mar 8–14"],
          [
            "Outlet",
            outlets.find((outlet) => outlet.id === selectedOutlet)?.name ||
              "All outlets",
          ],
          [
            "Waste",
            <Tag tone="red">
              ${visibleLogs.reduce((sum, log) => sum + log.value, 0)} · 2.1%
            </Tag>,
          ],
        ]}
      />
      <AgentCallout>
        {callout ??
          "Spinach at Deli is this week’s biggest leak: $84 at risk. Turn it into a lunch special today and cut tomorrow’s prep by 20%."}
      </AgentCallout>
      <section className="database">
        <div className="database-title">
          <span>▦</span>
          <h2>Use it or lose it</h2>
        </div>
        <div className="risk-table">
          <div className="tr th">
            <span>Item</span>
            <span>Days left</span>
            <span>$ at risk</span>
            <span>Suggested action</span>
          </div>
          {visibleRisk.map((r, i) => (
            <div className="tr" key={r[0]}>
              <strong>{r[0]}</strong>
              <Tag tone={i < 2 ? "red" : "yellow"}>{r[1]}</Tag>
              <span>{r[2]}</span>
              <button onClick={() => action(r[3], r[5])}>
                <Tag tone={i === 0 ? "green" : "blue"}>{r[3]}</Tag>
              </button>
            </div>
          ))}
        </div>
      </section>
      <div className="waste-charts">
        <section>
          <h2>Waste by week</h2>
          <MiniLine values={breakdown ? breakdown.byWeek.map((row) => row.cost) : [620, 580, 535, 568, 486, 412]} />
          <div className="chart-labels">
            <span>{breakdown?.byWeek[0]?.week ?? "Feb 5"}</span>
            <span>{breakdown?.byWeek.at(-1)?.week ?? "Mar 14"}</span>
          </div>
        </section>
        <section>
          <h2>Waste by outlet</h2>
          <div className="bar-chart">
            {(breakdown
              ? breakdown.byOutlet.map((row) => [row.name, row.cost] as const)
              : ([["Deli", 74], ["Roadhouse", 88]] as const)
            ).map(([name, value]) => (
              <div key={name}>
                <i
                  style={{
                    height: `${breakdown ? Math.max(8, Math.round((Number(value) / Math.max(...breakdown.byOutlet.map((row) => row.cost), 1)) * 100)) : value}%`,
                  }}
                />
                <span>{name}</span>
              </div>
            ))}
          </div>
        </section>
        {breakdown ? (
          <section>
            <h2>Waste by reason</h2>
            {breakdown.byReason.map((row) => (
              <div key={row.reason}>
                <span>{row.reason}</span>
                <strong>${row.cost.toFixed(2)}</strong>
              </div>
            ))}
          </section>
        ) : null}
      </div>
      <section className="top-waste">
        <h2>Top 5 wasted items</h2>
        {visibleLogs.slice(0, 5).map((log, i) => (
          <div key={log.id}>
            <span>
              {i + 1}. {log.item}
              <small>
                {log.reason} · {outlets.find((o) => o.id === log.outlet)?.name}
              </small>
            </span>
            <strong>${log.value}</strong>
          </div>
        ))}
      </section>
      <CommandHint />
      {special && (
        <div className="panel-backdrop" onMouseDown={() => setSpecial(false)}>
          <aside
            className="side-panel special-panel"
            onMouseDown={(e) => e.stopPropagation()}
          >
            <header>
              <span>Suggested special</span>
              <button onClick={() => setSpecial(false)}>×</button>
            </header>
            <div className="panel-body">
              <div className="dish-placeholder">Dish image</div>
              <Tag type tone="green">
                MAKE A SPECIAL
              </Tag>
              <h2>Spinach, feta & herb toast</h2>
              <p>
                Uses 4 kg of at-risk spinach, sourdough, feta, and herbs already
                on hand.
              </p>
              <Properties
                items={[
                  ["Suggested price", "$14.50"],
                  ["Food cost", "27%"],
                  ["Est. portions", "32"],
                ]}
              />
              <label className="switch">
                <span>Also promote to customers who like this</span>
                <input
                  type="checkbox"
                  checked={promote}
                  onChange={() => setPromote(!promote)}
                />
              </label>
            </div>
            <footer>
              <AppButton onClick={() => setSpecial(false)}>Cancel</AppButton>
              <AppButton
                primary
                onClick={() => {
                  showToast(
                    promote
                      ? "Special created · campaign draft added"
                      : "Special created",
                  )
                  setSpecial(false)
                }}
              >
                Create special
              </AppButton>
            </footer>
          </aside>
        </div>
      )}
    </PageContainer>
  )
}
