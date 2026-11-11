import { InlineStep, insightsRunHandler } from "@resto/agents";
import { serviceContext } from "@/server/context";
import { agentDeps, dispatch } from "@/server/agent";
import { route } from "@/server/http";

/** POST /api/insights/run — Run now. Inline when Inngest isn't up. */
export const POST = route(async () => {
  const ctx = await serviceContext();
  const result = await dispatch("insights/run", { orgId: ctx.orgId }, (step) =>
    insightsRunHandler(agentDeps, { orgId: ctx.orgId }, step),
  );
  if (result.mode === "not_running") {
    const inline = await insightsRunHandler(
      agentDeps,
      { orgId: ctx.orgId },
      new InlineStep({ clock: { now: new Date() } }),
    );
    return Response.json({ mode: "inline", ...inline });
  }
  return Response.json(result);
});
