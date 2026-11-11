/**
 * Inngest functions for the Ordering agent. Orders and credit requests can wait hours or days
 * for the owner or a supplier; Inngest keeps those waits durable across restarts and deploys.
 * Local dev: `pnpm dev` and `pnpm dev:inngest`.
 */
import { Inngest } from "inngest";
import { mailboxSyncHandler, pollMailboxesHandler, renewMailboxWatches } from "../mailbox";
import { insightsRunHandler } from "./insights";
import { promotionsRunHandler } from "./promotions";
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
export const DAILY_ORDERING_CRON = "TZ=America/Detroit 0 5 * * *";

/** After the ordering run, so the brief can mention both. */
export const DAILY_INSIGHTS_CRON = "TZ=America/Detroit 30 5 * * *";

/** After insights, so campaigns can use the fresh findings. */
export const DAILY_PROMOTIONS_CRON = "TZ=America/Detroit 0 6 * * *";

/**
 * How often connected mailboxes are checked for new mail. Every minute is fine on the local dev
 * server; on Inngest Cloud's free tier it is ~43k runs a month, so use push or a longer interval.
 */
export const GMAIL_POLL_CRON = "* * * * *";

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

  const mailboxSync = inngest.createFunction(
    {
      id: "ordering-mailbox-sync",
      name: "Ordering agent: read new supplier email",
      triggers: [{ event: EVENTS.mailboxChanged }],
      concurrency: { key: "event.data.orgId", limit: 1 },
    },
    async ({ event, step }) =>
      mailboxSyncHandler(deps, event.data as { orgId: string }, asStep(step)),
  );

  const mailboxPoll = inngest.createFunction(
    {
      id: "ordering-mailbox-poll",
      name: "Ordering agent: check connected mailboxes",
      triggers: [{ cron: process.env.GMAIL_POLL_CRON || GMAIL_POLL_CRON }],
    },
    async ({ step }) => pollMailboxesHandler(deps, asStep(step)),
  );

  const mailboxWatch = inngest.createFunction(
    {
      id: "ordering-mailbox-watch-renewal",
      name: "Ordering agent: keep Gmail notifications on",
      triggers: [{ cron: "TZ=America/Detroit 0 4 * * *" }],
    },
    async ({ step }) => step.run("renew-watches", () => renewMailboxWatches(deps)),
  );

  const insightsRun = inngest.createFunction(
    {
      id: "insights-daily-run",
      name: "Insights agent: write the daily findings",
      triggers: [{ cron: DAILY_INSIGHTS_CRON }, { event: "insights/run" }],
    },
    async ({ event, step }) =>
      insightsRunHandler(deps, (event?.data ?? {}) as { orgId?: string }, asStep(step)),
  );

  const promotionsRun = inngest.createFunction(
    {
      id: "promotions-daily-run",
      name: "Promotions agent: draft campaigns",
      triggers: [{ cron: DAILY_PROMOTIONS_CRON }, { event: "promotions/run" }],
    },
    async ({ event, step }) =>
      promotionsRunHandler(deps, (event?.data ?? {}) as { orgId?: string }, asStep(step)),
  );

  let gmailOn = false;
  try {
    gmailOn = Boolean(deps.gmail?.());
  } catch (error) {
    console.warn(`[resto] Gmail is misconfigured: ${(error as Error).message}`);
  }
  return [
    dailyRun,
    orderLifecycle,
    supplierMessages,
    invoices,
    mailboxSync,
    insightsRun,
    promotionsRun,
    ...(gmailOn ? [mailboxPoll, mailboxWatch] : []),
  ];
}
