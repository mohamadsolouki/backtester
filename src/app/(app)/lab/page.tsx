import { getPriceSeriesList, getBacktestRuns } from "@/app/actions/backtest";
import { BacktestLabView } from "@/components/modules/backtest-lab";
import { serializable } from "@/lib/serialize";

export default async function BacktestLabPage() {
  const [seriesList, runs] = await Promise.all([
    getPriceSeriesList(),
    getBacktestRuns(),
  ]);

  return (
    <BacktestLabView
      seriesList={serializable(seriesList)}
      runs={serializable(runs)}
    />
  );
}
