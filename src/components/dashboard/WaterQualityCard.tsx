import { Droplets, Sun, Thermometer, Waves } from 'lucide-react';
import type { WaterQualityMetric } from '@/api/contracts';
import { cn } from '@/lib/utils';
import { Card, CardHeader, CardTitle } from '@/components/ui/card';

interface WaterQualityCardProps {
  metrics: WaterQualityMetric[];
}

const METRIC_ICONS = {
  temperatureC: Thermometer,
  turbidityNtu: Waves,
  ph: Droplets,
  lightPar: Sun,
};

export function WaterQualityCard({ metrics }: WaterQualityCardProps) {
  return (
    <Card className="flex h-full flex-col justify-between">
      <div>
        <CardHeader>
          <CardTitle>Water Quality</CardTitle>
          <span className="cyano-pill-tag">{metrics.length} probes</span>
        </CardHeader>

        <div className="space-y-3.5">
          {metrics.map((m) => {
            const Icon = METRIC_ICONS[m.key];
            const pct = Math.max(
              4,
              Math.min(100, Math.round(((m.value - m.min) / (m.max - m.min)) * 100)),
            );

            return (
              <div key={m.key} className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <div className="flex items-center gap-2">
                    <div className="flex h-6 w-6 items-center justify-center rounded-full bg-[#1E3A8A] text-[#3B82F6]">
                      <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                    </div>
                    <span className="font-medium text-[#1B2B27] dark:text-[#E6F5EA]">
                      {m.label}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-[#1B2B27] dark:text-[#E6F5EA]">
                      {m.value} {m.unit}
                    </span>
                    <span
                      className={cn(
                        'rounded-full px-1.5 py-0.5 text-[10px] font-semibold',
                        m.status === 'optimal'
                          ? 'bg-[#DBEAFE] text-[#1E3A8A] dark:bg-[#193B2C] dark:text-[#93C5FD]'
                          : m.status === 'watch'
                            ? 'bg-[#FEF6E2] text-[#9A6708] dark:bg-[#3A2E14] dark:text-[#F8CC6B]'
                            : 'bg-[#FDECEC] text-[#B42328] dark:bg-[#3E1B1D] dark:text-[#FF8C90]',
                      )}
                    >
                      {m.status}
                    </span>
                  </div>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-[#1E3A8A]/15 dark:bg-[#1E3A8A]/40">
                  <div
                    className={cn(
                      'h-full rounded-full transition-all duration-500',
                      m.status === 'alert'
                        ? 'bg-[#E5484D]'
                        : m.status === 'watch'
                          ? 'bg-[#F5B83D]'
                          : 'bg-[#3B82F6]',
                    )}
                    style={{ width: `${pct}%` }}
                    role="progressbar"
                    aria-valuenow={m.value}
                    aria-valuemin={m.min}
                    aria-valuemax={m.max}
                    aria-label={`${m.label}: ${m.value} ${m.unit}`}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </Card>
  );
}
