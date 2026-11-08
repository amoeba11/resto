"use client";

import { useResto } from "@/components/resto-provider";
import { InventoryPage } from "@/screens/stock";

export default function InventoryPageRoute() {
  const s = useResto();
  return <InventoryPage inventory={s.inventory} selectedOutlet={s.selectedOutlet} navigate={s.navigate} openPanel={s.setPanel} />;
}
