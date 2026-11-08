"use client";

import { useParams } from "next/navigation";
import { useResto } from "@/components/resto-provider";
import { DishPage } from "@/screens/planning";

export default function DishPageRoute() {
  const s = useResto();
  const { id } = useParams<{ id: string }>();
  return <DishPage id={id} showToast={s.showToast} openPanel={s.setPanel} />;
}
