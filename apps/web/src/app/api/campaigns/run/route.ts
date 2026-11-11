import { InlineStep, promotionsRunHandler } from "@resto/agents";
import { serviceContext } from "@/server/context";
import { agentDeps, dispatch } from "@/server/agent";
import { route } from "@/server/http";

/** POST /api/campaigns/run — draft campaigns now. Inline when Inngest isn't running. */
export const POST = route(async () => {
  const ctx = await serviceContext();
  const result = await dispatch("promotions/run", { orgId: ctx.orgId }, (step) =>
    promotionsRunHandler(agentDeps, { orgId: ctx.orgId }, step),
  );
  if (result.mode === "not_running") {
    const inline = await promotionsRunHandler(
      agentDeps,
      { orgId: ctx.orgId },
      new InlineStep({ clock: { now: new Date() } }),
    );
    return Response.json({ mode: "inline", ...inline });
  }
  return Response.json(result);
});
