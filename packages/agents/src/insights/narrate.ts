/**
 * Claude rewrites the sentences and the order. The numbers on each insight are left alone.
 * With no API key, or if the model reply isn't usable, the detector's own sentences stay.
 */
import type { InsightDraft } from "@resto/domain";
import { MODELS, type ClaudeClient } from "../llm";

export async function narrateInsights(
  claude: ClaudeClient | null,
  drafts: InsightDraft[],
): Promise<InsightDraft[]> {
  const ranked = [...drafts].sort((a, b) => b.impact - a.impact);
  if (!claude || ranked.length === 0) return ranked;
  try {
    const message = await claude.messages.create({
      model: MODELS.agent,
      max_tokens: 1200,
      system:
        "You write short findings for a restaurant owner. Use only the numbers you are given. Do not invent figures. Reply with JSON only: an array of {id, headline, detail} in the order the owner should read them, most urgent first. headline is one line. detail is one or two sentences.",
      messages: [
        {
          role: "user",
          content: JSON.stringify(
            ranked.map((draft) => ({
              id: draft.id,
              kind: draft.kind,
              impact: draft.impact,
              headline: draft.headline,
              detail: draft.detail,
              evidence: draft.evidence,
            })),
          ),
        },
      ],
    });
    const text = message.content
      .map((block) => (block.type === "text" ? block.text : ""))
      .join("")
      .trim();
    const parsed = JSON.parse(text.replace(/^```json\s*|```$/g, "")) as { id: string; headline: string; detail: string }[];
    if (!Array.isArray(parsed) || parsed.length === 0) return ranked;
    const byId = new Map(ranked.map((draft) => [draft.id, draft]));
    const ordered: InsightDraft[] = [];
    for (const row of parsed) {
      const draft = byId.get(row.id);
      if (!draft || typeof row.headline !== "string" || typeof row.detail !== "string") continue;
      ordered.push({ ...draft, headline: row.headline, detail: row.detail });
      byId.delete(row.id);
    }
    return [...ordered, ...byId.values()];
  } catch {
    return ranked;
  }
}
