"use client";

import { useResto } from "@/components/resto-provider";
import { WhatIfPage } from "@/screens/planning";
import { useBaseline } from "@/lib/api";

export default function WhatIfPageRoute() {
  const s = useResto();
  const baseline = useBaseline(s.selectedOutlet);
  return (
    <WhatIfPage
      scenarios={s.scenarios}
      setScenarios={s.setScenarios}
      showToast={s.showToast}
      openPanel={s.setPanel}
      selectedOutlet={s.selectedOutlet}
      baseline={baseline.data}
      baselineLoading={baseline.isPending}
      baselineError={baseline.error instanceof Error ? baseline.error.message : null}
    />
  );
}
