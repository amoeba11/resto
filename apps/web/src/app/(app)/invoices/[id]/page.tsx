"use client";

import { useParams } from "next/navigation";
import { useResto } from "@/components/resto-provider";
import { InvoicePage } from "@/screens/finance";

export default function InvoicePageRoute() {
  const s = useResto();
  const { id } = useParams<{ id: string }>();
  return <InvoicePage id={id} records={s.invoiceRecords} setRecords={s.setInvoiceRecords} showToast={s.showToast} openPanel={s.setPanel} />;
}
