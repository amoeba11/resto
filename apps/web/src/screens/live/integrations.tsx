"use client";

import { useEffect } from "react";
import { AppButton } from "@resto/ui/components/app-button";
import { useResto } from "@/components/resto-provider";
import { useCheckMail, useDisconnectGmail, useMailbox, useSyncSheet } from "@/lib/api";

const RETURN_TOASTS: Record<string, string> = {
  connected: "Gmail connected · the agent now emails suppliers from your address",
  denied: "Gmail wasn't connected · Google access was declined",
  not_configured: "Gmail isn't set up on this server yet · see docs/gmail-setup.md",
};

const since = (iso: string | null) => {
  if (!iso) return "not checked yet";
  const mins = Math.round((Date.now() - new Date(iso).getTime()) / 60_000);
  return mins < 1 ? "checked just now" : `checked ${mins} min ago`;
};

/** The Gmail tile on the Integrations page, backed by the real connection. */
export function GmailIntegration() {
  const { showToast } = useResto();
  const mailbox = useMailbox();
  const checkMail = useCheckMail();
  const disconnect = useDisconnectGmail();
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const result = params.get("gmail");
    if (!result) return;
    window.history.replaceState(null, "", window.location.pathname);
    showToast(RETURN_TOASTS[result] ?? params.get("message") ?? "Gmail couldn't be connected");
  }, [showToast]);

  const data = mailbox.data;
  const connection = data?.connection ?? null;
  const detail = !data
    ? "Email"
    : data.mode === "mock"
      ? "Email · not set up on this server, emails go to the mock outbox"
      : !connection
        ? "Email · order, chase and read invoices from your own inbox"
        : connection.status === "error"
          ? `${connection.emailAddress} · ${connection.lastError ?? "needs reconnecting"}`
          : `${connection.emailAddress} · ${since(connection.lastSyncedAt)}${data.push ? "" : " · checks every minute"}`;

  async function check() {
    try {
      const run = await checkMail.mutateAsync();
      const r = run.result;
      showToast(
        r
          ? `${r.fromSuppliers} new supplier email${r.fromSuppliers === 1 ? "" : "s"}${r.invoices.length ? ` · ${r.invoices.length} invoice${r.invoices.length === 1 ? "" : "s"}` : ""}`
          : "Checking mail · the agent will pick up anything new",
      );
    } catch (error) {
      showToast(error instanceof Error ? error.message : "Couldn't check mail");
    }
  }

  return (
    <article>
      <div className="integration-logo">GM</div>
      <div>
        <h2>Gmail</h2>
        <p>{detail}</p>
      </div>
      {data?.mode === "gmail" && connection?.status === "active" ? (
        <div className="integration-actions">
          <AppButton onClick={() => void check()} disabled={checkMail.isPending}>
            {checkMail.isPending ? "Checking…" : "Check mail now"}
          </AppButton>
          <AppButton
            onClick={() =>
              disconnect.mutate(undefined, {
                onSuccess: () => showToast("Gmail disconnected · Resto's access was revoked"),
                onError: (e) => showToast(e.message),
              })
            }
          >
            Disconnect
          </AppButton>
        </div>
      ) : data?.mode === "gmail" ? (
        <AppButton
          primary
          onClick={() => (window.location.href = "/api/integrations/gmail/connect")}
        >
          {connection ? "Reconnect" : "Connect"}
        </AppButton>
      ) : (
        <button className="connected" disabled>
          <i />
          {data ? "Mock" : "Loading…"}
        </button>
      )}
    </article>
  );
}

/** Reads new supplier mail once a minute while the app is open and Gmail is connected. */
export function MailboxPoller() {
  const mailbox = useMailbox();
  const checkMail = useCheckMail();
  const active = mailbox.data?.mode === "gmail" && mailbox.data.connection?.status === "active";
  const mutate = checkMail.mutate;
  useEffect(() => {
    if (!active) return;
    const timer = window.setInterval(() => mutate(), 60_000);
    return () => window.clearInterval(timer);
  }, [active, mutate]);
  return null;
}

/** Google Sheets tile. Syncs an export when a spreadsheet is configured, and mocks it otherwise. */
export function SheetsIntegration() {
  const { showToast } = useResto();
  const sync = useSyncSheet();
  return (
    <article>
      <div className="integration-logo">GS</div>
      <div>
        <h2>Google Sheets</h2>
        <p>Spreadsheets · inventory, counts, waste and insights. Mocked until a sheet is configured.</p>
      </div>
      <AppButton
        onClick={() =>
          sync.mutate("inventory", {
            onSuccess: (result) =>
              showToast(
                result.mode === "google"
                  ? `Synced ${result.rows} inventory rows to Google Sheets`
                  : `Sheets is mocked · ${result.rows} inventory rows ready, nothing was sent`,
              ),
            onError: (error) => showToast(error.message),
          })
        }
        disabled={sync.isPending}
      >
        {sync.isPending ? "Syncing…" : "Sync inventory"}
      </AppButton>
    </article>
  );
}
