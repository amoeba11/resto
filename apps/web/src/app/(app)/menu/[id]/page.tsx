"use client";

import { useParams } from "next/navigation";
import { useResto } from "@/components/resto-provider";
import { DishPage } from "@/screens/planning";
import { useMenuDish, useAskMenuPrice } from "@/lib/api";

export default function DishPageRoute() {
  const s = useResto();
  const { id } = useParams<{ id: string }>();
  const dish = useMenuDish(id);
  const ask = useAskMenuPrice(id);
  return (
    <DishPage
      id={id}
      showToast={s.showToast}
      openPanel={s.setPanel}
      live={dish.data}
      onAsk={() =>
        ask.mutate(undefined, {
          onSuccess: (result) => s.showToast(result.title),
          onError: (error) => s.showToast(error instanceof Error ? error.message : "Could not ask for the price change"),
        })
      }
    />
  );
}
