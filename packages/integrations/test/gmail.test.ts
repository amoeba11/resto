import { randomBytes } from "node:crypto";
import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT } from "jose";
import { describe, expect, it } from "vitest";
import {
  buildMime,
  ChannelRouter,
  decryptSecret,
  encryptionKey,
  encryptSecret,
  exchangeGoogleCode,
  GmailClient,
  GmailMessenger,
  gmailConfigFromEnv,
  GoogleOAuthError,
  MockMessenger,
  parseAddress,
  parseGmailMessage,
  readGmailPush,
  refreshGoogleToken,
  stripQuotedReply,
  toGmailRaw,
  verifyPubSubPush,
} from "../src";

const b64url = (s: string) => Buffer.from(s, "utf8").toString("base64url");
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

describe("buildMime", () => {
  it("writes headers, a UTF-8 body and attachments", () => {
    const mime = buildMime({
      from: { address: "owner@deli.test", name: "Zingerman's" },
      to: "orders@coastal.test",
      subject: "Order PO-ABC123 · Deli",
      body: "Hi Maya,\n2 gal whole milk",
      inReplyTo: "<abc@mail.gmail.com>",
      attachments: [
        { filename: "order.txt", contentType: "text/plain", data: Buffer.from("milk") },
      ],
    });
    expect(mime).toContain(`From: "Zingerman's" <owner@deli.test>`);
    expect(mime).toContain("To: orders@coastal.test");
    expect(mime).toContain(
      `Subject: =?UTF-8?B?${Buffer.from("Order PO-ABC123 · Deli").toString("base64")}?=`,
    );
    expect(mime).toContain("In-Reply-To: <abc@mail.gmail.com>");
    expect(mime).toContain("References: <abc@mail.gmail.com>");
    expect(mime).toMatch(/Content-Type: multipart\/mixed; boundary="resto_[0-9a-f]+"/);
    expect(mime).toContain(Buffer.from("Hi Maya,\r\n2 gal whole milk").toString("base64"));
    expect(mime).toContain(`Content-Disposition: attachment; filename="order.txt"`);
  });

  it("keeps header injection out of the subject and recipient", () => {
    const mime = buildMime({
      from: { address: "a@b.test" },
      to: "x@y.test\r\nBcc: evil@z.test",
      subject: "Hi\r\nBcc: evil@z.test",
      body: "x",
    });
    expect(mime).not.toMatch(/^Bcc:/m);
  });
});

describe("parseGmailMessage", () => {
  it("reads sender, subject, plain text and attachments", () => {
    const email = parseGmailMessage({
      id: "m1",
      threadId: "t1",
      labelIds: ["INBOX"],
      internalDate: "1773400000000",
      payload: {
        mimeType: "multipart/mixed",
        headers: [
          { name: "From", value: '"Maya Chen" <Maya@Coastal.test>' },
          { name: "Subject", value: "Re: Order PO-ABC123" },
          { name: "Message-ID", value: "<reply1@mail.test>" },
        ],
        parts: [
          {
            mimeType: "multipart/alternative",
            parts: [
              { mimeType: "text/plain", body: { data: b64url("Confirmed, thanks!") } },
              { mimeType: "text/html", body: { data: b64url("<p>Confirmed</p>") } },
            ],
          },
          {
            mimeType: "application/pdf",
            filename: "INV-77.pdf",
            body: { size: 2048, attachmentId: "att1" },
          },
        ],
      },
    });
    expect(email.from).toEqual({ name: "Maya Chen", address: "maya@coastal.test" });
    expect(email.subject).toBe("Re: Order PO-ABC123");
    expect(email.internetMessageId).toBe("<reply1@mail.test>");
    expect(email.text).toBe("Confirmed, thanks!");
    expect(email.attachments).toEqual([
      {
        filename: "INV-77.pdf",
        contentType: "application/pdf",
        size: 2048,
        attachmentId: "att1",
        data: null,
      },
    ]);
  });

  it("falls back to HTML without the quoted conversation", () => {
    const email = parseGmailMessage({
      id: "m2",
      threadId: "t2",
      payload: {
        mimeType: "text/html",
        body: {
          data: b64url(
            `<div>Short 2 cases of oat milk &amp; rest ok</div><div class="gmail_quote">On Fri wrote: old order</div>`,
          ),
        },
      },
    });
    expect(email.text).toBe("Short 2 cases of oat milk & rest ok");
  });

  it("parses bare and named addresses", () => {
    expect(parseAddress("orders@x.test")).toEqual({ name: null, address: "orders@x.test" });
    expect(parseAddress("Bob <BOB@X.test>")).toEqual({ name: "Bob", address: "bob@x.test" });
    expect(parseAddress(null)).toBeNull();
  });
});

describe("stripQuotedReply", () => {
  it("cuts Gmail, Outlook and phone quote markers", () => {
    expect(
      stripQuotedReply(
        "Confirmed for Friday.\n\nOn Thu, Mar 12, 2026 at 5:00 AM Resto <o@d.test> wrote:\n> Order",
      ),
    ).toBe("Confirmed for Friday.");
    expect(
      stripQuotedReply(
        "Can only do 10.\r\n\r\nFrom: Resto\r\nSent: Thursday\r\nTo: Maya\r\nSubject: Order",
      ),
    ).toBe("Can only do 10.");
    expect(stripQuotedReply("ok\n\nSent from my iPhone")).toBe("ok");
    expect(stripQuotedReply("All good\n-- \nMaya, Coastal Dairy")).toBe("All good");
  });
});

describe("token encryption", () => {
  const key = randomBytes(32);

  it("round-trips and detects tampering", () => {
    const sealed = encryptSecret("1//refresh-token", key);
    expect(sealed).not.toContain("refresh");
    expect(decryptSecret(sealed, key)).toBe("1//refresh-token");
    const [v, iv, tag, data] = sealed.split(".");
    const flipped = `${v}.${iv}.${tag}.${data!.slice(0, -2)}AA`;
    expect(() => decryptSecret(flipped, key)).toThrow();
    expect(() => decryptSecret(sealed, randomBytes(32))).toThrow();
  });

  it("requires a 32-byte key", () => {
    expect(() => encryptionKey(Buffer.from("short").toString("base64"))).toThrow(/32 bytes/);
  });
});

describe("gmailConfigFromEnv", () => {
  const key = randomBytes(32).toString("base64");

  it("is off without a client id and loud when half set up", () => {
    expect(gmailConfigFromEnv({})).toBeNull();
    expect(() => gmailConfigFromEnv({ GOOGLE_CLIENT_ID: "id" })).toThrow(/GOOGLE_CLIENT_SECRET/);
  });

  it("signs in on the app URL and takes push on the public URL", () => {
    const config = gmailConfigFromEnv({
      GOOGLE_CLIENT_ID: "id",
      GOOGLE_CLIENT_SECRET: "secret",
      RESTO_ENCRYPTION_KEY: key,
      PUBLIC_URL: "https://resto.ngrok.app/",
      GMAIL_PUBSUB_TOPIC: "projects/p/topics/gmail",
    })!;
    expect(config.oauth.redirectUri).toBe("http://localhost:3000/api/integrations/gmail/callback");
    expect(config.push).toEqual({
      topic: "projects/p/topics/gmail",
      audience: "https://resto.ngrok.app/api/webhooks/gmail",
      serviceAccountEmail: undefined,
    });
  });
});

describe("Google OAuth", () => {
  it("exchanges a code and reports a revoked refresh token", async () => {
    const seen: URLSearchParams[] = [];
    const fetchImpl = (async (_url: string, init: RequestInit) => {
      const params = new URLSearchParams(String(init.body));
      seen.push(params);
      return params.get("grant_type") === "refresh_token"
        ? json({ error: "invalid_grant", error_description: "Token has been revoked" }, 400)
        : json({ access_token: "ya29", expires_in: 3599, refresh_token: "1//r", scope: "a b" });
    }) as typeof fetch;
    const config = { clientId: "id", clientSecret: "s", redirectUri: "http://x/cb" };
    const tokens = await exchangeGoogleCode(config, "code1", fetchImpl, new Date(0));
    expect(tokens).toEqual({
      accessToken: "ya29",
      expiresAt: new Date(3_599_000),
      refreshToken: "1//r",
      scopes: "a b",
    });
    expect(seen[0]!.get("code")).toBe("code1");
    const failure = await refreshGoogleToken(config, "1//r", fetchImpl).catch((e: unknown) => e);
    expect(failure).toBeInstanceOf(GoogleOAuthError);
    expect((failure as GoogleOAuthError).code).toBe("invalid_grant");
  });
});

describe("GmailMessenger", () => {
  it("sends in the thread and reads back the Message-ID", async () => {
    const calls: { url: string; method: string; body: unknown; auth: string | null }[] = [];
    const fetchImpl = (async (url: URL, init: RequestInit) => {
      calls.push({
        url: url.toString(),
        method: init.method ?? "GET",
        body: init.body ? JSON.parse(String(init.body)) : null,
        auth: new Headers(init.headers).get("authorization"),
      });
      if (url.pathname.endsWith("/messages/send")) return json({ id: "sent1", threadId: "t9" });
      return json({
        id: "sent1",
        threadId: "t9",
        payload: { headers: [{ name: "Message-ID", value: "<sent1@mail.gmail.com>" }] },
      });
    }) as unknown as typeof fetch;
    const messenger = new GmailMessenger(new GmailClient(async () => "token", fetchImpl), {
      address: "owner@deli.test",
      name: "Zingerman's",
    });
    const sent = await messenger.send({
      to: "orders@coastal.test",
      channel: "email",
      subject: "Re: Order PO-ABC123",
      body: "Just checking in",
      thread: { threadId: "t9", inReplyTo: "<first@mail.gmail.com>" },
    });
    expect(sent).toEqual({
      provider: "gmail",
      externalId: "sent1",
      threadId: "t9",
      internetMessageId: "<sent1@mail.gmail.com>",
    });
    const send = calls[0]!;
    expect(send.auth).toBe("Bearer token");
    const body = send.body as { raw: string; threadId: string };
    expect(body.threadId).toBe("t9");
    const raw = Buffer.from(body.raw, "base64url").toString();
    expect(raw).toContain("In-Reply-To: <first@mail.gmail.com>");
    expect(raw).toContain("Subject: Re: Order PO-ABC123");
    expect(toGmailRaw("x")).toBe("eA");
    await expect(messenger.send({ to: "+1", channel: "sms", body: "x" })).rejects.toThrow(
      /can't send sms/,
    );
  });
});

describe("ChannelRouter", () => {
  it("sends each channel through its adapter and refuses the rest", async () => {
    const chat = new MockMessenger(["whatsapp", "sms"]);
    const email = new MockMessenger(["email"]);
    const router = new ChannelRouter({ whatsapp: chat, sms: chat, email });
    await router.send({ to: "+1", channel: "whatsapp", body: "a" });
    const sent = await router.send({ to: "a@b.test", channel: "email", body: "b", subject: "s" });
    expect(chat.outbox).toHaveLength(1);
    expect(email.outbox).toHaveLength(1);
    expect(sent.threadId).toBe("mock_thread_1");
    await expect(router.send({ to: "+1", channel: "voice", body: "c" })).rejects.toThrow(
      /No adapter/,
    );
    await expect(chat.send({ to: "a@b.test", channel: "email", body: "d" })).rejects.toThrow(
      /doesn't handle email/,
    );
  });
});

describe("Pub/Sub push", () => {
  it("accepts Google-signed tokens for our audience only", async () => {
    const { publicKey, privateKey } = await generateKeyPair("RS256");
    const jwk = { ...(await exportJWK(publicKey)), kid: "k1", alg: "RS256" };
    const keys = createLocalJWKSet({ keys: [jwk] });
    const sign = (claims: Record<string, unknown>, audience: string) =>
      new SignJWT(claims)
        .setProtectedHeader({ alg: "RS256", kid: "k1" })
        .setIssuer("https://accounts.google.com")
        .setAudience(audience)
        .setIssuedAt()
        .setExpirationTime("5m")
        .sign(privateKey);
    const options = {
      audience: "https://resto.test/api/webhooks/gmail",
      serviceAccountEmail: "push@p.iam.gserviceaccount.com",
      keys,
    };
    const good = await sign(
      { email: "push@p.iam.gserviceaccount.com", email_verified: true },
      options.audience,
    );
    expect(await verifyPubSubPush(`Bearer ${good}`, options)).toBe(true);
    const wrongAudience = await sign(
      { email: "push@p.iam.gserviceaccount.com", email_verified: true },
      "https://other.test",
    );
    expect(await verifyPubSubPush(`Bearer ${wrongAudience}`, options)).toBe(false);
    const wrongAccount = await sign({ email: "x@y.test", email_verified: true }, options.audience);
    expect(await verifyPubSubPush(`Bearer ${wrongAccount}`, options)).toBe(false);
    expect(await verifyPubSubPush(null, options)).toBe(false);
  });

  it("reads which mailbox changed", () => {
    const data = Buffer.from(
      JSON.stringify({ emailAddress: "Owner@Deli.test", historyId: 42 }),
    ).toString("base64");
    expect(readGmailPush({ message: { data } })).toEqual({
      emailAddress: "owner@deli.test",
      historyId: "42",
    });
    expect(readGmailPush({})).toBeNull();
  });
});
