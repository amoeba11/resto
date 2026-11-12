"use client";

import { useEffect, useState } from "react";
import { insightFeed, outlets, prepItems, dishes } from "@resto/shared/fixtures";
import { parseScenario } from "@resto/shared";
import { PageHeader } from "@/components/page-header";
import { type Panel } from "@/lib/navigation";
import { usePrep } from "@/lib/api";
import { AgentCallout } from "@resto/ui/components/agent-callout";
import { AppButton } from "@resto/ui/components/app-button";
import { MiniLine } from "@resto/ui/components/charts";
import { PageContainer, CommandHint } from "@resto/ui/components/page-container";
import { Properties } from "@resto/ui/components/properties";
import { Tag } from "@resto/ui/components/tag";

function whatIfMoves(input: {
  supplierChangePct: number;
  menuChangePct?: number;
  baseSpend: number;
  baseFoodPct: number;
  scenarioFoodPct: number;
}) {
  const added = Math.round(input.baseSpend * (input.supplierChangePct / 100) * 100) / 100;
  const moves: { label: string; effect: string }[] = [];
  const food = `Food cost moves from ${input.baseFoodPct.toFixed(1)}% to ${input.scenarioFoodPct.toFixed(1)}%`;
  if (input.supplierChangePct > 0 && added > 0) {
    moves.push({
      label: `A ${input.supplierChangePct}% supplier rise adds $${added.toFixed(2)} to weekly recipe cost`,
      effect: food,
    });
  }
  if (input.supplierChangePct < 0) {
    moves.push({
      label: `A ${Math.abs(input.supplierChangePct)}% supplier drop saves $${Math.abs(added).toFixed(2)} a week`,
      effect: food,
    });
  }
  const menu = input.menuChangePct ?? 0;
  if (menu !== 0 && input.supplierChangePct === 0) {
    moves.push({
      label: `Menu prices ${menu > 0 ? "up" : "down"} ${Math.abs(menu)}%`,
      effect: `In this model, ${food.charAt(0).toLowerCase()}${food.slice(1)}`,
    });
  }
  return moves;
}

export function InsightsPage({
  navigate,
  showToast,
  openPanel,
  selectedOutlet,
  feed,
  onDismiss,
  onFeedback,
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
  onFeedback?: (id: string, useful: boolean) => void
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
                    onFeedback?.(item.id, true)
                    showToast("Marked useful")
                  }}
                >
                  Useful
                </button>
                <button
                  onClick={() => {
                    onFeedback?.(item.id, false)
                    showToast("Marked not useful")
                  }}
                >
                  Not useful
                </button>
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
  baselineLoading,
  baselineError,
}: {
  scenarios: {
    id: string
    name: string
    foodCost: number
    spend: number
    saved: string
    covers?: number
    supplierChange?: number
    menuChange?: number
  }[]
  setScenarios: React.Dispatch<React.SetStateAction<{
    id: string
    name: string
    foodCost: number
    spend: number
    saved: string
    covers?: number
    supplierChange?: number
    menuChange?: number
  }[]>>
  showToast: (t: string) => void
  openPanel: (p: Panel) => void
  selectedOutlet: string
  baseline?: { covers: number; weeklySpend: number; foodCostPct: number }
  baselineLoading?: boolean
  baselineError?: string | null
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
        covers,
        supplierChange,
        menuChange,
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
        <AppButton
          primary
          onClick={() => {
            const parsed = parseScenario(prompt)
            if (!parsed) {
              showToast("I can move supplier price, menu price, or a rainy weekend. I won't guess past those.")
              return
            }
            if (parsed.supplierChangePct != null) setSupplierChange(parsed.supplierChangePct)
            if (parsed.menuChangePct != null) setMenuChange(parsed.menuChangePct)
            if (parsed.coversFactor != null) setCovers(Math.round(baseCovers * parsed.coversFactor))
            showToast("Scenario updated from the prompt")
          }}
        >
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
            label={baseline ? "Covers this week" : "Covers per day"}
            value={covers}
            min={baseline ? Math.max(1, Math.round(baseCovers * 0.5)) : 400}
            max={baseline ? Math.round(baseCovers * 1.5) : 1200}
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
          {baseline || baselineLoading || baselineError ? null : (
            <ScenarioSlider
              label="Opening hours"
              value={hours}
              min={8}
              max={18}
              set={setHours}
              suffix=" hrs"
            />
          )}
        </aside>
        <main>
          <AgentCallout>
            {baselineLoading
              ? "Loading the last week."
              : baselineError
                ? baselineError
                : (() => {
              const spendDelta = Math.round(spend - baseSpend)
              const drivers: string[] = []
              if (supplierChange !== 0) {
                drivers.push(`supplier prices ${supplierChange > 0 ? "up" : "down"} ${Math.abs(supplierChange)}%`)
              }
              if (menuChange !== 0) {
                drivers.push(`menu prices ${menuChange > 0 ? "up" : "down"} ${Math.abs(menuChange)}%`)
              }
              if (covers !== baseCovers) {
                drivers.push(`${covers.toLocaleString()} covers versus a baseline of ${baseCovers.toLocaleString()}`)
              }
              const lead = drivers.length ? drivers.join(", ") : "Drivers are at the baseline"
              const spendText =
                spendDelta === 0
                  ? "Weekly order spend stays at the baseline"
                  : `Weekly order spend ${spendDelta > 0 ? "rises" : "falls"} by $${Math.abs(spendDelta).toLocaleString()}`
              return `${lead}. ${spendText}. In this model, food cost moves from ${baseFood.toFixed(1)}% to ${foodCost.toFixed(1)}%.`
            })()}
          </AgentCallout>
          <h2>Baseline vs scenario</h2>
          <div className="scenario-table">
            <div className="tr th">
              <span>Metric</span>
              <span>Baseline</span>
              <span>Scenario</span>
              <span>Δ</span>
            </div>
            {(baselineLoading || baselineError
              ? []
              : baseline
              ? [
                  ["Food cost %", baseFood, foodCost, "%"],
                  ["Weekly order spend", baseSpend, spend, "$"],
                  ["Gross margin", roundMargin, margin, "%"],
                ]
              : [
                  ["Food cost %", baseFood, foodCost, "%"],
                  ["Weekly order spend", baseSpend, spend, "$"],
                  ["Waste", 412, waste, "$"],
                  ["Labor cost %", 27.2, labor, "%"],
                  ["Gross margin", roundMargin, margin, "%"],
                ]
            ).map(([name, base, current, unit]) => {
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
            {baselineLoading || baselineError ? null : baseline ? (
              whatIfMoves({
                supplierChangePct: supplierChange,
                menuChangePct: menuChange,
                baseSpend,
                baseFoodPct: baseFood,
                scenarioFoodPct: foodCost,
              }).map((move) => (
                <label key={move.label}>
                  <input type="checkbox" readOnly checked />
                  {move.label}
                  <b>{move.effect}</b>
                </label>
              ))
            ) : (
              <>
                <label>
                  <input type="checkbox" /> Switch oat milk to Meadow Co.
                  <b>+$420/month</b>
                </label>
                <label>
                  <input type="checkbox" /> Add $0.40 to dairy-heavy drinks
                  <b>+$690/month</b>
                </label>
              </>
            )}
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
                if (s.covers != null) setCovers(s.covers)
                if (s.supplierChange != null) setSupplierChange(s.supplierChange)
                if (s.menuChange != null) setMenuChange(s.menuChange)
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
  board,
}: {
  navigate: (r: string) => void
  openPanel: (p: Panel) => void
  selectedOutlet: string
  board?: {
    id: string
    name: string
    category: string
    soldPerWeek: number
    foodCostPct: number
    margin: number
    quadrant: string
    suggestion: string
    action: string
    x: number
    y: number
  }[]
}) {
  const dishOutlets: Record<string, string> = {
    "avocado-toast": "deli",
    "matcha-latte": "all",
    "salmon-bowl": "roadhouse",
    granola: "roadhouse",
    "almond-croissant": "deli",
  }
  const visibleDishes = board
    ? board
    : dishes
        .filter(
          (dish) =>
            selectedOutlet === "all" ||
            dishOutlets[dish.id] === selectedOutlet ||
            dishOutlets[dish.id] === "all",
        )
        .map((dish) => ({
          id: dish.id,
          name: dish.name,
          category: dish.category,
          soldPerWeek: dish.sold,
          foodCostPct: dish.foodCost,
          margin: dish.margin,
          quadrant: dish.quadrant,
          suggestion: dish.suggestion,
          action: "keep",
          x: dish.x,
          y: dish.y,
        }))
  const attention = visibleDishes.filter((dish) => dish.action !== "keep").length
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
          ["Period", board ? "Last 4 weeks vs the 4 before" : "Last 8 weeks"],
          ["Menu items", visibleDishes.length],
          ["Needs attention", <Tag tone="orange">{attention} dishes</Tag>],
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
              <span>{dish.soldPerWeek}</span>
              <span>{dish.foodCostPct}%</span>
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
  live,
  onAsk,
}: {
  id: string
  showToast: (t: string) => void
  openPanel: (p: Panel) => void
  live?: {
    name: string
    category: string
    quadrant: string
    soldPerWeek: number
    foodCostPct: number
    margin: number
    suggestion: string
    action: string
    suggestedPrice: number | null
    recipe: { name: string; cost: number }[]
  }
  onAsk?: () => void
}) {
  const fixture = dishes.find((d) => d.id === id)
  const dish = live ?? (fixture
    ? {
        name: fixture.name,
        category: fixture.category,
        quadrant: fixture.quadrant,
        soldPerWeek: fixture.sold,
        foodCostPct: fixture.foodCost,
        margin: fixture.margin,
        suggestion: fixture.suggestion,
        action: "keep",
        recipe: fixture.recipe.map(([name, cost]) => ({ name: String(name), cost: Number(cost) })),
      }
    : null)
  if (!dish) {
    return (
      <PageContainer>
        <PageHeader icon="≡" title="Dish" subtitle="Loading the recipe and the suggestion." crumbs={["Insights & Planning", "Menu Engineering"]} />
      </PageContainer>
    )
  }
  const total = dish.recipe.reduce((sum, line) => sum + line.cost, 0)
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
          ["Sold/week", dish.soldPerWeek],
          ["Food cost", `${dish.foodCostPct}%`],
          ["Margin", `$${dish.margin.toFixed(2)}`],
          ["Quadrant", <Tag tone={dish.quadrant === "Stars" ? "green" : dish.quadrant === "Dogs" ? "red" : "yellow"}>{dish.quadrant}</Tag>],
        ]}
      />
      <AgentCallout
        actions={{
          approve: () => {
            if (onAsk && live?.suggestedPrice != null) onAsk()
            else showToast(`Noted · ${dish.suggestion}`)
          },
          edit: () => openPanel({ type: "edit", title: "Edit recommendation" }),
          skip: () => showToast("Suggestion skipped"),
        }}
      >
        {dish.suggestion}
      </AgentCallout>
      <section className="recipe-cost">
        <h2>Recipe cost breakdown</h2>
        {dish.recipe.map((line) => (
          <div key={line.name}>
            <span>{line.name}</span>
            <strong>${line.cost.toFixed(2)}</strong>
          </div>
        ))}
        <div className="total">
          <span>Total recipe cost</span>
          <strong>${total.toFixed(2)}</strong>
        </div>
      </section>
      <section className="dish-suggestions">
        <h2>Suggestions</h2>
        <button onClick={() => showToast(dish.suggestion)}>
          <span>
            <Tag tone="green">RECOMMENDED</Tag>
            <strong>{dish.suggestion}</strong>
          </span>
          <b>›</b>
        </button>
      </section>
      <CommandHint />
    </PageContainer>
  )
}

export function PrepPage({
  selectedOutlet,
  showToast: _showToast,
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
  const [date, setDate] = useState(sheetDate ?? "")
  const [outlet, setOutlet] = useState(
    selectedOutlet === "all" ? "deli" : selectedOutlet,
  )
  const prep = usePrep(outlet, date || undefined)
  useEffect(() => {
    if (!date && prep.data?.date) setDate(prep.data.date)
  }, [date, prep.data?.date])
  const [done, setDone] = useState<string[]>([])
  const blocked = prep.error instanceof Error ? prep.error.message : null
  const list = blocked ? [] : prep.data?.items ?? sheet ?? prepItems
  const progress = Math.round((done.length / Math.max(list.length, 1)) * 100)
  return (
    <PageContainer>
      <PageHeader
        icon="☑"
        title="Prep Sheets"
        subtitle="The right prep, by station, for the service ahead."
        crumbs={["Insights & Planning", "Prep Sheets"]}
      >
        <button onClick={() => window.print()}>Print</button>
        <button
          onClick={() =>
            openPanel({ type: "edit", title: "Prep sheet options" })
          }
        >
          •••
        </button>
      </PageHeader>
      {blocked ? <p>{blocked}</p> : null}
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
            {done.length}/{list.length} · {progress}%
          </strong>
        </div>
      </div>
      <AgentCallout>
        {prep.data
          ? (() => {
              const gap = prep.data.items.reduce(
                (best, item) => (item.toPrep > best.toPrep ? item : best),
                prep.data.items[0],
              )
              return gap && gap.toPrep > 0
                ? `${gap.item} is the largest gap: ${gap.toPrep} ${gap.unit} still to prep.`
                : "On-hand covers this forecast."
            })()
          : blocked
            ? blocked
            : "Loading the forecast."}
      </AgentCallout>
      <div className="progress-bar">
        <i style={{ width: `${progress}%` }} />
      </div>
      <div className="prep-groups">
        {[...new Set(list.map((item) => item.station))].map((station) => (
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
