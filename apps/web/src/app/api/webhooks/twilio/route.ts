import { EVENTS, supplierMessageHandler } from "@resto/agents";
import { readTwilioInbound, validateTwilioSignature } from "@resto/integrations";
import { agentDeps, dispatch } from "@/server/agent";
import { serviceContext } from "@/server/context";
import { route } from "@/server/http";

const EMPTY_TWIML = '<?xml version="1.0" encoding="UTF-8"?><Response></Response>';

/**
 * POST /api/webhooks/twilio — inbound WhatsApp/SMS from suppliers. Set this URL as the
 * "when a message comes in" webhook on the Twilio sender. Requests must carry a valid
 * X-Twilio-Signature; set PUBLIC_URL if the app sits behind a proxy that changes the URL.
 */
export const POST = route(async (request: Request) => {
  const token = process.env.TWILIO_AUTH_TOKEN;
  if (!token) return new Response("Twilio isn't configured", { status: 404 });
  const params = Object.fromEntries(
    [...(await request.formData()).entries()].map(([k, v]) => [k, String(v)]),
  ) as Record<string, string>;
  const url = process.env.PUBLIC_URL
    ? new URL(new URL(request.url).pathname, process.env.PUBLIC_URL).toString()
    : request.url;
  if (!validateTwilioSignature(token, request.headers.get("x-twilio-signature"), url, params)) {
    return new Response("Invalid signature", { status: 403 });
  }

  const inbound = readTwilioInbound(params);
  const ctx = await serviceContext();
  const data = { orgId: ctx.orgId, ...inbound, provider: "twilio" };
  await dispatch(EVENTS.supplierMessage, data, (step) =>
    supplierMessageHandler(agentDeps, data, step),
  );
  return new Response(EMPTY_TWIML, { headers: { "Content-Type": "text/xml" } });
});
