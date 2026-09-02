import { AppShell } from "@/components/layout/app-shell";
import { getMetaTraderStatus } from "@/app/actions/metatrader";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  // Also the call that creates the local profile on first launch, now that the
  // shell no longer reads one for a name to display.
  const mtStatus = await getMetaTraderStatus();

  return <AppShell mtStatus={mtStatus}>{children}</AppShell>;
}
