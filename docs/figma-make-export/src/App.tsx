import { useEffect, useMemo, useRef, useState, type ReactNode } from "react"
import {
  initialApprovals,
  initialOrders,
  agents as initialAgents,
  campaigns as initialCampaigns,
  customers,
  insightFeed,
  integrations as initialIntegrations,
  invoices,
  items as initialItems,
  orderLineItems,
  outlets,
  prepItems,
  roles,
  dishes,
  shifts as initialShifts,
  staff,
  suppliers,
  timesheets as initialTimesheets,
  wasteLogs as initialWasteLogs,
  type ApprovalStatus,
  type ApprovalType,
  type OrderStatus,
} from "./data"

type Page = { section: string title: string icon: string path: string }
type Panel = {
  type: "filter" | "new" | "edit"
  title: string
  body?: string
} | null

const pages: Record<string, Page> = {
  home: { section: "Today", title: "Home", icon: "☀️", path: "home" },
  approvals: {
    section: "Today",
    title: "Approvals",
    icon: "✓",
    path: "approvals",
  },
  orders: { section: "Purchasing", title: "Orders", icon: "□", path: "orders" },
  suppliers: {
    section: "Purchasing",
    title: "Suppliers",
    icon: "◇",
    path: "suppliers",
  },
  count: { section: "Stock & Waste", title: "Count", icon: "◉", path: "count" },
  inventory: {
    section: "Stock & Waste",
    title: "Inventory",
    icon: "▦",
    path: "inventory",
  },
  waste: {
    section: "Stock & Waste",
    title: "Waste Radar",
    icon: "♧",
    path: "waste",
  },
  insights: {
    section: "Insights & Planning",
    title: "Insights",
    icon: "⌁",
    path: "insights",
  },
  whatif: {
    section: "Insights & Planning",
    title: "What-if Studio",
    icon: "◌",
    path: "whatif",
  },
  menu: {
    section: "Insights & Planning",
    title: "Menu Engineering",
    icon: "≡",
    path: "menu",
  },
  prep: {
    section: "Insights & Planning",
    title: "Prep Sheets",
    icon: "☑",
    path: "prep",
  },
  schedule: {
    section: "Labor",
    title: "Schedule",
    icon: "▤",
    path: "schedule",
  },
  timesheets: {
    section: "Labor",
    title: "Timesheets",
    icon: "◷",
    path: "timesheets",
  },
  pnl: { section: "Finance", title: "P&L", icon: "$", path: "pnl" },
  invoices: {
    section: "Finance",
    title: "Invoices",
    icon: "▧",
    path: "invoices",
  },
  payroll: { section: "Finance", title: "Payroll", icon: "◎", path: "payroll" },
  regulars: {
    section: "Customers",
    title: "Regulars",
    icon: "♙",
    path: "regulars",
  },
  campaigns: {
    section: "Customers",
    title: "Campaigns",
    icon: "◉",
    path: "campaigns",
  },
  agents: { section: "", title: "Agents", icon: "✦", path: "agents" },
  integrations: {
    section: "",
    title: "Integrations",
    icon: "⌘",
    path: "integrations",
  },
  settings: { section: "", title: "Settings", icon: "⚙", path: "settings" },
}

const navGroups = [
  ["TODAY", ["home", "approvals"]],
  ["PURCHASING", ["orders", "suppliers"]],
  ["STOCK & WASTE", ["count", "inventory", "waste"]],
  ["INSIGHTS & PLANNING", ["insights", "whatif", "menu", "prep"]],
  ["LABOR", ["schedule", "timesheets"]],
  ["FINANCE", ["pnl", "invoices", "payroll"]],
  ["CUSTOMERS", ["regulars", "campaigns"]],
] as const

function Tag({
  children,
  tone = "grey",
  type = false,
}: {
  children: ReactNode
  tone?: string
  type?: boolean
}) {
  return <span className={`tag ${tone} ${type ? "type" : ""}`}>{children}</span>
}

function AppButton({
  children,
  primary,
  onClick,
  className = "",
  disabled = false,
}: {
  children: ReactNode
  primary?: boolean
  onClick: () => void
  className?: string
  disabled?: boolean
}) {
  return (
    <button
      disabled={disabled}
      onClick={onClick}
      className={`app-button ${primary ? "primary" : ""} ${className}`}
    >
      {children}
    </button>
  )
}

function Toggle({
  label,
  children,
  count,
}: {
  label: string
  children: ReactNode
  count?: number
}) {
  const [open, setOpen] = useState(false)
  return (
    <div className={`toggle ${open ? "open" : ""}`}>
      <button onClick={() => setOpen(!open)}>
        <span>▸</span>
        {label}
        {count !== undefined && <Tag tone="green">{count}</Tag>}
      </button>
      {open && <div>{children}</div>}
    </div>
  )
}

function PageHeader({
  icon,
  title,
  subtitle,
  crumbs,
  children,
}: {
  icon: string
  title: string
  subtitle: string
  crumbs: string[]
  children?: ReactNode
}) {
  const breadcrumbRoutes: Record<string, string> = {
    Today: "home",
    Purchasing: "orders",
    "Stock & Waste": "inventory",
    "Insights & Planning": "insights",
    Labor: "schedule",
    Finance: "pnl",
    Customers: "regulars",
    Agents: "agents",
    Integrations: "integrations",
    Settings: "settings",
  }
  return (
    <>
      <div className="page-top">
        <div className="breadcrumb">
          <button
            onClick={() =>
              window.dispatchEvent(new CustomEvent("nav", { detail: "home" }))
            }
          >
            Grove & Grain
          </button>
          {crumbs.map((crumb, index) => (
            <span key={`${crumb}-${index}`}>
              /　
              {index < crumbs.length - 1 && breadcrumbRoutes[crumb] ? (
                <button
                  onClick={() =>
                    window.dispatchEvent(
                      new CustomEvent("nav", {
                        detail: breadcrumbRoutes[crumb],
                      }),
                    )
                  }
                >
                  {crumb}
                </button>
              ) : (
                crumb
              )}
            </span>
          ))}
        </div>
        <div className="page-tools">{children}</div>
      </div>
      <header className="page-header">
        <span>{icon}</span>
        <h1>{title}</h1>
        <p>{subtitle}</p>
      </header>
    </>
  )
}

function Properties({ items }: { items: [string, ReactNode][] }) {
  return (
    <div className="properties">
      {items.map(([label, value]) => (
        <div key={label}>
          <span>{label}</span>
          <strong>{value}</strong>
        </div>
      ))}
    </div>
  )
}

function AgentCallout({
  children,
  actions,
}: {
  children: ReactNode
  actions?: { approve: () => void edit: () => void skip: () => void }
}) {
  const [loading, setLoading] = useState(true)
  useEffect(() => {
    const timer = window.setTimeout(() => setLoading(false), 420)
    return () => window.clearTimeout(timer)
  }, [])
  return (
    <div className={`agent-callout ${loading ? "loading" : ""}`}>
      <span className="agent-star">✦</span>
      <div>
        <small>✦ Resto agent</small>
        {loading ? (
          <div className="callout-skeleton">
            <i />
            <i />
          </div>
        ) : (
          <p>{children}</p>
        )}
        {!loading && actions && (
          <div className="callout-actions">
            <AppButton primary onClick={actions.approve}>
              Approve
            </AppButton>
            <button onClick={actions.edit}>Edit</button>
            <button onClick={actions.skip}>Skip</button>
          </div>
        )}
      </div>
    </div>
  )
}

function EmptyState({
  title,
  detail,
  action,
}: {
  title: string
  detail: string
  action?: { label: string onClick: () => void }
}) {
  return (
    <div className="empty-state">
      <span>□</span>
      <strong>{title}</strong>
      <p>{detail}</p>
      {action && <AppButton onClick={action.onClick}>{action.label}</AppButton>}
    </div>
  )
}

function DatabaseHeader({
  title,
  views,
  active,
  setActive,
  openPanel,
  search,
  setSearch,
}: {
  title: string
  views: string[]
  active: string
  setActive: (v: string) => void
  openPanel: (panel: Panel) => void
  search: string
  setSearch: (v: string) => void
}) {
  const [showSearch, setShowSearch] = useState(false)
  return (
    <div className="database-header">
      <div className="database-title">
        <span>▦</span>
        <h2>{title}</h2>
      </div>
      <div className="database-controls">
        <div className="view-tabs">
          {views.map((view) => (
            <button
              className={view === active ? "active" : ""}
              onClick={() => setActive(view)}
              key={view}
            >
              {view}
            </button>
          ))}
        </div>
        <button
          onClick={() =>
            openPanel({ type: "filter", title: `Filter ${title}` })
          }
        >
          Filter
        </button>
        <button
          onClick={() => openPanel({ type: "filter", title: `Sort ${title}` })}
        >
          Sort
        </button>
        <button onClick={() => setShowSearch(!showSearch)}>⌕</button>
      </div>
      {showSearch && (
        <input
          className="database-search"
          autoFocus
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={`Search ${title.toLowerCase()}…`}
        />
      )}
    </div>
  )
}

function useNavigate() {
  const [route, setRoute] = useState("home")
  useEffect(() => {
    const handler = (event: Event) =>
      setRoute((event as CustomEvent<string>).detail)
    window.addEventListener("nav", handler)
    return () => window.removeEventListener("nav", handler)
  }, [])
  return [route, setRoute] as const
}

export default function App() {
  const [route, navigate] = useNavigate()
  const [selectedOutlet, setSelectedOutlet] = useState("all")
  const [role, setRole] = useState("daniel")
  const [approvals, setApprovals] = useState(initialApprovals)
  const [orders, setOrders] = useState(initialOrders)
  const [lineItems, setLineItems] = useState(orderLineItems)
  const [inventory, setInventory] = useState(initialItems)
  const [wasteLogs, setWasteLogs] = useState(initialWasteLogs)
  const [scenarios, setScenarios] = useState<{
    id: string
    name: string
    foodCost: number
    spend: number
    saved: string
  }[]>([])
  const [shifts, setShifts] = useState(initialShifts)
  const [timesheets, setTimesheets] = useState(initialTimesheets)
  const [invoiceRecords, setInvoiceRecords] = useState(invoices)
  const [pnlFoodCost, setPnlFoodCost] = useState(29.4)
  const [campaigns, setCampaigns] = useState(initialCampaigns)
  const [agentRecords, setAgentRecords] = useState(initialAgents)
  const [integrationRecords, setIntegrationRecords] =
    useState(initialIntegrations)
  const [mobileMenu, setMobileMenu] = useState(false)
  const [toast, setToast] = useState<{ text: string undo?: () => void } | null>(
    null,
  )
  const [panel, setPanel] = useState<Panel>(null)
  const [palette, setPalette] = useState(false)
  const [askOpen, setAskOpen] = useState(false)
  const [collapsed, setCollapsed] = useState<string[]>([])
  const currentRole = roles.find((item) => item.id === role)!
  const pending = approvals.filter(
    (item) =>
      item.status === "pending" &&
      (selectedOutlet === "all" ||
        item.outlet === selectedOutlet ||
        item.outlet === "all"),
  )

  useEffect(() => {
    const handleShortcut = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault()
        setPalette(true)
      }
    }
    window.addEventListener("keydown", handleShortcut)
    return () => window.removeEventListener("keydown", handleShortcut)
  }, [])

  useEffect(() => {
    if (role === "ana" || role === "leila") setSelectedOutlet("downtown")
    if (
      role === "ana" &&
      ![
        "home",
        "approvals",
        "orders",
        "order:",
        "count",
        "inventory",
        "item:",
        "waste",
        "prep",
        "schedule",
        "timesheets",
        "staff:",
      ].some((allowed) =>
        allowed.endsWith(":") ? route.startsWith(allowed) : route === allowed,
      )
    )
      navigate("home")
  }, [role, route, navigate])

  function showToast(text: string, undo?: () => void) {
    setToast({ text, undo })
    window.setTimeout(() => setToast(null), 4200)
  }

  function updateApproval(id: string, status: ApprovalStatus) {
    const old = approvals.find((item) => item.id === id)!
    const oldOrder = orders.find((item) => item.id === old.relatedId)
    setApprovals((items) =>
      items.map((item) => (item.id === id ? { ...item, status } : item)),
    )
    if (status === "approved" && old.relatedId.includes("mar"))
      setOrders((items) =>
        items.map((item) =>
          item.id === old.relatedId
            ? { ...item, status: "Sent" as OrderStatus }
            : item,
        ),
      )
    showToast(
      `${status === "approved" ? "Approved" : "Skipped"} · ${old.sentMessage}`,
      () => {
        setApprovals((items) =>
          items.map((item) =>
            item.id === id ? { ...item, status: old.status } : item,
          ),
        )
        if (oldOrder)
          setOrders((items) =>
            items.map((item) => (item.id === oldOrder.id ? oldOrder : item)),
          )
      },
    )
  }

  function openRecord(approval: typeof approvals[number]) {
    if (approval.type === "ORDERING") navigate(`order:${approval.relatedId}`)
    else if (approval.type === "LABOR") navigate("schedule")
    else if (approval.type === "FINANCE")
      navigate(`invoice:${approval.relatedId}`)
    else if (approval.type === "CAMPAIGN")
      navigate(`campaign:${approval.relatedId}`)
    else
      setPanel({ type: "edit", title: approval.title, body: approval.reason })
  }

  const routePage = route.startsWith("order:")
    ? pages.orders
    : route.startsWith("supplier:")
      ? pages.suppliers
      : route.startsWith("item:")
        ? pages.inventory
        : route.startsWith("dish:")
          ? pages.menu
          : route.startsWith("staff:")
            ? pages.timesheets
            : route.startsWith("invoice:")
              ? pages.invoices
              : route.startsWith("customer:")
                ? pages.regulars
                : route.startsWith("campaign:")
                  ? pages.campaigns
                  : route.startsWith("agent:")
                    ? pages.agents
                    : pages[route] || pages.home

  return (
    <div className="app-shell">
      <header className="mobile-appbar">
        <button onClick={() => setMobileMenu(true)}>☰</button>
        <strong>Grove & Grain</strong>
        <button
          onClick={() => setPanel({ type: "edit", title: "Page options" })}
        >
          ⋯
        </button>
      </header>
      <Sidebar
        route={route}
        navigate={navigate}
        selectedOutlet={selectedOutlet}
        setSelectedOutlet={setSelectedOutlet}
        pending={pending.length}
        role={role}
        setRole={setRole}
        collapsed={collapsed}
        setCollapsed={setCollapsed}
        openPalette={() => setPalette(true)}
        openAsk={() => setAskOpen(true)}
        mobileOpen={mobileMenu}
        closeMobile={() => setMobileMenu(false)}
      />
      <main className="app-main">
        {route === "home" && (
          <Home
            approvals={pending}
            role={currentRole}
            updateApproval={updateApproval}
            openRecord={openRecord}
            navigate={navigate}
            openPanel={setPanel}
            foodCost={pnlFoodCost}
            selectedOutlet={selectedOutlet}
          />
        )}
        {route === "approvals" && (
          <ApprovalsPage
            approvals={approvals}
            selectedOutlet={selectedOutlet}
            updateApproval={updateApproval}
            openRecord={openRecord}
            openPanel={setPanel}
          />
        )}
        {route === "orders" && (
          <OrdersPage
            orders={orders}
            setOrders={setOrders}
            selectedOutlet={selectedOutlet}
            navigate={navigate}
            openPanel={setPanel}
          />
        )}
        {route.startsWith("order:") && (
          <OrderPage
            id={route.split(":")[1]}
            orders={orders}
            setOrders={setOrders}
            lineItems={lineItems}
            setLineItems={setLineItems}
            navigate={navigate}
            showToast={showToast}
            openPanel={setPanel}
            selectedOutlet={selectedOutlet}
            invoiceRecords={invoiceRecords}
            setInvoiceRecords={setInvoiceRecords}
            foodCost={pnlFoodCost}
            setFoodCost={setPnlFoodCost}
          />
        )}
        {route === "suppliers" && (
          <SuppliersPage
            selectedOutlet={selectedOutlet}
            navigate={navigate}
            openPanel={setPanel}
          />
        )}
        {route.startsWith("supplier:") && (
          <SupplierPage
            id={route.split(":")[1]}
            navigate={navigate}
            openPanel={setPanel}
            showToast={showToast}
            orders={orders}
          />
        )}
        {route === "count" && (
          <CountPage
            inventory={inventory}
            setInventory={setInventory}
            setOrders={setOrders}
            setLineItems={setLineItems}
            addWaste={(entry) => setWasteLogs((logs) => [entry, ...logs])}
            showToast={showToast}
            openPanel={setPanel}
            selectedOutlet={selectedOutlet}
          />
        )}
        {route === "inventory" && (
          <InventoryPage
            inventory={inventory}
            selectedOutlet={selectedOutlet}
            navigate={navigate}
            openPanel={setPanel}
          />
        )}
        {route.startsWith("item:") && (
          <ItemPage
            id={route.split(":")[1]}
            inventory={inventory}
            navigate={navigate}
            openPanel={setPanel}
          />
        )}
        {route === "waste" && (
          <WastePage
            logs={wasteLogs}
            approvals={approvals}
            setApprovals={setApprovals}
            showToast={showToast}
            openPanel={setPanel}
            selectedOutlet={selectedOutlet}
          />
        )}
        {route === "insights" && (
          <InsightsPage
            navigate={navigate}
            showToast={showToast}
            openPanel={setPanel}
            selectedOutlet={selectedOutlet}
          />
        )}
        {route === "whatif" && (
          <WhatIfPage
            scenarios={scenarios}
            setScenarios={setScenarios}
            showToast={showToast}
            openPanel={setPanel}
            selectedOutlet={selectedOutlet}
          />
        )}
        {route === "menu" && (
          <MenuPage
            navigate={navigate}
            openPanel={setPanel}
            selectedOutlet={selectedOutlet}
          />
        )}
        {route.startsWith("dish:") && (
          <DishPage
            id={route.split(":")[1]}
            showToast={showToast}
            openPanel={setPanel}
          />
        )}
        {route === "prep" && (
          <PrepPage
            selectedOutlet={selectedOutlet}
            showToast={showToast}
            openPanel={setPanel}
          />
        )}
        {route === "schedule" && (
          <SchedulePage
            shifts={shifts}
            setShifts={setShifts}
            selectedOutlet={selectedOutlet}
            approvals={approvals}
            updateApproval={updateApproval}
            showToast={showToast}
            openPanel={setPanel}
          />
        )}
        {route === "timesheets" && (
          <TimesheetsPage
            records={timesheets}
            setRecords={setTimesheets}
            selectedOutlet={selectedOutlet}
            navigate={navigate}
            showToast={showToast}
            openPanel={setPanel}
          />
        )}
        {route.startsWith("staff:") && (
          <StaffPage
            id={route.split(":")[1]}
            records={timesheets}
            openPanel={setPanel}
          />
        )}
        {route === "pnl" && (
          <PnlPage
            selectedOutlet={selectedOutlet}
            openPanel={setPanel}
            foodCost={pnlFoodCost}
          />
        )}
        {route === "invoices" && (
          <InvoicesPage
            records={invoiceRecords}
            selectedOutlet={selectedOutlet}
            navigate={navigate}
            openPanel={setPanel}
          />
        )}
        {route.startsWith("invoice:") && (
          <InvoicePage
            id={route.split(":")[1]}
            records={invoiceRecords}
            setRecords={setInvoiceRecords}
            showToast={showToast}
            openPanel={setPanel}
          />
        )}
        {route === "payroll" && (
          <PayrollPage
            records={timesheets}
            showToast={showToast}
            openPanel={setPanel}
            selectedOutlet={selectedOutlet}
          />
        )}
        {route === "regulars" && (
          <RegularsPage
            selectedOutlet={selectedOutlet}
            navigate={navigate}
            openPanel={setPanel}
          />
        )}
        {route.startsWith("customer:") && (
          <CustomerPage
            id={route.split(":")[1]}
            showToast={showToast}
            openPanel={setPanel}
          />
        )}
        {route === "campaigns" && (
          <CampaignsPage
            records={campaigns}
            navigate={navigate}
            openPanel={setPanel}
            selectedOutlet={selectedOutlet}
          />
        )}
        {route.startsWith("campaign:") && (
          <CampaignPage
            id={route.split(":")[1]}
            records={campaigns}
            setRecords={setCampaigns}
            approvals={approvals}
            updateApproval={updateApproval}
            showToast={showToast}
            openPanel={setPanel}
          />
        )}
        {route === "agents" && (
          <AgentsPage
            records={agentRecords}
            setRecords={setAgentRecords}
            navigate={navigate}
            openPanel={setPanel}
          />
        )}
        {route.startsWith("agent:") && (
          <AgentSettingsPage
            id={route.split(":")[1]}
            records={agentRecords}
            setRecords={setAgentRecords}
            showToast={showToast}
            openPanel={setPanel}
          />
        )}
        {route === "integrations" && (
          <IntegrationsPage
            records={integrationRecords}
            setRecords={setIntegrationRecords}
            showToast={showToast}
            openPanel={setPanel}
          />
        )}
        {route === "settings" && (
          <SettingsPage showToast={showToast} openPanel={setPanel} />
        )}
        {![
          "home",
          "approvals",
          "orders",
          "suppliers",
          "count",
          "inventory",
          "waste",
          "insights",
          "whatif",
          "menu",
          "prep",
          "schedule",
          "timesheets",
          "pnl",
          "invoices",
          "payroll",
          "regulars",
          "campaigns",
          "agents",
          "integrations",
          "settings",
        ].includes(route) &&
          !route.includes(":") && (
            <EmptyPage page={routePage} openPanel={setPanel} />
          )}
      </main>
      {panel && (
        <SidePanel
          panel={panel}
          close={() => setPanel(null)}
          showToast={showToast}
        />
      )}
      {palette && (
        <CommandPalette navigate={navigate} close={() => setPalette(false)} />
      )}
      {askOpen && (
        <AskResto close={() => setAskOpen(false)} showToast={showToast} />
      )}
      {toast && (
        <div className="toast">
          <span>{toast.text}</span>
          {toast.undo && (
            <button
              onClick={() => {
                toast.undo?.()
                setToast(null)
              }}
            >
              Undo
            </button>
          )}
          <button onClick={() => setToast(null)}>×</button>
        </div>
      )}
      <nav className="mobile-tabs">
        {[
          ["home", "⌂", "Home"],
          ["approvals", "✓", "Approvals"],
          ["count", "◉", "Count"],
          ["regulars", "♙", "Regulars"],
        ]
          .filter(([key]) => role !== "ana" || key !== "regulars")
          .map(([key, icon, label]) => (
            <button
              className={route === key ? "active" : ""}
              onClick={() => navigate(key)}
              key={key}
            >
              <b>{icon}</b>
              <span>{label}</span>
            </button>
          ))}
        <button onClick={() => setPalette(true)}>
          <b>⌕</b>
          <span>Search</span>
        </button>
      </nav>
    </div>
  )
}

function Sidebar({
  route,
  navigate,
  selectedOutlet,
  setSelectedOutlet,
  pending,
  role,
  setRole,
  collapsed,
  setCollapsed,
  openPalette,
  openAsk,
  mobileOpen,
  closeMobile,
}: {
  route: string
  navigate: (r: string) => void
  selectedOutlet: string
  setSelectedOutlet: (id: string) => void
  pending: number
  role: string
  setRole: (id: string) => void
  collapsed: string[]
  setCollapsed: (v: string[]) => void
  openPalette: () => void
  openAsk: () => void
  mobileOpen: boolean
  closeMobile: () => void
}) {
  const [roleOpen, setRoleOpen] = useState(false)
  const selectedRole = roles.find((r) => r.id === role)!
  const anaPages = [
    "home",
    "approvals",
    "orders",
    "count",
    "inventory",
    "waste",
    "prep",
    "schedule",
    "timesheets",
  ]
  const canSee = (key: string) => role !== "ana" || anaPages.includes(key)
  return (
    <>
      {mobileOpen && (
        <button
          className="drawer-backdrop"
          onClick={closeMobile}
          aria-label="Close navigation"
        />
      )}
      <aside className={`sidebar ${mobileOpen ? "mobile-open" : ""}`}>
        <button className="sidebar-close" onClick={closeMobile}>
          ×
        </button>
        <button className="workspace" onClick={openPalette}>
          <span>R</span>
          <div>
            <strong>Resto</strong>
            <small>Grove & Grain</small>
          </div>
          <b>⌄</b>
        </button>
        {role !== "leila" && (
          <select
            className="outlet-select"
            value={selectedOutlet}
            disabled={role === "ana"}
            onChange={(e) => setSelectedOutlet(e.target.value)}
          >
            {(role === "ana"
              ? outlets.filter((outlet) => outlet.id === "downtown")
              : outlets
            ).map((outlet) => (
              <option key={outlet.id} value={outlet.id}>
                {outlet.name}
              </option>
            ))}
          </select>
        )}
        <button className="search-button" onClick={openPalette}>
          <span>⌕　Search</span>
          <kbd>⌘ K</kbd>
        </button>
        <button className="ask-button" onClick={openAsk}>
          ✦　Ask Resto
        </button>
        <nav>
          {navGroups.map(([group, links]) => {
            const isClosed = collapsed.includes(group)
            const visibleLinks = links.filter(canSee)
            if (visibleLinks.length === 0) return null
            return (
              <div className="nav-group" key={group}>
                <button
                  className="nav-heading"
                  onClick={() =>
                    setCollapsed(
                      isClosed
                        ? collapsed.filter((x) => x !== group)
                        : [...collapsed, group],
                    )
                  }
                >
                  <span>{group}</span>
                  <b>{isClosed ? "›" : "⌄"}</b>
                </button>
                {!isClosed &&
                  visibleLinks.map((key) => (
                    <button
                      key={key}
                      onClick={() => {
                        navigate(key)
                        closeMobile()
                      }}
                      className={`nav-link ${
                        route === key ||
                        route.startsWith(`${key.slice(0, -1)}:`)
                          ? "active"
                          : ""
                      }`}
                    >
                      <span>
                        <i>{pages[key].icon}</i>
                        {pages[key].title}
                      </span>
                      {key === "approvals" && pending > 0 && (
                        <b className="count-badge">{pending}</b>
                      )}
                    </button>
                  ))}
              </div>
            )
          })}
        </nav>
        <div className="sidebar-bottom">
          {role !== "ana" &&
            ["agents", "integrations", "settings"].map((key) => (
              <button
                className={`nav-link ${route === key ? "active" : ""}`}
                onClick={() => {
                  navigate(key)
                  closeMobile()
                }}
                key={key}
              >
                <span>
                  <i>{pages[key].icon}</i>
                  {pages[key].title}
                </span>
              </button>
            ))}
          <div className="agent-status">
            <i />{" "}
            <div>
              <strong>✦ 3 agents working</strong>
              <small>Last sync 2m ago</small>
            </div>
          </div>
          <div className="role-wrap">
            <button
              className="user-button"
              onClick={() => setRoleOpen(!roleOpen)}
            >
              <span>
                {selectedRole.name
                  .split(" ")
                  .map((x) => x[0])
                  .join("")}
              </span>
              <div>
                <strong>{selectedRole.name}</strong>
                <small>{selectedRole.label}</small>
              </div>
              <b>⌃</b>
            </button>
            {roleOpen && (
              <div className="role-menu">
                {roles.map((item) => (
                  <button
                    onClick={() => {
                      setRole(item.id)
                      setRoleOpen(false)
                    }}
                    className={item.id === role ? "active" : ""}
                    key={item.id}
                  >
                    <strong>{item.name}</strong>
                    <small>{item.label}</small>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </aside>
    </>
  )
}

function Home({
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

function ApprovalList({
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
  const touchStart = useRef<{ id: string x: number } | null>(null)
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

function ApprovalsPage({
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

const statusOrder: OrderStatus[] = [
  "Drafted",
  "Approved",
  "Sent",
  "Confirmed",
  "Out for delivery",
  "Delivered",
  "Checked",
]

function OrdersPage({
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

function OrderTable({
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

function Calendar({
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

function OrderPage({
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

function StatusTimeline({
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

function SuppliersPage({
  selectedOutlet,
  navigate,
  openPanel,
}: {
  selectedOutlet: string
  navigate: (r: string) => void
  openPanel: (p: Panel) => void
}) {
  const [view, setView] = useState("Table")
  const [search, setSearch] = useState("")
  const rows = suppliers.filter(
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
          ["Active suppliers", suppliers.length],
          ["Avg. reliability", "95.6%"],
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
                {supplier.outlets.length === 4
                  ? "All 4"
                  : `${supplier.outlets.length} outlets`}
              </span>
              <span>{supplier.reliability}%</span>
              <Sparkline values={supplier.trend} />
              <span>{supplier.lead}</span>
              <span>{supplier.lastOrder}</span>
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

function Sparkline({ values }: { values: number[] }) {
  const min = Math.min(...values),
    max = Math.max(...values)
  const points = values
    .map(
      (v, i) => `${i * 16},${24 - ((v - min) / Math.max(max - min, 1)) * 20}`,
    )
    .join(" ")
  return (
    <svg className="sparkline" viewBox="0 0 82 28" aria-label="Price trend">
      <polyline points={points} />
    </svg>
  )
}

function SupplierPage({
  id,
  navigate,
  openPanel,
  showToast,
  orders,
}: {
  id: string
  navigate: (r: string) => void
  openPanel: (p: Panel) => void
  showToast: (t: string) => void
  orders: typeof initialOrders
}) {
  const supplier = suppliers.find((s) => s.id === id) || suppliers[0]
  const supplierOrders = orders.filter((o) => o.supplierId === supplier.id)
  return (
    <PageContainer>
      <PageHeader
        icon="◇"
        title={supplier.name}
        subtitle={`${supplier.category} supplier for Grove & Grain.`}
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
          ["Contact", supplier.contact],
          [
            "Outlets",
            supplier.outlets.length === 4
              ? "All 4"
              : `${supplier.outlets.length} outlets`,
          ],
        ]}
      />
      <section className="supplier-detail-grid">
        <div>
          <h2>Price history</h2>
          <div className="price-chart">
            <svg viewBox="0 0 430 150">
              <polyline points="5,120 80,108 150,116 220,79 300,70 420,35" />
            </svg>
            <div>
              <span>Dec</span>
              <span>Jan</span>
              <span>Feb</span>
              <span>Mar</span>
            </div>
          </div>
        </div>
        <div>
          <h2>Supplier health</h2>
          <AgentCallout>
            Prices are up 8.4% over 90 days. Reliability remains above your 92%
            target.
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
        <div className="message">
          <small>✦ Resto · WhatsApp · Today 9:02 AM</small>
          <p>
            Confirming today’s order and delivery window. Please reply with any
            substitutions.
          </p>
        </div>
        <div className="message reply">
          <small>{supplier.name} · Today 9:08 AM</small>
          <p>
            Order confirmed. Driver is scheduled and we’ll message again when
            they leave.
          </p>
        </div>
        <AppButton onClick={() => showToast("Conversation exported")}>
          Export conversation
        </AppButton>
      </section>
      <CommandHint />
    </PageContainer>
  )
}

function CountPage({
  inventory,
  setInventory,
  setOrders,
  setLineItems,
  addWaste,
  showToast,
  openPanel,
  selectedOutlet,
}: {
  inventory: typeof initialItems
  setInventory: React.Dispatch<React.SetStateAction<typeof initialItems>>
  setOrders: React.Dispatch<React.SetStateAction<typeof initialOrders>>
  setLineItems: React.Dispatch<React.SetStateAction<typeof orderLineItems>>
  addWaste: (entry: typeof initialWasteLogs[number]) => void
  showToast: (t: string) => void
  openPanel: (p: Panel) => void
  selectedOutlet: string
  selectedOutlet: string
}) {
  const [area, setArea] = useState("Walk-in")
  const [step, setStep] =
    useState<"home" | "camera" | "review" | "complete" | "listen" | "waste">(
      "home",
    )
  const [reason, setReason] = useState("Spoiled")
  const activeOutlet = selectedOutlet === "all" ? "downtown" : selectedOutlet
  const countItems = inventory
    .filter((item) => item.outlet === activeOutlet || item.outlet === "all")
    .slice(0, 5)
  const low = countItems.filter((item) => item.count < item.par)
  function addLowToOrder() {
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
            <AppButton primary onClick={() => setStep("complete")}>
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
          <blockquote>“2 kg spinach, wilted”</blockquote>
          <p>Tap when you’re done speaking.</p>
          <AppButton primary onClick={() => setStep("waste")}>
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
              ["Item", "Spinach"],
              ["Quantity", "2 kg"],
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

function InventoryPage({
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
      <Properties
        items={[
          ["Items tracked", inventory.length],
          [
            "Below par",
            <Tag tone="red">
              {inventory.filter((i) => i.status === "Low").length}
            </Tag>,
          ],
          ["Last sync", "2 minutes ago"],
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

function ItemPage({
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
  const item = inventory.find((x) => x.id === id) || inventory[0]
  const supplier = suppliers.find((x) => x.id === item.supplierId)!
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
            <span>Mar 10</span>
            <span>Mar 14</span>
          </div>
        </section>
        <section>
          <h2>Supplier</h2>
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

function MiniLine({ values }: { values: number[] }) {
  const min = Math.min(...values),
    max = Math.max(...values)
  const points = values
    .map(
      (v, i) => `${i * 100},${110 - ((v - min) / Math.max(1, max - min)) * 90}`,
    )
    .join(" ")
  return (
    <svg className="mini-line" viewBox="0 0 400 125">
      <line x1="0" y1="115" x2="400" y2="115" />
      <polyline points={points} />
    </svg>
  )
}

function WastePage({
  logs,
  approvals,
  setApprovals,
  showToast,
  openPanel,
  selectedOutlet,
}: {
  logs: typeof initialWasteLogs
  approvals: typeof initialApprovals
  setApprovals: React.Dispatch<React.SetStateAction<typeof initialApprovals>>
  showToast: (t: string) => void
  openPanel: (p: Panel) => void
  selectedOutlet: string
}) {
  const [special, setSpecial] = useState(false)
  const [promote, setPromote] = useState(true)
  const risk = [
    ["Spinach", "1 day", "$84", "Make a special", "downtown"],
    ["Strawberries", "2 days", "$68", "Promote to fans", "riverside"],
    ["Salmon portions", "1 day", "$54", "Transfer", "airport"],
    ["Avocado", "3 days", "$42", "Lower par", "midtown"],
    ["Croissants", "Today", "$36", "Cut prep", "riverside"],
  ]
  const visibleRisk =
    selectedOutlet === "all"
      ? risk
      : risk.filter((item) => item[4] === selectedOutlet)
  const visibleLogs =
    selectedOutlet === "all"
      ? logs
      : logs.filter((log) => log.outlet === selectedOutlet)
  function action(name: string) {
    if (name === "Make a special") setSpecial(true)
    else if (name === "Transfer") {
      if (!approvals.some((a) => a.id === "waste-transfer-new"))
        setApprovals((all) => [
          ...all,
          {
            id: "waste-transfer-new",
            type: "WASTE",
            title: "Transfer 6 salmon portions",
            reason: "Airport → Riverside · Use by tomorrow",
            value: "$72 saved",
            outlet: "airport",
            status: "pending",
            relatedId: "waste-salmon",
            sentMessage: "transfer requested",
          },
        ])
      showToast("Transfer approval created")
    } else showToast(`${name} action created`)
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
        Spinach at Downtown is this week’s biggest leak: $84 at risk. Turn it
        into a lunch special today and cut tomorrow’s prep by 20%.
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
              <button onClick={() => action(r[3])}>
                <Tag tone={i === 0 ? "green" : "blue"}>{r[3]}</Tag>
              </button>
            </div>
          ))}
        </div>
      </section>
      <div className="waste-charts">
        <section>
          <h2>Waste by week</h2>
          <MiniLine values={[620, 580, 535, 568, 486, 412]} />
          <div className="chart-labels">
            <span>Feb 5</span>
            <span>Mar 14</span>
          </div>
        </section>
        <section>
          <h2>Waste by outlet</h2>
          <div className="bar-chart">
            {[
              ["Downtown", 62],
              ["Riverside", 84],
              ["Midtown", 43],
              ["Airport", 69],
            ].map(([name, value]) => (
              <div key={name}>
                <i style={{ height: `${value}%` }} />
                <span>{name}</span>
              </div>
            ))}
          </div>
        </section>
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

function InsightsPage({
  navigate,
  showToast,
  openPanel,
  selectedOutlet,
}: {
  navigate: (r: string) => void
  showToast: (t: string) => void
  openPanel: (p: Panel) => void
  selectedOutlet: string
}) {
  const [filter, setFilter] = useState("All")
  const [dismissed, setDismissed] = useState<string[]>([])
  const insightOutlets: Record<string, string> = {
    i1: "downtown",
    i2: "downtown",
    i3: "midtown",
    i4: "riverside",
    i5: "riverside",
  }
  const shown = insightFeed.filter(
    (item) =>
      !dismissed.includes(item.id) &&
      (filter === "All" || item.type === filter) &&
      (selectedOutlet === "all" || insightOutlets[item.id] === selectedOutlet),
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
          onClick={() =>
            openPanel({ type: "edit", title: "Insight preferences" })
          }
        >
          Preferences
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
                <AppButton primary onClick={() => navigate(item.action)}>
                  Take action
                </AppButton>
                <button
                  onClick={() => {
                    setDismissed([...dismissed, item.id])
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

function WhatIfPage({
  scenarios,
  setScenarios,
  showToast,
  openPanel,
  selectedOutlet,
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
}) {
  const [prompt, setPrompt] = useState("What if dairy prices rise 10%?")
  const [covers, setCovers] = useState(820),
    [supplierChange, setSupplierChange] = useState(10),
    [menuChange, setMenuChange] = useState(0),
    [hours, setHours] = useState(13)
  useEffect(() => {
    const outletCovers: Record<string, number> = {
      all: 820,
      downtown: 260,
      riverside: 210,
      midtown: 195,
      airport: 155,
    }
    setCovers(outletCovers[selectedOutlet] || 820)
  }, [selectedOutlet])
  const foodCost = 29.4 + supplierChange * 0.08 - menuChange * 0.12
  const spend = Math.round(14820 * (1 + supplierChange / 100))
  const waste = Math.round(412 + (covers - 820) * 0.08 + supplierChange * 1.6)
  const labor = 27.2 + (hours - 13) * 0.45
  const margin = 100 - foodCost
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
              ${Math.max(0, spend - 14820).toLocaleString()} per week
            </strong>{" "}
            to order spend and move food cost from 29.4% to{" "}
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
              ["Food cost %", 29.4, foodCost, "%"],
              ["Weekly order spend", 14820, spend, "$"],
              ["Waste", 412, waste, "$"],
              ["Labor cost %", 27.2, labor, "%"],
              ["Gross margin", 70.6, margin, "%"],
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

function ScenarioSlider({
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

function MenuPage({
  navigate,
  openPanel,
  selectedOutlet,
}: {
  navigate: (r: string) => void
  openPanel: (p: Panel) => void
  selectedOutlet: string
}) {
  const dishOutlets: Record<string, string> = {
    "avocado-toast": "downtown",
    "matcha-latte": "all",
    "salmon-bowl": "riverside",
    granola: "airport",
    "almond-croissant": "midtown",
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

function DishPage({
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

function PrepPage({
  selectedOutlet,
  showToast,
  openPanel,
}: {
  selectedOutlet: string
  showToast: (t: string) => void
  openPanel: (p: Panel) => void
}) {
  const [date, setDate] = useState("2026-03-14")
  const [outlet, setOutlet] = useState(
    selectedOutlet === "all" ? "downtown" : selectedOutlet,
  )
  const [done, setDone] = useState<string[]>([])
  const progress = Math.round((done.length / prepItems.length) * 100)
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
        {["Cold", "Hot", "Pastry", "Bar"].map((station) => (
          <section key={station}>
            <h2>
              {station}
              <Tag tone="grey">
                {
                  prepItems.filter(
                    (x) => x.station === station && done.includes(x.id),
                  ).length
                }
                /{prepItems.filter((x) => x.station === station).length}
              </Tag>
            </h2>
            {prepItems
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

function SchedulePage({
  shifts,
  setShifts,
  selectedOutlet,
  approvals,
  updateApproval,
  showToast,
  openPanel,
}: {
  shifts: typeof initialShifts
  setShifts: React.Dispatch<React.SetStateAction<typeof initialShifts>>
  selectedOutlet: string
  approvals: typeof initialApprovals
  updateApproval: (id: string, status: ApprovalStatus) => void
  showToast: (t: string) => void
  openPanel: (p: Panel) => void
}) {
  const days = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]
  const [dragId, setDragId] = useState("")
  const [peek, setPeek] = useState<typeof initialShifts[number] | null>(null)
  const rows = staff.filter(
    (person) => selectedOutlet === "all" || person.outlet === selectedOutlet,
  )
  const draft = approvals.find((a) => a.id === "schedule-draft")
  const roleClass = (role: string) => role.toLowerCase().replace(" ", "-")
  return (
    <PageContainer wide>
      <PageHeader
        icon="▤"
        title="Schedule"
        subtitle="Forecast-led coverage, with every rule and availability in view."
        crumbs={["Labor", "Schedule"]}
      >
        <button onClick={() => showToast("Schedule print view opened")}>
          Print
        </button>
        <button
          onClick={() =>
            openPanel({ type: "edit", title: "Schedule settings" })
          }
        >
          •••
        </button>
      </PageHeader>
      <Properties
        items={[
          ["Week", "Mar 18–24"],
          [
            "Outlet",
            outlets.find((o) => o.id === selectedOutlet)?.name || "All outlets",
          ],
          ["Scheduled", "238 hours"],
          ["Labor cost", "$12,840"],
        ]}
      />
      <AgentCallout
        actions={{
          approve: () =>
            draft
              ? updateApproval(draft.id, "approved")
              : showToast("Schedule already approved"),
          edit: () => openPanel({ type: "edit", title: "Edit schedule draft" }),
          skip: () =>
            draft
              ? updateApproval(draft.id, "skipped")
              : showToast("Schedule draft already resolved"),
        }}
      >
        Drafted next week&apos;s schedule from forecast. Saturday brunch needs
        +2 baristas.
      </AgentCallout>
      <div className="schedule-wrap">
        <div className="schedule-grid schedule-head">
          <span>Staff</span>
          {days.map((day) => (
            <span key={day}>{day}</span>
          ))}
        </div>
        {rows.map((person) => (
          <div className="schedule-grid staff-schedule" key={person.id}>
            <div>
              <strong>{person.name}</strong>
              <small>{person.role}</small>
            </div>
            {days.map((day) => {
              const dayShifts = shifts.filter(
                (shift) => shift.staffId === person.id && shift.day === day,
              )
              return (
                <div
                  className="shift-cell"
                  key={day}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={() => {
                    if (dragId)
                      setShifts((all) =>
                        all.map((shift) =>
                          shift.id === dragId ? { ...shift, day } : shift,
                        ),
                      )
                    setDragId("")
                  }}
                >
                  {dayShifts.map((shift) => (
                    <button
                      draggable
                      onDragStart={() => setDragId(shift.id)}
                      onClick={() => setPeek(shift)}
                      className={`shift ${roleClass(person.role)}`}
                      key={shift.id}
                    >
                      <strong>{shift.start.replace(":00", "")}</strong>
                      <span>{shift.hours}h</span>
                    </button>
                  ))}
                </div>
              )
            })}
          </div>
        ))}
        <div className="schedule-grid coverage-row">
          <div>
            <strong>Coverage</strong>
            <small>Demand / scheduled</small>
          </div>
          {[
            ["92%", false],
            ["104%", false],
            ["98%", false],
            ["108%", false],
            ["96%", false],
            ["128%", true],
            ["112%", true],
          ].map(([value, gap], i) => (
            <button
              className={gap ? "gap" : ""}
              onClick={() =>
                gap
                  ? openPanel({
                      type: "edit",
                      title: `${days[i]} coverage gap`,
                    })
                  : showToast(`${days[i]} coverage is on target`)
              }
              key={days[i]}
            >
              <strong>{value}</strong>
              <span>{gap ? "2 gaps" : "Covered"}</span>
            </button>
          ))}
        </div>
      </div>
      <Toggle label="Labor rules">
        <div className="labor-rules">
          <div>
            <span>Maximum weekly hours</span>
            <strong>40 hours</strong>
          </div>
          <div>
            <span>Break rule</span>
            <strong>30 min after 6 hours</strong>
          </div>
          <div>
            <span>Availability</span>
            <strong>Never schedule outside submitted availability</strong>
          </div>
          <div>
            <span>Minimum rest</span>
            <strong>10 hours between shifts</strong>
          </div>
        </div>
      </Toggle>
      <CommandHint />
      {peek && (
        <div className="panel-backdrop" onMouseDown={() => setPeek(null)}>
          <aside
            className="side-panel"
            onMouseDown={(e) => e.stopPropagation()}
          >
            <header>
              <span>Shift details</span>
              <button onClick={() => setPeek(null)}>×</button>
            </header>
            <div className="panel-body">
              <Tag type tone="purple">
                LABOR
              </Tag>
              <h2>{staff.find((p) => p.id === peek.staffId)?.name}</h2>
              <Properties
                items={[
                  ["Role", staff.find((p) => p.id === peek.staffId)?.role],
                  ["Day", peek.day],
                  ["Time", `${peek.start}–${peek.end}`],
                  ["Break", peek.break],
                  ["Outlet", outlets.find((o) => o.id === peek.outlet)?.name],
                ]}
              />
              <label>
                Notes
                <textarea
                  defaultValue={peek.notes}
                  placeholder="Add shift notes…"
                />
              </label>
            </div>
            <footer>
              <AppButton
                onClick={() => {
                  setShifts((all) => all.filter((s) => s.id !== peek.id))
                  setPeek(null)
                  showToast("Shift removed")
                }}
              >
                Remove
              </AppButton>
              <AppButton
                primary
                onClick={() => {
                  setPeek(null)
                  showToast("Shift updated")
                }}
              >
                Save shift
              </AppButton>
            </footer>
          </aside>
        </div>
      )}
    </PageContainer>
  )
}

function TimesheetsPage({
  records,
  setRecords,
  selectedOutlet,
  navigate,
  showToast,
  openPanel,
}: {
  records: typeof initialTimesheets
  setRecords: React.Dispatch<React.SetStateAction<typeof initialTimesheets>>
  selectedOutlet: string
  navigate: (r: string) => void
  showToast: (t: string) => void
  openPanel: (p: Panel) => void
}) {
  const [selected, setSelected] = useState<string[]>([])
  const [view, setView] = useState("Table")
  const [search, setSearch] = useState("")
  const visible = records.filter((record) => {
    const person = staff.find((p) => p.id === record.staffId)!
    return (
      (selectedOutlet === "all" || person.outlet === selectedOutlet) &&
      person.name.toLowerCase().includes(search.toLowerCase())
    )
  })
  function approve() {
    setRecords((all) =>
      all.map((record) =>
        selected.includes(record.id)
          ? { ...record, status: "Approved" }
          : record,
      ),
    )
    showToast(
      `${selected.length} timesheet${
        selected.length === 1 ? "" : "s"
      } approved`,
    )
    setSelected([])
  }
  return (
    <PageContainer>
      <PageHeader
        icon="◷"
        title="Timesheets"
        subtitle="Review actual hours, exceptions, and approvals."
        crumbs={["Labor", "Timesheets"]}
      >
        <button
          onClick={() => openPanel({ type: "edit", title: "Timesheet rules" })}
        >
          Rules
        </button>
        <button
          onClick={() =>
            openPanel({ type: "edit", title: "Timesheet options" })
          }
        >
          •••
        </button>
      </PageHeader>
      <Properties
        items={[
          ["Pay period", "Mar 11–17"],
          [
            "Pending",
            <Tag tone="yellow">
              {records.filter((r) => r.status === "Pending").length}
            </Tag>,
          ],
          ["Overtime", "5 hours"],
          ["Late clock-ins", "1"],
        ]}
      />
      <AgentCallout>
        Leo has 4.5 overtime hours, and Maya clocked in 14 minutes late on
        Tuesday. Everything else matches the schedule.
      </AgentCallout>
      <section className="database">
        <DatabaseHeader
          title="Timesheets"
          views={["Table"]}
          active={view}
          setActive={setView}
          openPanel={openPanel}
          search={search}
          setSearch={setSearch}
        />
        {selected.length > 0 && (
          <div className="bulk-bar">
            <span>{selected.length} selected</span>
            <AppButton primary onClick={approve}>
              Approve timesheets
            </AppButton>
            <button onClick={() => setSelected([])}>Clear</button>
          </div>
        )}
        {visible.length === 0 && (
          <EmptyState
            title="No timesheets found"
            detail="There are no staff records for this outlet."
          />
        )}
        <div className="data-table timesheet-table">
          <div className="tr th">
            <span></span>
            <span>Staff</span>
            <span>Role</span>
            <span>Outlet</span>
            <span>Scheduled</span>
            <span>Actual</span>
            <span>Overtime</span>
            <span>Status</span>
          </div>
          {visible.map((record) => {
            const person = staff.find((p) => p.id === record.staffId)!
            return (
              <div
                className={`tr ${
                  record.overtime > 0 || record.late ? "flagged" : ""
                }`}
                key={record.id}
              >
                <input
                  type="checkbox"
                  checked={selected.includes(record.id)}
                  onChange={() =>
                    setSelected(
                      selected.includes(record.id)
                        ? selected.filter((id) => id !== record.id)
                        : [...selected, record.id],
                    )
                  }
                />
                <button onClick={() => navigate(`staff:${person.id}`)}>
                  <strong>{person.name}</strong>
                  {record.late && <small>✦ Late clock-in</small>}
                </button>
                <span>{person.role}</span>
                <span>{outlets.find((o) => o.id === person.outlet)?.name}</span>
                <span>{record.scheduled}h</span>
                <span>{record.actual}h</span>
                {record.overtime > 0 ? (
                  <Tag tone="purple">{record.overtime}h OT</Tag>
                ) : (
                  <span>—</span>
                )}
                <Tag tone={record.status === "Approved" ? "green" : "yellow"}>
                  {record.status}
                </Tag>
              </div>
            )
          })}
        </div>
        <button
          className="new-row"
          onClick={() => openPanel({ type: "new", title: "Manual time entry" })}
        >
          ＋ New
        </button>
      </section>
      <CommandHint />
    </PageContainer>
  )
}

function StaffPage({
  id,
  records,
  openPanel,
}: {
  id: string
  records: typeof initialTimesheets
  openPanel: (p: Panel) => void
}) {
  const person = staff.find((p) => p.id === id) || staff[0]
  const record = records.find((r) => r.staffId === person.id) || records[0]
  return (
    <PageContainer>
      <PageHeader
        icon="♙"
        title={person.name}
        subtitle={`${person.role} · ${outlets.find((o) => o.id === person.outlet)?.name}.`}
        crumbs={["Labor", "Timesheets", person.name]}
      >
        <button
          onClick={() =>
            openPanel({ type: "edit", title: `Edit ${person.name}` })
          }
        >
          Edit
        </button>
        <button
          onClick={() => openPanel({ type: "edit", title: "Staff options" })}
        >
          •••
        </button>
      </PageHeader>
      <Properties
        items={[
          ["Role", person.role],
          ["Rate", `$${person.rate}/hr`],
          ["Availability", person.availability],
          ["Max hours", person.maxHours],
          [
            "Status",
            <Tag tone={record.status === "Approved" ? "green" : "yellow"}>
              {record.status}
            </Tag>,
          ],
        ]}
      />
      <section className="clock-history">
        <h2>Clock-in history</h2>
        {record.clockIns.map((entry, i) => (
          <div className={entry.includes("late") ? "late" : ""} key={entry}>
            <span>{entry}</span>
            <strong>{i % 2 ? "8h 04m" : "7h 58m"}</strong>
          </div>
        ))}
      </section>
      <AgentCallout>
        {record.overtime > 0
          ? `${person.name} is projected for ${record.overtime} overtime hours this pay period.`
          : `${person.name}'s recorded time matches the published schedule.`}
      </AgentCallout>
      <CommandHint />
    </PageContainer>
  )
}

function PnlPage({
  selectedOutlet,
  openPanel,
  foodCost,
}: {
  selectedOutlet: string
  openPanel: (p: Panel) => void
  foodCost: number
}) {
  const [period, setPeriod] = useState("This month")
  const [outlet, setOutlet] = useState(selectedOutlet)
  useEffect(() => setOutlet(selectedOutlet), [selectedOutlet])
  const cogs = Math.round(184620 * (foodCost / 100))
  const rows = [
    ["Revenue", "$184,620", "+8.4%"],
    ["COGS", `$${cogs.toLocaleString()}`, foodCost < 29.4 ? "−0.3%" : "+5.1%"],
    ["Labor", "$50,216", "+9.8%"],
    ["Operating expenses", "$42,180", "+2.2%"],
    ["Net profit", "$37,945", "+12.6%"],
  ]
  return (
    <PageContainer>
      <PageHeader
        icon="$"
        title="P&L"
        subtitle="A clear view of margin across Grove & Grain."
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
        {[
          ["Revenue", "$184.6k", "+8.4%"],
          [
            "Food cost",
            `${foodCost.toFixed(1)}%`,
            `${foodCost < 29.4 ? "−1.5%" : "−1.2%"}`,
          ],
          ["Labor cost", "27.2%", "+0.4%"],
          ["Prime cost", "56.6%", "−0.8%"],
          ["Net margin", "20.6%", "+1.1%"],
        ].map((stat) => (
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
        Revenue grew 8.4%, led by weekend brunch. Labor grew faster than sales
        at Riverside, but matched delivery invoices moved food cost to{" "}
        {foodCost.toFixed(1)}% and kept net margin above last month.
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
                points="0,110 70,98 140,103 210,72 280,82 350,48 420,34"
              />
              <polyline
                className="cost"
                points="0,142 70,139 140,135 210,122 280,119 350,105 420,98"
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

function InvoicesPage({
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

function InvoicePage({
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
                {row.map((value) => (
                  <span key={value}>{value}</span>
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

function PayrollPage({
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

function RegularsPage({
  selectedOutlet,
  navigate,
  openPanel,
}: {
  selectedOutlet: string
  navigate: (r: string) => void
  openPanel: (p: Panel) => void
}) {
  const views = [
    "All",
    "Matcha regulars (212)",
    "Brunch weekenders (340)",
    "Lapsed 30+ days (95)",
  ]
  const [view, setView] = useState("All")
  const [search, setSearch] = useState("")
  const [opted, setOpted] = useState<Record<string, boolean>>(
    Object.fromEntries(
      customers.map((customer) => [customer.id, customer.optedIn]),
    ),
  )
  const segment = view.replace(/\s\(\d+\)$/, "")
  const rows = customers.filter(
    (customer) =>
      (view === "All" || customer.segment.includes(segment)) &&
      (selectedOutlet === "all" || customer.outlet === selectedOutlet) &&
      customer.name.toLowerCase().includes(search.toLowerCase()),
  )
  return (
    <PageContainer>
      <PageHeader
        icon="♙"
        title="Regulars"
        subtitle="Know what guests love and reach them with care."
        crumbs={["Customers", "Regulars"]}
      >
        <button
          onClick={() => openPanel({ type: "new", title: "New customer" })}
        >
          New customer
        </button>
        <button
          onClick={() => openPanel({ type: "edit", title: "Customer options" })}
        >
          •••
        </button>
      </PageHeader>
      <Properties
        items={[
          ["Total customers", "4,812"],
          ["Opted in", "3,406"],
          ["Avg. spend", "$19.80"],
        ]}
      />
      <section className="database">
        <DatabaseHeader
          title="Customers"
          views={views}
          active={view}
          setActive={setView}
          openPanel={openPanel}
          search={search}
          setSearch={setSearch}
        />
        {rows.length === 0 && (
          <EmptyState
            title="No customers in this view"
            detail="Try another saved view, outlet, or search."
          />
        )}
        <div className="data-table customer-table">
          <div className="tr th">
            <span>Name</span>
            <span>Favourite items</span>
            <span>Visits/week</span>
            <span>Last order</span>
            <span>Avg spend</span>
            <span>Channel</span>
            <span>Opted in</span>
          </div>
          {rows.map((customer) => (
            <div className="tr" key={customer.id}>
              <button onClick={() => navigate(`customer:${customer.id}`)}>
                <strong>{customer.name}</strong>
              </button>
              <span>
                {customer.favorites.map((item) => (
                  <Tag tone={item === "Matcha" ? "green" : "brown"} key={item}>
                    {item}
                  </Tag>
                ))}
              </span>
              <span>{customer.visits}</span>
              <span>{customer.lastOrder}</span>
              <span>${customer.averageSpend.toFixed(2)}</span>
              <span>{customer.channel}</span>
              <input
                aria-label={`${customer.name} opted in`}
                type="checkbox"
                checked={opted[customer.id]}
                onChange={() =>
                  setOpted({ ...opted, [customer.id]: !opted[customer.id] })
                }
              />
            </div>
          ))}
        </div>
        <button
          className="new-row"
          onClick={() => openPanel({ type: "new", title: "New customer" })}
        >
          ＋ New
        </button>
      </section>
      <CommandHint />
    </PageContainer>
  )
}

function CustomerPage({
  id,
  showToast,
  openPanel,
}: {
  id: string
  showToast: (t: string) => void
  openPanel: (p: Panel) => void
}) {
  const customer = customers.find((item) => item.id === id) || customers[0]
  return (
    <PageContainer>
      <PageHeader
        icon="♙"
        title={customer.name}
        subtitle="Customer taste profile and relationship history."
        crumbs={["Customers", "Regulars", customer.name]}
      >
        <button
          onClick={() =>
            openPanel({ type: "edit", title: `Edit ${customer.name}` })
          }
        >
          Edit
        </button>
        <button
          onClick={() => openPanel({ type: "edit", title: "Customer options" })}
        >
          •••
        </button>
      </PageHeader>
      <Properties
        items={[
          ["Outlet", outlets.find((o) => o.id === customer.outlet)?.name],
          ["Visits/week", customer.visits],
          ["Average spend", `$${customer.averageSpend.toFixed(2)}`],
          ["Lifetime spend", `$${customer.lifetimeSpend.toLocaleString()}`],
          ["Channel", customer.channel],
          [
            "Opted in",
            <Tag tone={customer.optedIn ? "green" : "red"}>
              {customer.optedIn ? "Yes" : "No"}
            </Tag>,
          ],
        ]}
      />
      <section className="taste-profile">
        <h2>Taste profile</h2>
        <div>
          {customer.favorites.map((item) => (
            <Tag tone="green" key={item}>
              {item}
            </Tag>
          ))}
          {customer.segment.map((item) => (
            <Tag tone="blue" key={item}>
              {item}
            </Tag>
          ))}
          <Tag>Usually visits 8–10 AM</Tag>
        </div>
      </section>
      <AgentCallout>
        {customer.name} is most likely to respond to a familiar favorite with a
        small upgrade, not a broad discount.
      </AgentCallout>
      <div className="customer-detail-grid">
        <section>
          <h2>Order history</h2>
          {[
            ["Mar 14", "Matcha latte · Almond croissant", "$21.40"],
            ["Mar 10", "Matcha latte", "$8.20"],
            ["Mar 6", "Oat latte · Avocado toast", "$26.80"],
          ].map((row) => (
            <button
              onClick={() =>
                openPanel({ type: "edit", title: `${row[0]} order detail` })
              }
              key={row[0]}
            >
              <span>
                <strong>{row[1]}</strong>
                <small>{row[0]}</small>
              </span>
              <b>{row[2]}</b>
            </button>
          ))}
        </section>
        <section>
          <h2>Offers received</h2>
          {[
            ["Free oat milk upgrade", "Redeemed · Mar 8"],
            ["Matcha + pastry", "Opened · Feb 16"],
          ].map((row) => (
            <button
              onClick={() => openPanel({ type: "edit", title: row[0] })}
              key={row[0]}
            >
              <span>
                <strong>{row[0]}</strong>
                <small>{row[1]}</small>
              </span>
              <b>›</b>
            </button>
          ))}
        </section>
      </div>
      <div className="customer-offer">
        <AppButton
          primary
          onClick={() => {
            openPanel({
              type: "new",
              title: `Offer for ${customer.name}`,
              body: "Free oat milk upgrade on your next matcha.",
            })
            showToast("Offer suggestion ready")
          }}
        >
          ✦ Suggest an offer
        </AppButton>
      </div>
      <CommandHint />
    </PageContainer>
  )
}

function CampaignsPage({
  records,
  navigate,
  openPanel,
  selectedOutlet,
}: {
  records: typeof initialCampaigns
  navigate: (r: string) => void
  openPanel: (p: Panel) => void
  selectedOutlet: string
}) {
  const [view, setView] = useState("Table")
  const [search, setSearch] = useState("")
  const visible = records.filter(
    (record) =>
      record.name.toLowerCase().includes(search.toLowerCase()) &&
      (selectedOutlet === "all" ||
        record.outlet === "all" ||
        record.outlet === selectedOutlet),
  )
  return (
    <PageContainer>
      <PageHeader
        icon="◉"
        title="Campaigns"
        subtitle="Personal offers, with consent and frequency built in."
        crumbs={["Customers", "Campaigns"]}
      >
        <button
          onClick={() => openPanel({ type: "new", title: "New campaign" })}
        >
          New campaign
        </button>
        <button
          onClick={() =>
            openPanel({ type: "edit", title: "Campaign settings" })
          }
        >
          •••
        </button>
      </PageHeader>
      <Properties
        items={[
          ["Active", "2"],
          ["Sent this month", "1,284"],
          ["Avg. redemption", "14.8%"],
        ]}
      />
      <section className="database">
        <DatabaseHeader
          title="Campaigns"
          views={["Table", "Calendar"]}
          active={view}
          setActive={setView}
          openPanel={openPanel}
          search={search}
          setSearch={setSearch}
        />
        {visible.length === 0 && (
          <EmptyState
            title="No campaigns found"
            detail="Clear your search or create a campaign."
          />
        )}
        <div className="data-table campaign-table">
          <div className="tr th">
            <span>Campaign</span>
            <span>Audience</span>
            <span>Channel</span>
            <span>Status</span>
            <span>Sent</span>
            <span>Redeemed</span>
            <span>AOV lift</span>
          </div>
          {visible.map((record) => (
            <button
              className="tr"
              onClick={() => navigate(`campaign:${record.id}`)}
              key={record.id}
            >
              <strong>{record.name}</strong>
              <span>{record.audience}</span>
              <span>{record.channel}</span>
              <Tag
                tone={
                  record.status === "Drafted"
                    ? "yellow"
                    : record.status === "Completed"
                      ? "green"
                      : "blue"
                }
              >
                {record.status}
              </Tag>
              <span>{record.sent || "—"}</span>
              <span>{record.redeemed || "—"}</span>
              <span>+${record.aovLift.toFixed(2)}</span>
            </button>
          ))}
        </div>
        <button
          className="new-row"
          onClick={() => openPanel({ type: "new", title: "New campaign" })}
        >
          ＋ New
        </button>
      </section>
      <CommandHint />
    </PageContainer>
  )
}

function CampaignPage({
  id,
  records,
  setRecords,
  approvals,
  updateApproval,
  showToast,
  openPanel,
}: {
  id: string
  records: typeof initialCampaigns
  setRecords: React.Dispatch<React.SetStateAction<typeof initialCampaigns>>
  approvals: typeof initialApprovals
  updateApproval: (id: string, status: ApprovalStatus) => void
  showToast: (t: string) => void
  openPanel: (p: Panel) => void
}) {
  const campaign = records.find((item) => item.id === id) || records[0]
  const approval = approvals.find((item) => item.relatedId === campaign.id)
  const approved = campaign.status !== "Drafted"
  function approve() {
    setRecords((all) =>
      all.map((item) =>
        item.id === campaign.id
          ? {
              ...item,
              status: "Sent",
              sent: item.audience,
              redeemed: Math.round(item.audience * 0.16),
            }
          : item,
      ),
    )
    if (approval?.status === "pending") updateApproval(approval.id, "approved")
    else showToast("Campaign approved and sent")
  }
  return (
    <PageContainer>
      <PageHeader
        icon="◉"
        title={campaign.name}
        subtitle="Drafted by the Promotions agent."
        crumbs={["Customers", "Campaigns", campaign.name]}
      >
        <button
          onClick={() => openPanel({ type: "edit", title: "Share campaign" })}
        >
          Share
        </button>
        <button
          onClick={() => openPanel({ type: "edit", title: "Campaign options" })}
        >
          •••
        </button>
      </PageHeader>
      <Properties
        items={[
          ["Audience", `Matcha regulars · ${campaign.audience}`],
          [
            "Channel",
            <>
              <Tag tone="green">WhatsApp</Tag> <Tag>SMS</Tag> <Tag>Email</Tag>
            </>,
          ],
          ["Send time", campaign.sendTime],
          ["Frequency cap", campaign.frequencyCap],
          [
            "Status",
            <Tag tone={approved ? "blue" : "yellow"}>{campaign.status}</Tag>,
          ],
        ]}
      />
      <AgentCallout
        actions={
          !approved
            ? {
                approve,
                edit: () =>
                  openPanel({ type: "edit", title: "Edit campaign draft" }),
                skip: () =>
                  approval
                    ? updateApproval(approval.id, "skipped")
                    : showToast("Campaign skipped"),
              }
            : undefined
        }
      >
        I built this for guests who bought matcha twice in 45 days, are opted
        in, and have not received an offer this week.
      </AgentCallout>
      <div className="campaign-content">
        <main>
          <h2>Offer</h2>
          <div className="offer-card">
            <strong>Free oat milk upgrade on your next matcha</strong>
            <span>Valid through Sunday · One use per customer</span>
          </div>
          <h2>Message preview</h2>
          <div className="chat-preview">
            Your usual matcha, a little better. Enjoy a free oat milk upgrade
            this weekend at Grove & Grain.
          </div>
          <div className="campaign-forecast">
            <div>
              <span>Expected redemption</span>
              <b>14–18%</b>
            </div>
            <div>
              <span>Expected AOV lift</span>
              <b>+$3.80</b>
            </div>
          </div>
          <div className="addon-suggestion">
            <span>＋</span>
            <div>
              <strong>Add-on suggestion</strong>
              <p>Matcha + almond croissant · projected 22% attach rate</p>
            </div>
          </div>
        </main>
        <aside>
          <Toggle label="Guardrails">
            <div className="guardrail-list">
              <div>
                <span>Frequency cap</span>
                <strong>Max 1 per week</strong>
              </div>
              <div>
                <span>Quiet hours</span>
                <strong>8 PM–8 AM</strong>
              </div>
              <div>
                <span>Exclude</span>
                <strong>Weekly matcha buyers</strong>
              </div>
              <div>
                <span>Opt-in count</span>
                <strong>212 customers</strong>
              </div>
            </div>
          </Toggle>
          {!approved && (
            <>
              <AppButton
                onClick={() =>
                  openPanel({ type: "edit", title: "Edit campaign" })
                }
              >
                Edit campaign
              </AppButton>
              <AppButton primary onClick={approve}>
                Approve & send
              </AppButton>
            </>
          )}
        </aside>
      </div>
      {approved && (
        <section className="campaign-results">
          <h2>Results</h2>
          <div className="result-cards">
            <div>
              <span>Sent</span>
              <strong>{campaign.sent}</strong>
            </div>
            <div>
              <span>Redeemed</span>
              <strong>{campaign.redeemed}</strong>
            </div>
            <div>
              <span>AOV lift</span>
              <strong>+${campaign.aovLift.toFixed(2)}</strong>
            </div>
            <div>
              <span>Unsubscribes</span>
              <strong>2</strong>
            </div>
          </div>
          <div className="holdout-chart">
            <div>
              <span>Targeted</span>
              <i style={{ width: "82%" }} />
              <b>$23.60 AOV</b>
            </div>
            <div>
              <span>Holdout</span>
              <i style={{ width: "68%" }} />
              <b>$19.70 AOV</b>
            </div>
          </div>
        </section>
      )}
      <CommandHint />
    </PageContainer>
  )
}

function AgentsPage({
  records,
  setRecords,
  navigate,
  openPanel,
}: {
  records: typeof initialAgents
  setRecords: React.Dispatch<React.SetStateAction<typeof initialAgents>>
  navigate: (r: string) => void
  openPanel: (p: Panel) => void
}) {
  return (
    <PageContainer>
      <PageHeader
        icon="✦"
        title="Agents"
        subtitle="Set the limits. Resto handles the work inside them."
        crumbs={["Agents"]}
      >
        <button
          onClick={() =>
            openPanel({ type: "edit", title: "Agent activity export" })
          }
        >
          Export activity
        </button>
        <button
          onClick={() => openPanel({ type: "edit", title: "Agent options" })}
        >
          •••
        </button>
      </PageHeader>
      <div className="agent-grid">
        {records.map((agent) => (
          <article key={agent.id}>
            <header>
              <span>✦</span>
              <label className="switch">
                <input
                  type="checkbox"
                  checked={agent.enabled}
                  onChange={() =>
                    setRecords((all) =>
                      all.map((item) =>
                        item.id === agent.id
                          ? {
                              ...item,
                              enabled: !item.enabled,
                              status: item.enabled ? "Paused" : "Working",
                            }
                          : item,
                      ),
                    )
                  }
                />
              </label>
            </header>
            <h2>{agent.name}</h2>
            <p>{agent.description}</p>
            <div>
              <span>Status</span>
              <Tag tone={agent.enabled ? "green" : "grey"}>{agent.status}</Tag>
            </div>
            <div>
              <span>Actions this week</span>
              <strong>{agent.actions}</strong>
            </div>
            <AppButton onClick={() => navigate(`agent:${agent.id}`)}>
              Settings & activity
            </AppButton>
          </article>
        ))}
      </div>
      <CommandHint />
    </PageContainer>
  )
}

function AgentSettingsPage({
  id,
  records,
  setRecords,
  showToast,
  openPanel,
}: {
  id: string
  records: typeof initialAgents
  setRecords: React.Dispatch<React.SetStateAction<typeof initialAgents>>
  showToast: (t: string) => void
  openPanel: (p: Panel) => void
}) {
  const agent = records.find((item) => item.id === id) || records[0]
  return (
    <PageContainer>
      <PageHeader
        icon="✦"
        title={`${agent.name} agent`}
        subtitle={agent.description}
        crumbs={["Agents", agent.name]}
      >
        <button
          onClick={() =>
            openPanel({ type: "edit", title: `${agent.name} options` })
          }
        >
          •••
        </button>
      </PageHeader>
      <Properties
        items={[
          [
            "Status",
            <Tag tone={agent.enabled ? "green" : "grey"}>{agent.status}</Tag>,
          ],
          ["Actions this week", agent.actions],
          ["Last action", "12 minutes ago"],
        ]}
      />
      <section className="agent-settings">
        <h2>Guardrails</h2>
        <label>
          <span>Auto-approve limit</span>
          <input defaultValue={agent.limit} />
        </label>
        <label>
          <span>Approved suppliers</span>
          <input
            defaultValue={agent.suppliers.join(", ") || "Not applicable"}
          />
        </label>
        <label>
          <span>Outlets covered</span>
          <input defaultValue={agent.outlets.join(", ")} />
        </label>
        <label>
          <span>Message frequency cap</span>
          <select defaultValue="1 per week">
            <option>1 per week</option>
            <option>2 per week</option>
            <option>Never auto-send</option>
          </select>
        </label>
        <div className="agent-save">
          <AppButton
            primary
            onClick={() => showToast(`${agent.name} settings saved`)}
          >
            Save settings
          </AppButton>
        </div>
      </section>
      <section className="database activity-log">
        <div className="database-title">
          <span>▦</span>
          <h2>Activity log</h2>
        </div>
        {[
          ["Today · 9:42 AM", "Confirmed Baker & Co. delivery", "Completed"],
          ["Today · 8:18 AM", "Updated Riverside forecast", "Completed"],
          [
            "Yesterday · 4:36 PM",
            "Asked for approval: supplier price change",
            "Needs review",
          ],
          ["Yesterday · 2:10 PM", "Checked guardrails before action", "Logged"],
        ].map((row) => (
          <button
            onClick={() => openPanel({ type: "edit", title: row[1] })}
            key={row[1]}
          >
            <span>{row[0]}</span>
            <strong>{row[1]}</strong>
            <Tag tone={row[2] === "Needs review" ? "orange" : "green"}>
              {row[2]}
            </Tag>
          </button>
        ))}
      </section>
      <CommandHint />
    </PageContainer>
  )
}

function IntegrationsPage({
  records,
  setRecords,
  showToast,
  openPanel,
}: {
  records: typeof initialIntegrations
  setRecords: React.Dispatch<React.SetStateAction<typeof initialIntegrations>>
  showToast: (t: string) => void
  openPanel: (p: Panel) => void
}) {
  const [connecting, setConnecting] =
    useState<typeof initialIntegrations[number] | null>(null)
  return (
    <PageContainer>
      <PageHeader
        icon="⌘"
        title="Integrations"
        subtitle="Connect the systems Grove & Grain already uses."
        crumbs={["Integrations"]}
      >
        <button
          onClick={() => openPanel({ type: "edit", title: "Integration logs" })}
        >
          View logs
        </button>
        <button
          onClick={() =>
            openPanel({ type: "edit", title: "Integration options" })
          }
        >
          •••
        </button>
      </PageHeader>
      <div className="integration-grid">
        {records.map((integration) => (
          <article key={integration.id}>
            <div className="integration-logo">
              {integration.name.slice(0, 2).toUpperCase()}
            </div>
            <div>
              <h2>{integration.name}</h2>
              <p>{integration.category}</p>
            </div>
            {integration.connected ? (
              <button
                className="connected"
                onClick={() =>
                  openPanel({
                    type: "edit",
                    title: `${integration.name} settings`,
                  })
                }
              >
                <i />
                Connected
              </button>
            ) : (
              <AppButton onClick={() => setConnecting(integration)}>
                Connect
              </AppButton>
            )}
          </article>
        ))}
      </div>
      {connecting && (
        <div className="modal-backdrop" onMouseDown={() => setConnecting(null)}>
          <div
            className="connect-modal"
            onMouseDown={(e) => e.stopPropagation()}
          >
            <div className="integration-logo">
              {connecting.name.slice(0, 2).toUpperCase()}
            </div>
            <h2>Connect {connecting.name}</h2>
            <p>
              Resto will securely read the data needed for{" "}
              {connecting.category.toLowerCase()} workflows. You can disconnect
              at any time.
            </p>
            <label>
              Account email
              <input defaultValue="ops@groveandgrain.com" />
            </label>
            <div>
              <AppButton onClick={() => setConnecting(null)}>Cancel</AppButton>
              <AppButton
                primary
                onClick={() => {
                  setRecords((all) =>
                    all.map((item) =>
                      item.id === connecting.id
                        ? { ...item, connected: true }
                        : item,
                    ),
                  )
                  showToast(`${connecting.name} connected`)
                  setConnecting(null)
                }}
              >
                Connect
              </AppButton>
            </div>
          </div>
        </div>
      )}
      <CommandHint />
    </PageContainer>
  )
}

function SettingsPage({
  showToast,
  openPanel,
}: {
  showToast: (t: string) => void
  openPanel: (p: Panel) => void
}) {
  const [tab, setTab] = useState("Outlets")
  const tabs = ["Outlets", "Team & roles", "Notifications", "Billing"]
  return (
    <PageContainer>
      <PageHeader
        icon="⚙"
        title="Settings"
        subtitle="Workspace details, access, and preferences."
        crumbs={["Settings"]}
      >
        <button
          onClick={() =>
            openPanel({ type: "edit", title: "Workspace options" })
          }
        >
          •••
        </button>
      </PageHeader>
      <div className="settings-tabs">
        {tabs.map((item) => (
          <button
            className={tab === item ? "active" : ""}
            onClick={() => setTab(item)}
            key={item}
          >
            {item}
          </button>
        ))}
      </div>
      {tab === "Outlets" && (
        <section className="settings-section">
          <div className="section-heading">
            <div>
              <h2>Outlets</h2>
              <p>Four locations share this workspace.</p>
            </div>
            <AppButton
              onClick={() => openPanel({ type: "new", title: "New outlet" })}
            >
              Add outlet
            </AppButton>
          </div>
          {outlets.slice(1).map((outlet, i) => (
            <button
              onClick={() => openPanel({ type: "edit", title: outlet.name })}
              key={outlet.id}
            >
              <span>
                <strong>{outlet.name}</strong>
                <small>
                  {
                    [
                      "112 Market St",
                      "28 River Ave",
                      "440 6th St",
                      "Terminal 2",
                    ][i]
                  }
                </small>
              </span>
              <Tag tone="green">Active</Tag>
              <b>›</b>
            </button>
          ))}
        </section>
      )}
      {tab === "Team & roles" && (
        <section className="settings-section">
          <div className="section-heading">
            <div>
              <h2>Permissions by role</h2>
              <p>Control what each role can view and approve.</p>
            </div>
            <AppButton
              onClick={() =>
                openPanel({ type: "new", title: "Invite team member" })
              }
            >
              Invite
            </AppButton>
          </div>
          <div className="permission-table">
            <div className="tr th">
              <span>Permission</span>
              <span>Owner</span>
              <span>Outlet manager</span>
              <span>Staff</span>
            </div>
            {[
              ["Approve orders", true, true, false],
              ["View P&L", true, false, false],
              ["Publish schedules", true, true, false],
              ["Run campaigns", true, false, false],
              ["Count stock", true, true, true],
            ].map((row) => (
              <div className="tr" key={String(row[0])}>
                <strong>{row[0]}</strong>
                {row.slice(1).map((value, i) => (
                  <input
                    aria-label={`${row[0]} permission ${i}`}
                    type="checkbox"
                    defaultChecked={Boolean(value)}
                    key={i}
                  />
                ))}
              </div>
            ))}
          </div>
        </section>
      )}
      {tab === "Notifications" && (
        <section className="settings-section">
          <div className="section-heading">
            <div>
              <h2>Notifications</h2>
              <p>Choose which exceptions need your attention.</p>
            </div>
          </div>
          {[
            "Approval requests",
            "Late deliveries",
            "Waste alerts",
            "Labor gaps",
            "Invoice mismatches",
          ].map((item) => (
            <label className="notification-setting" key={item}>
              <span>
                <strong>{item}</strong>
                <small>Push notification and email</small>
              </span>
              <input type="checkbox" defaultChecked />
            </label>
          ))}
          <AppButton
            primary
            onClick={() => showToast("Notification settings saved")}
          >
            Save preferences
          </AppButton>
        </section>
      )}
      {tab === "Billing" && (
        <section className="settings-section billing">
          <Tag type tone="grey">
            RESTO PRO
          </Tag>
          <h2>$399 per month</h2>
          <p>Four outlets · All four agents · Unlimited team members</p>
          <Properties
            items={[
              ["Next invoice", "April 1"],
              ["Payment method", "Visa ···· 1842"],
              ["Billing email", "finance@groveandgrain.com"],
            ]}
          />
          <AppButton
            onClick={() =>
              openPanel({ type: "edit", title: "Update billing method" })
            }
          >
            Update payment method
          </AppButton>
        </section>
      )}
      <CommandHint />
    </PageContainer>
  )
}

function EmptyPage({
  page,
  openPanel,
}: {
  page: Page
  openPanel: (p: Panel) => void
}) {
  return (
    <PageContainer>
      <PageHeader
        icon={page.icon}
        title={page.title}
        subtitle={`${page.title} for Grove & Grain.`}
        crumbs={[page.section, page.title].filter(Boolean)}
      >
        <button
          onClick={() =>
            openPanel({ type: "edit", title: `${page.title} options` })
          }
        >
          •••
        </button>
      </PageHeader>
      <div className="coming-soon">
        <span>{page.icon}</span>
        <h2>Coming in the next build</h2>
        <p>
          The {page.title.toLowerCase()} workspace is already part of the
          navigation and data model.
        </p>
        <AppButton
          onClick={() =>
            openPanel({ type: "new", title: `Request ${page.title}` })
          }
        >
          Request this page
        </AppButton>
      </div>
    </PageContainer>
  )
}

function SidePanel({
  panel,
  close,
  showToast,
}: {
  panel: NonNullable<Panel>
  close: () => void
  showToast: (t: string) => void
}) {
  return (
    <div className="panel-backdrop" onMouseDown={close}>
      <aside className="side-panel" onMouseDown={(e) => e.stopPropagation()}>
        <header>
          <span>{panel.title}</span>
          <button onClick={close}>×</button>
        </header>
        <div className="panel-body">
          {panel.type === "filter" ? (
            <>
              <label>
                Property
                <select>
                  <option>Outlet</option>
                  <option>Status</option>
                  <option>Owner</option>
                </select>
              </label>
              <label>
                Condition
                <select>
                  <option>Is</option>
                  <option>Is not</option>
                  <option>Contains</option>
                </select>
              </label>
              <label>
                Value
                <select>
                  <option>All outlets</option>
                  <option>Downtown</option>
                  <option>Riverside</option>
                </select>
              </label>
            </>
          ) : (
            <>
              <p>
                {panel.body ||
                  "Add the details below. This prototype keeps changes in the current session."}
              </p>
              <label>
                Name
                <input autoFocus placeholder="Untitled" />
              </label>
              <label>
                Notes
                <textarea placeholder="Add a note…" />
              </label>
            </>
          )}
        </div>
        <footer>
          <AppButton onClick={close}>Cancel</AppButton>
          <AppButton
            primary
            onClick={() => {
              showToast(
                panel.type === "filter" ? "View updated" : "Changes saved",
              )
              close()
            }}
          >
            {panel.type === "filter" ? "Apply" : "Save"}
          </AppButton>
        </footer>
      </aside>
    </div>
  )
}

function CommandPalette({
  navigate,
  close,
}: {
  navigate: (r: string) => void
  close: () => void
}) {
  const [query, setQuery] = useState("")
  const input = useRef<HTMLInputElement>(null)
  useEffect(() => input.current?.focus(), [])
  const results = Object.values(pages)
    .filter((page) => page.title.toLowerCase().includes(query.toLowerCase()))
    .slice(0, 8)
  return (
    <div className="modal-backdrop" onMouseDown={close}>
      <div className="command-palette" onMouseDown={(e) => e.stopPropagation()}>
        <div className="palette-input">
          ⌕
          <input
            ref={input}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search pages and actions…"
          />
          <kbd>ESC</kbd>
        </div>
        <small>PAGES & ACTIONS</small>
        {results.map((page) => (
          <button
            onClick={() => {
              navigate(page.path)
              close()
            }}
            key={page.path}
          >
            <i>{page.icon}</i>
            <span>
              <strong>{page.title}</strong>
              <small>{page.section || "Workspace"}</small>
            </span>
            <b>↵</b>
          </button>
        ))}
        <button
          onClick={() => {
            navigate("orders")
            close()
          }}
        >
          <i>＋</i>
          <span>
            <strong>Create a supplier order</strong>
            <small>Action</small>
          </span>
          <b>↵</b>
        </button>
      </div>
    </div>
  )
}

function AskResto({
  close,
  showToast,
}: {
  close: () => void
  showToast: (t: string) => void
}) {
  const [value, setValue] = useState("")
  return (
    <div className="modal-backdrop" onMouseDown={close}>
      <div className="ask-modal" onMouseDown={(e) => e.stopPropagation()}>
        <header>
          <span>✦ Ask Resto</span>
          <button onClick={close}>×</button>
        </header>
        <textarea
          autoFocus
          value={value}
          onChange={(e) => setValue(e.target.value)}
          placeholder="Ask about orders, waste, suppliers, or customers…"
        />
        <div className="suggestion-row">
          {[
            "What needs me today?",
            "Show late orders",
            "Where is waste highest?",
          ].map((item) => (
            <button onClick={() => setValue(item)} key={item}>
              {item}
            </button>
          ))}
        </div>
        <AppButton
          primary
          disabled={!value}
          onClick={() => {
            showToast("Resto is preparing an answer")
            close()
          }}
        >
          Ask Resto
        </AppButton>
      </div>
    </div>
  )
}

function PageContainer({
  children,
  wide = false,
}: {
  children: ReactNode
  wide?: boolean
}) {
  return (
    <div className={`page-container ${wide ? "wide" : ""}`}>{children}</div>
  )
}

function CommandHint() {
  return (
    <div className="command-hint">
      Type <kbd>/</kbd> for commands
    </div>
  )
}
