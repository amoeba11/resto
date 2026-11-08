"use client";

import { useState, type ReactNode } from "react";
import { Tag } from "@resto/ui/components/tag";

export function Toggle({
  label,
  children,
  count,
}: {
  label: string
  children: ReactNode
  count?: number
}) {
  const [open, setOpen] = useState(false)
  return (
    <div className={`toggle ${open ? "open" : ""}`}>
      <button onClick={() => setOpen(!open)}>
        <span>▸</span>
        {label}
        {count !== undefined && <Tag tone="green">{count}</Tag>}
      </button>
      {open && <div>{children}</div>}
    </div>
  )
}
