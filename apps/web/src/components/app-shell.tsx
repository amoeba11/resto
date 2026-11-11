"use client";

import { useEffect, useState, type ReactNode } from "react";
import { Sidebar } from "@/components/sidebar";
import { AskResto, CommandPalette, SidePanel } from "@/components/overlays";
import { useResto } from "@/components/resto-provider";
import { useApprovals } from "@/lib/api";
import { MailboxPoller } from "@/screens/live/integrations";

const anaRoutes = [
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
];

export function AppShell({ children }: { children: ReactNode }) {
  const s = useResto();
  const { role, route, navigate, setSelectedOutlet, setPalette } = s;
  const [mobileMenu, setMobileMenu] = useState(false);
  const [collapsed, setCollapsed] = useState<string[]>([]);
  const pendingApprovals = useApprovals({ outlet: s.selectedOutlet });

  useEffect(() => {
    const handleShortcut = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setPalette(true);
      }
    };
    window.addEventListener("keydown", handleShortcut);
    return () => window.removeEventListener("keydown", handleShortcut);
  }, [setPalette]);

  useEffect(() => {
    if (role === "ana" || role === "leila") setSelectedOutlet("deli");
    if (
      role === "ana" &&
      !anaRoutes.some((allowed) =>
        allowed.endsWith(":") ? route.startsWith(allowed) : route === allowed,
      )
    )
      navigate("home");
  }, [role, route, navigate, setSelectedOutlet]);

  return (
    <div className="app-shell">
      <header className="mobile-appbar">
        <button onClick={() => setMobileMenu(true)}>☰</button>
        <strong>Zingerman's</strong>
        <button onClick={() => s.setPanel({ type: "edit", title: "Page options" })}>⋯</button>
      </header>
      <Sidebar
        route={route}
        navigate={navigate}
        selectedOutlet={s.selectedOutlet}
        setSelectedOutlet={setSelectedOutlet}
        pending={pendingApprovals.data?.length ?? 0}
        role={role}
        setRole={s.setRole}
        collapsed={collapsed}
        setCollapsed={setCollapsed}
        openPalette={() => setPalette(true)}
        openAsk={() => s.setAskOpen(true)}
        mobileOpen={mobileMenu}
        closeMobile={() => setMobileMenu(false)}
      />
      <main className="app-main">{children}</main>
      {s.panel && <SidePanel panel={s.panel} close={() => s.setPanel(null)} showToast={s.showToast} />}
      <MailboxPoller />
      {s.palette && <CommandPalette navigate={navigate} close={() => setPalette(false)} />}
      {s.askOpen && <AskResto close={() => s.setAskOpen(false)} showToast={s.showToast} />}
      {s.toast && (
        <div className="toast">
          <span>{s.toast.text}</span>
          {s.toast.undo && (
            <button
              onClick={() => {
                s.toast?.undo?.();
                s.setToast(null);
              }}
            >
              Undo
            </button>
          )}
          <button onClick={() => s.setToast(null)}>×</button>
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
            <button className={route === key ? "active" : ""} onClick={() => navigate(key!)} key={key}>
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
  );
}
