import { randomBytes } from "node:crypto";
import { googleAuthUrl } from "@resto/integrations";
import { NextResponse, type NextRequest } from "next/server";
import { agentDeps } from "@/server/agent";
import { GMAIL_STATE_COOKIE } from "@/server/mailbox";
import { currentMemberId } from "@/server/session";

/**
 * GET /api/integrations/gmail/connect — starts "Connect Gmail": sends the owner to Google to
 * allow Resto to read and send mail, then back to /callback.
 */
export async function GET(request: NextRequest) {
  const config = agentDeps.gmail?.();
  if (!config) {
    return NextResponse.redirect(new URL("/integrations?gmail=not_configured", request.url));
  }
  const state = `${randomBytes(16).toString("hex")}.${currentMemberId(request)}`;
  const response = NextResponse.redirect(
    googleAuthUrl(config.oauth, {
      state,
      loginHint: request.nextUrl.searchParams.get("email") ?? undefined,
    }),
  );
  response.cookies.set(GMAIL_STATE_COOKIE, state, {
    httpOnly: true,
    sameSite: "lax",
    secure: request.nextUrl.protocol === "https:",
    path: "/api/integrations/gmail",
    maxAge: 600,
  });
  return response;
}
