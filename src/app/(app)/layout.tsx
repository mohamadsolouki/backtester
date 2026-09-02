import { AppShell } from "@/components/layout/app-shell";
import { currentUser } from "@/lib/current-user";
import { getMetaTraderStatus } from "@/app/actions/metatrader";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const [user, mtStatus] = await Promise.all([currentUser(), getMetaTraderStatus()]);

  return (
    <AppShell userName={user.name} mtStatus={mtStatus}>
      {children}
    </AppShell>
  );
}
