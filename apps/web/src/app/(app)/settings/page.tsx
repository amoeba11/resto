"use client";

import { useResto } from "@/components/resto-provider";
import { useWorkspace } from "@/lib/api";
import { SettingsPage } from "@/screens/system";

export default function SettingsPageRoute() {
  const s = useResto();
  const workspace = useWorkspace();
  return <SettingsPage showToast={s.showToast} openPanel={s.setPanel} workspace={workspace.data} />;
}
