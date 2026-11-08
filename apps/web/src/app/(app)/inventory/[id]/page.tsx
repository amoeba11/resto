"use client";

import { useParams } from "next/navigation";
import { useResto } from "@/components/resto-provider";
import { ItemPage } from "@/screens/stock";

export default function ItemPageRoute() {
  const s = useResto();
  const { id } = useParams<{ id: string }>();
  return <ItemPage id={id} inventory={s.inventory} navigate={s.navigate} openPanel={s.setPanel} />;
}
