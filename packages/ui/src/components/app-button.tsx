"use client";

import { type ReactNode } from "react";

export function AppButton({
  children,
  primary,
  onClick,
  className = "",
  disabled = false,
}: {
  children: ReactNode
  primary?: boolean
  onClick: () => void
  className?: string
  disabled?: boolean
}) {
  return (
    <button
      disabled={disabled}
      onClick={onClick}
      className={`app-button ${primary ? "primary" : ""} ${className}`}
    >
      {children}
    </button>
  )
}
