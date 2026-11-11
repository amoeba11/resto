import { connectGmail } from "@resto/agents";
import { DomainError } from "@resto/domain";
import { NextResponse, type NextRequest } from "next/server";
import { agentDeps } from "@/server/agent";
import { serviceContext } from "@/server/context";
import { GMAIL_STATE_COOKIE } from "@/server/mailbox";

const back = (request: NextRequest, params: Record<string, string>) => {
  const response = NextResponse.redirect(
    new URL(`/integrations?${new URLSearchParams(params)}`, request.url),
  );
  response.cookies.delete({ name: GMAIL_STATE_COOKIE, path: "/api/integrations/gmail" });
  return response;
};

/** GET /api/integrations/gmail/callback — Google sends the owner back here after they allow access. */
export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  if (params.get("error")) return back(request, { gmail: "denied" });
  const state = params.get("state");
  const code = params.get("code");
  if (!code || !state || state !== request.cookies.get(GMAIL_STATE_COOKIE)?.value) {
    return back(request, { gmail: "error", message: "The sign-in expired. Try connecting again." });
  }
  const memberId = state.slice(state.indexOf(".") + 1);
  try {
    const mailbox = await connectGmail(agentDeps, await serviceContext(), { code, memberId });
    return back(request, { gmail: "connected", email: mailbox.connection?.emailAddress ?? "" });
  } catch (error) {
    const message =
      error instanceof DomainError ? error.message : "Google sign-in failed. Try again.";
    if (!(error instanceof DomainError)) console.error("[resto] Gmail connect failed", error);
    return back(request, { gmail: "error", message });
  }
}
