import { scopeOutlet } from "@resto/domain";
import { serviceContext } from "@/server/context";
import { currentMemberId } from "@/server/session";

/** The outlet this request may see. Null means every outlet. */
export async function withOutlet(request: Request, requested?: string | null) {
  const ctx = await serviceContext();
  const outlet = await scopeOutlet(ctx, currentMemberId(request), requested);
  return { ctx, outlet };
}
