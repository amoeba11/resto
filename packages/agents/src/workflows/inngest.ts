/**
 * Inngest functions for the Ordering agent. Orders and credit requests can wait hours or days
 * for the owner or a supplier; Inngest keeps those waits durable across restarts and deploys.
 * Local dev: `pnpm dev` and `pnpm dev:inngest`.
 */
import { Inngest } from "inngest";
import {
  EVENTS,
  invoiceHandler,
  orderingRunHandler,
  orderLifecycleHandler,
  supplierMessageHandler,
  type AgentDeps,
  type Step,
} from "./ordering";

export const inngest = new Inngest({ id: "resto" });

/** 5:00 in the morning, before the first deliveries and prep. */
export const DAILY_ORDERING_CRON = "TZ=America/Los_Angeles 0 5 * * *";

export function createOrderingFunctions(deps: AgentDeps) {
  const asStep = (step: unknown) => step as Step;

  const dailyRun = inngest.createFunction(
    {
      id: "ordering-daily-run",
      name: "Ordering agent: draft orders",
      triggers: [{ cron: DAILY_ORDERING_CRON }, { event: EVENTS.orderingRun }],
    },
    async ({ event, step }) =>
      orderingRunHandler(
        deps,
        (event?.data ?? {}) as { orgId?: string; outletId?: string },
        asStep(step),
      ),
  );

  const orderLifecycle = inngest.createFunction(
    {
      id: "ordering-order-lifecycle",
      name: "Ordering agent: approve, send and track an order",
      triggers: [{ event: EVENTS.orderDrafted }],
      concurrency: { key: "event.data.poId", limit: 1 },
    },
    async ({ event, step }) =>
      orderLifecycleHandler(deps, event.data as { orgId: string; poId: string }, asStep(step)),
  );

  const supplierMessages = inngest.createFunction(
    {
      id: "ordering-supplier-message",
      name: "Ordering agent: read a supplier reply",
      triggers: [{ event: EVENTS.supplierMessage }],
    },
    async ({ event, step }) =>
      supplierMessageHandler(
        deps,
        event.data as Parameters<typeof supplierMessageHandler>[1],
        asStep(step),
      ),
  );

  const invoices = inngest.createFunction(
    {
      id: "ordering-invoice",
      name: "Ordering agent: match an invoice, post the bill or request a credit",
      triggers: [{ event: EVENTS.invoiceReceived }],
      concurrency: { key: "event.data.invoiceId", limit: 1 },
    },
    async ({ event, step }) =>
      invoiceHandler(deps, event.data as { orgId: string; invoiceId: string }, asStep(step)),
  );

  return [dailyRun, orderLifecycle, supplierMessages, invoices];
}
