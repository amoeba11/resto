"use client";

import { useResto } from "@/components/resto-provider";
import { WhatIfPage } from "@/screens/planning";
import { usePnl } from "@/lib/api";

export default function WhatIfPageRoute() {
  const s = useResto();
  const pnl = usePnl(s.selectedOutlet);
  return (
    <WhatIfPage
      scenarios={s.scenarios}
      setScenarios={s.setScenarios}
      showToast={s.showToast}
      openPanel={s.setPanel}
      selectedOutlet={s.selectedOutlet}
      baseline={
        pnl.data
          ? { covers: pnl.data.covers, weeklySpend: pnl.data.cogs, foodCostPct: pnl.data.foodCostPct }
          : undefined
      }
    />
  );
}
