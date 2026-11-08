import { describe, expect, it, vi } from "vitest";
import {
  messengerFromEnv,
  MockMessenger,
  readTwilioInbound,
  TwilioMessenger,
  twilioSignature,
  validateTwilioSignature,
} from "../src";

describe("TwilioMessenger", () => {
  it("posts a WhatsApp message to the Twilio API", async () => {
    const fetchImpl = vi.fn(
      async (_url: string | URL | Request, _init?: RequestInit) =>
        new Response(JSON.stringify({ sid: "SM123" }), { status: 201 }),
    );
    const messenger = new TwilioMessenger(
      { accountSid: "AC1", authToken: "secret", whatsappFrom: "+14155238886" },
      fetchImpl as unknown as typeof fetch,
    );
    const sent = await messenger.send({
      to: "+14155550188",
      channel: "whatsapp",
      body: "Hi Marco",
    });
    expect(sent).toEqual({ provider: "twilio", externalId: "SM123" });
    const [url, init] = fetchImpl.mock.calls[0]!;
    expect(url).toBe("https://api.twilio.com/2010-04-01/Accounts/AC1/Messages.json");
    const body = new URLSearchParams(String(init!.body));
    expect(body.get("From")).toBe("whatsapp:+14155238886");
    expect(body.get("To")).toBe("whatsapp:+14155550188");
    expect(body.get("Body")).toBe("Hi Marco");
    expect((init!.headers as Record<string, string>).Authorization).toBe(
      `Basic ${Buffer.from("AC1:secret").toString("base64")}`,
    );
  });

  it("surfaces Twilio errors", async () => {
    const fetchImpl = async () =>
      new Response(JSON.stringify({ code: 63016, message: "Outside the 24h window" }), {
        status: 400,
      });
    const messenger = new TwilioMessenger(
      { accountSid: "AC1", authToken: "x", whatsappFrom: "+1" },
      fetchImpl as typeof fetch,
    );
    await expect(messenger.send({ to: "+2", channel: "whatsapp", body: "x" })).rejects.toThrow(
      /63016/,
    );
  });
});

describe("Twilio webhooks", () => {
  const params = { Body: "Confirmed", From: "whatsapp:+14155550188", MessageSid: "SM9" };
  const url = "https://resto.example.com/api/webhooks/twilio";

  it("accepts a correctly signed request and rejects a tampered one", () => {
    const signature = twilioSignature("token", url, params);
    expect(validateTwilioSignature("token", signature, url, params)).toBe(true);
    expect(validateTwilioSignature("token", signature, url, { ...params, Body: "Cancel" })).toBe(
      false,
    );
    expect(validateTwilioSignature("token", null, url, params)).toBe(false);
  });

  it("reads the sender, channel and text", () => {
    expect(readTwilioInbound(params)).toEqual({
      from: "+14155550188",
      channel: "whatsapp",
      body: "Confirmed",
      externalId: "SM9",
    });
  });
});

describe("messengerFromEnv", () => {
  it("uses the mock without Twilio keys", () => {
    expect(messengerFromEnv({})).toBeInstanceOf(MockMessenger);
    expect(
      messengerFromEnv({
        TWILIO_ACCOUNT_SID: "AC",
        TWILIO_AUTH_TOKEN: "t",
        TWILIO_WHATSAPP_FROM: "+1",
      }),
    ).toBeInstanceOf(TwilioMessenger);
  });
});
