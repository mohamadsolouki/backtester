"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { RefreshCw } from "lucide-react";
import { Surface, SectionTitle, NumberField, ActionButton } from "@/components/ui";
import {
  updateMetaTraderSettings,
  testMetaTraderConnection,
  syncMetaTraderNow,
  updateSymbolMap,
} from "@/app/actions/metatrader";
import { useI18n } from "@/components/layout/i18n-provider";

export type MetaTraderSettingsData = {
  mtMcpUrl: string;
  hasToken: boolean;
  mtSyncEnabled: boolean;
  mtSyncIntervalSec: number;
  mtBackfillDays: number;
  accounts: {
    id: string;
    name: string;
    mtLogin: number | null;
    mtServer: string | null;
    brokerOffsetMin: number;
    lastSyncedAt: string | null;
    lastSyncError: string | null;
    tradeCount: number;
  }[];
};

export type SymbolMapItem = {
  id: string;
  brokerSymbol: string;
  ticker: string;
  confirmed: boolean;
};

function offsetLabel(minutes: number) {
  const sign = minutes >= 0 ? "+" : "-";
  const abs = Math.abs(minutes);
  const hours = Math.floor(abs / 60);
  const rest = abs % 60;
  return `UTC${sign}${hours}${rest ? `:${String(rest).padStart(2, "0")}` : ""}`;
}

/**
 * MetaTrader terminal connection.
 *
 * The token is write-only as far as this component is concerned: the server
 * reports whether one is stored but never sends it back, so a saved token
 * cannot leak through the rendered page.
 */
export function MetaTraderPanel({
  initial,
  initialMaps,
}: {
  initial: MetaTraderSettingsData;
  initialMaps: SymbolMapItem[];
}) {
  const { t } = useI18n();
  const [pending, startTransition] = useTransition();
  const [state, setState] = useState(initial);
  const [maps, setMaps] = useState(initialMaps);
  const [token, setToken] = useState("");
  const [probe, setProbe] = useState<string | null>(null);

  function save(patch: {
    mtMcpUrl?: string;
    mtSyncEnabled?: boolean;
    mtBackfillDays?: number;
    mtMcpToken?: string;
  }) {
    startTransition(async () => {
      const next = await updateMetaTraderSettings({
        mtMcpUrl: patch.mtMcpUrl ?? state.mtMcpUrl,
        mtSyncEnabled: patch.mtSyncEnabled ?? state.mtSyncEnabled,
        mtBackfillDays: patch.mtBackfillDays ?? state.mtBackfillDays,
        ...(patch.mtMcpToken !== undefined
          ? { mtMcpToken: patch.mtMcpToken }
          : {}),
      });
      setState(next);
      if (patch.mtMcpToken !== undefined) setToken("");
      toast.success(t("MetaTrader settings saved"));
    });
  }

  function test() {
    startTransition(async () => {
      const result = await testMetaTraderConnection();
      if (result.ok) {
        setProbe(
          [
            result.server ?? "?",
            result.login ?? "?",
            result.currency ?? "",
            `${t("broker clock")} ${result.brokerOffsetLabel}`,
          ].join("  -  "),
        );
        toast.success(t("Terminal connected"));
      } else {
        setProbe(result.error ?? null);
        toast.error(result.error ?? t("Could not reach the terminal"));
      }
    });
  }

  function syncNow() {
    startTransition(async () => {
      const result = await syncMetaTraderNow();
      if (result.ok) {
        toast.success(
          `${t("Synced")}: ${result.imported} ${t("new")}, ${result.updated} ${t("updated")}`,
        );
      } else {
        toast.error(result.error ?? t("Sync failed"));
      }
    });
  }

  function confirmMap(id: string, ticker: string) {
    startTransition(async () => {
      await updateSymbolMap(id, ticker);
      setMaps((prev) =>
        prev.map((m) =>
          m.id === id ? { ...m, ticker: ticker.toUpperCase(), confirmed: true } : m,
        ),
      );
      toast.success(t("Symbol mapping saved"));
    });
  }

  return (
    <div className="space-y-3">
      <Surface>
        <div className="flex items-center justify-between gap-2">
          <SectionTitle>{t("MetaTrader 5 Terminal")}</SectionTitle>
          <div className="flex gap-2">
            <button
              onClick={test}
              disabled={pending}
              className="h-9 rounded-md border border-[var(--line)] px-3 text-[12px] font-semibold hover:bg-[var(--panel-soft)] disabled:opacity-50"
            >
              {t("Test connection")}
            </button>
            <ActionButton icon={RefreshCw} onClick={syncNow} disabled={pending}>
              {pending ? t("Working...") : t("Sync now")}
            </ActionButton>
          </div>
        </div>
        <p className="mt-1 text-[12px] text-[var(--muted)]">
          {t(
            "Closed positions are imported from the terminal running on this PC. Your notes, tags and reviews are never overwritten by a sync.",
          )}
        </p>

        {probe ? (
          <p className="num mt-3 rounded-md border border-[var(--line)] bg-[var(--panel-soft)] px-3 py-2 text-[12px]">
            {probe}
          </p>
        ) : null}

        <div className="mt-4 space-y-3">
          <label className="flex items-center gap-2 text-[13px]">
            <input
              type="checkbox"
              checked={state.mtSyncEnabled}
              onChange={(e) => save({ mtSyncEnabled: e.target.checked })}
              disabled={pending}
            />
            {t("Import closed trades automatically")}
          </label>

          <div>
            <span className="text-[12px] text-[var(--muted)]">
              {t("Terminal MCP address")}
            </span>
            <input
              value={state.mtMcpUrl}
              onChange={(e) => setState({ ...state, mtMcpUrl: e.target.value })}
              onBlur={() => save({ mtMcpUrl: state.mtMcpUrl })}
              className="num mt-1 h-9 w-full rounded-md border border-[var(--line)] bg-[var(--panel-soft)] px-3 text-[12px]"
            />
          </div>

          <div>
            <span className="text-[12px] text-[var(--muted)]">
              {state.hasToken
                ? `${t("Access token")} - ${t("saved")}`
                : t("Access token")}
            </span>
            <div className="mt-1 flex gap-2">
              <input
                type="password"
                value={token}
                onChange={(e) => setToken(e.target.value)}
                placeholder={
                  state.hasToken ? "********" : t("Paste the terminal token")
                }
                className="num h-9 flex-1 rounded-md border border-[var(--line)] bg-[var(--panel-soft)] px-3 text-[12px]"
              />
              <button
                onClick={() => save({ mtMcpToken: token })}
                disabled={pending || !token.trim()}
                className="h-9 rounded-md border border-[var(--line)] px-3 text-[12px] font-semibold hover:bg-[var(--panel-soft)] disabled:opacity-50"
              >
                {t("Save")}
              </button>
            </div>
          </div>

          <NumberField
            label={t("Backfill window (days)")}
            value={state.mtBackfillDays}
            onChange={(v) => save({ mtBackfillDays: v })}
          />
        </div>
      </Surface>

      <Surface>
        <SectionTitle>{t("Linked Accounts")}</SectionTitle>
        {state.accounts.length === 0 ? (
          <p className="mt-2 text-[12px] text-[var(--muted)]">
            {t(
              "No terminal account linked yet. Run a sync to link the account currently open in MetaTrader.",
            )}
          </p>
        ) : (
          <div className="mt-3 space-y-2">
            {state.accounts.map((a) => (
              <div
                key={a.id}
                className="rounded-md border border-[var(--line)] px-3 py-2 text-[12px]"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold">{a.name}</span>
                  <span className="num text-[var(--muted)]">
                    {a.tradeCount} {t("trades")}
                  </span>
                </div>
                <div className="num mt-1 text-[var(--muted)]">
                  {a.mtServer ?? "-"} &middot; {t("broker clock")}{" "}
                  {offsetLabel(a.brokerOffsetMin)} &middot;{" "}
                  {a.lastSyncedAt
                    ? `${t("last sync")} ${new Date(a.lastSyncedAt).toLocaleString()}`
                    : t("never synced")}
                </div>
                {a.lastSyncError ? (
                  <div className="mt-1 text-[var(--red)]">{a.lastSyncError}</div>
                ) : null}
              </div>
            ))}
          </div>
        )}
      </Surface>

      <Surface>
        <SectionTitle>{t("Symbol Mapping")}</SectionTitle>
        <p className="mt-1 text-[12px] text-[var(--muted)]">
          {t(
            "Broker symbols carry suffixes and contract months. Unconfirmed rows were derived automatically - check them so statistics group the way you expect.",
          )}
        </p>
        {maps.length === 0 ? (
          <p className="mt-2 text-[12px] text-[var(--muted)]">
            {t("Nothing mapped yet.")}
          </p>
        ) : (
          <div className="mt-3 space-y-2">
            {maps.map((m) => (
              <SymbolMapRow
                key={m.id}
                item={m}
                disabled={pending}
                onSave={confirmMap}
              />
            ))}
          </div>
        )}
      </Surface>
    </div>
  );
}

function SymbolMapRow({
  item,
  disabled,
  onSave,
}: {
  item: SymbolMapItem;
  disabled: boolean;
  onSave: (id: string, ticker: string) => void;
}) {
  const { t } = useI18n();
  const [value, setValue] = useState(item.ticker);
  const settled = item.confirmed && value.toUpperCase() === item.ticker;

  return (
    <div className="flex items-center gap-2">
      <span className="num w-36 shrink-0 text-[12px]">{item.brokerSymbol}</span>
      <span className="text-[12px] text-[var(--muted)]">&rarr;</span>
      <input
        value={value}
        onChange={(e) => setValue(e.target.value)}
        className="num h-9 flex-1 rounded-md border border-[var(--line)] bg-[var(--panel-soft)] px-3 text-[12px]"
      />
      {settled ? (
        <span className="w-20 text-center text-[11px] font-semibold text-[var(--teal)]">
          {t("confirmed")}
        </span>
      ) : (
        <button
          onClick={() => onSave(item.id, value)}
          disabled={disabled || !value.trim()}
          className="h-9 w-20 rounded-md border border-[var(--line)] text-[12px] font-semibold hover:bg-[var(--panel-soft)] disabled:opacity-50"
        >
          {t("Confirm")}
        </button>
      )}
    </div>
  );
}
