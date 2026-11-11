import type { AccountingSystem, SupplierMessenger } from "@resto/shared";
import { MockAccounting } from "./accounting";
import { gmailConfigFromEnv } from "./gmail";
import { MockMessenger, TwilioMessenger } from "./messaging";
import { sheetsMode } from "./sheets";

export * from "./accounting";
export * from "./gmail";
export * from "./messaging";
export * from "./sheets";

type Env = Record<string, string | undefined>;

let mockMessenger: MockMessenger | undefined;
let mockAccounting: MockAccounting | undefined;

/** Twilio when TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN and TWILIO_WHATSAPP_FROM are set; otherwise the mock. */
export function messengerFromEnv(env: Env = process.env): SupplierMessenger {
  const { TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_WHATSAPP_FROM, TWILIO_SMS_FROM } = env;
  if (TWILIO_ACCOUNT_SID && TWILIO_AUTH_TOKEN && TWILIO_WHATSAPP_FROM) {
    return new TwilioMessenger({
      accountSid: TWILIO_ACCOUNT_SID,
      authToken: TWILIO_AUTH_TOKEN,
      whatsappFrom: TWILIO_WHATSAPP_FROM,
      smsFrom: TWILIO_SMS_FROM || undefined,
    });
  }
  return mockMessengerShared();
}

/** The one mock outbox shared by every channel in this process, so the demo shows all messages. */
export function mockMessengerShared(): MockMessenger {
  mockMessenger ??= new MockMessenger();
  return mockMessenger;
}

export function accountingFromEnv(_env: Env = process.env): AccountingSystem {
  mockAccounting ??= new MockAccounting();
  return mockAccounting;
}

/** What each integration is running on, for the Integrations page. */
export function integrationModes(env: Env = process.env) {
  return {
    messaging:
      messengerFromEnv(env).provider === "twilio" ? ("connected" as const) : ("mock" as const),
    email: gmailConfigFromEnv(env) ? ("gmail" as const) : ("mock" as const),
    accounting: "mock" as const,
    claude: env.ANTHROPIC_API_KEY ? ("connected" as const) : ("mock" as const),
    sheets: sheetsMode(env),
  };
}
