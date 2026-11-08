
export type Page = { section: string; title: string; icon: string; path: string }
export type Panel = {
  type: "filter" | "new" | "edit"
  title: string
  body?: string
} | null

export const pages: Record<string, Page> = {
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

export const navGroups = [
  ["TODAY", ["home", "approvals"]],
  ["PURCHASING", ["orders", "suppliers"]],
  ["STOCK & WASTE", ["count", "inventory", "waste"]],
  ["INSIGHTS & PLANNING", ["insights", "whatif", "menu", "prep"]],
  ["LABOR", ["schedule", "timesheets"]],
  ["FINANCE", ["pnl", "invoices", "payroll"]],
  ["CUSTOMERS", ["regulars", "campaigns"]],
] as const

const detailRoutes: Record<string, string> = {
  order: "orders",
  supplier: "suppliers",
  item: "inventory",
  dish: "menu",
  staff: "staff",
  invoice: "invoices",
  customer: "regulars",
  campaign: "campaigns",
  agent: "agents",
}

/** Maps a prototype route key ("orders", "order:freshfields-mar15") to a URL path. */
export function routeToPath(route: string): string {
  const [key, id] = route.split(":")
  if (id !== undefined && key && detailRoutes[key]) return `/${detailRoutes[key]}/${encodeURIComponent(id)}`
  if (!key || key === "home") return "/"
  return `/${key}`
}

/** Maps a URL path back to the prototype route key used for active nav state and role checks. */
export function pathToRoute(pathname: string): string {
  const [first, second] = pathname.split("/").filter(Boolean)
  if (!first) return "home"
  if (second) {
    const key = Object.keys(detailRoutes).find((k) => detailRoutes[k] === first)
    if (key) return `${key}:${decodeURIComponent(second)}`
  }
  return first
}
