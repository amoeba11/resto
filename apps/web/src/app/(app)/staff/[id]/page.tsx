"use client";

import { useParams } from "next/navigation";
import { useResto } from "@/components/resto-provider";
import { StaffPage } from "@/screens/labor";

export default function StaffPageRoute() {
  const s = useResto();
  const { id } = useParams<{ id: string }>();
  return <StaffPage id={id} records={s.timesheets} openPanel={s.setPanel} />;
}
