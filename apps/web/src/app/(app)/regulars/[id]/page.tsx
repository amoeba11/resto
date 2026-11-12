"use client";

import { customers as fixtureCustomers } from "@resto/shared/fixtures";
import { useParams } from "next/navigation";
import { useResto } from "@/components/resto-provider";
import { useCustomerOrders, useCustomers, type LiveCustomer } from "@/lib/api";
import { CustomerPage } from "@/screens/customers";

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
    outlet: row.outletId ?? "all",
    optedIn: Boolean(opted),
    lifetimeSpend: row.lifetimeSpend,
    joined: "Seeded from sales",
  };
};

export default function CustomerPageRoute() {
  const s = useResto();
  const { id } = useParams<{ id: string }>();
  const customers = useCustomers();
  const orders = useCustomerOrders(id);
  const row = customers.data?.find((person) => person.id === id);
  return (
    <CustomerPage
      id={id}
      showToast={s.showToast}
      openPanel={s.setPanel}
      person={row ? mapCustomer(row) : undefined}
      orders={orders.data}
    />
  );
}
