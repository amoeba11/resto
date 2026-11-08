"use client";

import { useResto } from "@/components/resto-provider";
import { InvoicesPage } from "@/screens/finance";

export default function InvoicesPageRoute() {
  const s = useResto();
  return <InvoicesPage records={s.invoiceRecords} selectedOutlet={s.selectedOutlet} navigate={s.navigate} openPanel={s.setPanel} />;
}
