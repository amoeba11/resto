"use client";

import { items as fixtureItems } from "@resto/shared/fixtures";
import { useResto } from "@/components/resto-provider";
import { useInventory, type LiveInventoryItem } from "@/lib/api";
import { InventoryPage } from "@/screens/stock";

const mapItem = (row: LiveInventoryItem): (typeof fixtureItems)[number] & {
  variance: number | null
  backupSupplier: string | null
} => ({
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
  supplierId: row.supplierId ?? "",
  history: row.history.length ? row.history : [row.onHand],
  variance: row.variance,
  backupSupplier: row.backupSupplier,
});

export default function InventoryPageRoute() {
  const s = useResto();
  const inventory = useInventory();
  const rows = (inventory.data ?? []).map(mapItem);
  return (
    <InventoryPage
      inventory={inventory.data ? rows : []}
      selectedOutlet={s.selectedOutlet}
      navigate={s.navigate}
      openPanel={s.setPanel}
    />
  );
}
