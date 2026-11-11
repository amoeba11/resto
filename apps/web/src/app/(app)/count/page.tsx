"use client";

import { useEffect, useState } from "react";
import { items as fixtureItems } from "@resto/shared/fixtures";
import { useResto } from "@/components/resto-provider";
import { useAddToOrder, useInventory, useLogWaste, useSaveCounts, type LiveInventoryItem } from "@/lib/api";
import { CountPage } from "@/screens/stock";

const mapItem = (row: LiveInventoryItem): (typeof fixtureItems)[number] => ({
  id: row.id,
  name: row.name,
  category: row.category,
  outlet: row.outletId,
  count: row.onHand,
  unit: row.unit,
  par: row.par,
  status: row.onHand < row.par ? "Low" : row.onHand > row.par * 1.15 ? "Over" : "OK",
  unitCost: row.unitCost,
  lastCounted: row.lastCountedAt ? row.lastCountedAt.slice(0, 10) : "Not counted",
  supplierId: "",
  history: row.history.length ? row.history : [row.onHand],
});

export default function CountPageRoute() {
  const s = useResto();
  const inventory = useInventory();
  const save = useSaveCounts();
  const order = useAddToOrder();
  const waste = useLogWaste();
  const [rows, setRows] = useState<(typeof fixtureItems)>([]);
  useEffect(() => {
    if (inventory.data) setRows(inventory.data.map(mapItem));
  }, [inventory.data]);
  const outlet = s.selectedOutlet === "all" ? "deli" : s.selectedOutlet;
  return (
    <CountPage
      inventory={rows}
      setInventory={setRows}
      setOrders={s.setOrders}
      setLineItems={s.setLineItems}
      addWaste={s.addWaste}
      showToast={s.showToast}
      openPanel={s.setPanel}
      selectedOutlet={s.selectedOutlet}
      onSaveCount={(lines) => save.mutateAsync({ outletId: outlet, counts: lines }).then(() => undefined)}
      onOrderLow={(lines) => order.mutateAsync({ outletId: outlet, lines }).then(() => undefined)}
      onSaveWaste={(entry) => waste.mutateAsync({ outletId: outlet, ...entry }).then(() => undefined)}
    />
  );
}
