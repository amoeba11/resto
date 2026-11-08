"use client";

import { useResto } from "@/components/resto-provider";
import { OrdersPage } from "@/screens/purchasing";

export default function OrdersPageRoute() {
  const s = useResto();
  return <OrdersPage orders={s.orders} setOrders={s.setOrders} selectedOutlet={s.selectedOutlet} navigate={s.navigate} openPanel={s.setPanel} />;
}
