"use client";

import { useState } from "react";
import { agents as initialAgents, integrations as initialIntegrations, outlets } from "@resto/shared/fixtures";
import { PageHeader } from "@/components/page-header";
import { type Panel } from "@/lib/navigation";
import { AppButton } from "@resto/ui/components/app-button";
import { PageContainer, CommandHint } from "@resto/ui/components/page-container";
import { Properties } from "@resto/ui/components/properties";
import { Tag } from "@resto/ui/components/tag";
import { GmailIntegration, SheetsIntegration } from "@/screens/live/integrations";

export function AgentsPage({
  records,
  setRecords,
  navigate,
  openPanel,
}: {
  records: typeof initialAgents
  setRecords: React.Dispatch<React.SetStateAction<typeof initialAgents>>
  navigate: (r: string) => void
  openPanel: (p: Panel) => void
}) {
  return (
    <PageContainer>
      <PageHeader
        icon="✦"
        title="Agents"
        subtitle="Set the limits. Resto handles the work inside them."
        crumbs={["Agents"]}
      >
        <button
          onClick={() =>
            openPanel({ type: "edit", title: "Agent activity export" })
          }
        >
          Export activity
        </button>
        <button
          onClick={() => openPanel({ type: "edit", title: "Agent options" })}
        >
          •••
        </button>
      </PageHeader>
      <div className="agent-grid">
        {records.map((agent) => (
          <article key={agent.id}>
            <header>
              <span>✦</span>
              <label className="switch">
                <input
                  type="checkbox"
                  checked={agent.enabled}
                  onChange={() =>
                    setRecords((all) =>
                      all.map((item) =>
                        item.id === agent.id
                          ? {
                              ...item,
                              enabled: !item.enabled,
                              status: item.enabled ? "Paused" : "Working",
                            }
                          : item,
                      ),
                    )
                  }
                />
              </label>
            </header>
            <h2>{agent.name}</h2>
            <p>{agent.description}</p>
            <div>
              <span>Status</span>
              <Tag tone={agent.enabled ? "green" : "grey"}>{agent.status}</Tag>
            </div>
            <div>
              <span>Actions this week</span>
              <strong>{agent.actions}</strong>
            </div>
            <AppButton onClick={() => navigate(`agent:${agent.id}`)}>
              Settings & activity
            </AppButton>
          </article>
        ))}
      </div>
      <CommandHint />
    </PageContainer>
  )
}

export function AgentSettingsPage({
  id,
  records,
  setRecords: _setRecords,
  showToast,
  openPanel,
}: {
  id: string
  records: typeof initialAgents
  setRecords: React.Dispatch<React.SetStateAction<typeof initialAgents>>
  showToast: (t: string) => void
  openPanel: (p: Panel) => void
}) {
  const agent = records.find((item) => item.id === id) || records[0]
  return (
    <PageContainer>
      <PageHeader
        icon="✦"
        title={`${agent.name} agent`}
        subtitle={agent.description}
        crumbs={["Agents", agent.name]}
      >
        <button
          onClick={() =>
            openPanel({ type: "edit", title: `${agent.name} options` })
          }
        >
          •••
        </button>
      </PageHeader>
      <Properties
        items={[
          [
            "Status",
            <Tag tone={agent.enabled ? "green" : "grey"}>{agent.status}</Tag>,
          ],
          ["Actions this week", agent.actions],
          ["Last action", "12 minutes ago"],
        ]}
      />
      <section className="agent-settings">
        <h2>Guardrails</h2>
        <label>
          <span>Auto-approve limit</span>
          <input defaultValue={agent.limit} />
        </label>
        <label>
          <span>Approved suppliers</span>
          <input
            defaultValue={agent.suppliers.join(", ") || "Not applicable"}
          />
        </label>
        <label>
          <span>Outlets covered</span>
          <input defaultValue={agent.outlets.join(", ")} />
        </label>
        <label>
          <span>Message frequency cap</span>
          <select defaultValue="1 per week">
            <option>1 per week</option>
            <option>2 per week</option>
            <option>Never auto-send</option>
          </select>
        </label>
        <div className="agent-save">
          <AppButton
            primary
            onClick={() => showToast(`${agent.name} settings saved`)}
          >
            Save settings
          </AppButton>
        </div>
      </section>
      <section className="database activity-log">
        <div className="database-title">
          <span>▦</span>
          <h2>Activity log</h2>
        </div>
        {[
          ["Today · 9:42 AM", "Confirmed Baker & Co. delivery", "Completed"],
          ["Today · 8:18 AM", "Updated Roadhouse forecast", "Completed"],
          [
            "Yesterday · 4:36 PM",
            "Asked for approval: supplier price change",
            "Needs review",
          ],
          ["Yesterday · 2:10 PM", "Checked guardrails before action", "Logged"],
        ].map((row) => (
          <button
            onClick={() => openPanel({ type: "edit", title: row[1] })}
            key={row[1]}
          >
            <span>{row[0]}</span>
            <strong>{row[1]}</strong>
            <Tag tone={row[2] === "Needs review" ? "orange" : "green"}>
              {row[2]}
            </Tag>
          </button>
        ))}
      </section>
      <CommandHint />
    </PageContainer>
  )
}

export function IntegrationsPage({
  records,
  setRecords,
  showToast,
  openPanel,
}: {
  records: typeof initialIntegrations
  setRecords: React.Dispatch<React.SetStateAction<typeof initialIntegrations>>
  showToast: (t: string) => void
  openPanel: (p: Panel) => void
}) {
  const [connecting, setConnecting] =
    useState<typeof initialIntegrations[number] | null>(null)
  return (
    <PageContainer>
      <PageHeader
        icon="⌘"
        title="Integrations"
        subtitle="Connect the systems Zingerman's already uses."
        crumbs={["Integrations"]}
      >
        <button
          onClick={() => openPanel({ type: "edit", title: "Integration logs" })}
        >
          View logs
        </button>
        <button
          onClick={() =>
            openPanel({ type: "edit", title: "Integration options" })
          }
        >
          •••
        </button>
      </PageHeader>
      <div className="integration-grid">
        {records.map((integration) => integration.id === "gmail" ? (
          <GmailIntegration key={integration.id} />
        ) : integration.id === "sheets" ? (
          <SheetsIntegration key={integration.id} />
        ) : (
          <article key={integration.id}>
            <div className="integration-logo">
              {integration.name.slice(0, 2).toUpperCase()}
            </div>
            <div>
              <h2>{integration.name}</h2>
              <p>{integration.category}</p>
            </div>
            {integration.connected ? (
              <button
                className="connected"
                onClick={() =>
                  openPanel({
                    type: "edit",
                    title: `${integration.name} settings`,
                  })
                }
              >
                <i />
                Connected
              </button>
            ) : (
              <AppButton onClick={() => setConnecting(integration)}>
                Connect
              </AppButton>
            )}
          </article>
        ))}
      </div>
      {connecting && (
        <div className="modal-backdrop" onMouseDown={() => setConnecting(null)}>
          <div
            className="connect-modal"
            onMouseDown={(e) => e.stopPropagation()}
          >
            <div className="integration-logo">
              {connecting.name.slice(0, 2).toUpperCase()}
            </div>
            <h2>Connect {connecting.name}</h2>
            <p>
              Resto will securely read the data needed for{" "}
              {connecting.category.toLowerCase()} workflows. You can disconnect
              at any time.
            </p>
            <label>
              Account email
              <input defaultValue="ops@example.com" />
            </label>
            <div>
              <AppButton onClick={() => setConnecting(null)}>Cancel</AppButton>
              <AppButton
                primary
                onClick={() => {
                  setRecords((all) =>
                    all.map((item) =>
                      item.id === connecting.id
                        ? { ...item, connected: true }
                        : item,
                    ),
                  )
                  showToast(`${connecting.name} connected`)
                  setConnecting(null)
                }}
              >
                Connect
              </AppButton>
            </div>
          </div>
        </div>
      )}
      <CommandHint />
    </PageContainer>
  )
}

export function SettingsPage({
  showToast,
  openPanel,
}: {
  showToast: (t: string) => void
  openPanel: (p: Panel) => void
}) {
  const [tab, setTab] = useState("Outlets")
  const tabs = ["Outlets", "Team & roles", "Notifications", "Billing"]
  return (
    <PageContainer>
      <PageHeader
        icon="⚙"
        title="Settings"
        subtitle="Workspace details, access, and preferences."
        crumbs={["Settings"]}
      >
        <button
          onClick={() =>
            openPanel({ type: "edit", title: "Workspace options" })
          }
        >
          •••
        </button>
      </PageHeader>
      <div className="settings-tabs">
        {tabs.map((item) => (
          <button
            className={tab === item ? "active" : ""}
            onClick={() => setTab(item)}
            key={item}
          >
            {item}
          </button>
        ))}
      </div>
      {tab === "Outlets" && (
        <section className="settings-section">
          <div className="section-heading">
            <div>
              <h2>Outlets</h2>
              <p>Two Zingerman's restaurants share this workspace.</p>
            </div>
            <AppButton
              onClick={() => openPanel({ type: "new", title: "New outlet" })}
            >
              Add outlet
            </AppButton>
          </div>
          {outlets.slice(1).map((outlet, i) => (
            <button
              onClick={() => openPanel({ type: "edit", title: outlet.name })}
              key={outlet.id}
            >
              <span>
                <strong>{outlet.name}</strong>
                <small>
                  {
                    ["422 Detroit St", "2501 Jackson Rd"][i]
                  }
                </small>
              </span>
              <Tag tone="green">Active</Tag>
              <b>›</b>
            </button>
          ))}
        </section>
      )}
      {tab === "Team & roles" && (
        <section className="settings-section">
          <div className="section-heading">
            <div>
              <h2>Permissions by role</h2>
              <p>Control what each role can view and approve.</p>
            </div>
            <AppButton
              onClick={() =>
                openPanel({ type: "new", title: "Invite team member" })
              }
            >
              Invite
            </AppButton>
          </div>
          <div className="permission-table">
            <div className="tr th">
              <span>Permission</span>
              <span>Owner</span>
              <span>Outlet manager</span>
              <span>Staff</span>
            </div>
            {[
              ["Approve orders", true, true, false],
              ["View P&L", true, false, false],
              ["Publish schedules", true, true, false],
              ["Run campaigns", true, false, false],
              ["Count stock", true, true, true],
            ].map((row) => (
              <div className="tr" key={String(row[0])}>
                <strong>{row[0]}</strong>
                {row.slice(1).map((value, i) => (
                  <input
                    aria-label={`${row[0]} permission ${i}`}
                    type="checkbox"
                    defaultChecked={Boolean(value)}
                    key={i}
                  />
                ))}
              </div>
            ))}
          </div>
        </section>
      )}
      {tab === "Notifications" && (
        <section className="settings-section">
          <div className="section-heading">
            <div>
              <h2>Notifications</h2>
              <p>Choose which exceptions need your attention.</p>
            </div>
          </div>
          {[
            "Approval requests",
            "Late deliveries",
            "Waste alerts",
            "Labor gaps",
            "Invoice mismatches",
          ].map((item) => (
            <label className="notification-setting" key={item}>
              <span>
                <strong>{item}</strong>
                <small>Push notification and email</small>
              </span>
              <input type="checkbox" defaultChecked />
            </label>
          ))}
          <AppButton
            primary
            onClick={() => showToast("Notification settings saved")}
          >
            Save preferences
          </AppButton>
        </section>
      )}
      {tab === "Billing" && (
        <section className="settings-section billing">
          <Tag type tone="grey">
            RESTO PRO
          </Tag>
          <h2>$399 per month</h2>
          <p>Two outlets · All four agents · Unlimited team members</p>
          <Properties
            items={[
              ["Next invoice", "April 1"],
              ["Payment method", "Visa ···· 1842"],
              ["Billing email", "finance@example.com"],
            ]}
          />
          <AppButton
            onClick={() =>
              openPanel({ type: "edit", title: "Update billing method" })
            }
          >
            Update payment method
          </AppButton>
        </section>
      )}
      <CommandHint />
    </PageContainer>
  )
}
