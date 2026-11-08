"use client";

import { useResto } from "@/components/resto-provider";
import { TimesheetsPage } from "@/screens/labor";

export default function TimesheetsPageRoute() {
  const s = useResto();
  return <TimesheetsPage records={s.timesheets} setRecords={s.setTimesheets} selectedOutlet={s.selectedOutlet} navigate={s.navigate} showToast={s.showToast} openPanel={s.setPanel} />;
}
