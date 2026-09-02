"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useTheme } from "next-themes";
import { useTransition } from "react";
import { format } from "date-fns";
import { Bell, Moon, PanelLeftClose, Sun } from "lucide-react";
import { DateRangePicker } from "@/components/ui/date-range-picker";
import { LanguageSwitcher } from "@/components/layout/language-switcher";
import { SessionFilter } from "@/components/layout/session-filter";
import { MtStatus } from "@/components/layout/mt-status";
import { updateUserSettings } from "@/app/actions/settings";
import type { MetaTraderStatus } from "@/app/actions/metatrader";
import { cn } from "@/lib/utils";
import {
  parseDateRangeSearchParams,
  type DateRangePreset,
  type ResolvedDateRange,
} from "@/lib/date-range";
import type { SessionName } from "@/lib/domain";
import { useI18n } from "@/components/layout/i18n-provider";

const routeLabels: Record<string, string> = {
  "/": "Overview",
  "/opportunities": "Watchlist",
  "/journal": "Journal",
  "/backtest": "Edge Lab",
  "/sop": "Routine",
  "/playbook": "Playbook",
  "/analytics": "Analytics",
  "/reports": "Reports",
  "/settings": "Settings",
  "/import": "Import",
  "/help": "Help",
};

const iconButton =
  "flex h-7 w-7 items-center justify-center rounded-md text-white/60 transition-colors hover:bg-white/10 hover:text-white";

export function Header({
  openMobileNav,
  userName,
  mtStatus,
}: {
  openMobileNav: () => void;
  userName?: string | null;
  mtStatus: MetaTraderStatus;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const searchParams = useSearchParams();
  const [, startTransition] = useTransition();
  const { resolvedTheme, setTheme } = useTheme();
  const { t } = useI18n();
  const {
    preset,
    range,
    sessions: activeSessions,
  } = parseDateRangeSearchParams(Object.fromEntries(searchParams.entries()));
  const label = routeLabels[pathname] ?? "Trade OS";

  function pushParams(next: {
    preset?: DateRangePreset;
    range?: ResolvedDateRange;
    sessions?: SessionName[];
  }) {
    const params = new URLSearchParams(searchParams.toString());
    const nextPreset = next.preset ?? preset;
    const nextRange = next.range ?? range;
    const nextSessions = next.sessions ?? activeSessions;

    if (nextPreset === "all_time") {
      params.delete("range");
    } else {
      params.set("range", nextPreset);
    }
    if (nextPreset === "custom" && (nextRange.from || nextRange.to)) {
      if (nextRange.from)
        params.set("from", format(nextRange.from, "yyyy-MM-dd"));
      else params.delete("from");
      if (nextRange.to) params.set("to", format(nextRange.to, "yyyy-MM-dd"));
      else params.delete("to");
    } else {
      params.delete("from");
      params.delete("to");
    }
    if (nextSessions.length) params.set("sessions", nextSessions.join(","));
    else params.delete("sessions");

    const query = params.toString();
    startTransition(() => {
      router.replace(query ? `${pathname}?${query}` : pathname);
    });
  }

  const initials = userName
    ? userName
        .split(" ")
        .map((w) => w[0])
        .join("")
        .toUpperCase()
        .slice(0, 2)
    : "TR";

  return (
    <header className="flex h-12 shrink-0 items-center gap-2 border-b border-white/8 bg-[var(--nav)] px-3 text-white max-[720px]:h-auto max-[720px]:flex-wrap max-[720px]:gap-y-2 max-[720px]:py-2">
      <button
        className="hidden shrink-0 rounded-md p-1.5 text-white/70 transition-colors hover:bg-white/10 hover:text-white max-[980px]:block"
        onClick={openMobileNav}
        aria-label={t("Open navigation")}
      >
        <PanelLeftClose className="h-4 w-4 rtl:-scale-x-100" />
      </button>

      <h1 className="truncate text-[13px] font-semibold tracking-[-0.005em] text-white/90 max-[420px]:hidden">
        {t(label)}
      </h1>

      <span className="h-4 w-px shrink-0 bg-white/12 max-[420px]:hidden" />

      <div className="flex min-w-0 shrink items-center gap-1.5">
        <DateRangePicker
          preset={preset}
          range={range}
          onChange={(nextPreset, nextRange) =>
            pushParams({ preset: nextPreset, range: nextRange })
          }
        />
        <SessionFilter
          active={activeSessions}
          onChange={(sessions) => pushParams({ sessions })}
        />
      </div>

      <div className="flex-1" />

      <div className="flex shrink-0 items-center gap-1.5">
        <MtStatus initial={mtStatus} />

        <span className="h-4 w-px bg-white/12" />

        <div className="flex items-center gap-0.5">
          <LanguageSwitcher />
          <button
            onClick={() => {
              const next = resolvedTheme === "dark" ? "light" : "dark";
              setTheme(next);
              updateUserSettings({ theme: next });
            }}
            className={iconButton}
            aria-label={t("Toggle theme")}
            title={t("Toggle theme")}
          >
            <Sun className="hidden h-4 w-4 dark:block" />
            <Moon className="block h-4 w-4 dark:hidden" />
          </button>
          <button
            className={iconButton}
            aria-label={t("Notifications")}
            title={t("Notifications")}
          >
            <Bell className="h-4 w-4" />
          </button>
        </div>

        <div
          className={cn(
            "num flex h-7 w-7 items-center justify-center rounded-full",
            "border border-[var(--teal-dark)]/50 bg-[var(--teal-dark)]/14",
            "text-[10.5px] font-semibold text-[var(--teal-dark)]",
          )}
          title={userName ?? undefined}
        >
          {initials}
        </div>
      </div>
    </header>
  );
}
