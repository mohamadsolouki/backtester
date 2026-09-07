"use client";

import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { AlertTriangle, RefreshCw, SlidersHorizontal } from "lucide-react";
import { cn } from "@/lib/utils";
import { usePopover } from "@/lib/use-popover";
import { useI18n } from "@/components/layout/i18n-provider";
import {
  getMetaTraderStatus,
  syncMetaTraderNow,
  type MetaTraderStatus,
} from "@/app/actions/metatrader";

/** After this long without a successful pass the pill stops claiming "live". */
const STALE_AFTER_MS = 10 * 60_000;
/** Mirrors the background sync interval the desktop shell runs on. */
const POLL_MS = 60_000;

type Tone = "live" | "idle" | "warn";

/**
 * Compact "MT5 is connected" indicator for the top bar.
 *
 * The desktop shell already syncs on its own interval, so this is mostly a
 * read-out: it polls the stored sync health rather than the terminal, and only
 * touches MetaTrader when the user presses Sync now. Every failure path ends at
 * the same reminder, because the overwhelmingly common cause is a terminal that
 * is closed or logged out.
 */
export function MtStatus({ initial }: { initial: MetaTraderStatus }) {
  const { t } = useI18n();
  const router = useRouter();
  const rootRef = useRef<HTMLDivElement>(null);
  const [status, setStatus] = useState(initial);
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  // Null until mounted: a relative timestamp rendered on the server would not
  // match the one the browser computes a moment later.
  const [now, setNow] = useState<number | null>(null);

  usePopover(rootRef, open, () => setOpen(false));

  useEffect(() => {
    // Reads the wall clock post-mount so the server-rendered markup and the
    // first client render agree; the interval keeps the label honest after.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setNow(Date.now());
    const tick = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(tick);
  }, []);

  const refresh = useCallback(async () => {
    try {
      setStatus(await getMetaTraderStatus());
    } catch {
      // A failed status read is not worth interrupting anyone over - the next
      // poll picks it up.
    }
  }, []);

  useEffect(() => {
    const poll = setInterval(refresh, POLL_MS);
    // The background loop keeps running while the window is hidden, so the
    // first thing to do on return is catch up.
    const onVisible = () => {
      if (document.visibilityState === "visible") refresh();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearInterval(poll);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [refresh]);

  function syncNow() {
    startTransition(async () => {
      const result = await syncMetaTraderNow();
      await refresh();

      if (result.ok) {
        toast.success(
          result.imported || result.updated
            ? `${t("Synced")} - ${result.imported} ${t("new")}, ${result.updated} ${t("updated")}`
            : t("Already up to date"),
        );
        router.refresh();
      } else {
        toast.error(result.error ?? t("Sync failed"), {
          description: t(
            "Keep the MetaTrader 5 terminal open and logged in on this PC. Trade Journal reads closed positions straight from the running terminal.",
          ),
        });
        setOpen(true);
      }
    });
  }

  // Nothing to report for a profile that never linked a terminal; the top bar
  // stays quiet rather than advertising the feature on every screen.
  if (!status.linked) return null;

  const syncedAt = status.lastSyncedAt ? new Date(status.lastSyncedAt) : null;
  const stale =
    now !== null && syncedAt !== null && now - syncedAt.getTime() > STALE_AFTER_MS;

  const tone: Tone = status.lastSyncError
    ? "warn"
    : !status.syncEnabled || !syncedAt || stale
      ? "idle"
      : "live";

  const elapsed = elapsedLabel(syncedAt, now);
  const summary = status.lastSyncError
    ? t("Sync failed")
    : !status.syncEnabled
      ? t("Sync off")
      : (elapsed ?? t("Not synced yet"));

  return (
    <div ref={rootRef} className="relative">
      <div
        className={cn(
          "flex h-7 items-center rounded-md border transition-colors",
          tone === "warn"
            ? "border-[var(--red)]/45 bg-[var(--red)]/12"
            : tone === "live"
              ? "border-[var(--teal-dark)]/40 bg-[var(--teal-dark)]/12"
              : "border-white/12 bg-white/6",
        )}
      >
        <button
          type="button"
          onClick={() => setOpen((prev) => !prev)}
          aria-expanded={open}
          title={t("MetaTrader connection")}
          className="flex h-full items-center gap-1.5 rounded-s-md ps-2 pe-1.5 text-[11.5px] font-medium text-white/85 transition-colors hover:text-white"
        >
          <span className="relative flex h-1.5 w-1.5 shrink-0">
            {tone === "live" && (
              <span className="absolute inset-0 animate-ping rounded-full bg-[var(--teal-dark)] opacity-60" />
            )}
            <span
              className={cn(
                "relative h-1.5 w-1.5 rounded-full",
                tone === "warn"
                  ? "bg-[var(--red)]"
                  : tone === "live"
                    ? "bg-[var(--teal-dark)]"
                    : "bg-white/40",
              )}
            />
          </span>
          <span className="num font-semibold tracking-[0.02em]">MT5</span>
          <span
            className={cn(
              "num whitespace-nowrap max-[1180px]:hidden",
              tone === "warn" ? "text-[var(--red)]" : "text-white/55",
            )}
          >
            {summary}
          </span>
        </button>
        <button
          type="button"
          onClick={syncNow}
          disabled={pending}
          title={t("Sync now")}
          aria-label={t("Sync now")}
          className="flex h-full w-7 items-center justify-center rounded-e-md border-s border-white/10 text-white/60 transition-colors hover:bg-white/10 hover:text-white disabled:opacity-60"
        >
          <RefreshCw className={cn("h-3 w-3", pending && "animate-spin")} />
        </button>
      </div>

      {open && (
        <div className="animate-scale-in absolute end-0 z-50 mt-2 w-[290px] origin-top-right rounded-lg border border-[var(--line)] bg-[var(--panel)] p-3 text-[var(--ink)] shadow-soft rtl:origin-top-left">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="text-[13px] font-semibold">
                {status.accountName ?? t("MetaTrader connection")}
              </p>
              <p className="num mt-0.5 truncate text-[11px] text-[var(--muted)]">
                {[status.login, status.server].filter(Boolean).join("  -  ") ||
                  "MT5"}
              </p>
            </div>
            <span
              className={cn(
                "shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-semibold",
                tone === "warn"
                  ? "border-[var(--red)]/40 bg-[var(--red)]/10 text-[var(--red)]"
                  : tone === "live"
                    ? "border-[var(--teal)]/40 bg-[var(--teal-soft)] text-[var(--teal-dark)]"
                    : "border-[var(--line)] bg-[var(--panel-soft)] text-[var(--muted)]",
              )}
            >
              {tone === "warn"
                ? t("Sync failed")
                : tone === "live"
                  ? t("Connected")
                  : t("Idle")}
            </span>
          </div>

          <dl className="mt-3 space-y-1.5 text-[11.5px]">
            <Row label={t("Last sync")}>
              {syncedAt && elapsed
                ? `${syncedAt.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}  -  ${elapsed}`
                : t("Never")}
            </Row>
            <Row label={t("Trades imported")}>{String(status.tradeCount)}</Row>
            <Row label={t("Automatic sync")}>
              {status.syncEnabled ? t("On") : t("Off")}
            </Row>
          </dl>

          {status.lastSyncError && (
            <div className="mt-3 rounded-md border border-[var(--red)]/35 bg-[var(--red)]/[0.08] p-2.5">
              <p className="flex items-start gap-1.5 text-[11.5px] font-semibold text-[var(--red)]">
                <AlertTriangle className="mt-[1px] h-3.5 w-3.5 shrink-0" />
                {status.lastSyncError}
              </p>
              <p className="mt-1.5 text-[11px] leading-relaxed text-[var(--muted)]">
                {t(
                  "Keep the MetaTrader 5 terminal open and logged in on this PC. Trade Journal reads closed positions straight from the running terminal.",
                )}
              </p>
            </div>
          )}

          {!status.syncEnabled && !status.lastSyncError && (
            <p className="mt-3 rounded-md border border-[var(--line)] bg-[var(--panel-soft)] p-2.5 text-[11px] leading-relaxed text-[var(--muted)]">
              {t(
                "Automatic import is turned off, so trades only arrive when you press Sync now.",
              )}
            </p>
          )}

          <div className="mt-3 flex items-center gap-2">
            <button
              type="button"
              onClick={syncNow}
              disabled={pending}
              className="flex h-8 flex-1 items-center justify-center gap-1.5 rounded-md bg-[var(--teal)] text-[12px] font-semibold text-white transition-all hover:bg-[var(--teal-dark)] active:scale-[0.97] disabled:opacity-50 disabled:active:scale-100"
            >
              <RefreshCw
                className={cn("h-3.5 w-3.5", pending && "animate-spin")}
              />
              {pending ? t("Syncing...") : t("Sync now")}
            </button>
            <Link
              href="/settings"
              onClick={() => setOpen(false)}
              title={t("Connection settings")}
              aria-label={t("Connection settings")}
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-[var(--line)] text-[var(--muted)] transition-colors hover:bg-[var(--panel-soft)] hover:text-[var(--ink)]"
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}

function Row({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <dt className="text-[var(--muted)]">{label}</dt>
      <dd className="num truncate text-[var(--ink)]">{children}</dd>
    </div>
  );
}

/**
 * Compact "how long ago" in units that read the same in every locale, so the
 * pill needs no per-language relative-time formatting.
 */
function elapsedLabel(at: Date | null, now: number | null) {
  if (!at || now === null) return null;

  const seconds = Math.max(0, Math.round((now - at.getTime()) / 1000));
  if (seconds < 60) return "<1m";
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h`;
  return `${Math.floor(hours / 24)}d`;
}
