import { Link } from 'react-router-dom';
import {
  Area,
  Bar,
  CartesianGrid,
  Cell,
  ComposedChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ArrowUpRight } from 'lucide-react';
import type { ForecastPoint } from '@/api/contracts';
import { formatNumber } from '@/lib/utils';
import { Card, CardHeader, CardTitle } from '@/components/ui/card';

interface ForecastMiniCardProps {
  forecast: ForecastPoint[];
}

export function ForecastMiniCard({ forecast }: ForecastMiniCardProps) {
  const maxPred = Math.max(1, ...forecast.map((f) => f.predictedCellsPerMl));
  const chartData = forecast.map((f) => ({
    ...f,
    bandBase: f.lowerBound,
    bandDelta: Math.max(0, f.upperBound - f.lowerBound),
    isPeak: f.predictedCellsPerMl === maxPred,
  }));

  return (
    <Card className="flex h-full flex-col justify-between">
      <div>
        <CardHeader>
          <div>
            <CardTitle>72-hour Forecast</CardTitle>
            <p className="text-[11px] text-[#8A9A95]">
              Projected cells/mL with historical variability band
            </p>
          </div>
          <Link
            to="/forecast"
            className="cyano-pill-tag hover:opacity-85"
            aria-label="Open full 72-hour forecast page"
          >
            <span>+72h band</span>
            <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
          </Link>
        </CardHeader>

        <div className="h-44 w-full min-w-0">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={chartData} margin={{ top: 8, right: 6, left: -16, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E4EFE6" />
              <XAxis
                dataKey="label"
                tick={{ fontSize: 10, fill: '#8A9A95' }}
                axisLine={false}
                tickLine={false}
              />
              <YAxis
                tick={{ fontSize: 10, fill: '#8A9A95' }}
                axisLine={false}
                tickLine={false}
                tickFormatter={(v: number) => `${Math.round(v / 1000)}k`}
              />
              <Tooltip
                contentStyle={{
                  borderRadius: '14px',
                  border: '1px solid #DCEAE0',
                  fontSize: '11px',
                }}
                formatter={(val: unknown, name: string, item: { payload?: { lowerBound?: number; upperBound?: number } }) => {
                  if (name === 'bandDelta' && item?.payload) {
                    return [
                      `${formatNumber(item.payload.lowerBound ?? 0)} •${formatNumber(item.payload.upperBound ?? 0)} cells/mL`,
                      'Scenario range',
                    ];
                  }
                  if (name === 'bandBase') return [null, null] as unknown as [string, string];
                  return [`${formatNumber(Number(val))} cells/mL`, 'Forecast'];
                }}
              />
              <Area
                type="monotone"
                dataKey="bandBase"
                stackId="ci"
                fill="transparent"
                stroke="none"
                legendType="none"
              />
              <Area
                type="monotone"
                dataKey="bandDelta"
                stackId="ci"
                fill="#3B82F6"
                fillOpacity={0.18}
                stroke="#1E3A8A"
                strokeOpacity={0.45}
                strokeDasharray="3 3"
              />
              <Bar dataKey="predictedCellsPerMl" radius={[6, 6, 0, 0]} barSize={16}>
                {chartData.map((item) => (
                  <Cell
                    key={item.label}
                    fill={item.isPeak ? '#1E3A8A' : '#3B82F6'}
                  />
                ))}
              </Bar>
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      </div>

      <p className="mt-2 text-[11px] text-[#5E706A] dark:text-[#96B0A8]">
        Peak forecast: <strong className="text-[#1E3A8A] dark:text-[#93C5FD]">{formatNumber(maxPred)} cells/mL</strong>
      </p>
    </Card>
  );
}
