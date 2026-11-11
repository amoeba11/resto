import type { OutboundMessage, SentMessage, SupplierMessenger } from "@resto/shared";
import type { GmailClient } from "./client";
import { buildMime, header, toGmailRaw } from "./mime";

/** Emails suppliers from the restaurant's own Gmail, so replies come back to the same inbox. */
export class GmailMessenger implements SupplierMessenger {
  readonly provider = "gmail";

  constructor(
    private readonly client: GmailClient,
    private readonly from: { address: string; name?: string | null },
  ) {}

  async send(message: OutboundMessage): Promise<SentMessage> {
    if (message.channel !== "email") {
      throw new Error(`Gmail adapter can't send ${message.channel} messages`);
    }
    const raw = toGmailRaw(
      buildMime({
        from: this.from,
        to: message.to,
        subject: message.subject ?? message.body.split("\n")[0]!.slice(0, 78),
        body: message.body,
        inReplyTo: message.thread?.inReplyTo,
        attachments: message.attachments,
      }),
    );
    const sent = await this.client.send(raw, message.thread?.threadId);
    // Gmail assigns the Message-ID; read it back so the next message can reply to this one.
    let internetMessageId: string | undefined;
    try {
      const meta = await this.client.getMessage(sent.id, "metadata", ["Message-ID"]);
      internetMessageId = header(meta.payload?.headers, "Message-ID") ?? undefined;
    } catch {
      internetMessageId = undefined;
    }
    return {
      provider: this.provider,
      externalId: sent.id,
      threadId: sent.threadId,
      internetMessageId,
    };
  }
}
