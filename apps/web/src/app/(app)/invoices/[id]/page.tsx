"use client";

import { useParams } from "next/navigation";
import { LiveInvoicePage } from "@/screens/live/finance";

export default function InvoicePageRoute() {
  const { id } = useParams<{ id: string }>();
  return <LiveInvoicePage id={id} />;
}
