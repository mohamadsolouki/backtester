import { AppShell } from "@/components/layout/app-shell";
import { currentUser } from "@/lib/current-user";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await currentUser();

  return (
    <AppShell userName={user.name}>
      {children}
    </AppShell>
  );
}
