/**
 * Sync trigger for the desktop shell.
 *
 * Electron's main process polls this on an interval once the server is up.
 * Scheduling lives there (it owns the app lifecycle) while the work lives
 * here (this process owns the database connection).
 *
 * The server binds to 127.0.0.1 and the app is single-user, so there is no
 * caller to authenticate beyond the local profile.
 */

import { NextResponse } from "next/server";
import { requireUser } from "@/lib/current-user";
import { syncMetaTrader } from "@/lib/mt-sync";

// A sync pass talks to the terminal; never let a cached response stand in.
export const dynamic = "force-dynamic";

let inFlight = false;

export async function POST() {
  // The interval is shorter than a full backfill can take. Overlapping passes
  // would double the terminal round-trips and race on the same upserts.
  if (inFlight) {
    return NextResponse.json({ ok: false, skipped: true, reason: "busy" });
  }

  inFlight = true;
  try {
    const userId = await requireUser();
    const result = await syncMetaTrader(userId);
    return NextResponse.json(result, { status: result.ok ? 200 : 200 });
  } catch (error) {
    return NextResponse.json(
      {
        ok: false,
        error: "Sync failed unexpectedly.",
        detail: error instanceof Error ? error.message : String(error),
      },
      { status: 500 },
    );
  } finally {
    inFlight = false;
  }
}
