/**
 * Weekday moving average of sales × recipes, written onto `forecasts`.
 * The calculation lives in `@resto/db` so the seed can run it without a package cycle.
 */
import { rebuildForecasts as writeForecasts } from "@resto/db";
import type { ServiceContext } from "../context";

export function rebuildForecasts(
  ctx: ServiceContext,
  options: { horizonDays?: number } = {},
): Promise<number> {
  return writeForecasts(ctx, options);
}
