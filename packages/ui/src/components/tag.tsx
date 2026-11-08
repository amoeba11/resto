import { type ReactNode } from "react";

export function Tag({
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
