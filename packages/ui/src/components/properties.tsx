import { type ReactNode } from "react";

export function Properties({ items }: { items: [string, ReactNode][] }) {
  return (
    <div className="properties">
      {items.map(([label, value]) => (
        <div key={label}>
          <span>{label}</span>
          <strong>{value}</strong>
        </div>
      ))}
    </div>
  )
}
