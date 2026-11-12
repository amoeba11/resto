"use client";

import { useMemo, useState } from "react";
import { roles } from "@resto/shared/fixtures";
import { AgentCallout } from "@resto/ui/components/agent-callout";
import { AppButton } from "@resto/ui/components/app-button";
import { PageContainer, CommandHint } from "@resto/ui/components/page-container";
import { Properties } from "@resto/ui/components/properties";
import { Tag } from "@resto/ui/components/tag";
import { Toggle } from "@resto/ui/components/toggle";
import { DatabaseHeader } from "@/components/database-header";
import { PageHeader } from "@/components/page-header";
import { useResto } from "@/components/resto-provider";
import {
  useActivity,
  useApprovals,
  useInsights,
  useOrders,
  useRunOrdering,
  useWaste,
  type Approval,
  type OrderSummary,
} from "@/lib/api";
import { day, money, outletName } from "@/lib/format";
import { ApprovalRows, DecisionHistory, errorMessage, useApprovalActions } from "./shared";

const IN_TRANSIT = ["sent", "confirmed", "out_for_delivery"];
const startOfToday = () => {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d.toISOString();
};

/** "Run the Ordering agent now" for the selected outlet, or both. */
export function useRunNow() {
  const { role, selectedOutlet, showToast } = useResto();
  const run = useRunOrdering();
  async function go() {
    const targets =
      role === "ana" ? ["deli"] : selectedOutlet === "all" ? ["deli", "roadhouse"] : [selectedOutlet];
    try {
      let drafted = 0;
      for (const outlet of targets) drafted += (await run.mutateAsync(outlet)).drafts.length;
      showToast(
        drafted
          ? `Drafted ${drafted} orders · checking them against your limits`
          : "Nothing to order right now",
      );
    } catch (error) {
      showToast(errorMessage(error));
    }
  }
  return { go, busy: run.isPending };
}

function agentSummary(orders: OrderSummary[], pending: Approval[]): string {
  const today = new Date().toDateString();
  const todays = orders.filter((o) => new Date(o.createdAt).toDateString() === today);
  if (!todays.length) {
    return "No orders drafted yet today. I draft them at 5:00 each morning, or you can run me now from Orders.";
  }
  const sent = todays.filter((o) => o.status !== "drafted" && o.status !== "approved");
  const biggest = [...pending].sort((a, b) => (b.value ?? 0) - (a.value ?? 0))[0];
  // Flags on orders already out with the supplier; drafts' issues are already in the approvals.
  const flagged = orders.filter(
    (o) =>
      o.status !== "drafted" &&
      o.status !== "checked" &&
      o.flags.some((f) => f.code !== "below_supplier_minimum"),
  );
  const parts = [
    `I drafted ${todays.length} order${todays.length === 1 ? "" : "s"} today; ${sent.length} went out within your limits.`,
  ];
  if (pending.length) {
    parts.push(
      `${pending.length} need${pending.length === 1 ? "s" : ""} you${biggest ? `; the largest is the ${biggest.title.replace(" · ", " for the ")} (${money(biggest.value)})` : ""}.`,
    );
  }
  if (flagged.length) {
    const flag = flagged[0]!.flags.filter((f) => f.code !== "below_supplier_minimum").at(-1)!;
    parts.push(
      `${flagged.length === 1 ? "One order needs" : `${flagged.length} orders need`} a look: ${flag.message}.`,
    );
  }
  return parts.join(" ");
}

export function LiveHome() {
  const { role, selectedOutlet, navigate, setPanel } = useResto();
  const currentRole = roles.find((r) => r.id === role)!;
  const pending = useApprovals({ outlet: selectedOutlet });
  const orders = useOrders(selectedOutlet);
  const activity = useActivity(30);
  const insights = useInsights(selectedOutlet);
  const waste = useWaste();
  const [view, setView] = useState("List");
  const [search, setSearch] = useState("");
  const runNow = useRunNow();

  const list = orders.data ?? [];
  const inTransit = list.filter((o) => IN_TRANSIT.includes(o.status));
  const next = [...inTransit].sort((a, b) => a.deliveryDate.localeCompare(b.deliveryDate))[0];
  const done = (activity.data ?? []).filter(
    (a) =>
      a.status === "done" &&
      (selectedOutlet === "all" || !a.outletId || a.outletId === selectedOutlet),
  );
  const top = (insights.data ?? []).slice(0, 2);
  const wasteWeek = (waste.data ?? [])
    .filter((log) => Date.now() - new Date(log.loggedAt).getTime() < 8 * 86400000)
    .reduce((sum, log) => sum + log.cost, 0);
  const food = (insights.data ?? []).find((row) => row.kind === "food_cost");
  const queue = (pending.data ?? []).filter((a) =>
    a.title.toLowerCase().includes(search.toLowerCase()),
  );

  return (
    <PageContainer>
      <PageHeader
        icon="☀️"
        title={`Good morning, ${currentRole.greeting}`}
        subtitle="Here’s what changed while you were away."
        crumbs={["Today", "Home"]}
      >
        <button onClick={() => setPanel({ type: "edit", title: "Share morning brief" })}>
          Share
        </button>
      </PageHeader>
      <Properties
        items={[
          [
            "Date",
            new Date().toLocaleDateString("en-US", {
              weekday: "long",
              month: "long",
              day: "numeric",
            }),
          ],
          ["Outlets", outletName(selectedOutlet === "all" ? null : selectedOutlet)],
          [
            "Needs you",
            <Tag tone={queue.length ? "red" : "green"}>
              {pending.data ? `${pending.data.length} approvals` : "…"}
            </Tag>,
          ],
        ]}
      />
      <AgentCallout>
        {orders.data && pending.data
          ? `${agentSummary(list, pending.data)}${top.length ? ` ${top.map((row) => row.headline).join(" ")}` : ""}`
          : "Checking today’s orders…"}
      </AgentCallout>
      <div className="stats">
        <button onClick={() => navigate("pnl")}>
          <span>Food cost</span>
          <strong>{typeof food?.evidence.latest === "number" ? `${food.evidence.latest}%` : "—"}</strong>
          <small>{food ? food.headline : "Run the Insights agent for a food-cost read"}</small>
        </button>
        <button onClick={() => navigate("waste")}>
          <span>Waste this week</span>
          <strong>{waste.data ? `$${Math.round(wasteWeek)}` : "…"}</strong>
          <small>Logged in the last 7 days</small>
        </button>
        <button onClick={() => navigate("orders")}>
          <span>Orders in transit</span>
          <strong>{orders.data ? inTransit.length : "…"}</strong>
          <small>
            {next
              ? `Next: ${next.supplierName}, ${next.eta ? `ETA ${next.eta}` : day(next.deliveryDate)}`
              : "Nothing on the way"}
          </small>
        </button>
      </div>
      <Toggle label="Done for you" count={done.length}>
        {done.length ? (
          <ul className="done-list">
            {done.slice(0, 8).map((a) => (
              <li key={a.id}>{a.summary}</li>
            ))}
          </ul>
        ) : (
          <p className="toggle-copy">Nothing yet today.</p>
        )}
      </Toggle>
      <section className="database">
        <DatabaseHeader
          title="Needs your approval"
          views={["List", "Table"]}
          active={view}
          setActive={setView}
          openPanel={setPanel}
          search={search}
          setSearch={setSearch}
        />
        {pending.isLoading ? (
          <div className="empty-inline">Loading…</div>
        ) : (
          <ApprovalRows approvals={queue} table={view === "Table"} />
        )}
        {list.length === 0 && orders.data && (
          <div className="run-now">
            <span>No orders yet today.</span>
            <AppButton primary disabled={runNow.busy} onClick={() => void runNow.go()}>
              {runNow.busy ? "Drafting…" : "Run the Ordering agent now"}
            </AppButton>
          </div>
        )}
      </section>
      <CommandHint />
    </PageContainer>
  );
}

const TYPE_FILTERS: [string, string | undefined][] = [
  ["ALL", undefined],
  ["ORDERING", "purchase_order"],
  ["PRICE", "price_change"],
  ["FINANCE", "credit_request"],
];

const VALUE_FILTERS: [string, number | undefined][] = [
  ["Any value", undefined],
  ["Over $100", 100],
  ["Over $250", 250],
  ["Over $500", 500],
];

export function LiveApprovals() {
  const { selectedOutlet, setPanel } = useResto();
  const [view, setView] = useState("List");
  const [type, setType] = useState<string | undefined>(undefined);
  const [agent, setAgent] = useState("all");
  const [minValue, setMinValue] = useState<number | undefined>(undefined);
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<string[]>([]);
  const actions = useApprovalActions();

  const pending = useApprovals({ outlet: selectedOutlet, kind: type, minValue });
  const since = useMemo(startOfToday, []);
  const history = useApprovals({
    status: "approved,edited,skipped",
    outlet: selectedOutlet,
    since,
  });

  const rows = (pending.data ?? []).filter(
    (a) =>
      (agent === "all" || a.agent === agent) &&
      a.title.toLowerCase().includes(search.toLowerCase()),
  );
  const picked = rows.filter((a) => selected.includes(a.id));
  const total = rows.reduce((s, a) => s + (a.value ?? 0), 0);

  return (
    <PageContainer>
      <PageHeader
        icon="✓"
        title="Approvals"
        subtitle="The decisions waiting for you, in one place."
        crumbs={["Today", "Approvals"]}
      >
        <button
          onClick={() =>
            setPanel({
              type: "edit",
              title: "Approval rules",
              body: "Limits live on the Agents page.",
            })
          }
        >
          Rules
        </button>
      </PageHeader>
      <Properties
        items={[
          ["Pending", <Tag tone={rows.length ? "red" : "green"}>{rows.length} need you</Tag>],
          ["Value waiting", money(total)],
          ["Decided today", history.data?.length ?? "…"],
        ]}
      />
      <div className="filter-chips">
        {TYPE_FILTERS.map(([label, kind]) => (
          <button
            className={type === kind ? "active" : ""}
            onClick={() => setType(kind)}
            key={label}
          >
            {label}
          </button>
        ))}
        <select
          className="chip-select"
          aria-label="Filter by agent"
          value={agent}
          onChange={(e) => setAgent(e.target.value)}
        >
          <option value="all">All agents</option>
          <option value="ordering">Ordering</option>
          <option value="insights">Insights &amp; Planning</option>
          <option value="promotions">Promotions</option>
          <option value="labor">Labor</option>
        </select>
        <select
          className="chip-select"
          aria-label="Filter by value"
          value={minValue ?? ""}
          onChange={(e) => setMinValue(e.target.value ? Number(e.target.value) : undefined)}
        >
          {VALUE_FILTERS.map(([label, v]) => (
            <option value={v ?? ""} key={label}>
              {label}
            </option>
          ))}
        </select>
      </div>
      <section className="database">
        <DatabaseHeader
          title="Needs your approval"
          views={["List", "Table"]}
          active={view}
          setActive={setView}
          openPanel={setPanel}
          search={search}
          setSearch={setSearch}
        />
        {picked.length > 0 && (
          <div className="bulk-bar">
            <span>
              {picked.length} selected · {money(picked.reduce((s, a) => s + (a.value ?? 0), 0))}
            </span>
            <button onClick={() => setSelected([])}>Clear</button>
            <AppButton
              primary
              disabled={actions.busy}
              onClick={() => {
                void actions.approve(picked);
                setSelected([]);
              }}
            >
              Approve {picked.length}
            </AppButton>
          </div>
        )}
        {pending.isLoading ? (
          <div className="empty-inline">Loading…</div>
        ) : (
          <ApprovalRows
            approvals={rows}
            table={view === "Table"}
            selectable
            selected={selected}
            setSelected={setSelected}
            emptyText="Nothing in this view needs you."
          />
        )}
      </section>
      <DecisionHistory approvals={history.data ?? []} />
      <CommandHint />
    </PageContainer>
  );
}
