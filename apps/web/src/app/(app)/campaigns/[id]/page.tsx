"use client";

import { useParams } from "next/navigation";
import { useResto } from "@/components/resto-provider";
import { useCampaigns } from "@/lib/api";
import { CampaignPage } from "@/screens/customers";

export default function CampaignPageRoute() {
  const s = useResto();
  const { id } = useParams<{ id: string }>();
  const campaigns = useCampaigns();
  const row = campaigns.data?.find((item) => item.id === id);
  return (
    <CampaignPage
      id={id}
      records={s.campaigns}
      setRecords={s.setCampaigns}
      approvals={s.approvals}
      updateApproval={s.updateApproval}
      showToast={s.showToast}
      openPanel={s.setPanel}
      live={
        row
          ? {
              name: row.name,
              audience: row.audience,
              audienceCount: row.audienceCount,
              channel: row.channel,
              offer: row.offer,
              message: row.message,
              reasoning: row.reasoning,
              status: row.status,
              expectedUplift: row.expectedUplift,
            }
          : undefined
      }
      missing={campaigns.isFetched && !row}
    />
  );
}
