"use client";

import { useState } from "react";
import { useTheme } from "next-themes";
import { Toaster } from "sonner";
import { Sidebar } from "./sidebar";
import { Header } from "./header";
import { useI18n } from "./i18n-provider";
import type { MetaTraderStatus } from "@/app/actions/metatrader";

export function AppShell({
  children,
  userName,
  mtStatus,
}: {
  children: React.ReactNode;
  userName?: string | null;
  mtStatus: MetaTraderStatus;
}) {
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const { resolvedTheme } = useTheme();
  const { dir } = useI18n();

  return (
    <main className="h-screen overflow-hidden bg-background">
      <Toaster position={dir === "rtl" ? "top-left" : "top-right"} richColors theme={resolvedTheme === "dark" ? "dark" : "light"} />
      <div className="grid h-full grid-cols-[auto_minmax(0,1fr)] max-[980px]:grid-cols-1">
        <Sidebar mobileOpen={mobileNavOpen} setMobileOpen={setMobileNavOpen} />
        {/* Column flex rather than a height calc: the header wraps to two rows
            on narrow windows, and a hard-coded offset would clip the page. */}
        <section className="flex h-full min-w-0 flex-col">
          <Header
            openMobileNav={() => setMobileNavOpen(true)}
            userName={userName}
            mtStatus={mtStatus}
          />
          <div className="thin-scrollbar min-h-0 flex-1 overflow-auto px-2 pt-2 pb-2">
            {children}
          </div>
        </section>
      </div>
    </main>
  );
}
