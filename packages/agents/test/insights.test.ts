import { describe, expect, it } from "vitest";
import type { InsightDraft } from "@resto/domain";
import type { ClaudeClient } from "../src/llm";
import { narrateInsights } from "../src/insights/narrate";

const drafts: InsightDraft[] = [
  {
    id: "ins_a",
    outletId: "deli",
    itemId: "romaine",
    kind: "waste",
    typeLabel: "Waste",
    headline: "Romaine waste",
    detail: "$40 thrown out.",
    impact: 40,
    action: "suggest_special",
    actionLabel: "Suggest a special",
    evidence: { cost: 40 },
    chart: [10, 30],
  },
  {
    id: "ins_b",
    outletId: "roadhouse",
    itemId: "strawberries",
    kind: "expiring",
    typeLabel: "Waste",
    headline: "Strawberries expire",
    detail: "$120 at risk.",
    impact: 120,
    action: "suggest_special",
    actionLabel: "Suggest a special",
    evidence: { surplus: 28 },
    chart: [120],
  },
];

describe("narrateInsights", () => {
  it("keeps the detector's sentences when Claude is not configured", async () => {
    const result = await narrateInsights(null, drafts);
    expect(result.map((row) => row.id)).toEqual(["ins_b", "ins_a"]);
    expect(result[0]?.detail).toBe("$120 at risk.");
    expect(result[0]?.impact).toBe(120);
  });

  it("uses Claude's wording and leaves the dollars on the finding", async () => {
    const claude = {
      messages: {
        create: async () => ({
          content: [
            {
              type: "text" as const,
              text: JSON.stringify([
                { id: "ins_a", headline: "Lettuce first", detail: "Still $40." },
                { id: "ins_b", headline: "Berries next", detail: "Still $120." },
              ]),
            },
          ],
        }),
      },
    } as unknown as ClaudeClient;
    const result = await narrateInsights(claude, drafts);
    expect(result.map((row) => row.headline)).toEqual(["Lettuce first", "Berries next"]);
    expect(result.map((row) => row.impact)).toEqual([40, 120]);
  });
});
