"use client";

import { useParams } from "next/navigation";
import { LiveOrderPage } from "@/screens/live/purchasing";

export default function OrderPageRoute() {
  const { id } = useParams<{ id: string }>();
  return <LiveOrderPage id={id} />;
}
