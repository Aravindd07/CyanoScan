import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, FlaskConical, Gauge, PlayCircle, ShieldCheck } from 'lucide-react';
import { cyanoscanApi, queryKeys } from '@/api/client';
import { formatTimestamp } from '@/lib/utils';
import { Card, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { ErrorBanner } from '@/components/common/StateFeedback';

export function CalibrationPage() {
  const queryClient = useQueryClient();

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: queryKeys.calibration,
    queryFn: cyanoscanApi.fetchCalibration,
  });

  const selfCheckMutation = useMutation({
    mutationFn: cyanoscanApi.runCalibrationSelfCheck,
    onSuccess: (updated) => {
      queryClient.setQueryData(queryKeys.calibration, updated);
    },
  });

  if (isLoading && !data) {
    return <Skeleton className="h-96 w-full" />;
  }

  if (error || !data) {
    return (
      <ErrorBanner
        title="Calibration records unavailable"
        message={error instanceof Error ? error.message : 'Unable to fetch calibration status'}
        onRetry={() => refetch()}
      />
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-[#0F172A] dark:text-[#E2E8F0]">
            Optical &amp; Pressure-Pulse Calibration
          </h1>
          <p className="text-xs text-[#64748B]">
            Simulant verification, drift tracking, and empirical Δbrightness signature measurement
          </p>
        </div>

        <Button
          variant="primary"
          size="md"
          disabled={selfCheckMutation.isPending}
          onClick={() => selfCheckMutation.mutate()}
        >
          <PlayCircle className="h-4 w-4" aria-hidden="true" />
          {selfCheckMutation.isPending ? 'Running Self-Check...' : 'Run Self-Check'}
        </Button>
      </div>

      {/* Drift Summary Cards */}
      <div className="grid grid-cols-1 gap-5 md:grid-cols-3">
        <Card>
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[#64748B]">Calibration Health</span>
            <Badge tone={data.overallStatus === 'healthy' ? 'green' : 'warning'}>
              <ShieldCheck className="h-3 w-3" />
              {data.overallStatus.replace('_', ' ')}
            </Badge>
          </div>
          <p className="mt-2 text-2xl font-bold text-[#0F172A] dark:text-[#E2E8F0]">
            Reference check
          </p>
          <p className="mt-1 text-[11px] text-[#64748B]">
            Last check: {formatTimestamp(data.lastCheckedAt)}
          </p>
        </Card>

        <Card>
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[#64748B]">Optical Drift</span>
            <Gauge className="h-4 w-4 text-[#3B82F6]" />
          </div>
          <p className="mt-2 text-2xl font-bold text-[#0F172A] dark:text-[#E2E8F0]">
            {data.opticalDriftPct.toFixed(2)}%
          </p>
          <p className="mt-1 text-[11px] text-[#64748B]">
            Tolerance: &lt; 2.5% baseline illumination shift
          </p>
        </Card>

        <Card>
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[#64748B]">Pressure Pulse Drift</span>
            <CheckCircle2 className="h-4 w-4 text-[#3B82F6]" />
          </div>
          <p className="mt-2 text-2xl font-bold text-[#0F172A] dark:text-[#E2E8F0]">
            ±{Math.abs(data.pulseDriftKpa).toFixed(1)} kPa
          </p>
          <p className="mt-1 text-[11px] text-[#64748B]">
            Simulated pressure reference
          </p>
        </Card>
      </div>

      {/* Experimental Signature Notice */}
      <Card className="border-l-4 border-l-[#3B82F6]">
        <div className="flex items-start gap-3">
          <FlaskConical className="mt-0.5 h-5 w-5 shrink-0 text-[#1E3A8A] dark:text-[#3B82F6]" />
          <div className="space-y-1 text-xs">
            <h2 className="font-semibold text-[#0F172A] dark:text-[#E2E8F0]">
              Experimental Brightness-Change Protocol
            </h2>
            <p className="leading-relaxed text-[#475569] dark:text-[#94A3B8]">
              {data.experimentalSignatureNote}
            </p>
          </div>
        </div>
      </Card>

      {/* Calibration History Table */}
      <Card className="overflow-hidden p-0">
        <CardHeader className="px-5 pt-5">
          <CardTitle>Calibration &amp; Validation History</CardTitle>
          <span className="cyano-pill-tag">{data.runs.length} runs</span>
        </CardHeader>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-[11px] font-semibold uppercase tracking-wide text-[#475569] dark:border-[#1E3356] dark:bg-[#0B1526] dark:text-[#94A3B8]">
              <tr>
                <th className="px-4 py-3">Run ID</th>
                <th className="px-4 py-3">Timestamp</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Optical Drift</th>
                <th className="px-4 py-3">Pulse (kPa)</th>
                <th className="px-4 py-3">Measured ΔBrightness</th>
                <th className="px-4 py-3">Recovery %</th>
                <th className="px-4 py-3">Validation Stage</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0] dark:divide-[#1E3356]">
              {data.runs.map((run) => (
                <tr key={run.id}>
                  <td className="px-4 py-3 font-semibold">{run.id}</td>
                  <td className="px-4 py-3 text-[#64748B]">{formatTimestamp(run.timestamp)}</td>
                  <td className="px-4 py-3">
                    <Badge tone={run.status === 'passed' ? 'green' : 'warning'}>
                      {run.status.replace('_', ' ')}
                    </Badge>
                  </td>
                  <td className="px-4 py-3">{run.opticalDriftPct}%</td>
                  <td className="px-4 py-3">{run.pulsePressureKpa} kPa</td>
                  <td className="px-4 py-3 font-semibold text-[#1E3A8A] dark:text-[#93C5FD]">
                    {run.measuredDeltaBrightnessPct}%
                  </td>
                  <td className="px-4 py-3">{run.simulantRecoveryPct}%</td>
                  <td className="px-4 py-3 capitalize">
                    {run.labProtocolStage.replace(/_/g, ' ')}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
