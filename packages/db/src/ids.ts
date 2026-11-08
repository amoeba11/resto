import { randomBytes } from "node:crypto";

const ALPHABET = "0123456789abcdefghijkmnpqrstuvwxyz";

/**
 * Short, readable, prefixed ids such as `po_7k2m9x4q1d`. The prefix makes ids in logs,
 * URLs and the audit trail self-describing.
 */
export function newId(prefix: string, length = 12): string {
  const bytes = randomBytes(length);
  let out = "";
  for (let i = 0; i < length; i++) out += ALPHABET[bytes[i]! % ALPHABET.length];
  return `${prefix}_${out}`;
}
