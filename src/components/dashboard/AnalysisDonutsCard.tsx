import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts';
import { Card, CardHeader, CardTitle } from '@/components/ui/card';

interface DonutGaugeProps {
  title: string;
  subtitle: string;
  tag: string;
  valuePct: number;
  primaryLabel: string;
  secondaryLabel: string;
  footerNote: string;
}

function SingleDonutCard({
  title,
  subtitle,
  tag,
  valuePct,
  primaryLabel,
  secondaryLabel,
  footerNote,
}: DonutGaugeProps) {
  const clamped = Math.max(0, Math.min(100, valuePct));
  const data = [
    { name: primaryLabel, value: clamped },
    { name: secondaryLabel, value: Number((100 - clamped).toFixed(1)) },
  ];

  return (
    <Card className="flex h-full flex-col justify-between">
      <div>
        <CardHeader>
          <div>
            <CardTitle>{title}</CardTitle>
            <p className="text-[11px] text-[#8A9A95]">{subtitle}</p>
          </div>
          <span className="cyano-pill-tag">{tag}</span>
        </CardHeader>

        <div className="relative mx-auto h-36 w-36">
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie
                data={data}
                dataKey="value"
                innerRadius={44}
                outerRadius={60}
                startAngle={90}
                endAngle={-270}
                stroke="none"
                paddingAngle={2}
              >
                <Cell fill="#3B82F6" />
                <Cell fill="#1E3A8A" />
              </Pie>
              <Tooltip
                formatter={(v: number, name: string) => [`${v}%`, name]}
                contentStyle={{
                  borderRadius: '12px',
                  border: '1px solid #DCEAE0',
                  fontSize: '11px',
                }}
              />
            </PieChart>
          </ResponsiveContainer>
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
            <span className="text-xl font-bold text-[#1B2B27] dark:text-[#E6F5EA]">
              {clamped.toFixed(1)}%
            </span>
            <span className="text-[10px] text-[#8A9A95]">{primaryLabel}</span>
          </div>
        </div>
      </div>

      <div className="mt-2 space-y-1.5 border-t border-[#EDF5EE] pt-2.5 text-[11px] dark:border-[#223B34]">
        <div className="flex items-center justify-between text-[#5E706A] dark:text-[#96B0A8]">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-[#3B82F6]" aria-hidden="true" />
            {primaryLabel}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-[#1E3A8A]" aria-hidden="true" />
            {secondaryLabel}
          </span>
        </div>
        <p className="text-[10px] text-[#8A9A95]">{footerNote}</p>
      </div>
    </Card>
  );
}

interface AnalysisDonutsPairProps {
  toxicFractionPct: number;
  modelConfidencePct: number;
}

export function AnalysisDonutsPair({
  toxicFractionPct,
  modelConfidencePct,
}: AnalysisDonutsPairProps) {
  return (
    <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
      <SingleDonutCard
        title="Flagged fraction %"
        subtitle="Gas-vesicle flagged share"
        tag="Potential toxin"
        valuePct={toxicFractionPct}
        primaryLabel="Flagged Cyano"
        secondaryLabel="Other particles"
        footerNote="Flagged fraction indicates potential toxin producers; ELISA/LC-MS confirms toxin."
      />
      <SingleDonutCard
        title="Demo confidence %"
        subtitle="Pre/post classifier certainty"
        tag="Vision + Δvz"
        valuePct={modelConfidencePct}
        primaryLabel="Confident"
        secondaryLabel="Margin"
        footerNote="Measured across brightness shift, contrast change, and sinking delta."
      />
    </div>
  );
}
