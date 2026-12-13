import { CheckCircle2, CircleSlash, HelpCircle } from 'lucide-react';
import type { ClassificationSummary, ParticleClass } from '@/api/contracts';
import { cn, formatNumber } from '@/lib/utils';
import { Card, CardHeader, CardTitle } from '@/components/ui/card';

interface ClassificationRecordsCardProps {
  summary: ClassificationSummary;
  onSelectClass?: (particleClass: ParticleClass) => void;
}

export function ClassificationRecordsCard({
  summary,
  onSelectClass,
}: ClassificationRecordsCardProps) {
  const total = Math.max(1, summary.totalCount);
  const rows: Array<{
    key: ParticleClass;
    label: string;
    subtitle: string;
    count: number;
    pct: number;
    icon: typeof CheckCircle2;
    circleBg: string;
    barColor: string;
  }> = [
    {
      key: 'cyano',
      label: 'Cyano',
      subtitle: 'Optical response flagged',
      count: summary.cyanoCount,
      pct: Math.round((summary.cyanoCount / total) * 100),
      icon: CheckCircle2,
      circleBg: 'bg-[#1E3A8A] text-[#3B82F6]',
      barColor: 'bg-[#3B82F6]',
    },
    {
      key: 'non_responsive',
      label: 'Non-responsive',
      subtitle: 'No clear response',
      count: summary.nonResponsiveCount,
      pct: Math.round((summary.nonResponsiveCount / total) * 100),
      icon: CircleSlash,
      circleBg: 'bg-[#E9F1EB] text-[#5E706A] dark:bg-[#1E332C] dark:text-[#A4BAB2]',
      barColor: 'bg-[#1E3A8A] dark:bg-[#4B8B7B]',
    },
    {
      key: 'uncertain',
      label: 'Uncertain',
      subtitle: 'Occluded / borderline shift',
      count: summary.uncertainCount,
      pct: Math.round((summary.uncertainCount / total) * 100),
      icon: HelpCircle,
      circleBg: 'bg-[#FEF6E2] text-[#9A6708] dark:bg-[#3A2E14] dark:text-[#F8CC6B]',
      barColor: 'bg-[#F5B83D]',
    },
  ];

  return (
    <Card className="flex h-full flex-col justify-between">
      <div>
        <CardHeader>
          <CardTitle>Classification Records</CardTitle>
          <span className="cyano-pill-tag">{formatNumber(summary.totalCount)} total</span>
        </CardHeader>

        <div className="space-y-3">
          {rows.map((row) => {
            const Icon = row.icon;
            return (
              <button
                key={row.key}
                type="button"
                onClick={() => onSelectClass?.(row.key)}
                className="w-full rounded-2xl p-2 text-left transition-colors hover:bg-[#F3FBF4] dark:hover:bg-[#19302A]"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div
                      className={cn(
                        'flex h-8 w-8 shrink-0 items-center justify-center rounded-full',
                        row.circleBg,
                      )}
                    >
                      <Icon className="h-4 w-4" aria-hidden="true" />
                    </div>
                    <div className="min-w-0">
                      <p className="truncate text-xs font-semibold text-[#1B2B27] dark:text-[#E6F5EA]">
                        {row.label}
                      </p>
                      <p className="truncate text-[10px] text-[#8A9A95]">
                        {row.subtitle}
                      </p>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="text-sm font-bold text-[#1B2B27] dark:text-[#E6F5EA]">
                      {formatNumber(row.count)}
                    </p>
                    <p className="text-[10px] text-[#8A9A95]">{row.pct}%</p>
                  </div>
                </div>
                <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[#EDF4EE] dark:bg-[#1C322C]">
                  <div
                    className={cn('h-full rounded-full transition-all', row.barColor)}
                    style={{ width: `${Math.min(100, row.pct)}%` }}
                  />
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </Card>
  );
}
