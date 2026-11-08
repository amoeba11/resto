import { type ReactNode } from "react";

export function PageContainer({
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

export function CommandHint() {
  return (
    <div className="command-hint">
      Type <kbd>/</kbd> for commands
    </div>
  )
}
