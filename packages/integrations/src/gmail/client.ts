/**
 * The Gmail REST endpoints Resto uses: send, read messages and attachments, follow the mailbox's
 * history, and start or stop push notifications.
 */
type Fetch = typeof fetch;

const BASE = "https://gmail.googleapis.com/gmail/v1/users/me";

export type GmailHeader = { name: string; value: string };

export type GmailPart = {
  partId?: string;
  mimeType?: string;
  filename?: string;
  headers?: GmailHeader[];
  body?: { size?: number; data?: string; attachmentId?: string };
  parts?: GmailPart[];
};

export type GmailMessage = {
  id: string;
  threadId: string;
  labelIds?: string[];
  snippet?: string;
  historyId?: string;
  internalDate?: string;
  payload?: GmailPart;
};

export type GmailHistoryPage = {
  history?: {
    id: string;
    messagesAdded?: { message: { id: string; threadId: string; labelIds?: string[] } }[];
  }[];
  nextPageToken?: string;
  historyId: string;
};

export class GmailApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "GmailApiError";
  }
}

export class GmailClient {
  constructor(
    /** Returns a valid access token, refreshing it when needed. */
    private readonly accessToken: () => Promise<string>,
    private readonly fetchImpl: Fetch = fetch,
  ) {}

  private async call<T>(
    path: string,
    init: { method?: string; query?: Record<string, string | string[]>; body?: unknown } = {},
  ): Promise<T> {
    const url = new URL(`${BASE}${path}`);
    for (const [key, value] of Object.entries(init.query ?? {})) {
      for (const v of Array.isArray(value) ? value : [value]) url.searchParams.append(key, v);
    }
    const response = await this.fetchImpl(url, {
      method: init.method ?? "GET",
      headers: {
        Authorization: `Bearer ${await this.accessToken()}`,
        ...(init.body === undefined ? {} : { "Content-Type": "application/json" }),
      },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
    });
    const text = await response.text();
    const json = text ? (JSON.parse(text) as T & { error?: { message?: string } }) : ({} as T);
    if (!response.ok) {
      const message = (json as { error?: { message?: string } }).error?.message ?? text;
      throw new GmailApiError(
        `Gmail ${path} failed (${response.status}): ${message}`,
        response.status,
      );
    }
    return json;
  }

  profile() {
    return this.call<{ emailAddress: string; historyId: string }>("/profile");
  }

  /** `raw` is the full RFC 5322 message, base64url-encoded. */
  send(raw: string, threadId?: string | null) {
    return this.call<{ id: string; threadId: string }>("/messages/send", {
      method: "POST",
      body: threadId ? { raw, threadId } : { raw },
    });
  }

  getMessage(id: string, format: "full" | "metadata" = "full", metadataHeaders: string[] = []) {
    return this.call<GmailMessage>(`/messages/${encodeURIComponent(id)}`, {
      query: { format, ...(metadataHeaders.length ? { metadataHeaders } : {}) },
    });
  }

  async getAttachment(messageId: string, attachmentId: string): Promise<Buffer> {
    const json = await this.call<{ data: string }>(
      `/messages/${encodeURIComponent(messageId)}/attachments/${encodeURIComponent(attachmentId)}`,
    );
    return Buffer.from(json.data, "base64url");
  }

  /** New inbox messages since a history id. Throws a 404 GmailApiError if the id is too old. */
  listHistory(startHistoryId: string, pageToken?: string) {
    return this.call<GmailHistoryPage>("/history", {
      query: {
        startHistoryId,
        historyTypes: "messageAdded",
        labelId: "INBOX",
        ...(pageToken ? { pageToken } : {}),
      },
    });
  }

  listMessages(q: string, maxResults = 50) {
    return this.call<{ messages?: { id: string; threadId: string }[] }>("/messages", {
      query: { q, maxResults: String(maxResults) },
    });
  }

  /** Push new-inbox notifications to a Pub/Sub topic. Expires after 7 days; renew daily. */
  watch(topicName: string) {
    return this.call<{ historyId: string; expiration: string }>("/watch", {
      method: "POST",
      body: { topicName, labelIds: ["INBOX"] },
    });
  }

  stop() {
    return this.call<Record<string, never>>("/stop", { method: "POST" });
  }
}
