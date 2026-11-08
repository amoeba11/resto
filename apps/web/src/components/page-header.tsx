"use client";

import { type ReactNode } from "react";

export function PageHeader({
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
