import { ExtractionUnavailableError } from "@resto/agents";
import { DomainError, type DomainErrorCode } from "@resto/domain";
import { z } from "zod";

const STATUS: Record<DomainErrorCode, number> = {
  invalid_input: 400,
  forbidden: 403,
  not_found: 404,
  invalid_state: 409,
  conflict: 409,
};

/** Wraps a route handler: maps expected failures to JSON errors with the right status code. */
export function route<A extends unknown[]>(handler: (...args: A) => Promise<Response>) {
  return async (...args: A): Promise<Response> => {
    try {
      return await handler(...args);
    } catch (error) {
      if (error instanceof DomainError) {
        return Response.json(
          { error: error.code, message: error.message },
          { status: STATUS[error.code] },
        );
      }
      if (error instanceof z.ZodError) {
        return Response.json(
          { error: "invalid_input", message: z.prettifyError(error) },
          { status: 400 },
        );
      }
      if (error instanceof ExtractionUnavailableError) {
        return Response.json(
          { error: "extraction_unavailable", message: error.message },
          { status: 422 },
        );
      }
      console.error("[resto] unhandled API error", error);
      return Response.json({ error: "internal", message: "Something went wrong" }, { status: 500 });
    }
  };
}

export async function body<T extends z.ZodType>(request: Request, schema: T): Promise<z.infer<T>> {
  const raw = await request.json().catch(() => {
    throw new DomainError("invalid_input", "Expected a JSON body");
  });
  return schema.parse(raw);
}
