"use client";

import { useState } from "react";
import { AppButton } from "@resto/ui/components/app-button";
import { useResto } from "@/components/resto-provider";
import {
  useCommitImport,
  useInspectImport,
  usePreviewImport,
  type ImportInspect,
  type ImportRun,
} from "@/lib/api";

const KINDS = [
  { id: "inventory", label: "Inventory" },
  { id: "counts", label: "Stock counts" },
  { id: "sales", label: "Sales" },
] as const;

const EXPORTS = ["inventory", "counts", "waste", "insights"] as const;

/**
 * CSV and XLSX import (map columns, preview errors, then commit) and downloads.
 * The inventory table below still shows the prototype until the Insights milestone wires it.
 */
export function SpreadsheetPanel() {
  const { showToast } = useResto();
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<(typeof KINDS)[number]["id"]>("inventory");
  const [file, setFile] = useState<File | null>(null);
  const [inspect, setInspect] = useState<ImportInspect | null>(null);
  const [mapping, setMapping] = useState<Record<string, string | null>>({});
  const [run, setRun] = useState<ImportRun | null>(null);
  const inspectImport = useInspectImport();
  const previewImport = usePreviewImport();
  const commitImport = useCommitImport();

  async function readFile() {
    if (!file) {
      showToast("Choose a CSV or XLSX file first");
      return;
    }
    try {
      const next = await inspectImport.mutateAsync({ kind, file });
      setInspect(next);
      setMapping(next.suggestedMapping);
      setRun(null);
    } catch (error) {
      showToast(error instanceof Error ? error.message : "Couldn't read that file");
    }
  }

  async function preview() {
    if (!file) return;
    try {
      const next = await previewImport.mutateAsync({ kind, file, mapping });
      setRun(next.preview);
    } catch (error) {
      showToast(error instanceof Error ? error.message : "Couldn't preview that file");
    }
  }

  async function commit() {
    if (!file) return;
    try {
      const next = await commitImport.mutateAsync({ kind, file, mapping });
      setRun(next.result);
      showToast(
        `Imported ${next.result.written} row${next.result.written === 1 ? "" : "s"}${next.result.invalid ? ` · skipped ${next.result.invalid}` : ""}`,
      );
    } catch (error) {
      showToast(error instanceof Error ? error.message : "Couldn't import that file");
    }
  }

  return (
    <section className="database" style={{ marginBottom: 16 }}>
      <div className="database-header">
        <div className="database-title">
          <span>▦</span>
          <h2>Spreadsheets</h2>
        </div>
        <div className="database-controls">
          <AppButton onClick={() => setOpen((value) => !value)}>{open ? "Hide" : "Import / export"}</AppButton>
        </div>
      </div>
      {open && (
        <div style={{ padding: 16, display: "grid", gap: 12 }}>
          <p>
            Upload a CSV or Excel file, check the column mapping, preview row errors, then commit. Templates and
            exports download from the live data.
          </p>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
            <select value={kind} onChange={(event) => { setKind(event.target.value as typeof kind); setInspect(null); setRun(null); }}>
              {KINDS.map((option) => (
                <option key={option.id} value={option.id}>
                  {option.label}
                </option>
              ))}
            </select>
            <input
              type="file"
              accept=".csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
              onChange={(event) => {
                setFile(event.target.files?.[0] ?? null);
                setInspect(null);
                setRun(null);
              }}
            />
            <AppButton onClick={() => void readFile()} disabled={inspectImport.isPending}>
              {inspectImport.isPending ? "Reading…" : "Read columns"}
            </AppButton>
            {KINDS.map((option) => (
              <a key={option.id} href={`/api/imports/templates/${option.id}?format=csv`}>
                {option.label} template
              </a>
            ))}
          </div>
          {inspect && (
            <div className="data-table">
              <div className="tr th">
                <span>Field</span>
                <span>Column in the file</span>
              </div>
              {inspect.columns.map((column) => (
                <div className="tr" key={column.field}>
                  <span>
                    {column.label}
                    {column.required ? " *" : ""}
                  </span>
                  <span>
                    <select
                      value={mapping[column.field] ?? ""}
                      onChange={(event) =>
                        setMapping((current) => ({
                          ...current,
                          [column.field]: event.target.value || null,
                        }))
                      }
                    >
                      <option value="">Don't import</option>
                      {inspect.headers.map((header) => (
                        <option key={header} value={header}>
                          {header}
                        </option>
                      ))}
                    </select>
                  </span>
                </div>
              ))}
            </div>
          )}
          {inspect && (
            <div style={{ display: "flex", gap: 8 }}>
              <AppButton onClick={() => void preview()} disabled={previewImport.isPending}>
                {previewImport.isPending ? "Checking…" : `Preview ${inspect.rowCount} rows`}
              </AppButton>
              <AppButton primary onClick={() => void commit()} disabled={commitImport.isPending || !run}>
                {commitImport.isPending ? "Importing…" : "Commit valid rows"}
              </AppButton>
            </div>
          )}
          {run && (
            <div>
              <p>
                {run.valid} ready · {run.invalid} with errors
                {run.written !== undefined ? ` · ${run.written} written` : ""}
              </p>
              {run.errors.length > 0 && (
                <ul>
                  {run.errors.slice(0, 12).map((error) => (
                    <li key={`${error.row}-${error.message}`}>
                      {error.row === 0 ? "File" : `Row ${error.row}`}: {error.message}
                    </li>
                  ))}
                </ul>
              )}
              {run.preview.length > 0 && (
                <div className="data-table">
                  <div className="tr th">
                    {Object.keys(run.preview[0] ?? {}).map((key) => (
                      <span key={key}>{key}</span>
                    ))}
                  </div>
                  {run.preview.map((row, index) => (
                    <div className="tr" key={index}>
                      {Object.values(row).map((value, cell) => (
                        <span key={cell}>{value}</span>
                      ))}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
          <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
            {EXPORTS.map((name) => (
              <a key={name} href={`/api/exports/${name}?format=csv`}>
                Export {name}
              </a>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
