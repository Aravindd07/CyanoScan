import { Activity, Gauge, Zap } from 'lucide-react';
import { Line, LineChart, ResponsiveContainer, Tooltip, YAxis } from 'recharts';
import type { LiveTelemetryPoint, RiskLevel } from '@/api/contracts';
import { RISK_VISUAL_META } from '@/config/thresholds';
import { formatNumber } from '@/lib/utils';
import { Card } from '@/components/ui/card';
import { RiskBadge } from '@/components/common/StateFeedback';

interface RightStatusColumnProps {
  riskLevel: RiskLevel;
  riskScore: number;
  pulseSuccessPct: number;
  pulsePressureKpa: number;
  pulseDurationMs: number;
  liveCellsPerMl: number;
  liveSeries: LiveTelemetryPoint[];
  latestCycleId: string;
}

export function RightStatusColumn({
  riskLevel,
  riskScore,
  pulseSuccessPct,
  pulsePressureKpa,
  pulseDurationMs,
  liveCellsPerMl,
  liveSeries,
  latestCycleId,
}: RightStatusColumnProps) {
  const riskMeta = RISK_VISUAL_META[riskLevel];
  const clampedScore = Math.max(0, Math.min(100, riskScore));
  const arcLength = 125.66; // pi * r for r=40
  const dashOffset = arcLength * (1 - clampedScore / 100);

  return (
    <div className="flex h-full flex-col gap-4">
      {/* Risk Level Gauge Card */}
      <Card className="p-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-full bg-[#1E3A8A] text-white">
              <Gauge className="h-4 w-4 text-[#3B82F6]" aria-hidden="true" />
            </div>
            <div>
              <h2 className="text-[14px] font-semibold text-[#1B2B27] dark:text-[#E6F5EA]">
                Risk Level
              </h2>
              <p className="text-[11px] text-[#8A9A95]">Screening index</p>
            </div>
          </div>
          <RiskBadge risk={riskLevel} compact />
        </div>

        <div className="mt-2 flex items-center justify-between gap-3">
          <svg
            viewBox="0 0 100 58"
            className="h-14 w-28 shrink-0"
            role="img"
            aria-label={`Risk score ${clampedScore} out of 100 (${riskMeta.label})`}
          >
            <path
              d="M 10 50 A 40 40 0 0 1 90 50"
              fill="none"
              stroke="#E5EFE7"
              strokeWidth="9"
              strokeLinecap="round"
            />
            <path
              d="M 10 50 A 40 40 0 0 1 90 50"
              fill="none"
              stroke={riskMeta.color}
              strokeWidth="9"
              strokeLinecap="round"
              strokeDasharray={arcLength}
              strokeDashoffset={dashOffset}
            />
            <text
              x="50"
              y="48"
              textAnchor="middle"
              className="fill-[#1B2B27] dark:fill-[#E6F5EA]"
              fontSize="15"
              fontWeight="700"
            >
              {clampedScore}
            </text>
          </svg>
          <p className="text-[11px] leading-snug text-[#5E706A] dark:text-[#96B0A8]">
            {riskMeta.description}
          </p>
        </div>
      </Card>

      {/* Pulse Success Card */}
      <Card className="p-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-full bg-[#1E3A8A] text-white">
              <Zap className="h-4 w-4 text-[#3B82F6]" aria-hidden="true" />
            </div>
            <div>
              <h2 className="text-[14px] font-semibold text-[#1B2B27] dark:text-[#E6F5EA]">
                Pulse Success
              </h2>
              <p className="text-[11px] text-[#8A9A95]">
                {pulsePressureKpa} kPa · {pulseDurationMs} ms pulse
              </p>
            </div>
          </div>
          <span className="text-xl font-bold text-[#1B2B27] dark:text-[#E6F5EA]">
            {pulseSuccessPct.toFixed(1)}%
          </span>
        </div>

        <div className="mt-3 h-2.5 w-full overflow-hidden rounded-full bg-[#1E3A8A]/15 dark:bg-[#1E3A8A]/40">
          <div
            className="h-full rounded-full bg-[#3B82F6] transition-all duration-500"
            style={{ width: `${Math.min(100, Math.max(0, pulseSuccessPct))}%` }}
            role="progressbar"
            aria-valuenow={Math.round(pulseSuccessPct)}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label="Pressure pulse vesicle collapse capture rate"
          />
        </div>
      </Card>

      {/* Live cells/mL Card with Animated WebSocket Line */}
      <Card className="flex flex-1 flex-col justify-between p-4">
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="flex items-center gap-1.5">
              <Activity className="h-4 w-4 text-[#3B82F6]" aria-hidden="true" />
              <h2 className="text-[14px] font-semibold text-[#1B2B27] dark:text-[#E6F5EA]">
                Live cells/mL
              </h2>
            </div>
            <p className="mt-1 text-[30px] font-bold leading-tight tracking-tight text-[#1B2B27] dark:text-[#E6F5EA]">
              {formatNumber(liveCellsPerMl)}
            </p>
          </div>
          <span className="cyano-pill-tag">{latestCycleId}</span>
        </div>

        <div className="mt-2 h-16 w-full min-w-0">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={liveSeries} margin={{ top: 4, right: 4, left: 4, bottom: 2 }}>
              <YAxis domain={['auto', 'auto']} hide />
              <Tooltip
                contentStyle={{
                  borderRadius: '12px',
                  border: '1px solid #DCEAE0',
                  fontSize: '11px',
                }}
                formatter={(val: number) => [`${formatNumber(val)} cells/mL`, 'Live']}
                labelFormatter={(label) => `Time ${label}`}
              />
              <Line
                type="monotone"
                dataKey="cellsPerMl"
                stroke="#3B82F6"
                strokeWidth={2.6}
                dot={false}
                isAnimationActive={true}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </Card>
    </div>
  );
}
