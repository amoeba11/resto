import Anthropic from "@anthropic-ai/sdk";

/**
 * Model choices from the spec (section 2): Haiku for high-volume parsing of supplier messages
 * and invoice lines, Sonnet for agent reasoning.
 */
export const MODELS = {
  parsing: "claude-haiku-5-5",
  agent: "claude-sonnet-5-5",
} as const;

/** The subset of the SDK the agents use, so tests can pass a fake. */
export type ClaudeClient = Pick<Anthropic, "messages">;

let client: ClaudeClient | null | undefined;

/** Claude when ANTHROPIC_API_KEY is set; otherwise null and agents use their fallbacks. */
export function claudeFromEnv(
  env: Record<string, string | undefined> = process.env,
): ClaudeClient | null {
  if (client !== undefined && env === process.env) return client;
  const made = env.ANTHROPIC_API_KEY ? new Anthropic({ apiKey: env.ANTHROPIC_API_KEY }) : null;
  if (env === process.env) client = made;
  return made;
}
