import { AppShell } from "@/components/app-shell";
import { RestoProvider } from "@/components/resto-provider";

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <RestoProvider>
      <AppShell>{children}</AppShell>
    </RestoProvider>
  );
}
