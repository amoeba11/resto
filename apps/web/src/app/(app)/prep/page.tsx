"use client";

import { useResto } from "@/components/resto-provider";
import { PrepPage } from "@/screens/planning";

export default function PrepPageRoute() {
  const s = useResto();
  return <PrepPage selectedOutlet={s.selectedOutlet} showToast={s.showToast} openPanel={s.setPanel} />;
}
