import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Area,
  Bar,
  CartesianGrid,
  Cell,
  ComposedChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { RotateCcw, Sliders, TrendingUp } from 'lucide-react';
import { cyanoscanApi, queryKeys } from '@/api/client';
import type { ForecastDrivers } from '@/api/contracts';
import { useStation } from '@/hooks/useStation';
import { useAppStore } from '@/store/useAppStore';
import { formatNumber } from '@/lib/utils';
import { Card, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { ErrorBanner } from '@/components/common/StateFeedback';

export function ForecastPage() {
  const { activeStationId, setSelectedStationId, stations } = useStation();
  const thresholds = useAppStore((s) => s.thresholds);
  const [driverOverride, setDriverOverride] = useState<Partial<ForecastDrivers>>({});

  const { data: forecast, isLoading, error, refetch } = useQuery({
    queryKey: queryKeys.forecast(activeStationId, driverOverride),
    queryFn: () => cyanoscanApi.fetchForecast(activeStationId, driverOverride),
    enabled: Boolean(activeStationId),
  });

  const activeDrivers = forecast?.drivers;
  const series = (forecast?.series ?? []).map((f) => ({
    ...f,
    bandBase: f.lowerBound,
    bandDelta: Math.max(0, f.upperBound - f.lowerBound),
  }));
  const maxPred = Math.max(1, ...series.map((s) => s.predictedCellsPerMl));

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-[#1B2B27] dark:text-[#E6F5EA]">
            72-Hour Bloom Forecast
          </h1>
          <p className="text-xs text-[#8A9A95]">
            Persistence baseline on simulated cycles with illustrative range and driver sensitivity
          </p>
        </div>

        <select
          aria-label="Select station for forecast"
          value={activeStationId}
          onChange={(e) => {
            setSelectedStationId(e.target.value);
            setDriverOverride({});
          }}
          className="h-9 rounded-xl border border-[#DCEAE0] bg-white px-3 text-xs font-semibold text-[#1B2B27] dark:border-[#244139] dark:bg-[#132420] dark:text-[#E6F5EA]"
        >
          {stations.map((st) => (
            <option key={st.id} value={st.id}>
              {st.name}
            </option>
          ))}
        </select>
      </div>

      {error && (
        <ErrorBanner
          title="Forecast unavailable"
          message={error instanceof Error ? error.message : 'Unable to compute forecast'}
          onRetry={() => refetch()}
        />
      )}

      {isLoading || !forecast ? (
        <Skeleton className="h-96 w-full" />
      ) : (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          <Card className="lg:col-span-8">
            <CardHeader>
              <div>
                <CardTitle>
                  {forecast.stationName} •72h Screening Projection
                </CardTitle>
                <p className="text-[11px] text-[#8A9A95]">
                  Model: {forecast.modelVersion}
                </p>
              </div>
              <span className="cyano-pill-tag">
                <TrendingUp className="h-3 w-3" />
                Peak {formatNumber(maxPred)} cells/mL
              </span>
            </CardHeader>

            <div className="h-80 w-full min-w-0">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={series} margin={{ top: 14, right: 12, left: -10, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E4EFE6" />
                  <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#8A9A95' }} />
                  <YAxis
                    tick={{ fontSize: 11, fill: '#8A9A95' }}
                    tickFormatter={(v: number) => `${Math.round(v / 1000)}k`}
                  />
                  <Tooltip
                    contentStyle={{
                      borderRadius: '14px',
                      border: '1px solid #DCEAE0',
                      fontSize: '12px',
                    }}
                    formatter={(val: unknown, name: string, item: { payload?: { lowerBound?: number; upperBound?: number } }) => {
                      if (name === 'bandDelta' && item?.payload) {
                        return [
                          `${formatNumber(item.payload.lowerBound ?? 0)} •${formatNumber(item.payload.upperBound ?? 0)} cells/mL`,
                          'Scenario range',
                        ];
                      }
                      if (name === 'bandBase') return [null, null] as unknown as [string, string];
                      return [`${formatNumber(Number(val))} cells/mL`, 'Predicted cells/mL'];
                    }}
                  />
                  <ReferenceLine
                    y={thresholds.cellsPerMlWarning}
                    stroke="#F5B83D"
                    strokeDasharray="4 4"
                    label={{ value: 'Warning', fill: '#9A6708', fontSize: 10 }}
                  />
                  <ReferenceLine
                    y={thresholds.cellsPerMlCritical}
                    stroke="#E5484D"
                    strokeDasharray="4 4"
                    label={{ value: 'Critical', fill: '#E5484D', fontSize: 10 }}
                  />
                  <Area
                    type="monotone"
                    dataKey="bandBase"
                    stackId="ci"
                    fill="transparent"
                    stroke="none"
                  />
                  <Area
                    type="monotone"
                    dataKey="bandDelta"
                    stackId="ci"
                    fill="#3B82F6"
                    fillOpacity={0.2}
                    stroke="#1E3A8A"
                    strokeOpacity={0.45}
                  />
                  <Bar dataKey="predictedCellsPerMl" radius={[8, 8, 0, 0]} barSize={28}>
                    {series.map((item) => (
                      <Cell
                        key={item.label}
                        fill={item.predictedCellsPerMl === maxPred ? '#1E3A8A' : '#3B82F6'}
                      />
                    ))}
                  </Bar>
                </ComposedChart>
              </ResponsiveContainer>
            </div>

            <div className="mt-4 rounded-2xl bg-[#EFF6FF] p-3.5 text-xs text-[#1E3A8A] dark:bg-[#193B2C] dark:text-[#CBEAD3]">
              <strong>Forecast Summary:</strong> {forecast.summary}
            </div>
          </Card>

          {/* Driver Inputs Panel */}
          <Card className="lg:col-span-4">
            <CardHeader>
              <div className="flex items-center gap-2">
                <Sliders className="h-4 w-4 text-[#1E3A8A] dark:text-[#3B82F6]" />
                <CardTitle>Environmental Drivers</CardTitle>
              </div>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setDriverOverride({})}
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Reset
              </Button>
            </CardHeader>

            {activeDrivers && (
              <div className="space-y-4 text-xs">
                <label className="block space-y-1">
                  <div className="flex justify-between">
                    <span>Water Temperature</span>
                    <strong>{activeDrivers.temperatureC.toFixed(1)} 掳C</strong>
                  </div>
                  <input
                    type="range"
                    min={10}
                    max={34}
                    step={0.5}
                    value={activeDrivers.temperatureC}
                    onChange={(e) =>
                      setDriverOverride((d) => ({ ...d, temperatureC: Number(e.target.value) }))
                    }
                    className="w-full accent-[#3B82F6]"
                  />
                </label>

                <label className="block space-y-1">
                  <div className="flex justify-between">
                    <span>Solar Irradiance (PAR)</span>
                    <strong>{Math.round(activeDrivers.solarPar)} μmol/m²/s</strong>
                  </div>
                  <input
                    type="range"
                    min={100}
                    max={1600}
                    step={25}
                    value={activeDrivers.solarPar}
                    onChange={(e) =>
                      setDriverOverride((d) => ({ ...d, solarPar: Number(e.target.value) }))
                    }
                    className="w-full accent-[#3B82F6]"
                  />
                </label>

                <label className="block space-y-1">
                  <div className="flex justify-between">
                    <span>Nutrient Runoff Index</span>
                    <strong>{activeDrivers.nutrientIndex.toFixed(2)}</strong>
                  </div>
                  <input
                    type="range"
                    min={0.1}
                    max={1.0}
                    step={0.05}
                    value={activeDrivers.nutrientIndex}
                    onChange={(e) =>
                      setDriverOverride((d) => ({ ...d, nutrientIndex: Number(e.target.value) }))
                    }
                    className="w-full accent-[#3B82F6]"
                  />
                </label>

                <label className="block space-y-1">
                  <div className="flex justify-between">
                    <span>Wind Mixing Speed</span>
                    <strong>{activeDrivers.windSpeedMs.toFixed(1)} m/s</strong>
                  </div>
                  <input
                    type="range"
                    min={0.2}
                    max={8.0}
                    step={0.2}
                    value={activeDrivers.windSpeedMs}
                    onChange={(e) =>
                      setDriverOverride((d) => ({ ...d, windSpeedMs: Number(e.target.value) }))
                    }
                    className="w-full accent-[#3B82F6]"
                  />
                </label>

                <div className="rounded-2xl border border-[#DCEAE0] p-3 text-[11px] text-[#5E706A] dark:border-[#244139] dark:text-[#96B0A8]">
                  <p>
                    Turbidity: <strong>{activeDrivers.turbidityNtu} NTU</strong> · Hydraulic residence:{' '}
                    <strong>{activeDrivers.residenceTimeDays} days</strong>
                  </p>
                  <p className="mt-1">
                    Warm calm days amplify buoyant Microcystis surface accumulation, increasing intake risk.
                  </p>
                </div>
              </div>
            )}
          </Card>
        </div>
      )}
    </div>
  );
}
