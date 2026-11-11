import { findMailboxByAddress } from "@resto/domain";
import { readGmailPush, verifyPubSubPush } from "@resto/integrations";
import { agentDeps } from "@/server/agent";
import { checkMail } from "@/server/mailbox";

/**
 * POST /api/webhooks/gmail — Google Pub/Sub push for "new mail in a connected Gmail". Create a
 * push subscription on GMAIL_PUBSUB_TOPIC pointing here, with authentication on and the audience
 * set to this URL (or GMAIL_PUSH_AUDIENCE).
 */
export async function POST(request: Request) {
  const push = agentDeps.gmail?.()?.push;
  if (!push) return new Response("Gmail push isn't configured", { status: 404 });
  if (!(await verifyPubSubPush(request.headers.get("authorization"), push))) {
    return new Response("Invalid push token", { status: 401 });
  }
  const notice = readGmailPush(await request.json().catch(() => null));
  // Anything else is acknowledged too, so Pub/Sub doesn't retry it.
  if (notice) {
    const mailbox = await findMailboxByAddress(await agentDeps.db(), notice.emailAddress);
    if (mailbox) {
      await checkMail(mailbox.orgId).catch((error: Error) =>
        console.error(`[resto] Gmail sync failed for ${mailbox.orgId}: ${error.message}`),
      );
    }
  }
  return new Response(null, { status: 204 });
}
