"use client";

import { useResto } from "@/components/resto-provider";
import { WhatIfPage } from "@/screens/planning";

export default function WhatIfPageRoute() {
  const s = useResto();
  return <WhatIfPage scenarios={s.scenarios} setScenarios={s.setScenarios} showToast={s.showToast} openPanel={s.setPanel} selectedOutlet={s.selectedOutlet} />;
}
