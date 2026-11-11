"use client";

import { campaigns as fixtureCampaigns } from "@resto/shared/fixtures";
import { useResto } from "@/components/resto-provider";
import { useCampaigns, useRunPromotions, useSendCampaign, type LiveCampaign } from "@/lib/api";
import { CampaignsPage } from "@/screens/customers";

const label = (status: string) => {
  if (status === "pending_approval" || status === "drafted") return "Drafted";
  if (status === "sent") return "Sent";
  if (status === "skipped") return "Completed";
  return status;
};

const mapCampaign = (row: LiveCampaign): (typeof fixtureCampaigns)[number] => ({
  id: row.id,
  name: row.name,
  audience: row.audienceCount,
  channel: row.channel,
  sendTime: "After approval",
  frequencyCap: "Max 1 per week",
  outlet: row.outletId ?? "all",
  status: label(row.status) as (typeof fixtureCampaigns)[number]["status"],
  expectedValue: row.expectedUplift,
  sent: row.status === "sent" ? row.audienceCount : 0,
  redeemed: 0,
  aovLift: row.expectedUplift,
});

export default function CampaignsPageRoute() {
  const s = useResto();
  const campaigns = useCampaigns();
  const run = useRunPromotions();
  const send = useSendCampaign();
  const records = (campaigns.data ?? []).map(mapCampaign);
  return (
    <CampaignsPage
      records={campaigns.data ? records : s.campaigns}
      navigate={(route) => {
        if (route.startsWith("campaign:")) {
          const id = route.slice("campaign:".length);
          const row = campaigns.data?.find((item) => item.id === id);
          if (row?.status === "approved") {
            void send.mutate(id, {
              onSuccess: (result) => s.showToast(`Sent ${result.sent}, held back ${result.blocked}`),
              onError: (error) => s.showToast(error.message),
            });
            return;
          }
          s.showToast(row ? `${row.name} is ${row.status}. Approve it first.` : "Open Approvals to send this.");
          return;
        }
        s.navigate(route);
      }}
      openPanel={s.setPanel}
      selectedOutlet={s.selectedOutlet}
      running={run.isPending}
      onRun={() =>
        void run.mutate(undefined, {
          onSuccess: (result) =>
            s.showToast(
              result.drafted
                ? `Drafted ${result.drafted} campaign${result.drafted === 1 ? "" : "s"} · waiting for approval`
                : "No new campaigns. Run Insights first, or everything is already drafted.",
            ),
          onError: (error) => s.showToast(error.message),
        })
      }
    />
  );
}
