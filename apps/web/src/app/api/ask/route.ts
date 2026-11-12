import { answerQuestion } from "@resto/domain";
import { z } from "zod";
import { serviceContext } from "@/server/context";
import { currentMemberId } from "@/server/session";
import { body, route } from "@/server/http";

const Input = z.object({ question: z.string().min(1).max(500) });

/** POST /api/ask { question } — a short answer from orders, waste, and insights. */
export const POST = route(async (request: Request) => {
  const input = await body(request, Input);
  const ctx = await serviceContext();
  return Response.json(await answerQuestion(ctx, currentMemberId(request), input.question));
});
