"use client";

import { useState } from "react";
import { initialApprovals, campaigns as initialCampaigns, customers, outlets, type ApprovalStatus } from "@resto/shared/fixtures";
import { DatabaseHeader } from "@/components/database-header";
import { PageHeader } from "@/components/page-header";
import { type Panel } from "@/lib/navigation";
import { AgentCallout } from "@resto/ui/components/agent-callout";
import { AppButton } from "@resto/ui/components/app-button";
import { EmptyState } from "@resto/ui/components/empty-state";
import { PageContainer, CommandHint } from "@resto/ui/components/page-container";
import { Properties } from "@resto/ui/components/properties";
import { Tag } from "@resto/ui/components/tag";
import { Toggle } from "@resto/ui/components/toggle";

export function RegularsPage({
  selectedOutlet,
  navigate,
  openPanel,
  people,
}: {
  selectedOutlet: string
  navigate: (r: string) => void
  openPanel: (p: Panel) => void
  people?: typeof customers
}) {
  const source = people ?? customers
  const segments = [...new Set(source.flatMap((customer) => customer.segment))]
  const views = ["All", ...segments.map((name) => `${name} (${source.filter((c) => c.segment.includes(name)).length})`)]
  const [view, setView] = useState("All")
  const [search, setSearch] = useState("")
  const [opted, setOpted] = useState<Record<string, boolean>>(
    Object.fromEntries(source.map((customer) => [customer.id, customer.optedIn])),
  )
  const segment = view.replace(/\s\(\d+\)$/, "")
  const rows = source.filter(
    (customer) =>
      (view === "All" || customer.segment.includes(segment)) &&
      (selectedOutlet === "all" || customer.outlet === selectedOutlet) &&
      customer.name.toLowerCase().includes(search.toLowerCase()),
  )
  return (
    <PageContainer>
      <PageHeader
        icon="♙"
        title="Regulars"
        subtitle="Know what guests love and reach them with care."
        crumbs={["Customers", "Regulars"]}
      >
        <button
          onClick={() => openPanel({ type: "new", title: "New customer" })}
        >
          New customer
        </button>
        <button
          onClick={() => openPanel({ type: "edit", title: "Customer options" })}
        >
          •••
        </button>
      </PageHeader>
      <Properties
        items={[
          ["Total customers", "4,812"],
          ["Opted in", "3,406"],
          ["Avg. spend", "$19.80"],
        ]}
      />
      <section className="database">
        <DatabaseHeader
          title="Customers"
          views={views}
          active={view}
          setActive={setView}
          openPanel={openPanel}
          search={search}
          setSearch={setSearch}
        />
        {rows.length === 0 && (
          <EmptyState
            title="No customers in this view"
            detail="Try another saved view, outlet, or search."
          />
        )}
        <div className="data-table customer-table">
          <div className="tr th">
            <span>Name</span>
            <span>Favourite items</span>
            <span>Visits/week</span>
            <span>Last order</span>
            <span>Avg spend</span>
            <span>Channel</span>
            <span>Opted in</span>
          </div>
          {rows.map((customer) => (
            <div className="tr" key={customer.id}>
              <button onClick={() => navigate(`customer:${customer.id}`)}>
                <strong>{customer.name}</strong>
              </button>
              <span>
                {customer.favorites.map((item) => (
                  <Tag tone={item === "Matcha" ? "green" : "brown"} key={item}>
                    {item}
                  </Tag>
                ))}
              </span>
              <span>{customer.visits}</span>
              <span>{customer.lastOrder}</span>
              <span>${customer.averageSpend.toFixed(2)}</span>
              <span>{customer.channel}</span>
              <input
                aria-label={`${customer.name} opted in`}
                type="checkbox"
                checked={opted[customer.id]}
                onChange={() =>
                  setOpted({ ...opted, [customer.id]: !opted[customer.id] })
                }
              />
            </div>
          ))}
        </div>
        <button
          className="new-row"
          onClick={() => openPanel({ type: "new", title: "New customer" })}
        >
          ＋ New
        </button>
      </section>
      <CommandHint />
    </PageContainer>
  )
}

export function CustomerPage({
  id,
  showToast,
  openPanel,
  orders,
  person,
}: {
  id: string
  showToast: (t: string) => void
  openPanel: (p: Panel) => void
  orders?: { id: string; date: string; dishes: string[]; total: number }[]
  person?: (typeof customers)[number]
}) {
  const customer = person ?? customers.find((item) => item.id === id)
  if (!customer) {
    return (
      <PageContainer>
        <PageHeader icon="♙" title="Regular" subtitle="Loading this profile." crumbs={["Customers", "Regulars"]} />
      </PageContainer>
    )
  }
  return (
    <PageContainer>
      <PageHeader
        icon="♙"
        title={customer.name}
        subtitle="Customer taste profile and relationship history."
        crumbs={["Customers", "Regulars", customer.name]}
      >
        <button
          onClick={() =>
            openPanel({ type: "edit", title: `Edit ${customer.name}` })
          }
        >
          Edit
        </button>
        <button
          onClick={() => openPanel({ type: "edit", title: "Customer options" })}
        >
          •••
        </button>
      </PageHeader>
      <Properties
        items={[
          ["Outlet", outlets.find((o) => o.id === customer.outlet)?.name],
          ["Visits/week", customer.visits],
          ["Average spend", `$${customer.averageSpend.toFixed(2)}`],
          ["Lifetime spend", `$${customer.lifetimeSpend.toLocaleString()}`],
          ["Channel", customer.channel],
          [
            "Opted in",
            <Tag tone={customer.optedIn ? "green" : "red"}>
              {customer.optedIn ? "Yes" : "No"}
            </Tag>,
          ],
        ]}
      />
      <section className="taste-profile">
        <h2>Taste profile</h2>
        <div>
          {customer.favorites.map((item) => (
            <Tag tone="green" key={item}>
              {item}
            </Tag>
          ))}
          {customer.segment.map((item) => (
            <Tag tone="blue" key={item}>
              {item}
            </Tag>
          ))}
          {person ? null : <Tag>Usually visits 8–10 AM</Tag>}
        </div>
      </section>
      <AgentCallout>
        {customer.name} is most likely to respond to a familiar favorite with a
        small upgrade, not a broad discount.
      </AgentCallout>
      <div className="customer-detail-grid">
        <section>
          <h2>Order history</h2>
          {orders ? (
            orders.length ? (
              orders.map((row) => (
                <button onClick={() => openPanel({ type: "edit", title: `${row.date} order` })} key={row.id}>
                  <span>
                    <strong>{row.dishes.join(" · ") || "Check"}</strong>
                    <small>{row.date}</small>
                  </span>
                  <b>${row.total.toFixed(2)}</b>
                </button>
              ))
            ) : (
              <p>No checks are tied to this regular yet.</p>
            )
          ) : (
            [
              ["Mar 14", "Matcha latte · Almond croissant", "$21.40"],
              ["Mar 10", "Matcha latte", "$8.20"],
              ["Mar 6", "Oat latte · Avocado toast", "$26.80"],
            ].map((row) => (
              <button onClick={() => openPanel({ type: "edit", title: `${row[0]} order detail` })} key={row[0]}>
                <span>
                  <strong>{row[1]}</strong>
                  <small>{row[0]}</small>
                </span>
                <b>{row[2]}</b>
              </button>
            ))
          )}
        </section>
        {person ? null : (
        <section>
          <h2>Offers received</h2>
          {[
            ["Free oat milk upgrade", "Redeemed · Mar 8"],
            ["Matcha + pastry", "Opened · Feb 16"],
          ].map((row) => (
            <button
              onClick={() => openPanel({ type: "edit", title: row[0] })}
              key={row[0]}
            >
              <span>
                <strong>{row[0]}</strong>
                <small>{row[1]}</small>
              </span>
              <b>›</b>
            </button>
          ))}
        </section>
        )}
      </div>
      <div className="customer-offer">
        <AppButton
          primary
          onClick={() => {
            openPanel({
              type: "new",
              title: `Offer for ${customer.name}`,
              body: person
                ? `A small upgrade on ${customer.favorites[0] || "their usual"}.`
                : "Free oat milk upgrade on your next matcha.",
            })
            showToast("Offer suggestion ready")
          }}
        >
          ✦ Suggest an offer
        </AppButton>
      </div>
      <CommandHint />
    </PageContainer>
  )
}

export function CampaignsPage({
  records,
  navigate,
  openPanel,
  selectedOutlet,
  onRun,
  running,
}: {
  records: typeof initialCampaigns
  navigate: (r: string) => void
  openPanel: (p: Panel) => void
  selectedOutlet: string
  onRun?: () => void
  running?: boolean
}) {
  const [view, setView] = useState("Table")
  const [search, setSearch] = useState("")
  const visible = records.filter(
    (record) =>
      record.name.toLowerCase().includes(search.toLowerCase()) &&
      (selectedOutlet === "all" ||
        record.outlet === "all" ||
        record.outlet === selectedOutlet),
  )
  return (
    <PageContainer>
      <PageHeader
        icon="◉"
        title="Campaigns"
        subtitle="Personal offers, with consent and frequency built in."
        crumbs={["Customers", "Campaigns"]}
      >
        <button onClick={() => onRun?.()} disabled={!onRun || running}>
          {running ? "Drafting…" : "Run now"}
        </button>
        <button
          onClick={() =>
            openPanel({ type: "edit", title: "Campaign settings" })
          }
        >
          •••
        </button>
      </PageHeader>
      <Properties
        items={[
          ["Active", String(records.filter((row) => row.status !== "Completed" && row.status !== "Sent").length)],
          ["Sent this month", String(records.reduce((sum, row) => sum + (row.sent || 0), 0))],
          ["Avg. expected lift", records.length ? `$${(records.reduce((sum, row) => sum + row.aovLift, 0) / records.length).toFixed(2)}` : "—"],
        ]}
      />
      <section className="database">
        <DatabaseHeader
          title="Campaigns"
          views={["Table", "Calendar"]}
          active={view}
          setActive={setView}
          openPanel={openPanel}
          search={search}
          setSearch={setSearch}
        />
        {visible.length === 0 && (
          <EmptyState
            title="No campaigns found"
            detail="Clear your search or create a campaign."
          />
        )}
        <div className="data-table campaign-table">
          <div className="tr th">
            <span>Campaign</span>
            <span>Audience</span>
            <span>Channel</span>
            <span>Status</span>
            <span>Sent</span>
            <span>Redeemed</span>
            <span>AOV lift</span>
          </div>
          {visible.map((record) => (
            <button
              className="tr"
              onClick={() => navigate(`campaign:${record.id}`)}
              key={record.id}
            >
              <strong>{record.name}</strong>
              <span>{record.audience}</span>
              <span>{record.channel}</span>
              <Tag
                tone={
                  record.status === "Drafted"
                    ? "yellow"
                    : record.status === "Completed"
                      ? "green"
                      : "blue"
                }
              >
                {record.status}
              </Tag>
              <span>{record.sent || "—"}</span>
              <span>{record.redeemed || "—"}</span>
              <span>+${record.aovLift.toFixed(2)}</span>
            </button>
          ))}
        </div>
        <button
          className="new-row"
          onClick={() => openPanel({ type: "new", title: "New campaign" })}
        >
          ＋ New
        </button>
      </section>
      <CommandHint />
    </PageContainer>
  )
}

export function CampaignPage({
  id,
  records,
  setRecords,
  approvals,
  updateApproval,
  showToast,
  openPanel,
  live,
  missing,
}: {
  id: string
  records: typeof initialCampaigns
  setRecords: React.Dispatch<React.SetStateAction<typeof initialCampaigns>>
  approvals: typeof initialApprovals
  updateApproval: (id: string, status: ApprovalStatus) => void
  showToast: (t: string) => void
  openPanel: (p: Panel) => void
  live?: {
    name: string
    audience: string
    audienceCount: number
    channel: string
    offer: string
    message: string
    reasoning: string
    status: string
    expectedUplift: number
  }
  missing?: boolean
}) {
  const fixture = records.find((item) => item.id === id)
  if ((missing && !fixture) || (!live && !fixture && records.length === 0)) {
    return (
      <PageContainer>
        <PageHeader icon="◉" title="Campaign" subtitle="This draft is not in the queue." crumbs={["Customers", "Campaigns"]} />
      </PageContainer>
    )
  }
  if (!live && !fixture) {
    return (
      <PageContainer>
        <PageHeader icon="◉" title="Campaign" subtitle="Loading this draft." crumbs={["Customers", "Campaigns"]} />
      </PageContainer>
    )
  }
  const campaign = fixture ?? records[0]
  const approval = approvals.find((item) => item.relatedId === (live ? id : campaign.id))
  const approved = live ? live.status === "approved" || live.status === "sent" : campaign.status !== "Drafted"
  function approve() {
    if (live) {
      showToast("Approve it in the queue. Nothing sends until then.")
      return
    }
    setRecords((all) =>
      all.map((item) =>
        item.id === campaign.id
          ? {
              ...item,
              status: "Sent",
              sent: item.audience,
              redeemed: Math.round(item.audience * 0.16),
            }
          : item,
      ),
    )
    if (approval?.status === "pending") updateApproval(approval.id, "approved")
    else showToast("Campaign approved and sent")
  }
  const name = live?.name ?? campaign.name
  const statusLabel = live?.status ?? campaign.status
  return (
    <PageContainer>
      <PageHeader
        icon="◉"
        title={name}
        subtitle="Drafted by the Promotions agent."
        crumbs={["Customers", "Campaigns", name]}
      >
        <button
          onClick={() => openPanel({ type: "edit", title: "Share campaign" })}
        >
          Share
        </button>
        <button
          onClick={() => openPanel({ type: "edit", title: "Campaign options" })}
        >
          •••
        </button>
      </PageHeader>
      <Properties
        items={[
          ["Audience", live ? `${live.audience} · ${live.audienceCount}` : `Matcha regulars · ${campaign.audience}`],
          [
            "Channel",
            <Tag tone="green">{live?.channel ?? "WhatsApp"}</Tag>,
          ],
          ["Send time", live ? "After approval" : campaign.sendTime],
          ["Frequency cap", live ? "Max 1 per week" : campaign.frequencyCap],
          [
            "Status",
            <Tag tone={approved ? "blue" : "yellow"}>{statusLabel}</Tag>,
          ],
        ]}
      />
      <AgentCallout
        actions={
          !approved
            ? {
                approve,
                edit: () =>
                  openPanel({ type: "edit", title: "Edit campaign draft" }),
                skip: () =>
                  approval
                    ? updateApproval(approval.id, "skipped")
                    : showToast("Campaign skipped"),
              }
            : undefined
        }
      >
        {live?.reasoning ??
          "I built this for guests who bought matcha twice in 45 days, are opted in, and have not received an offer this week."}
      </AgentCallout>
      <div className="campaign-content">
        <main>
          <h2>Offer</h2>
          <div className="offer-card">
            <strong>{live?.offer ?? "Free oat milk upgrade on your next matcha"}</strong>
            <span>{live ? "One send per customer, after approval" : "Valid through Sunday · One use per customer"}</span>
          </div>
          <h2>Message preview</h2>
          <div className="chat-preview">
            {live?.message ??
              "Your usual matcha, a little better. Enjoy a free oat milk upgrade this weekend at Zingerman's."}
          </div>
          {live ? (
            <div className="campaign-forecast">
              <div>
                <span>Expected uplift</span>
                <b>${live.expectedUplift.toFixed(2)}</b>
              </div>
            </div>
          ) : (
          <>
          <div className="campaign-forecast">
            <div>
              <span>Expected redemption</span>
              <b>14–18%</b>
            </div>
            <div>
              <span>Expected AOV lift</span>
              <b>+$3.80</b>
            </div>
          </div>
          </>
          )}
        </main>
        <aside>
          <Toggle label="Guardrails">
            <div className="guardrail-list">
              <div>
                <span>Frequency cap</span>
                <strong>Max 1 per week</strong>
              </div>
              <div>
                <span>Quiet hours</span>
                <strong>{live ? "9 PM–9 AM" : "8 PM–8 AM"}</strong>
              </div>
              <div>
                <span>Exclude</span>
                <strong>{live ? "Weekly buyers" : "Weekly matcha buyers"}</strong>
              </div>
              <div>
                <span>Opt-in count</span>
                <strong>{live ? live.audienceCount : "212 customers"}</strong>
              </div>
            </div>
          </Toggle>
          {!approved && (
            <>
              <AppButton
                onClick={() =>
                  openPanel({ type: "edit", title: "Edit campaign" })
                }
              >
                Edit campaign
              </AppButton>
              <AppButton primary onClick={approve}>
                Approve & send
              </AppButton>
            </>
          )}
        </aside>
      </div>
      {approved && !live && (
        <section className="campaign-results">
          <h2>Results</h2>
          <div className="result-cards">
            <div>
              <span>Sent</span>
              <strong>{campaign.sent}</strong>
            </div>
            <div>
              <span>Redeemed</span>
              <strong>{campaign.redeemed}</strong>
            </div>
            <div>
              <span>AOV lift</span>
              <strong>+${campaign.aovLift.toFixed(2)}</strong>
            </div>
            <div>
              <span>Unsubscribes</span>
              <strong>2</strong>
            </div>
          </div>
          <div className="holdout-chart">
            <div>
              <span>Targeted</span>
              <i style={{ width: "82%" }} />
              <b>$23.60 AOV</b>
            </div>
            <div>
              <span>Holdout</span>
              <i style={{ width: "68%" }} />
              <b>$19.70 AOV</b>
            </div>
          </div>
        </section>
      )}
      <CommandHint />
    </PageContainer>
  )
}
