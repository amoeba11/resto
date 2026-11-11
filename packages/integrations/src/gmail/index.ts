import type { GoogleOAuthConfig } from "./oauth";
import { encryptionKey } from "./secrets";

export * from "./client";
export * from "./messenger";
export * from "./mime";
export * from "./oauth";
export * from "./pubsub";
export * from "./secrets";

export type GmailConfig = {
  oauth: GoogleOAuthConfig;
  /** Encrypts refresh and access tokens at rest. */
  encryptionKey: Buffer;
  /** Instant new-mail notifications. Without it, Resto polls the mailbox instead. */
  push: { topic: string; audience: string; serviceAccountEmail?: string } | null;
};

type Env = Record<string, string | undefined>;

/**
 * Gmail is on when GOOGLE_CLIENT_ID is set; it then also needs GOOGLE_CLIENT_SECRET and
 * RESTO_ENCRYPTION_KEY. Push needs GMAIL_PUBSUB_TOPIC; without it the agent polls.
 */
export function gmailConfigFromEnv(env: Env = process.env): GmailConfig | null {
  if (!env.GOOGLE_CLIENT_ID) return null;
  const missing = ["GOOGLE_CLIENT_SECRET", "RESTO_ENCRYPTION_KEY"].filter((k) => !env[k]);
  if (missing.length) {
    throw new Error(`GOOGLE_CLIENT_ID is set, so Gmail also needs ${missing.join(" and ")}`);
  }
  const trim = (url: string) => url.replace(/\/$/, "");
  // The browser signs in on the app's own URL; Google's push needs the public one.
  const appUrl = trim(env.APP_URL || "http://localhost:3000");
  const publicUrl = trim(env.PUBLIC_URL || appUrl);
  return {
    oauth: {
      clientId: env.GOOGLE_CLIENT_ID,
      clientSecret: env.GOOGLE_CLIENT_SECRET!,
      redirectUri: env.GOOGLE_REDIRECT_URI || `${appUrl}/api/integrations/gmail/callback`,
    },
    encryptionKey: encryptionKey(env.RESTO_ENCRYPTION_KEY!),
    push: env.GMAIL_PUBSUB_TOPIC
      ? {
          topic: env.GMAIL_PUBSUB_TOPIC,
          audience: env.GMAIL_PUSH_AUDIENCE || `${publicUrl}/api/webhooks/gmail`,
          serviceAccountEmail: env.GMAIL_PUSH_SERVICE_ACCOUNT || undefined,
        }
      : null,
  };
}
