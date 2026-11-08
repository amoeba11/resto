/** Words that do not help tell items apart. */
const STOP = new Set([
  "a",
  "an",
  "the",
  "of",
  "and",
  "fresh",
  "x",
  "pack",
  "case",
  "cases",
  "each",
  "unit",
  "units",
  "gal",
  "gallon",
  "gallons",
  "oz",
  "lb",
  "lbs",
  "kg",
  "g",
  "qt",
  "quart",
  "l",
  "ml",
  "dozen",
  "doz",
  "carton",
  "cartons",
  "tub",
  "tubs",
]);

export function tokens(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z\s-]/g, " ")
    .split(/[\s-]+/)
    .map((t) => t.replace(/(ies)$/, "y").replace(/(?<!s)s$/, ""))
    .filter((t) => t.length > 1 && !STOP.has(t));
}

/** Share of the shorter name's words that appear in the other. 1 means one name contains the other. */
export function nameScore(a: string, b: string): number {
  const ta = new Set(tokens(a));
  const tb = new Set(tokens(b));
  if (!ta.size || !tb.size) return 0;
  let shared = 0;
  for (const t of ta) if (tb.has(t)) shared++;
  return shared / Math.min(ta.size, tb.size);
}

/** Best match by name, or undefined when nothing scores at least `min`. */
export function bestMatch<T>(
  name: string,
  candidates: T[],
  label: (c: T) => string,
  min = 0.5,
): T | undefined {
  let best: T | undefined;
  let bestScore = min - Number.EPSILON;
  for (const c of candidates) {
    const score = nameScore(name, label(c));
    if (score > bestScore) {
      best = c;
      bestScore = score;
    }
  }
  return best;
}

export const usd = (n: number) =>
  `$${(Math.round(n * 100) / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
export const round2 = (n: number) => Math.round(n * 100) / 100;
export const round3 = (n: number) => Math.round(n * 1000) / 1000;

/** "12 gal" / "3.2 kg" without trailing zeros. */
/** Count units that read better in the plural ("12 cartons"); measures stay as they are ("12 gal"). */
const PLURAL_UNITS = new Set(["carton", "tub", "portion", "case", "bag", "box", "bottle", "loaf"]);

export const qtyLabel = (qty: number, unit: string) =>
  `${round3(qty)} ${round3(qty) !== 1 && PLURAL_UNITS.has(unit) ? `${unit}s` : unit}`;

export const CHANNEL_LABELS: Record<string, string> = {
  whatsapp: "WhatsApp",
  sms: "SMS",
  email: "email",
  voice: "phone",
};
