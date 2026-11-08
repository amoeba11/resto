"use client";

import { useState } from "react";
import { type Panel } from "@/lib/navigation";

export function DatabaseHeader({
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
