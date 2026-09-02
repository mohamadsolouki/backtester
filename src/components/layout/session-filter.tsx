"use client";

import { useRef, useState } from "react";
import { Check, Clock3 } from "lucide-react";
import { cn } from "@/lib/utils";
import { usePopover } from "@/lib/use-popover";
import { sessionNames, type SessionName } from "@/lib/domain";
import { useI18n } from "@/components/layout/i18n-provider";

/**
 * Session filter as a single control.
 *
 * The five sessions used to sit in the bar as five always-visible chips, which
 * is most of the top bar spent on a filter that is usually left alone. Folding
 * them into one button keeps the selection readable ("Open +2") while giving
 * the row back to the things that change.
 */
export function SessionFilter({
  active,
  onChange,
}: {
  active: SessionName[];
  onChange: (next: SessionName[]) => void;
}) {
  const { t } = useI18n();
  const rootRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);

  usePopover(rootRef, open, () => setOpen(false));

  function toggle(name: SessionName) {
    onChange(
      active.includes(name)
        ? active.filter((item) => item !== name)
        : [...active, name],
    );
  }

  const on = active.length > 0;
  // Ordered by the trading day rather than by click order, so the label does
  // not reshuffle as sessions are toggled.
  const selected = sessionNames.filter((name) => active.includes(name));

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        title={t("Filter by session")}
        className={cn(
          "flex h-7 items-center gap-1.5 rounded-md border px-2 text-[12px] transition-colors",
          on
            ? "border-[var(--teal-dark)]/45 bg-[var(--teal-dark)]/14 text-[var(--teal-dark)]"
            : "border-white/12 bg-white/6 text-white/70 hover:border-white/24 hover:bg-white/10 hover:text-white",
        )}
      >
        <Clock3 className="h-3.5 w-3.5 shrink-0" />
        <span className="whitespace-nowrap">
          {on ? t(selected[0]) : t("All sessions")}
        </span>
        {selected.length > 1 && (
          <span className="num rounded-sm bg-[var(--teal-dark)]/25 px-1 text-[10px] font-semibold">
            +{selected.length - 1}
          </span>
        )}
      </button>

      {open && (
        <div className="animate-scale-in absolute start-0 z-50 mt-2 w-[190px] origin-top-left rounded-lg border border-[var(--line)] bg-[var(--panel)] p-1.5 text-[var(--ink)] shadow-soft rtl:origin-top-right">
          {sessionNames.map((name) => {
            const checked = active.includes(name);
            return (
              <button
                key={name}
                type="button"
                onClick={() => toggle(name)}
                className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-start text-[12px] transition-colors hover:bg-[var(--panel-soft)]"
              >
                <span
                  className={cn(
                    "flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-[4px] border transition-colors",
                    checked
                      ? "border-[var(--teal)] bg-[var(--teal)] text-white"
                      : "border-[var(--line)]",
                  )}
                >
                  {checked && <Check className="h-2.5 w-2.5" strokeWidth={3.5} />}
                </span>
                <span className={cn(checked && "font-semibold")}>{t(name)}</span>
              </button>
            );
          })}
          {on && (
            <button
              type="button"
              onClick={() => onChange([])}
              className="mt-1 w-full border-t border-[var(--line)] px-2 pt-2 pb-1 text-start text-[11.5px] text-[var(--muted)] transition-colors hover:text-[var(--ink)]"
            >
              {t("Clear")}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
