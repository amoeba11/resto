"use client";

import { useState } from "react";
import { AgentCallout } from "@resto/ui/components/agent-callout";
import { AppButton } from "@resto/ui/components/app-button";
import { EmptyState } from "@resto/ui/components/empty-state";
import { PageContainer, CommandHint } from "@resto/ui/components/page-container";
import { Properties } from "@resto/ui/components/properties";
import { Tag } from "@resto/ui/components/tag";
import { Toggle } from "@resto/ui/components/toggle";
import { DatabaseHeader } from "@/components/database-header";
import { PageHeader } from "@/components/page-header";
import { useResto } from "@/components/resto-provider";
import {
  useDecide,
  useIntegrations,
  useInvoice,
  useInvoices,
  useSendCredit,
  type InvoiceSummary,
} from "@/lib/api";
import { clock, day, money, qty } from "@/lib/format";
import { InvoiceUpload, Modal, errorMessage, undoLeft, useApprovalActions, useNow } from "./shared";

const STATUS: Record<string, { label: string; tone: string }> = {
  uploaded: { label: "Reading", tone: "grey" },
  extracted: { label: "Waiting for check-in", tone: "orange" },
  matched: { label: "Matched", tone: "green" },
  mismatch: { label: "Mismatch", tone: "red" },
  posted: { label: "Posted", tone: "green" },
  credit_requested: { label: "Credit requested", tone: "orange" },
};

const statusOf = (s: string) => STATUS[s] ?? { label: s, tone: "grey" };

export function LiveInvoices() {
  const { navigate, setPanel } = useResto();
  const invoices = useInvoices();
  const [view, setView] = useState("Table");
  const [search, setSearch] = useState("");
  const [upload, setUpload] = useState(false);
  const rows = (invoices.data ?? []).filter((i) =>
    `${i.supplierName} ${i.number ?? ""}`.toLowerCase().includes(search.toLowerCase()),
  );
  const review = rows.filter((i) => i.status === "mismatch");

  return (
    <PageContainer>
      <PageHeader
        icon="▧"
        title="Invoices"
        subtitle="Match every supplier bill to what was ordered and delivered."
        crumbs={["Finance", "Invoices"]}
      >
        <button onClick={() => setUpload(true)}>Add invoice</button>
      </PageHeader>
      <Properties
        items={[
          ["Billed", money(rows.reduce((s, i) => s + i.total, 0))],
          [
            "Matched or posted",
            rows.filter((i) => ["matched", "posted"].includes(i.status)).length,
          ],
          ["Needs review", <Tag tone={review.length ? "red" : "green"}>{review.length}</Tag>],
        ]}
      />
      <AgentCallout>
        {rows.length === 0
          ? "No invoices yet. Snap one from an order page, or add it here, and I’ll check it against the order and the delivery."
          : review.length
            ? `${review.length} invoice${review.length === 1 ? " doesn’t" : "s don’t"} match what was ordered and delivered. I’ve drafted credit requests for you to approve.`
            : "Every invoice so far matches its order and delivery."}
      </AgentCallout>
      <section className="database">
        <DatabaseHeader
          title="Invoices"
          views={["Table"]}
          active={view}
          setActive={setView}
          openPanel={setPanel}
          search={search}
          setSearch={setSearch}
        />
        {invoices.isLoading && <div className="empty-inline">Loading…</div>}
        {invoices.data && rows.length === 0 && (
          <EmptyState
            title="No invoices yet"
            detail="Add a photo, a PDF or the text of an emailed invoice."
            action={{ label: "Add invoice", onClick: () => setUpload(true) }}
          />
        )}
        {rows.length > 0 && (
          <div className="data-table invoice-table">
            <div className="tr th">
              <span>Supplier</span>
              <span>Invoice #</span>
              <span>Date</span>
              <span>Amount</span>
              <span>Source</span>
              <span>Status</span>
            </div>
            {rows.map((i: InvoiceSummary) => (
              <button className="tr" onClick={() => navigate(`invoice:${i.id}`)} key={i.id}>
                <strong>{i.supplierName}</strong>
                <span>{i.number ?? "—"}</span>
                <span>{i.invoiceDate ? day(i.invoiceDate) : day(i.createdAt.slice(0, 10))}</span>
                <span>{money(i.total)}</span>
                <span>{i.source}</span>
                <Tag tone={statusOf(i.status).tone}>{statusOf(i.status).label}</Tag>
              </button>
            ))}
          </div>
        )}
      </section>
      {upload && <InvoiceUpload onClose={() => setUpload(false)} />}
      <CommandHint />
    </PageContainer>
  );
}

export function LiveInvoicePage({ id }: { id: string }) {
  const { navigate, showToast } = useResto();
  const invoice = useInvoice(id);
  const integrations = useIntegrations();
  const now = useNow();
  const actions = useApprovalActions();
  const decide = useDecide();
  const sendCredit = useSendCredit();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");

  if (invoice.isLoading)
    return (
      <PageContainer>
        <div className="empty-inline">Loading invoice…</div>
      </PageContainer>
    );
  if (invoice.error || !invoice.data) {
    return (
      <PageContainer>
        <EmptyState
          title="Invoice not found"
          detail={errorMessage(invoice.error)}
          action={{ label: "Back to invoices", onClick: () => navigate("invoices") }}
        />
      </PageContainer>
    );
  }
  const inv = invoice.data;
  const match = inv.match;
  const credit = inv.creditRequest;
  const flagged = new Set((match?.discrepancies ?? []).map((d) => d.invoiceLineId).filter(Boolean));
  const extraction = inv.extraction as { extractor?: string } | null;
  const message =
    (credit?.edits as { message?: string } | null)?.message ??
    String(credit?.payload.message ?? "");
  const left = undoLeft(credit?.undoUntil, now);

  async function saveMessage() {
    if (!credit) return;
    try {
      await decide.mutateAsync({ id: credit.id, decision: "edit", edits: { message: draft } });
      setEditing(false);
      showToast(
        "Credit request approved with your wording · goes out in 5 min",
        () => void actions.undo(credit.id),
      );
    } catch (error) {
      showToast(errorMessage(error));
    }
  }

  async function trySend() {
    try {
      const result = await sendCredit.mutateAsync(inv.id);
      showToast(
        result.sent
          ? `Credit request sent to ${inv.supplier.name}`
          : `Not sent: ${result.reason?.replace(/_/g, " ")}`,
      );
    } catch (error) {
      showToast(errorMessage(error));
    }
  }

  return (
    <PageContainer wide>
      <PageHeader
        icon="▧"
        title={`${inv.supplier.name} · ${inv.number ?? "Invoice"}`}
        subtitle="The bill, checked against the order and the delivery check-in."
        crumbs={["Finance", "Invoices", inv.number ?? inv.id]}
      />
      <Properties
        items={[
          ["Supplier", inv.supplier.name],
          [
            "Date",
            inv.invoiceDate ? day(inv.invoiceDate) : `Received ${day(inv.createdAt.slice(0, 10))}`,
          ],
          ["Amount", money(inv.total)],
          [
            "Order",
            inv.poId ? (
              <button className="property-link" onClick={() => navigate(`order:${inv.poId}`)}>
                View order
              </button>
            ) : (
              "Not found"
            ),
          ],
          ["Status", <Tag tone={statusOf(inv.status).tone}>{statusOf(inv.status).label}</Tag>],
        ]}
      />
      <AgentCallout>
        {inv.status === "extracted"
          ? "I’ve read this invoice. I’ll match it as soon as the delivery is checked in."
          : match?.result === "matched" || inv.status === "posted"
            ? `Everything on this bill was ordered and delivered at the agreed price.${inv.status === "posted" ? ` I posted it to ${integrations.data?.accounting === "mock" ? "QuickBooks (demo ledger)" : "QuickBooks"}.` : ""}`
            : match
              ? `This bill is ${money(match.creditAmount)} more than it should be: ${match.discrepancies.map((d) => d.message.charAt(0).toLowerCase() + d.message.slice(1)).join("; ")}. I won’t post it; I drafted a credit request instead.`
              : "This invoice doesn’t match an order yet."}
      </AgentCallout>

      <div className="invoice-compare">
        <div className="invoice-image">
          <span>{inv.supplier.name}</span>
          <h2>INVOICE</h2>
          <p>
            {[inv.number, inv.invoiceDate ? day(inv.invoiceDate) : null]
              .filter(Boolean)
              .join(" · ") || "—"}
          </p>
          <div />
          <strong>Total　{money(inv.total)}</strong>
          <small>
            {inv.source === "email" ? "From email text" : inv.source === "pdf" ? "PDF" : "Photo"}
            {extraction?.extractor
              ? ` · read by ${extraction.extractor === "rules" ? "the text reader" : extraction.extractor}`
              : ""}
          </small>
        </div>
        <div>
          <h2>Bill vs order vs delivery</h2>
          <div className="invoice-lines live">
            <div className="tr th">
              <span>Item</span>
              <span>Billed</span>
              <span>Agreed</span>
              <span>Delivered</span>
              <span>Amount</span>
            </div>
            {inv.lines.map((l) => (
              <div className={`tr ${flagged.has(l.id) ? "mismatch" : ""}`} key={l.id}>
                <span>{l.description}</span>
                <span>
                  {qty(l.qty)} × {money(l.unitPrice)}
                </span>
                <span>{l.agreedUnitPrice !== null ? money(l.agreedUnitPrice) : "not ordered"}</span>
                <span>{qty(l.qtyDelivered)}</span>
                <span>{money(l.amount)}</span>
              </div>
            ))}
          </div>
          {match && match.discrepancies.length > 0 && (
            <ul className="discrepancies">
              {match.discrepancies.map((d, i) => (
                <li key={i}>
                  <span>{d.message}</span>
                  <b>{money(d.creditDue)}</b>
                </li>
              ))}
              <li className="total">
                <span>Credit due</span>
                <b>{money(match.creditAmount)}</b>
              </li>
            </ul>
          )}
        </div>
      </div>

      {credit && (
        <section className="credit-request">
          <h2>Credit request to {inv.supplier.name}</h2>
          <div className="message">
            <small>
              ✦ Resto · WhatsApp ·{" "}
              {inv.status === "credit_requested"
                ? "sent"
                : credit.status === "pending"
                  ? "draft, waiting for you"
                  : left
                    ? `goes out in ${left}`
                    : "approved"}
            </small>
            <p className="message-body">{message}</p>
          </div>
          {credit.status === "pending" && (
            <div className="callout-actions">
              <AppButton
                primary
                disabled={actions.busy}
                onClick={() => void actions.approve(credit)}
              >
                Approve and send
              </AppButton>
              <button
                onClick={() => {
                  setDraft(message);
                  setEditing(true);
                }}
              >
                Edit message
              </button>
              <button onClick={() => void actions.skip(credit)}>Skip</button>
            </div>
          )}
          {credit.status !== "pending" && left && (
            <div className="undo-banner">
              <span>
                {credit.status === "skipped" ? "Skipped" : "Approved"} · nothing has been sent yet
              </span>
              <button className="undo-chip" onClick={() => void actions.undo(credit.id)}>
                Undo · {left}
              </button>
            </div>
          )}
          {credit.status !== "pending" &&
            credit.status !== "skipped" &&
            !left &&
            inv.status !== "credit_requested" && (
              <div className="undo-banner">
                <span>Approved. The agent sends it automatically.</span>
                <AppButton disabled={sendCredit.isPending} onClick={() => void trySend()}>
                  Send now
                </AppButton>
              </div>
            )}
        </section>
      )}
      {inv.status === "posted" && (
        <p className="muted-line">
          Posted {clock(inv.postedAt)} · bill {inv.externalBillId}
          {integrations.data?.accounting === "mock"
            ? " (demo ledger; QuickBooks connects from Integrations)"
            : ""}
        </p>
      )}

      <Toggle label="History">
        <ul className="audit-list">
          {inv.timeline.map((t) => (
            <li key={t.id}>
              <span>{clock(t.createdAt)}</span>
              <span>{t.action.replace(/[._]/g, " ")}</span>
              <small>{t.actorType}</small>
            </li>
          ))}
        </ul>
      </Toggle>
      {editing && credit && (
        <Modal
          title="Edit credit request"
          onClose={() => setEditing(false)}
          footer={
            <>
              <AppButton onClick={() => setEditing(false)}>Cancel</AppButton>
              <AppButton
                primary
                disabled={!draft.trim() || decide.isPending}
                onClick={() => void saveMessage()}
              >
                Approve with these words
              </AppButton>
            </>
          }
        >
          <label htmlFor="credit-message">
            Message to {inv.supplier.contactName ?? inv.supplier.name}
            <textarea
              id="credit-message"
              rows={9}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
            />
          </label>
        </Modal>
      )}
      <CommandHint />
    </PageContainer>
  );
}
