import { DEMO_MANAGER_ID, DEMO_OWNER_ID } from "@resto/db";
import { DomainError } from "@resto/domain";

/** The prototype's role switcher ids, mapped to the seeded team members. */
const DEMO_MEMBERS: Record<string, string> = {
  daniel: DEMO_OWNER_ID,
  leila: DEMO_OWNER_ID,
  ana: DEMO_MANAGER_ID,
};

/**
 * Who is making the request. With Supabase Auth unset (local dev and the demo), the caller picks
 * a seeded team member with the `x-resto-member` header or `resto_member` cookie ("daniel" or
 * "ana"), defaulting to the owner.
 */
export function currentMemberId(request: Request): string {
  if (process.env.NEXT_PUBLIC_SUPABASE_URL) {
    throw new DomainError(
      "forbidden",
      "Supabase sign-in isn't wired in yet. Unset NEXT_PUBLIC_SUPABASE_URL to use demo sign-in.",
    );
  }
  const cookie = request.headers
    .get("cookie")
    ?.split(";")
    .map((c) => c.trim().split("="))
    .find(([k]) => k === "resto_member")?.[1];
  const who = (request.headers.get("x-resto-member") ?? cookie ?? "daniel").toLowerCase();
  return DEMO_MEMBERS[who] ?? (who.startsWith("mem_") ? who : DEMO_OWNER_ID);
}
