"use client";

import { useParams } from "next/navigation";
import { useResto } from "@/components/resto-provider";
import { CustomerPage } from "@/screens/customers";

export default function CustomerPageRoute() {
  const s = useResto();
  const { id } = useParams<{ id: string }>();
  return <CustomerPage id={id} showToast={s.showToast} openPanel={s.setPanel} />;
}
