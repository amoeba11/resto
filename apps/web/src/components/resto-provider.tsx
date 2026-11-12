"use client";

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import {
  initialApprovals,
  initialOrders,
  agents as initialAgents,
  campaigns as initialCampaigns,
  integrations as initialIntegrations,
  invoices,
  items as initialItems,
  orderLineItems,
  roles,
  shifts as initialShifts,
  timesheets as initialTimesheets,
  wasteLogs as initialWasteLogs,
  type ApprovalStatus,
  type OrderStatus,
} from "@resto/shared/fixtures";
import { useQueryClient } from "@tanstack/react-query";
import { setApiMember } from "@/lib/api";
import { pathToRoute, routeToPath, type Panel } from "@/lib/navigation";

type Scenario = {
  id: string;
  name: string;
  foodCost: number;
  spend: number;
  saved: string;
  covers?: number;
  supplierChange?: number;
  menuChange?: number;
};
type Toast = { text: string; undo?: () => void } | null;

/**
 * Session state for the clickable prototype. Everything here is in-memory fixture data
 * from the Figma Make export; pages swap to API data one at a time as the backend lands.
 */
function useRestoState() {
  const router = useRouter();
  const pathname = usePathname();
  const route = pathToRoute(pathname);

  const [selectedOutlet, setSelectedOutlet] = useState("all");
  const [role, setRole] = useState("daniel");
  const [approvals, setApprovals] = useState(initialApprovals);
  const [orders, setOrders] = useState(initialOrders);
  const [lineItems, setLineItems] = useState(orderLineItems);
  const [inventory, setInventory] = useState(initialItems);
  const [wasteLogs, setWasteLogs] = useState(initialWasteLogs);
  const [scenarios, setScenarios] = useState<Scenario[]>([]);
  const [shifts, setShifts] = useState(initialShifts);
  const [timesheets, setTimesheets] = useState(initialTimesheets);
  const [invoiceRecords, setInvoiceRecords] = useState(invoices);
  const [pnlFoodCost, setPnlFoodCost] = useState(29.4);
  const [campaigns, setCampaigns] = useState(initialCampaigns);
  const [agentRecords, setAgentRecords] = useState(initialAgents);
  const [integrationRecords, setIntegrationRecords] = useState(initialIntegrations);
  const [toast, setToast] = useState<Toast>(null);
  const [panel, setPanel] = useState<Panel>(null);
  const [palette, setPalette] = useState(false);
  const [askOpen, setAskOpen] = useState(false);

  const navigate = useCallback((next: string) => router.push(routeToPath(next)), [router]);

  // The role switcher decides who the API acts as; refetch everything when it changes.
  const queryClient = useQueryClient();
  setApiMember(role);
  useEffect(() => {
    setApiMember(role);
    void queryClient.invalidateQueries();
  }, [role, queryClient]);

  useEffect(() => {
    const handler = (event: Event) => navigate((event as CustomEvent<string>).detail);
    window.addEventListener("nav", handler);
    return () => window.removeEventListener("nav", handler);
  }, [navigate]);

  const currentRole = roles.find((item) => item.id === role)!;
  const pending = approvals.filter(
    (item) =>
      item.status === "pending" &&
      (selectedOutlet === "all" || item.outlet === selectedOutlet || item.outlet === "all"),
  );

  function showToast(text: string, undo?: () => void) {
    setToast({ text, undo });
    window.setTimeout(() => setToast(null), undo ? 8000 : 4200);
  }

  function updateApproval(id: string, status: ApprovalStatus) {
    const old = approvals.find((item) => item.id === id)!;
    const oldOrder = orders.find((item) => item.id === old.relatedId);
    setApprovals((items) => items.map((item) => (item.id === id ? { ...item, status } : item)));
    if (status === "approved" && old.relatedId.includes("mar"))
      setOrders((items) =>
        items.map((item) =>
          item.id === old.relatedId ? { ...item, status: "Sent" as OrderStatus } : item,
        ),
      );
    showToast(`${status === "approved" ? "Approved" : "Skipped"} · ${old.sentMessage}`, () => {
      setApprovals((items) =>
        items.map((item) => (item.id === id ? { ...item, status: old.status } : item)),
      );
      if (oldOrder)
        setOrders((items) => items.map((item) => (item.id === oldOrder.id ? oldOrder : item)));
    });
  }

  function openRecord(approval: (typeof approvals)[number]) {
    if (approval.type === "ORDERING") navigate(`order:${approval.relatedId}`);
    else if (approval.type === "LABOR") navigate("schedule");
    else if (approval.type === "FINANCE") navigate(`invoice:${approval.relatedId}`);
    else if (approval.type === "CAMPAIGN") navigate(`campaign:${approval.relatedId}`);
    else setPanel({ type: "edit", title: approval.title, body: approval.reason });
  }

  return {
    route,
    navigate,
    selectedOutlet,
    setSelectedOutlet,
    role,
    setRole,
    currentRole,
    approvals,
    setApprovals,
    pending,
    updateApproval,
    openRecord,
    orders,
    setOrders,
    lineItems,
    setLineItems,
    inventory,
    setInventory,
    wasteLogs,
    addWaste: (entry: (typeof initialWasteLogs)[number]) => setWasteLogs((logs) => [entry, ...logs]),
    scenarios,
    setScenarios,
    shifts,
    setShifts,
    timesheets,
    setTimesheets,
    invoiceRecords,
    setInvoiceRecords,
    pnlFoodCost,
    setPnlFoodCost,
    campaigns,
    setCampaigns,
    agentRecords,
    setAgentRecords,
    integrationRecords,
    setIntegrationRecords,
    toast,
    setToast,
    showToast,
    panel,
    setPanel,
    palette,
    setPalette,
    askOpen,
    setAskOpen,
  };
}

export type RestoState = ReturnType<typeof useRestoState>;

const RestoContext = createContext<RestoState | null>(null);

export function RestoProvider({ children }: { children: ReactNode }) {
  const state = useRestoState();
  return <RestoContext.Provider value={state}>{children}</RestoContext.Provider>;
}

export function useResto() {
  const state = useContext(RestoContext);
  if (!state) throw new Error("useResto must be used inside <RestoProvider>");
  return state;
}
