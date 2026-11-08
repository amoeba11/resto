"use client";

import { AppButton } from "@resto/ui/components/app-button";

export function EmptyState({
  title,
  detail,
  action,
}: {
  title: string
  detail: string
  action?: { label: string; onClick: () => void }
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
