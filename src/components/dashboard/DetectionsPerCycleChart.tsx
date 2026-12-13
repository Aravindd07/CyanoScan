import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { CycleDetectionPoint } from '@/api/contracts';
import { Card, CardHeader, CardTitle } from '@/components/ui/card';

interface DetectionsPerCycleChartProps {
  cycles: CycleDetectionPoint[];
}

export function DetectionsPerCycleChart({ cycles }: DetectionsPerCycleChartProps) {
  const maxTotal = Math.max(
    1,
    ...cycles.map((c) => c.toxicFlaggedCount + c.nonToxicCount),
  );

  const chartData = cycles.map((c) => {
    const total = c.toxicFlaggedCount + c.nonToxicCount;
    return {
      ...c,
      total,
      isPeak: total === maxTotal,
    };
  });

  const peakCycle = chartData.find((c) => c.isPeak);

  return (
    <Card className="flex h-full flex-col">
      <CardHeader>
        <div>
          <CardTitle>Detections per cycle</CardTitle>
          <p className="text-[11px] text-[#8A9A95]">
            Gas-vesicle flagged vs. non-responsive particles (last 8 cycles)
          </p>
        </div>
        <span className="cyano-pill-tag">
          {peakCycle ? `Peak ${peakCycle.label}` : 'Last 8 cycles'}
        </span>
      </CardHeader>

      <div className="h-52 w-full min-w-0 flex-1">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={chartData} margin={{ top: 8, right: 6, left: -18, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E4EFE6" />
            <XAxis
              dataKey="label"
              tick={{ fontSize: 11, fill: '#8A9A95' }}
              axisLine={false}
              tickLine={false}
            />
            <YAxis
              tick={{ fontSize: 11, fill: '#8A9A95' }}
              axisLine={false}
              tickLine={false}
            />
            <Tooltip
              cursor={{ fill: 'rgba(46, 216, 74, 0.08)' }}
              contentStyle={{
                borderRadius: '14px',
                border: '1px solid #DCEAE0',
                fontSize: '12px',
              }}
              formatter={(value: number, name: string) => [
                `${value} particles`,
                name === 'toxicFlaggedCount' ? 'Flagged Cyano' : 'Other particles / Silt',
              ]}
            />
            <Bar
              dataKey="toxicFlaggedCount"
              stackId="detections"
              radius={[0, 0, 6, 6]}
              name="toxicFlaggedCount"
            >
              {chartData.map((entry) => (
                <Cell
                  key={`cyano-${entry.cycleId}`}
                  fill={entry.isPeak ? '#1E3A8A' : '#3B82F6'}
                />
              ))}
            </Bar>
            <Bar
              dataKey="nonToxicCount"
              stackId="detections"
              radius={[8, 8, 0, 0]}
              name="nonToxicCount"
            >
              {chartData.map((entry) => (
                <Cell
                  key={`non-${entry.cycleId}`}
                  fill={entry.isPeak ? '#3B82F6' : '#B8EBC2'}
                />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#5E706A] dark:text-[#96B0A8]">
        <div className="flex items-center gap-3">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm bg-[#3B82F6]" aria-hidden="true" />
            Flagged Cyano
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm bg-[#B8EBC2]" aria-hidden="true" />
            Other particles / Dirt
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm bg-[#1E3A8A]" aria-hidden="true" />
            Peak Cycle
          </span>
        </div>
        {peakCycle && (
          <span className="font-semibold text-[#1E3A8A] dark:text-[#93C5FD]">
            Peak: {peakCycle.total} particles
          </span>
        )}
      </div>
    </Card>
  );
}
