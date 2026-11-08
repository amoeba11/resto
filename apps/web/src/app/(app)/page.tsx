"use client";

import { useResto } from "@/components/resto-provider";
import { Home } from "@/screens/today";

export default function HomePageRoute() {
  const s = useResto();
  return <Home approvals={s.pending} role={s.currentRole} updateApproval={s.updateApproval} openRecord={s.openRecord} navigate={s.navigate} openPanel={s.setPanel} foodCost={s.pnlFoodCost} selectedOutlet={s.selectedOutlet} />;
}
