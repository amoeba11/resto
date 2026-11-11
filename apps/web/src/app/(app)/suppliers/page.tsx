"use client";

import { useResto } from "@/components/resto-provider";
import { useSuppliers } from "@/lib/api";
import { SuppliersPage } from "@/screens/purchasing";

export default function SuppliersPageRoute() {
  const s = useResto();
  const suppliers = useSuppliers();
  return (
    <SuppliersPage
      selectedOutlet={s.selectedOutlet}
      navigate={s.navigate}
      openPanel={s.setPanel}
      directory={suppliers.data}
    />
  );
}
