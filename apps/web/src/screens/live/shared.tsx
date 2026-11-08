"use client";

import { useEffect, useState, type ReactNode } from "react";
import { AppButton } from "@resto/ui/components/app-button";
import { Tag } from "@resto/ui/components/tag";
import { useResto } from "@/components/resto-provider";
import { useDecide, useUndo, useUploadInvoice, type Approval } from "@/lib/api";
import { APPROVAL_TYPE, approvalRoute, money, outletName } from "@/lib/format";

/** Re-renders every second so countdowns stay current. */
export function useNow(intervalMs = 1000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), intervalMs);
    return () => window.clearInterval(timer);
  }, [intervalMs]);
  return now;
}

/** "4:12" left in an approval's undo window, or null once it has closed. */
export function undoLeft(undoUntil: string | null | undefined, now: number): string | null {
  if (!undoUntil) return null;
  const ms = new Date(undoUntil).getTime() - now;
  if (ms <= 0) return null;
  const s = Math.ceil(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

const errorText = (error: unknown) =>
  error instanceof Error ? error.message : "Something went wrong";

/** Approve / Edit / Skip with toasts, an Undo that really reverses the decision, and errors shown plainly. */
export function useApprovalActions() {
  const { showToast } = useResto();
  const decide = useDecide();
  const undo = useUndo();

  async function undoMany(ids: string[]) {
    try {
      for (const id of ids) await undo.mutateAsync(id);
      showToast(ids.length > 1 ? `Undid ${ids.length} decisions` : "Undone · back in the queue");
    } catch (error) {
      showToast(errorText(error));
    }
  }

  async function act(approvals: Approval[], decision: "approve" | "skip") {
    const done: string[] = [];
    try {
      for (const a of approvals) {
        await decide.mutateAsync({ id: a.id, decision });
        done.push(a.id);
      }
      const verb = decision === "approve" ? "Approved" : "Skipped";
      const what = approvals.length === 1 ? approvals[0]!.title : `${approvals.length} items`;
      const after = decision === "approve" ? " · goes out in 5 min" : "";
      showToast(`${verb} · ${what}${after}`, () => void undoMany(done));
    } catch (error) {
      showToast(errorText(error), done.length ? () => void undoMany(done) : undefined);
    }
  }

  return {
    approve: (a: Approval | Approval[]) => act([a].flat(), "approve"),
    skip: (a: Approval | Approval[]) => act([a].flat(), "skip"),
    undo: (id: string) => undoMany([id]),
    busy: decide.isPending || undo.isPending,
  };
}

export function ApprovalRows({
  approvals,
  table = false,
  selectable = false,
  selected = [],
  setSelected,
  emptyText = "Nothing needs you right now.",
}: {
  approvals: Approval[];
  table?: boolean;
  selectable?: boolean;
  selected?: string[];
  setSelected?: (ids: string[]) => void;
  emptyText?: string;
}) {
  const { navigate } = useResto();
  const actions = useApprovalActions();
  const [openWhy, setOpenWhy] = useState<string[]>([]);

  if (!approvals.length) return <div className="empty-inline">{emptyText}</div>;
  return (
    <div className={`approval-list ${table ? "table-view" : ""}`}>
      {approvals.map((item) => {
        const type = APPROVAL_TYPE[item.kind] ?? { label: item.kind.toUpperCase(), tone: "grey" };
        const why = openWhy.includes(item.id);
        return (
          <article className={`approval-row ${selectable ? "selectable" : ""}`} key={item.id}>
            <div className="approval-copy">
              {selectable && (
                <input
                  type="checkbox"
                  className="row-select"
                  aria-label={`Select ${item.title}`}
                  checked={selected.includes(item.id)}
                  onChange={() =>
                    setSelected?.(
                      selected.includes(item.id)
                        ? selected.filter((x) => x !== item.id)
                        : [...selected, item.id],
                    )
                  }
                />
              )}
              <Tag type tone={type.tone}>
                {type.label}
              </Tag>
              <div>
                <button className="record-title" onClick={() => navigate(approvalRoute(item))}>
                  {item.title}
                </button>
                <span>
                  {item.reason}
                  {item.outletId ? ` · ${outletName(item.outletId)}` : ""}
                </span>
                <button
                  className={`why-button ${why ? "open" : ""}`}
                  onClick={() =>
                    setOpenWhy(why ? openWhy.filter((x) => x !== item.id) : [...openWhy, item.id])
                  }
                >
                  <b>▸</b> Why?
                </button>
                {why && (
                  <p>
                    {item.reasons.length
                      ? `The Ordering agent stopped because: ${item.reasons.map((r) => r.message).join("; ")}.`
                      : item.reason}{" "}
                    Your limits are on the Agents page.
                  </p>
                )}
              </div>
            </div>
            <strong className="approval-value">
              {item.value !== null ? money(item.value) : ""}
            </strong>
            <div className="row-actions">
              <AppButton primary disabled={actions.busy} onClick={() => void actions.approve(item)}>
                Approve
              </AppButton>
              <button onClick={() => navigate(approvalRoute(item))}>Edit</button>
              <button disabled={actions.busy} onClick={() => void actions.skip(item)}>
                Skip
              </button>
            </div>
          </article>
        );
      })}
    </div>
  );
}

/** Decided approvals with their status and a live Undo while the five-minute window is open. */
export function DecisionHistory({
  approvals,
  title = "Decided today",
}: {
  approvals: Approval[];
  title?: string;
}) {
  const now = useNow();
  const { navigate } = useResto();
  const actions = useApprovalActions();
  const tone: Record<string, string> = { approved: "green", edited: "blue", skipped: "grey" };
  return (
    <section className="history">
      <h2>{title}</h2>
      {approvals.length === 0 && <p>No decisions yet today.</p>}
      {approvals.map((item) => {
        const left = undoLeft(item.undoUntil, now);
        return (
          <div className="history-row" key={item.id}>
            <button className="history-main" onClick={() => navigate(approvalRoute(item))}>
              <Tag tone={tone[item.status] ?? "grey"}>{item.status}</Tag>
              <span>{item.title}</span>
              <small>
                {item.value !== null ? money(item.value) : ""}
                {item.decidedAt
                  ? ` · ${new Date(item.decidedAt).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })}`
                  : ""}
              </small>
            </button>
            {left ? (
              <button
                className="undo-chip"
                disabled={actions.busy}
                onClick={() => void actions.undo(item.id)}
              >
                Undo · {left}
              </button>
            ) : (
              <small className="history-sent">
                {item.status === "skipped" ? "Kept as a draft" : "Final"}
              </small>
            )}
          </div>
        );
      })}
    </section>
  );
}

export function Modal({
  title,
  onClose,
  children,
  footer,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div className="panel-backdrop" onMouseDown={onClose}>
      <aside
        className="side-panel"
        role="dialog"
        aria-label={title}
        onMouseDown={(e) => e.stopPropagation()}
      >
        <header>
          <span>{title}</span>
          <button onClick={onClose} aria-label="Close">
            ×
          </button>
        </header>
        <div className="panel-body">{children}</div>
        {footer && <footer>{footer}</footer>}
      </aside>
    </div>
  );
}

/** Upload a photo or PDF, or paste the text of an emailed invoice. */
export function InvoiceUpload({ poId, onClose }: { poId?: string; onClose: () => void }) {
  const { showToast, navigate } = useResto();
  const upload = useUploadInvoice();
  const [file, setFile] = useState<File | null>(null);
  const [text, setText] = useState("");
  const [error, setError] = useState("");

  async function submit() {
    setError("");
    try {
      const result = await upload.mutateAsync({
        file: file ?? undefined,
        text: file ? undefined : text,
        poId,
      });
      const outcome = (result.result as { outcome?: string; result?: string } | null)?.outcome;
      const read =
        result.extractor === "rules" ? "read from the text" : `read by ${result.extractor}`;
      showToast(
        outcome === "credit_request_drafted"
          ? `Invoice ${read} · doesn't match, credit request drafted`
          : outcome === "posted"
            ? `Invoice ${read} · matched and posted`
            : `Invoice ${read} · matching now`,
      );
      onClose();
      navigate(`invoice:${result.invoice.id}`);
    } catch (e) {
      setError(errorText(e));
    }
  }

  return (
    <Modal
      title="Add invoice"
      onClose={onClose}
      footer={
        <>
          <AppButton onClick={onClose}>Cancel</AppButton>
          <AppButton
            primary
            disabled={upload.isPending || (!file && !text.trim())}
            onClick={() => void submit()}
          >
            {upload.isPending ? "Reading…" : "Read invoice"}
          </AppButton>
        </>
      }
    >
      <p>
        Snap or upload the supplier's invoice, or paste it from an email. Resto reads the lines and
        checks them against the order and the delivery.
      </p>
      <label htmlFor="invoice-file">
        Photo or PDF
        <input
          id="invoice-file"
          type="file"
          accept="image/jpeg,image/png,image/webp,application/pdf"
          capture="environment"
          onChange={(e) => setFile(e.target.files?.[0] ?? null)}
        />
      </label>
      <label htmlFor="invoice-text">
        Or paste the invoice text
        <textarea
          id="invoice-text"
          value={text}
          disabled={Boolean(file)}
          onChange={(e) => setText(e.target.value)}
          placeholder={"Invoice #CD-1048\nWhole milk 1 gal  12 x $3.40  $40.80\n…"}
        />
      </label>
      {error && <p className="form-error">{error}</p>}
    </Modal>
  );
}

export const errorMessage = errorText;
