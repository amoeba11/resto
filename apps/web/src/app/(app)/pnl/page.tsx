"use client";

import { useResto } from "@/components/resto-provider";
import { PnlPage } from "@/screens/finance";

export default function PnlPageRoute() {
  const s = useResto();
  return <PnlPage selectedOutlet={s.selectedOutlet} openPanel={s.setPanel} foodCost={s.pnlFoodCost} />;
}
