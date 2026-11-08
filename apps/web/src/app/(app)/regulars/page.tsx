"use client";

import { useResto } from "@/components/resto-provider";
import { RegularsPage } from "@/screens/customers";

export default function RegularsPageRoute() {
  const s = useResto();
  return <RegularsPage selectedOutlet={s.selectedOutlet} navigate={s.navigate} openPanel={s.setPanel} />;
}
