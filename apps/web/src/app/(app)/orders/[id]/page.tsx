"use client";

import { useParams } from "next/navigation";
import { useResto } from "@/components/resto-provider";
import { OrderPage } from "@/screens/purchasing";

export default function OrderPageRoute() {
  const s = useResto();
  const { id } = useParams<{ id: string }>();
  return <OrderPage id={id} orders={s.orders} setOrders={s.setOrders} lineItems={s.lineItems} setLineItems={s.setLineItems} navigate={s.navigate} showToast={s.showToast} openPanel={s.setPanel} invoiceRecords={s.invoiceRecords} setInvoiceRecords={s.setInvoiceRecords} foodCost={s.pnlFoodCost} setFoodCost={s.setPnlFoodCost} />;
}
