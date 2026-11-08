"use client";

import { useState } from "react";
import { outlets, roles } from "@resto/shared/fixtures";
import { pages, navGroups } from "@/lib/navigation";

export function Sidebar({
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
