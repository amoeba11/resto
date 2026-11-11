/**
 * Supplier messaging: WhatsApp and SMS through Twilio, or a mock outbox when Twilio keys are not set.
 */
import { createHmac, timingSafeEqual } from "node:crypto";
import type {
  OutboundMessage,
  SentMessage,
  SupplierChannel,
  SupplierMessenger,
} from "@resto/shared";

type Fetch = typeof fetch;

export type TwilioConfig = {
  accountSid: string;
  authToken: string;
  /** Your Twilio WhatsApp sender, e.g. "+14155238886". */
  whatsappFrom: string;
  /** SMS sender; defaults to the WhatsApp number. */
  smsFrom?: string;
};

export class TwilioMessenger implements SupplierMessenger {
  readonly provider = "twilio";

  constructor(
    private readonly config: TwilioConfig,
    private readonly fetchImpl: Fetch = fetch,
  ) {}

  async send(message: OutboundMessage): Promise<SentMessage> {
    if (message.channel !== "whatsapp" && message.channel !== "sms") {
      throw new Error(`Twilio adapter can't send ${message.channel} messages`);
    }
    const whatsapp = message.channel === "whatsapp";
    const bare = (n: string) => n.replace(/^whatsapp:/, "");
    const from = whatsapp
      ? `whatsapp:${bare(this.config.whatsappFrom)}`
      : bare(this.config.smsFrom ?? this.config.whatsappFrom);
    const to = whatsapp ? `whatsapp:${bare(message.to)}` : bare(message.to);

    const url = `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(this.config.accountSid)}/Messages.json`;
    const auth = Buffer.from(`${this.config.accountSid}:${this.config.authToken}`).toString(
      "base64",
    );
    const response = await this.fetchImpl(url, {
      method: "POST",
      headers: {
        Authorization: `Basic ${auth}`,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: new URLSearchParams({ From: from, To: to, Body: message.body }),
    });
    const json = (await response.json().catch(() => ({}))) as {
      sid?: string;
      message?: string;
      code?: number;
    };
    if (!response.ok || !json.sid) {
      throw new Error(
        `Twilio send failed (${response.status}${json.code ? ` ${json.code}` : ""}): ${json.message ?? "no message"}`,
      );
    }
    return { provider: this.provider, externalId: json.sid };
  }
}

/** Records messages instead of sending them. Used in local dev, tests and demos. */
export class MockMessenger implements SupplierMessenger {
  readonly provider = "mock";
  readonly outbox: (OutboundMessage & SentMessage & { at: Date })[] = [];

  constructor(
    private readonly channels: readonly SupplierChannel[] = ["whatsapp", "sms", "email"],
  ) {}

  async send(message: OutboundMessage): Promise<SentMessage> {
    if (!this.channels.includes(message.channel)) {
      throw new Error(`The mock messenger doesn't handle ${message.channel} messages`);
    }
    const n = this.outbox.length + 1;
    const sent: SentMessage = { provider: this.provider, externalId: `mock_msg_${n}` };
    if (message.channel === "email") {
      sent.threadId = message.thread?.threadId ?? `mock_thread_${n}`;
      sent.internetMessageId = `<mock_msg_${n}@resto.test>`;
    }
    this.outbox.push({ ...message, ...sent, at: new Date() });
    return sent;
  }
}

/** Sends each message through the adapter for its channel: Twilio for chat, Gmail for email. */
export class ChannelRouter implements SupplierMessenger {
  readonly provider = "router";

  constructor(private readonly routes: Partial<Record<SupplierChannel, SupplierMessenger>>) {}

  async send(message: OutboundMessage): Promise<SentMessage> {
    const target = this.routes[message.channel];
    if (!target) throw new Error(`No adapter is set up for ${message.channel} messages`);
    return target.send(message);
  }
}

/**
 * Checks the X-Twilio-Signature header on an inbound webhook: base64 HMAC-SHA1 of the full URL
 * followed by each POST parameter name and value, sorted by name, keyed with the auth token.
 */
export function twilioSignature(
  authToken: string,
  url: string,
  params: Record<string, string>,
): string {
  const data = Object.keys(params)
    .sort()
    .reduce((acc, key) => acc + key + params[key], url);
  return createHmac("sha1", authToken).update(Buffer.from(data, "utf-8")).digest("base64");
}

export function validateTwilioSignature(
  authToken: string,
  signature: string | null | undefined,
  url: string,
  params: Record<string, string>,
): boolean {
  if (!signature) return false;
  const expected = Buffer.from(twilioSignature(authToken, url, params));
  const given = Buffer.from(signature);
  return expected.length === given.length && timingSafeEqual(expected, given);
}

/** The fields Resto uses from a Twilio inbound message webhook. */
export function readTwilioInbound(params: Record<string, string>) {
  const from = params.From ?? "";
  return {
    from: from.replace(/^whatsapp:/, ""),
    channel: from.startsWith("whatsapp:") ? ("whatsapp" as const) : ("sms" as const),
    body: params.Body ?? "",
    externalId: params.MessageSid ?? params.SmsSid ?? "",
  };
}
