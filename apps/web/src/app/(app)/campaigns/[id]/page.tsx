"use client";

import { useParams } from "next/navigation";
import { useResto } from "@/components/resto-provider";
import { CampaignPage } from "@/screens/customers";

export default function CampaignPageRoute() {
  const s = useResto();
  const { id } = useParams<{ id: string }>();
  return <CampaignPage id={id} records={s.campaigns} setRecords={s.setCampaigns} approvals={s.approvals} updateApproval={s.updateApproval} showToast={s.showToast} openPanel={s.setPanel} />;
}
