/**
 * Reads a what-if sentence into slider moves. Returns null when the sentence does not name
 * a supplier price, a menu price, or a rainy weekend. Nothing else is guessed.
 */
export function parseScenario(prompt: string): {
  supplierChangePct?: number;
  menuChangePct?: number;
  coversFactor?: number;
} | null {
  const text = prompt.toLowerCase();
  const match = text.match(/(\d+(?:\.\d+)?)\s*%/);
  const amount = match ? Number(match[1]) : null;
  const down = /drop|fall|down|lower|cut/.test(text);
  if (text.includes("menu") && text.includes("price") && amount != null) {
    return { menuChangePct: down ? -amount : amount };
  }
  if ((text.includes("supplier") || text.includes("dairy") || text.includes("price")) && amount != null) {
    return { supplierChangePct: down ? -amount : amount };
  }
  if (text.includes("rain")) return { coversFactor: 0.85 };
  return null;
}
