"use client";

import { customers as fixtureCustomers } from "@resto/shared/fixtures";
import { useResto } from "@/components/resto-provider";
import { useCustomers, type LiveCustomer } from "@/lib/api";
import { RegularsPage } from "@/screens/customers";

const mapCustomer = (row: LiveCustomer): (typeof fixtureCustomers)[number] => {
  const opted = row.channels.find((channel) => channel.optedIn);
  return {
    id: row.id,
    name: row.name,
    favorites: [row.segment.replace(" regulars", "")],
    segment: [row.segment],
    visits: row.visitsPerWeek,
    lastOrder: row.lastVisit ?? "—",
    averageSpend: row.averageSpend,
    channel: opted?.channel ?? row.channels[0]?.channel ?? "whatsapp",
    optedIn: Boolean(opted),
    outlet: row.outletId ?? "all",
    lifetimeSpend: row.lifetimeSpend,
    joined: "Seeded from sales",
  };
};

export default function RegularsPageRoute() {
  const s = useResto();
  const customers = useCustomers();
  const people = (customers.data ?? []).map(mapCustomer);
  return (
    <RegularsPage
      selectedOutlet={s.selectedOutlet}
      navigate={s.navigate}
      openPanel={s.setPanel}
      people={customers.data ? people : undefined}
    />
  );
}
