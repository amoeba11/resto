"use client";

import { useResto } from "@/components/resto-provider";
import { MenuPage } from "@/screens/planning";

export default function MenuPageRoute() {
  const s = useResto();
  return <MenuPage navigate={s.navigate} openPanel={s.setPanel} selectedOutlet={s.selectedOutlet} />;
}
