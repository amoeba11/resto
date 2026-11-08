import { AppShell } from "@/components/app-shell";
import { QueryProvider } from "@/components/query-provider";
import { RestoProvider } from "@/components/resto-provider";
import "@/styles/live.css";

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <QueryProvider>
      <RestoProvider>
        <AppShell>{children}</AppShell>
      </RestoProvider>
    </QueryProvider>
  );
}
