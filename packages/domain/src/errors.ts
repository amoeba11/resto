export type DomainErrorCode =
  "not_found" | "invalid_state" | "forbidden" | "invalid_input" | "conflict";

/** Expected failures, mapped to HTTP status codes by the API layer. */
export class DomainError extends Error {
  constructor(
    readonly code: DomainErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "DomainError";
  }
}

export const notFound = (what: string, id: string) =>
  new DomainError("not_found", `${what} ${id} not found`);

export function invariant(
  condition: unknown,
  code: DomainErrorCode,
  message: string,
): asserts condition {
  if (!condition) throw new DomainError(code, message);
}
