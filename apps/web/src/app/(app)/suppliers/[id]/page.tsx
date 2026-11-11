"use client";

import { useParams } from "next/navigation";
import { useResto } from "@/components/resto-provider";
import { useSupplier } from "@/lib/api";
import { SupplierPage } from "@/screens/purchasing";

export default function SupplierPageRoute() {
  const s = useResto();
  const { id } = useParams<{ id: string }>();
  const supplier = useSupplier(id);
  return (
    <SupplierPage
      id={id}
      navigate={s.navigate}
      openPanel={s.setPanel}
      showToast={s.showToast}
      orders={s.orders}
      profile={supplier.data}
    />
  );
}
