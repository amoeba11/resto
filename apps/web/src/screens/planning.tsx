"use client";

import { useEffect, useState } from "react";
import { insightFeed, outlets, prepItems, dishes } from "@resto/shared/fixtures";
import { PageHeader } from "@/components/page-header";
import { type Panel } from "@/lib/navigation";
import { AgentCallout } from "@resto/ui/components/agent-callout";
import { AppButton } from "@resto/ui/components/app-button";
import { MiniLine } from "@resto/ui/components/charts";
import { PageContainer, CommandHint } from "@resto/ui/components/page-container";
import { Properties } from "@resto/ui/components/properties";
import { Tag } from "@resto/ui/components/tag";

export function InsightsPage({
  navigate,
  showToast,
  openPanel,
  selectedOutlet,
  feed,
  onDismiss,
  onAct,
  onRun,
  running,
}: {
  navigate: (r: string) => void
  showToast: (t: string) => void
  openPanel: (p: Panel) => void
  selectedOutlet: string
  feed?: { id: string; type: string; tone: string; headline: string; detail: string; chart: number[]; action: string; outletId: string | null }[]
  onDismiss?: (id: string) => void
  onAct?: (id: string) => void
  onRun?: () => void
  running?: boolean
}) {
  const [filter, setFilter] = useState("All")
  const [dismissed, setDismissed] = useState<string[]>([])
  const insightOutlets: Record<string, string> = {
    i1: "deli",
    i2: "deli",
    i3: "deli",
    i4: "roadhouse",
    i5: "roadhouse",
  }
  const source = feed ?? insightFeed.map((item) => ({ ...item, outletId: insightOutlets[item.id] ?? null }))
  const shown = source.filter(
    (item) =>
      !dismissed.includes(item.id) &&
      (filter === "All" || item.type === filter) &&
      (selectedOutlet === "all" || item.outletId === selectedOutlet || item.outletId == null),
  )
  return (
    <PageContainer>
      <PageHeader
        icon="⌁"
        title="Insights"
        subtitle="What changed, why it matters, and what to do next."
        crumbs={["Insights & Planning", "Insights"]}
      >
        <button
          onClick={() => onRun?.()}
          disabled={!onRun || running}
        >
          {running ? "Running…" : "Run now"}
        </button>
        <button
          onClick={() => openPanel({ type: "edit", title: "Insight options" })}
        >
          •••
        </button>
      </PageHeader>
      <div className="filter-chips">
        {["All", "Sales", "Food cost", "Suppliers", "Waste", "Labor"].map(
          (item) => (
            <button
              className={filter === item ? "active" : ""}
              onClick={() => setFilter(item)}
              key={item}
            >
              {item}
            </button>
          ),
        )}
      </div>
      <div className="insight-feed">
        {shown.map((item) => (
          <article key={item.id}>
            <div>
              <Tag type tone={item.tone}>
                {item.type.toUpperCase()}
              </Tag>
              <h2>{item.headline}</h2>
              <p>{item.detail}</p>
              <div className="insight-actions">
                <AppButton primary onClick={() => (onAct ? onAct(item.id) : navigate(item.action))}>
                  Take action
                </AppButton>
                <button
                  onClick={() => {
                    setDismissed([...dismissed, item.id])
                    onDismiss?.(item.id)
                    showToast("Insight dismissed")
                  }}
                >
                  Dismiss
                </button>
              </div>
            </div>
            <MiniLine values={item.chart} />
          </article>
        ))}
        {shown.length === 0 && (
          <div className="empty-inline">No findings in this view.</div>
        )}
      </div>
      <CommandHint />
    </PageContainer>
  )
}

export function WhatIfPage({
  scenarios,
  setScenarios,
  showToast,
  openPanel,
  selectedOutlet,
  baseline,
}: {
  scenarios: {
    id: string
    name: string
    foodCost: number
    spend: number
    saved: string
  }[]
  setScenarios: React.Dispatch<React.SetStateAction<{
    id: string
    name: string
    foodCost: number
    spend: number
    saved: string
  }[]>>
  showToast: (t: string) => void
  openPanel: (p: Panel) => void
  selectedOutlet: string
  baseline?: { covers: number; weeklySpend: number; foodCostPct: number }
}) {
  const [prompt, setPrompt] = useState("What if dairy prices rise 10%?")
  const [covers, setCovers] = useState(820),
    [supplierChange, setSupplierChange] = useState(10),
    [menuChange, setMenuChange] = useState(0),
    [hours, setHours] = useState(13)
  useEffect(() => {
    if (baseline?.covers) {
      setCovers(baseline.covers)
      return
    }
    const outletCovers: Record<string, number> = {
      all: 820,
      deli: 455,
      roadhouse: 365,
    }
    setCovers(outletCovers[selectedOutlet] || 820)
  }, [selectedOutlet, baseline?.covers])
  const baseFood = baseline?.foodCostPct ?? 29.4
  const baseSpend = baseline?.weeklySpend ?? 14820
  const baseCovers = baseline?.covers ?? 820
  const foodCost = baseFood + supplierChange * 0.08 - menuChange * 0.12
  const spend = Math.round(baseSpend * (covers / baseCovers) * (1 + supplierChange / 100))
  const waste = Math.round(412 * (covers / baseCovers) + supplierChange * 1.6)
  const labor = 27.2 + (hours - 13) * 0.45
  const margin = 100 - foodCost
  const roundMargin = 100 - baseFood
  function save() {
    setScenarios((all) => [
      {
        id: `s${Date.now()}`,
        name: prompt || "Untitled scenario",
        foodCost,
        spend,
        saved: "Just now",
      },
      ...all,
    ])
    showToast("Scenario saved")
  }
  return (
    <PageContainer wide>
      <PageHeader
        icon="◌"
        title="What-if Studio"
        subtitle="Test a change before you make it."
        crumbs={["Insights & Planning", "What-if Studio"]}
      >
        <button
          onClick={() =>
            openPanel({ type: "edit", title: "Scenario settings" })
          }
        >
          •••
        </button>
      </PageHeader>
      <div className="whatif-prompt">
        <span>⌁</span>
        <input
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          placeholder="Ask a what-if…"
        />
        <AppButton primary onClick={() => showToast("Scenario recalculated")}>
          Run scenario
        </AppButton>
      </div>
      <div className="suggestion-chips">
        {[
          "Dairy +10%",
          "Add a 5th outlet",
          "Rainy weekend",
          "Raise menu prices 5%",
        ].map((text) => (
          <button
            onClick={() => {
              setPrompt(
                text === "Dairy +10%"
                  ? "What if dairy prices rise 10%?"
                  : `What if we ${text.toLowerCase()}?`,
              )
              if (text === "Dairy +10%") setSupplierChange(10)
              if (text.includes("prices")) setMenuChange(5)
            }}
            key={text}
          >
            {text}
          </button>
        ))}
      </div>
      <div className="scenario-layout">
        <aside>
          <h2>Inputs</h2>
          <ScenarioSlider
            label="Covers per day"
            value={covers}
            min={400}
            max={1200}
            set={setCovers}
          />
          <ScenarioSlider
            label="Supplier price change"
            value={supplierChange}
            min={-10}
            max={30}
            set={setSupplierChange}
            suffix="%"
          />
          <ScenarioSlider
            label="Menu price change"
            value={menuChange}
            min={-5}
            max={15}
            set={setMenuChange}
            suffix="%"
          />
          <ScenarioSlider
            label="Opening hours"
            value={hours}
            min={8}
            max={18}
            set={setHours}
            suffix=" hrs"
          />
        </aside>
        <main>
          <AgentCallout>
            Dairy rising {supplierChange}% would add{" "}
            <strong>
              ${Math.max(0, spend - baseSpend).toLocaleString()} per week
            </strong>{" "}
            to order spend and move food cost from {baseFood.toFixed(1)}% to{" "}
            {foodCost.toFixed(1)}%. Two small changes can recover most of it.
          </AgentCallout>
          <h2>Baseline vs scenario</h2>
          <div className="scenario-table">
            <div className="tr th">
              <span>Metric</span>
              <span>Baseline</span>
              <span>Scenario</span>
              <span>Δ</span>
            </div>
            {[
              ["Food cost %", baseFood, foodCost, "%"],
              ["Weekly order spend", baseSpend, spend, "$"],
              ["Waste", 412, waste, "$"],
              ["Labor cost %", 27.2, labor, "%"],
              ["Gross margin", roundMargin, margin, "%"],
            ].map(([name, base, current, unit]) => {
              const delta = Number(current) - Number(base)
              return (
                <div className="tr" key={String(name)}>
                  <strong>{name}</strong>
                  <span>
                    {unit === "$"
                      ? `$${Number(base).toLocaleString()}`
                      : `${Number(base).toFixed(1)}%`}
                  </span>
                  <span>
                    {unit === "$"
                      ? `$${Number(current).toLocaleString()}`
                      : `${Number(current).toFixed(1)}%`}
                  </span>
                  <Tag
                    tone={
                      delta > 0 && name !== "Gross margin" ? "red" : "green"
                    }
                  >
                    {delta >= 0 ? "+" : ""}
                    {unit === "$"
                      ? `$${Math.round(delta).toLocaleString()}`
                      : `${delta.toFixed(1)}%`}
                  </Tag>
                </div>
              )
            })}
          </div>
          <div className="recommended">
            <h2>Recommended moves</h2>
            <label>
              <input type="checkbox" /> Switch oat milk to Meadow Co.
              <b>+$420/month</b>
            </label>
            <label>
              <input type="checkbox" /> Add $0.40 to dairy-heavy drinks
              <b>+$690/month</b>
            </label>
          </div>
          <div className="save-scenario">
            <AppButton primary onClick={save}>
              Save scenario
            </AppButton>
          </div>
        </main>
      </div>
      <section className="database saved-scenarios">
        <div className="database-title">
          <span>▦</span>
          <h2>Saved scenarios</h2>
        </div>
        {scenarios.length ? (
          scenarios.map((s) => (
            <button
              onClick={() => {
                setPrompt(s.name)
                setSupplierChange(Math.round((s.foodCost - 29.4) / 0.08))
              }}
              key={s.id}
            >
              <span>
                <strong>{s.name}</strong>
                <small>Saved {s.saved}</small>
              </span>
              <span>{s.foodCost.toFixed(1)}% food cost</span>
              <b>${s.spend.toLocaleString()}/wk　›</b>
            </button>
          ))
        ) : (
          <div className="empty-inline">
            Save this scenario to compare it later.
          </div>
        )}
        <button
          className="new-row"
          onClick={() => openPanel({ type: "new", title: "New scenario" })}
        >
          ＋ New
        </button>
      </section>
      <CommandHint />
    </PageContainer>
  )
}

export function ScenarioSlider({
  label,
  value,
  min,
  max,
  set,
  suffix = "",
}: {
  label: string
  value: number
  min: number
  max: number
  set: (n: number) => void
  suffix?: string
}) {
  return (
    <label className="scenario-slider">
      <span>
        {label}
        <b>
          {value.toLocaleString()}
          {suffix}
        </b>
      </span>
      <input
        type="range"
        min={min}
        max={max}
        value={value}
        onChange={(e) => set(Number(e.target.value))}
      />
    </label>
  )
}

export function MenuPage({
  navigate,
  openPanel,
  selectedOutlet,
}: {
  navigate: (r: string) => void
  openPanel: (p: Panel) => void
  selectedOutlet: string
}) {
  const dishOutlets: Record<string, string> = {
    "avocado-toast": "deli",
    "matcha-latte": "all",
    "salmon-bowl": "roadhouse",
    granola: "roadhouse",
    "almond-croissant": "deli",
  }
  const visibleDishes = dishes.filter(
    (dish) =>
      selectedOutlet === "all" ||
      dishOutlets[dish.id] === selectedOutlet ||
      dishOutlets[dish.id] === "all",
  )
  return (
    <PageContainer>
      <PageHeader
        icon="≡"
        title="Menu Engineering"
        subtitle="Balance what guests love with what earns its place."
        crumbs={["Insights & Planning", "Menu Engineering"]}
      >
        <button onClick={() => openPanel({ type: "new", title: "New dish" })}>
          New dish
        </button>
        <button
          onClick={() => openPanel({ type: "edit", title: "Menu settings" })}
        >
          •••
        </button>
      </PageHeader>
      <Properties
        items={[
          ["Period", "Last 8 weeks"],
          ["Menu items", visibleDishes.length],
          ["Needs attention", <Tag tone="orange">3 dishes</Tag>],
        ]}
      />
      <div className="matrix">
        <span className="axis y">Higher margin →</span>
        <span className="axis x">More popular →</span>
        <div className="quadrant q1">PUZZLES</div>
        <div className="quadrant q2">STARS</div>
        <div className="quadrant q3">DOGS</div>
        <div className="quadrant q4">PLOWHORSES</div>
        {visibleDishes.map((dish) => (
          <button
            style={{ left: `${dish.x}%`, bottom: `${dish.y}%` }}
            onClick={() => navigate(`dish:${dish.id}`)}
            title={dish.name}
            key={dish.id}
          >
            <i />
            <span>{dish.name}</span>
          </button>
        ))}
      </div>
      <section className="database">
        <div className="database-title">
          <span>▦</span>
          <h2>Dishes</h2>
        </div>
        <div className="data-table menu-table">
          <div className="tr th">
            <span>Dish</span>
            <span>Category</span>
            <span>Sold/week</span>
            <span>Food cost %</span>
            <span>Margin $</span>
            <span>Quadrant</span>
            <span>Agent suggestion</span>
          </div>
          {visibleDishes.map((dish) => (
            <button
              className="tr"
              onClick={() => navigate(`dish:${dish.id}`)}
              key={dish.id}
            >
              <strong>{dish.name}</strong>
              <span>{dish.category}</span>
              <span>{dish.sold}</span>
              <span>{dish.foodCost}%</span>
              <span>${dish.margin.toFixed(2)}</span>
              <Tag
                tone={
                  dish.quadrant === "Stars"
                    ? "green"
                    : dish.quadrant === "Dogs"
                      ? "red"
                      : "yellow"
                }
              >
                {dish.quadrant}
              </Tag>
              <span>{dish.suggestion}</span>
            </button>
          ))}
        </div>
        <button
          className="new-row"
          onClick={() => openPanel({ type: "new", title: "New dish" })}
        >
          ＋ New
        </button>
      </section>
      <CommandHint />
    </PageContainer>
  )
}

export function DishPage({
  id,
  showToast,
  openPanel,
}: {
  id: string
  showToast: (t: string) => void
  openPanel: (p: Panel) => void
}) {
  const dish = dishes.find((d) => d.id === id) || dishes[0]
  const total = dish.recipe.reduce((sum, [, cost]) => sum + Number(cost), 0)
  return (
    <PageContainer>
      <PageHeader
        icon="≡"
        title={dish.name}
        subtitle={`${dish.category} · ${dish.quadrant} menu item.`}
        crumbs={["Insights & Planning", "Menu Engineering", dish.name]}
      >
        <button
          onClick={() =>
            openPanel({ type: "edit", title: `Edit ${dish.name}` })
          }
        >
          Edit
        </button>
        <button
          onClick={() => openPanel({ type: "edit", title: "Dish options" })}
        >
          •••
        </button>
      </PageHeader>
      <Properties
        items={[
          ["Sold/week", dish.sold],
          ["Food cost", `${dish.foodCost}%`],
          ["Margin", `$${dish.margin.toFixed(2)}`],
          ["Quadrant", <Tag tone="yellow">{dish.quadrant}</Tag>],
        ]}
      />
      <AgentCallout
        actions={{
          approve: () => showToast(`Approved · ${dish.suggestion}`),
          edit: () => openPanel({ type: "edit", title: "Edit recommendation" }),
          skip: () => showToast("Suggestion skipped"),
        }}
      >
        {dish.suggestion}. This could improve monthly contribution by an
        estimated $380 without reducing demand.
      </AgentCallout>
      <section className="recipe-cost">
        <h2>Recipe cost breakdown</h2>
        {dish.recipe.map(([name, cost]) => (
          <div key={String(name)}>
            <span>{name}</span>
            <strong>${Number(cost).toFixed(2)}</strong>
          </div>
        ))}
        <div className="total">
          <span>Total recipe cost</span>
          <strong>${total.toFixed(2)}</strong>
        </div>
      </section>
      <section className="dish-suggestions">
        <h2>Suggestions</h2>
        {[
          "Reprice by $1.00",
          "Reduce avocado portion by 10%",
          "Rename for clearer value",
          "Remove from weekday menu",
        ].map((item, i) => (
          <button onClick={() => showToast(`${item} selected`)} key={item}>
            <span>
              <Tag tone={i === 0 ? "green" : "grey"}>
                {i === 0 ? "RECOMMENDED" : "OPTION"}
              </Tag>
              <strong>{item}</strong>
            </span>
            <b>›</b>
          </button>
        ))}
      </section>
      <CommandHint />
    </PageContainer>
  )
}

export function PrepPage({
  selectedOutlet,
  showToast,
  openPanel,
  sheet,
  date: sheetDate,
}: {
  selectedOutlet: string
  showToast: (t: string) => void
  openPanel: (p: Panel) => void
  sheet?: { id: string; station: string; item: string; qty: number; unit: string; toPrep: number }[]
  date?: string
}) {
  const [date, setDate] = useState(sheetDate ?? "2026-03-14")
  useEffect(() => {
    if (sheetDate) setDate(sheetDate)
  }, [sheetDate])
  const [outlet, setOutlet] = useState(
    selectedOutlet === "all" ? "deli" : selectedOutlet,
  )
  const [done, setDone] = useState<string[]>([])
  const list = sheet ?? prepItems
  const progress = Math.round((done.length / Math.max(list.length, 1)) * 100)
  return (
    <PageContainer>
      <PageHeader
        icon="☑"
        title="Prep Sheets"
        subtitle="The right prep, by station, for the service ahead."
        crumbs={["Insights & Planning", "Prep Sheets"]}
      >
        <button onClick={() => showToast("Print dialog opened")}>Print</button>
        <button
          onClick={() => showToast("Prep sheet shared to kitchen tablet")}
        >
          Share to kitchen tablet
        </button>
        <button
          onClick={() =>
            openPanel({ type: "edit", title: "Prep sheet options" })
          }
        >
          •••
        </button>
      </PageHeader>
      <div className="prep-selectors">
        <label>
          Date
          <input
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
          />
        </label>
        <label>
          Outlet
          <select value={outlet} onChange={(e) => setOutlet(e.target.value)}>
            {outlets.slice(1).map((o) => (
              <option value={o.id} key={o.id}>
                {o.name}
              </option>
            ))}
          </select>
        </label>
        <div>
          <span>Progress</span>
          <strong>
            {done.length}/{prepItems.length} · {progress}%
          </strong>
        </div>
      </div>
      <AgentCallout>
        Busy lunch forecast: prep 20% more avocado mash. Matcha demand is also
        tracking above a typical Thursday.
      </AgentCallout>
      <div className="progress-bar">
        <i style={{ width: `${progress}%` }} />
      </div>
      <div className="prep-groups">
        {(sheet ? [...new Set(list.map((item) => item.station))] : ["Cold", "Hot", "Pastry", "Bar"]).map((station) => (
          <section key={station}>
            <h2>
              {station}
              <Tag tone="grey">
                {
                  list.filter(
                    (x) => x.station === station && done.includes(x.id),
                  ).length
                }
                /{list.filter((x) => x.station === station).length}
              </Tag>
            </h2>
            {list
              .filter((x) => x.station === station)
              .map((item) => (
                <label
                  className={done.includes(item.id) ? "done" : ""}
                  key={item.id}
                >
                  <input
                    type="checkbox"
                    checked={done.includes(item.id)}
                    onChange={() =>
                      setDone(
                        done.includes(item.id)
                          ? done.filter((x) => x !== item.id)
                          : [...done, item.id],
                      )
                    }
                  />
                  <span>{item.item}</span>
                  <input
                    aria-label={`${item.item} quantity`}
                    type="number"
                    defaultValue={item.qty}
                  />
                  <small>{item.unit}</small>
                </label>
              ))}
          </section>
        ))}
      </div>
      <CommandHint />
    </PageContainer>
  )
}
