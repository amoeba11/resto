"use client";

import { useResto } from "@/components/resto-provider";
import { PnlPage } from "@/screens/finance";
import { usePnl } from "@/lib/api";

export default function PnlPageRoute() {
  const s = useResto();
  const pnl = usePnl(s.selectedOutlet);
  return (
    <PnlPage
      selectedOutlet={s.selectedOutlet}
      openPanel={s.setPanel}
      foodCost={pnl.data?.foodCostPct ?? s.pnlFoodCost}
      statement={pnl.data}
    />
  );
}
