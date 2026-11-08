export function Sparkline({ values }: { values: number[] }) {
  const min = Math.min(...values),
    max = Math.max(...values)
  const points = values
    .map(
      (v, i) => `${i * 16},${24 - ((v - min) / Math.max(max - min, 1)) * 20}`,
    )
    .join(" ")
  return (
    <svg className="sparkline" viewBox="0 0 82 28" aria-label="Price trend">
      <polyline points={points} />
    </svg>
  )
}

export function MiniLine({ values }: { values: number[] }) {
  const min = Math.min(...values),
    max = Math.max(...values)
  const points = values
    .map(
      (v, i) => `${i * 100},${110 - ((v - min) / Math.max(1, max - min)) * 90}`,
    )
    .join(" ")
  return (
    <svg className="mini-line" viewBox="0 0 400 125">
      <line x1="0" y1="115" x2="400" y2="115" />
      <polyline points={points} />
    </svg>
  )
}
