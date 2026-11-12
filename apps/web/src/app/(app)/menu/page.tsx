"use client";

import { useResto } from "@/components/resto-provider";
import { MenuPage } from "@/screens/planning";
import { useMenu } from "@/lib/api";

export default function MenuPageRoute() {
  const s = useResto();
  const menu = useMenu(s.selectedOutlet);
  return (
    <MenuPage
      navigate={s.navigate}
      openPanel={s.setPanel}
      selectedOutlet={s.selectedOutlet}
      board={menu.data}
    />
  );
}
