"use client";

import { useResto } from "@/components/resto-provider";
import { PrepPage } from "@/screens/planning";
import { usePrep } from "@/lib/api";

export default function PrepPageRoute() {
  const s = useResto();
  const prep = usePrep(s.selectedOutlet);
  return (
    <PrepPage
      selectedOutlet={s.selectedOutlet}
      showToast={s.showToast}
      openPanel={s.setPanel}
      sheet={prep.data?.items}
      date={prep.data?.date}
    />
  );
}
