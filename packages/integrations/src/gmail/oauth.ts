/**
 * Google OAuth for connecting a restaurant's Gmail. The owner signs in once; Resto keeps the
 * refresh token (encrypted) and trades it for short-lived access tokens.
 */
type Fetch = typeof fetch;

export type GoogleOAuthConfig = {
  clientId: string;
  clientSecret: string;
  /** Must match an authorised redirect URI on the Google Cloud OAuth client. */
  redirectUri: string;
};

/**
 * Read mail (to pick up supplier replies and invoices) and send as the restaurant. Reading is a
 * restricted scope: fine for up to 100 test users, Google verification after that.
 */
export const GMAIL_SCOPES = [
  "https://www.googleapis.com/auth/gmail.readonly",
  "https://www.googleapis.com/auth/gmail.send",
] as const;

const AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";
const TOKEN_URL = "https://oauth2.googleapis.com/token";
const REVOKE_URL = "https://oauth2.googleapis.com/revoke";

export type GoogleTokens = {
  accessToken: string;
  expiresAt: Date;
  /** Only returned on the first consent (we always ask with prompt=consent). */
  refreshToken: string | null;
  scopes: string;
};

export class GoogleOAuthError extends Error {
  constructor(
    message: string,
    /** "invalid_grant" means the owner revoked access or the token expired: reconnect. */
    readonly code: string | null,
  ) {
    super(message);
    this.name = "GoogleOAuthError";
  }
}

export function googleAuthUrl(
  config: GoogleOAuthConfig,
  options: { state: string; loginHint?: string },
): string {
  const params = new URLSearchParams({
    client_id: config.clientId,
    redirect_uri: config.redirectUri,
    response_type: "code",
    scope: GMAIL_SCOPES.join(" "),
    access_type: "offline",
    prompt: "consent",
    include_granted_scopes: "true",
    state: options.state,
  });
  if (options.loginHint) params.set("login_hint", options.loginHint);
  return `${AUTH_URL}?${params}`;
}

async function tokenRequest(
  params: Record<string, string>,
  fetchImpl: Fetch,
  now: Date,
): Promise<GoogleTokens> {
  const response = await fetchImpl(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(params),
  });
  const json = (await response.json().catch(() => ({}))) as {
    access_token?: string;
    expires_in?: number;
    refresh_token?: string;
    scope?: string;
    error?: string;
    error_description?: string;
  };
  if (!response.ok || !json.access_token) {
    throw new GoogleOAuthError(
      `Google token request failed (${response.status}): ${json.error_description ?? json.error ?? "no details"}`,
      json.error ?? null,
    );
  }
  return {
    accessToken: json.access_token,
    expiresAt: new Date(now.getTime() + (json.expires_in ?? 3600) * 1000),
    refreshToken: json.refresh_token ?? null,
    scopes: json.scope ?? "",
  };
}

export function exchangeGoogleCode(
  config: GoogleOAuthConfig,
  code: string,
  fetchImpl: Fetch = fetch,
  now = new Date(),
): Promise<GoogleTokens> {
  return tokenRequest(
    {
      code,
      client_id: config.clientId,
      client_secret: config.clientSecret,
      redirect_uri: config.redirectUri,
      grant_type: "authorization_code",
    },
    fetchImpl,
    now,
  );
}

export function refreshGoogleToken(
  config: Pick<GoogleOAuthConfig, "clientId" | "clientSecret">,
  refreshToken: string,
  fetchImpl: Fetch = fetch,
  now = new Date(),
): Promise<GoogleTokens> {
  return tokenRequest(
    {
      refresh_token: refreshToken,
      client_id: config.clientId,
      client_secret: config.clientSecret,
      grant_type: "refresh_token",
    },
    fetchImpl,
    now,
  );
}

/** Revokes the grant so the restaurant no longer appears under "Apps with access" in Google. */
export async function revokeGoogleToken(token: string, fetchImpl: Fetch = fetch): Promise<void> {
  await fetchImpl(`${REVOKE_URL}?token=${encodeURIComponent(token)}`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
  });
}
