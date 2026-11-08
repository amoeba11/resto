"use client";

import { useResto } from "@/components/resto-provider";
import { SettingsPage } from "@/screens/system";

export default function SettingsPageRoute() {
  const s = useResto();
  return <SettingsPage showToast={s.showToast} openPanel={s.setPanel} />;
}
