"use client";

import { useEffect, useRef, useState } from "react";
import { type Panel, pages } from "@/lib/navigation";
import { api } from "@/lib/api";
import { AppButton } from "@resto/ui/components/app-button";

export function SidePanel({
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
                  <option>Deli</option>
                  <option>Roadhouse</option>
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

export function CommandPalette({
  navigate,
  close,
}: {
  navigate: (r: string) => void
  close: () => void
}) {
  const [query, setQuery] = useState("")
  const [hits, setHits] = useState<{ label: string; detail: string; route: string }[]>([])
  const input = useRef<HTMLInputElement>(null)
  useEffect(() => input.current?.focus(), [])
  useEffect(() => {
    if (query.trim().length < 2) {
      setHits([])
      return
    }
    const handle = setTimeout(() => {
      void api<{ hits: { label: string; detail: string; route: string }[] }>(
        `/api/search?q=${encodeURIComponent(query)}`,
      )
        .then((result) => setHits(result.hits))
        .catch(() => setHits([]))
    }, 200)
    return () => clearTimeout(handle)
  }, [query])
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
        {hits.map((hit) => (
          <button
            onClick={() => {
              navigate(hit.route)
              close()
            }}
            key={hit.route}
          >
            <i>⌕</i>
            <span>
              <strong>{hit.label}</strong>
              <small>{hit.detail}</small>
            </span>
            <b>↵</b>
          </button>
        ))}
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

export function AskResto({
  close,
  showToast: _showToast,
}: {
  close: () => void
  showToast: (t: string) => void
}) {
  const [value, setValue] = useState("")
  const [answer, setAnswer] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  async function ask() {
    setBusy(true)
    setAnswer(null)
    try {
      const result = await api<{ answer: string }>("/api/ask", {
        method: "POST",
        body: JSON.stringify({ question: value }),
      })
      setAnswer(result.answer)
    } catch (error) {
      setAnswer(error instanceof Error ? error.message : "Could not answer")
    } finally {
      setBusy(false)
    }
  }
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
        <AppButton primary disabled={!value || busy} onClick={() => void ask()}>
          {busy ? "Looking…" : "Ask Resto"}
        </AppButton>
        {answer ? <p>{answer}</p> : null}
      </div>
    </div>
  )
}
