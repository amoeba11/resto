"use client";

import { useState } from "react";
import { initialApprovals, outlets, shifts as initialShifts, staff, timesheets as initialTimesheets, type ApprovalStatus } from "@resto/shared/fixtures";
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

export function SchedulePage({
  shifts,
  setShifts,
  selectedOutlet,
  approvals,
  updateApproval,
  showToast,
  openPanel,
}: {
  shifts: typeof initialShifts
  setShifts: React.Dispatch<React.SetStateAction<typeof initialShifts>>
  selectedOutlet: string
  approvals: typeof initialApprovals
  updateApproval: (id: string, status: ApprovalStatus) => void
  showToast: (t: string) => void
  openPanel: (p: Panel) => void
}) {
  const days = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]
  const [dragId, setDragId] = useState("")
  const [peek, setPeek] = useState<typeof initialShifts[number] | null>(null)
  const rows = staff.filter(
    (person) => selectedOutlet === "all" || person.outlet === selectedOutlet,
  )
  const draft = approvals.find((a) => a.id === "schedule-draft")
  const roleClass = (role: string) => role.toLowerCase().replace(" ", "-")
  return (
    <PageContainer wide>
      <PageHeader
        icon="▤"
        title="Schedule"
        subtitle="Forecast-led coverage, with every rule and availability in view."
        crumbs={["Labor", "Schedule"]}
      >
        <button onClick={() => showToast("Schedule print view opened")}>
          Print
        </button>
        <button
          onClick={() =>
            openPanel({ type: "edit", title: "Schedule settings" })
          }
        >
          •••
        </button>
      </PageHeader>
      <Properties
        items={[
          ["Week", "Mar 18–24"],
          [
            "Outlet",
            outlets.find((o) => o.id === selectedOutlet)?.name || "All outlets",
          ],
          ["Scheduled", "238 hours"],
          ["Labor cost", "$12,840"],
        ]}
      />
      <AgentCallout
        actions={{
          approve: () =>
            draft
              ? updateApproval(draft.id, "approved")
              : showToast("Schedule already approved"),
          edit: () => openPanel({ type: "edit", title: "Edit schedule draft" }),
          skip: () =>
            draft
              ? updateApproval(draft.id, "skipped")
              : showToast("Schedule draft already resolved"),
        }}
      >
        Drafted next week&apos;s schedule from forecast. Saturday brunch needs
        +2 baristas.
      </AgentCallout>
      <div className="schedule-wrap">
        <div className="schedule-grid schedule-head">
          <span>Staff</span>
          {days.map((day) => (
            <span key={day}>{day}</span>
          ))}
        </div>
        {rows.map((person) => (
          <div className="schedule-grid staff-schedule" key={person.id}>
            <div>
              <strong>{person.name}</strong>
              <small>{person.role}</small>
            </div>
            {days.map((day) => {
              const dayShifts = shifts.filter(
                (shift) => shift.staffId === person.id && shift.day === day,
              )
              return (
                <div
                  className="shift-cell"
                  key={day}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={() => {
                    if (dragId)
                      setShifts((all) =>
                        all.map((shift) =>
                          shift.id === dragId ? { ...shift, day } : shift,
                        ),
                      )
                    setDragId("")
                  }}
                >
                  {dayShifts.map((shift) => (
                    <button
                      draggable
                      onDragStart={() => setDragId(shift.id)}
                      onClick={() => setPeek(shift)}
                      className={`shift ${roleClass(person.role)}`}
                      key={shift.id}
                    >
                      <strong>{shift.start.replace(":00", "")}</strong>
                      <span>{shift.hours}h</span>
                    </button>
                  ))}
                </div>
              )
            })}
          </div>
        ))}
        <div className="schedule-grid coverage-row">
          <div>
            <strong>Coverage</strong>
            <small>Demand / scheduled</small>
          </div>
          {[
            ["92%", false],
            ["104%", false],
            ["98%", false],
            ["108%", false],
            ["96%", false],
            ["128%", true],
            ["112%", true],
          ].map(([value, gap], i) => (
            <button
              className={gap ? "gap" : ""}
              onClick={() =>
                gap
                  ? openPanel({
                      type: "edit",
                      title: `${days[i]} coverage gap`,
                    })
                  : showToast(`${days[i]} coverage is on target`)
              }
              key={days[i]}
            >
              <strong>{value}</strong>
              <span>{gap ? "2 gaps" : "Covered"}</span>
            </button>
          ))}
        </div>
      </div>
      <Toggle label="Labor rules">
        <div className="labor-rules">
          <div>
            <span>Maximum weekly hours</span>
            <strong>40 hours</strong>
          </div>
          <div>
            <span>Break rule</span>
            <strong>30 min after 6 hours</strong>
          </div>
          <div>
            <span>Availability</span>
            <strong>Never schedule outside submitted availability</strong>
          </div>
          <div>
            <span>Minimum rest</span>
            <strong>10 hours between shifts</strong>
          </div>
        </div>
      </Toggle>
      <CommandHint />
      {peek && (
        <div className="panel-backdrop" onMouseDown={() => setPeek(null)}>
          <aside
            className="side-panel"
            onMouseDown={(e) => e.stopPropagation()}
          >
            <header>
              <span>Shift details</span>
              <button onClick={() => setPeek(null)}>×</button>
            </header>
            <div className="panel-body">
              <Tag type tone="purple">
                LABOR
              </Tag>
              <h2>{staff.find((p) => p.id === peek.staffId)?.name}</h2>
              <Properties
                items={[
                  ["Role", staff.find((p) => p.id === peek.staffId)?.role],
                  ["Day", peek.day],
                  ["Time", `${peek.start}–${peek.end}`],
                  ["Break", peek.break],
                  ["Outlet", outlets.find((o) => o.id === peek.outlet)?.name],
                ]}
              />
              <label>
                Notes
                <textarea
                  defaultValue={peek.notes}
                  placeholder="Add shift notes…"
                />
              </label>
            </div>
            <footer>
              <AppButton
                onClick={() => {
                  setShifts((all) => all.filter((s) => s.id !== peek.id))
                  setPeek(null)
                  showToast("Shift removed")
                }}
              >
                Remove
              </AppButton>
              <AppButton
                primary
                onClick={() => {
                  setPeek(null)
                  showToast("Shift updated")
                }}
              >
                Save shift
              </AppButton>
            </footer>
          </aside>
        </div>
      )}
    </PageContainer>
  )
}

export function TimesheetsPage({
  records,
  setRecords,
  selectedOutlet,
  navigate,
  showToast,
  openPanel,
}: {
  records: typeof initialTimesheets
  setRecords: React.Dispatch<React.SetStateAction<typeof initialTimesheets>>
  selectedOutlet: string
  navigate: (r: string) => void
  showToast: (t: string) => void
  openPanel: (p: Panel) => void
}) {
  const [selected, setSelected] = useState<string[]>([])
  const [view, setView] = useState("Table")
  const [search, setSearch] = useState("")
  const visible = records.filter((record) => {
    const person = staff.find((p) => p.id === record.staffId)!
    return (
      (selectedOutlet === "all" || person.outlet === selectedOutlet) &&
      person.name.toLowerCase().includes(search.toLowerCase())
    )
  })
  function approve() {
    setRecords((all) =>
      all.map((record) =>
        selected.includes(record.id)
          ? { ...record, status: "Approved" }
          : record,
      ),
    )
    showToast(
      `${selected.length} timesheet${
        selected.length === 1 ? "" : "s"
      } approved`,
    )
    setSelected([])
  }
  return (
    <PageContainer>
      <PageHeader
        icon="◷"
        title="Timesheets"
        subtitle="Review actual hours, exceptions, and approvals."
        crumbs={["Labor", "Timesheets"]}
      >
        <button
          onClick={() => openPanel({ type: "edit", title: "Timesheet rules" })}
        >
          Rules
        </button>
        <button
          onClick={() =>
            openPanel({ type: "edit", title: "Timesheet options" })
          }
        >
          •••
        </button>
      </PageHeader>
      <Properties
        items={[
          ["Pay period", "Mar 11–17"],
          [
            "Pending",
            <Tag tone="yellow">
              {records.filter((r) => r.status === "Pending").length}
            </Tag>,
          ],
          ["Overtime", "5 hours"],
          ["Late clock-ins", "1"],
        ]}
      />
      <AgentCallout>
        Leo has 4.5 overtime hours, and Maya clocked in 14 minutes late on
        Tuesday. Everything else matches the schedule.
      </AgentCallout>
      <section className="database">
        <DatabaseHeader
          title="Timesheets"
          views={["Table"]}
          active={view}
          setActive={setView}
          openPanel={openPanel}
          search={search}
          setSearch={setSearch}
        />
        {selected.length > 0 && (
          <div className="bulk-bar">
            <span>{selected.length} selected</span>
            <AppButton primary onClick={approve}>
              Approve timesheets
            </AppButton>
            <button onClick={() => setSelected([])}>Clear</button>
          </div>
        )}
        {visible.length === 0 && (
          <EmptyState
            title="No timesheets found"
            detail="There are no staff records for this outlet."
          />
        )}
        <div className="data-table timesheet-table">
          <div className="tr th">
            <span></span>
            <span>Staff</span>
            <span>Role</span>
            <span>Outlet</span>
            <span>Scheduled</span>
            <span>Actual</span>
            <span>Overtime</span>
            <span>Status</span>
          </div>
          {visible.map((record) => {
            const person = staff.find((p) => p.id === record.staffId)!
            return (
              <div
                className={`tr ${
                  record.overtime > 0 || record.late ? "flagged" : ""
                }`}
                key={record.id}
              >
                <input
                  type="checkbox"
                  checked={selected.includes(record.id)}
                  onChange={() =>
                    setSelected(
                      selected.includes(record.id)
                        ? selected.filter((id) => id !== record.id)
                        : [...selected, record.id],
                    )
                  }
                />
                <button onClick={() => navigate(`staff:${person.id}`)}>
                  <strong>{person.name}</strong>
                  {record.late && <small>✦ Late clock-in</small>}
                </button>
                <span>{person.role}</span>
                <span>{outlets.find((o) => o.id === person.outlet)?.name}</span>
                <span>{record.scheduled}h</span>
                <span>{record.actual}h</span>
                {record.overtime > 0 ? (
                  <Tag tone="purple">{record.overtime}h OT</Tag>
                ) : (
                  <span>—</span>
                )}
                <Tag tone={record.status === "Approved" ? "green" : "yellow"}>
                  {record.status}
                </Tag>
              </div>
            )
          })}
        </div>
        <button
          className="new-row"
          onClick={() => openPanel({ type: "new", title: "Manual time entry" })}
        >
          ＋ New
        </button>
      </section>
      <CommandHint />
    </PageContainer>
  )
}

export function StaffPage({
  id,
  records,
  openPanel,
}: {
  id: string
  records: typeof initialTimesheets
  openPanel: (p: Panel) => void
}) {
  const person = staff.find((p) => p.id === id) || staff[0]
  const record = records.find((r) => r.staffId === person.id) || records[0]
  return (
    <PageContainer>
      <PageHeader
        icon="♙"
        title={person.name}
        subtitle={`${person.role} · ${outlets.find((o) => o.id === person.outlet)?.name}.`}
        crumbs={["Labor", "Timesheets", person.name]}
      >
        <button
          onClick={() =>
            openPanel({ type: "edit", title: `Edit ${person.name}` })
          }
        >
          Edit
        </button>
        <button
          onClick={() => openPanel({ type: "edit", title: "Staff options" })}
        >
          •••
        </button>
      </PageHeader>
      <Properties
        items={[
          ["Role", person.role],
          ["Rate", `$${person.rate}/hr`],
          ["Availability", person.availability],
          ["Max hours", person.maxHours],
          [
            "Status",
            <Tag tone={record.status === "Approved" ? "green" : "yellow"}>
              {record.status}
            </Tag>,
          ],
        ]}
      />
      <section className="clock-history">
        <h2>Clock-in history</h2>
        {record.clockIns.map((entry, i) => (
          <div className={entry.includes("late") ? "late" : ""} key={entry}>
            <span>{entry}</span>
            <strong>{i % 2 ? "8h 04m" : "7h 58m"}</strong>
          </div>
        ))}
      </section>
      <AgentCallout>
        {record.overtime > 0
          ? `${person.name} is projected for ${record.overtime} overtime hours this pay period.`
          : `${person.name}'s recorded time matches the published schedule.`}
      </AgentCallout>
      <CommandHint />
    </PageContainer>
  )
}
