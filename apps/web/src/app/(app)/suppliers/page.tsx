"use client";

import { useResto } from "@/components/resto-provider";
import { SuppliersPage } from "@/screens/purchasing";

export default function SuppliersPageRoute() {
  const s = useResto();
  return <SuppliersPage selectedOutlet={s.selectedOutlet} navigate={s.navigate} openPanel={s.setPanel} />;
}
