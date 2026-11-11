/**
 * Gmail push notifications arrive through a Google Pub/Sub push subscription. Each request
 * carries a Google-signed OIDC token (set "Enable authentication" on the subscription) and a
 * message saying which mailbox changed. The message holds no mail, only a history id, so the
 * handler still reads new mail through the Gmail API.
 */
import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from "jose";

const GOOGLE_CERTS = new URL("https://www.googleapis.com/oauth2/v3/certs");
let googleKeys: JWTVerifyGetKey | undefined;

export type PushVerification = {
  /** The audience set on the push subscription, usually the webhook URL. */
  audience: string;
  /** The service account the subscription authenticates as; any Google-signed caller if unset. */
  serviceAccountEmail?: string;
  /** For tests. */
  keys?: JWTVerifyGetKey;
};

export async function verifyPubSubPush(
  authorization: string | null,
  options: PushVerification,
): Promise<boolean> {
  const token = authorization?.match(/^Bearer\s+(.+)$/i)?.[1];
  if (!token) return false;
  try {
    const keys = options.keys ?? (googleKeys ??= createRemoteJWKSet(GOOGLE_CERTS));
    const { payload } = await jwtVerify(token, keys, {
      issuer: ["https://accounts.google.com", "accounts.google.com"],
      audience: options.audience,
    });
    if (options.serviceAccountEmail) {
      return payload.email === options.serviceAccountEmail && payload.email_verified === true;
    }
    return true;
  } catch {
    return false;
  }
}

export type GmailPushNotice = { emailAddress: string; historyId: string };

/** Reads `{ message: { data } }`, where data is base64 JSON `{ emailAddress, historyId }`. */
export function readGmailPush(body: unknown): GmailPushNotice | null {
  const data = (body as { message?: { data?: unknown } } | null)?.message?.data;
  if (typeof data !== "string") return null;
  try {
    const notice = JSON.parse(Buffer.from(data, "base64").toString("utf8")) as {
      emailAddress?: unknown;
      historyId?: unknown;
    };
    if (typeof notice.emailAddress !== "string") return null;
    return {
      emailAddress: notice.emailAddress.toLowerCase(),
      historyId: String(notice.historyId ?? ""),
    };
  } catch {
    return null;
  }
}
