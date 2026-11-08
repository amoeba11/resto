"use client";

import { useResto } from "@/components/resto-provider";
import { CountPage } from "@/screens/stock";

export default function CountPageRoute() {
  const s = useResto();
  return <CountPage inventory={s.inventory} setInventory={s.setInventory} setOrders={s.setOrders} setLineItems={s.setLineItems} addWaste={s.addWaste} showToast={s.showToast} openPanel={s.setPanel} selectedOutlet={s.selectedOutlet} />;
}
