"use client";

import { useEffect, useState, type ReactNode } from "react";
import { AppButton } from "@resto/ui/components/app-button";

export function AgentCallout({
  children,
  actions,
}: {
  children: ReactNode
  actions?: { approve: () => void; edit: () => void; skip: () => void }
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
