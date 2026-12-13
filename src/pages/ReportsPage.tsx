import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Download, FileSpreadsheet, FileText, MapPin, Printer } from 'lucide-react';
import { cyanoscanApi, queryKeys } from '@/api/client';
import { useStations } from '@/hooks/useStation';
import { formatNumber, formatTimestamp } from '@/lib/utils';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState, ErrorBanner, RiskBadge } from '@/components/common/StateFeedback';

export function ReportsPage() {
  const { data: stations = [] } = useStations();
  const [stationId, setStationId] = useState('all');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');

  const { data: rows = [], isLoading, error, refetch } = useQuery({
    queryKey: queryKeys.reports({ stationId, fromDate, toDate }),
    queryFn: () => cyanoscanApi.fetchReports({ stationId, fromDate, toDate }),
  });

  const download = (format: string) => {
    const query = new URLSearchParams({ format });
    if (fromDate) query.set('from', fromDate);
    if (toDate) query.set('to', toDate);
    window.location.assign('/api/v1/reports/' + encodeURIComponent(stationId) + '?' + query);
  };
  const handleExportCsv = () => download('csv');
  const handleExportPdf = () => download('pdf');

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-[#1B2B27] dark:text-[#E6F5EA]">
            Screening Reports &amp; GPS Audit Log
          </h1>
          <p className="text-xs text-[#8A9A95]">
            Export timestamped screening logs with GPS coordinates and ELISA/LC-MS confirmation tracking
          </p>
        </div>

        <div className="no-print flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={handleExportCsv}
            disabled={rows.length === 0}
          >
            <FileSpreadsheet className="h-3.5 w-3.5" aria-hidden="true" />
            Export CSV
          </Button>
          <Button
            variant="default"
            size="sm"
            onClick={handleExportPdf}
            disabled={rows.length === 0}
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            Export PDF
          </Button>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => window.print()}
          >
            <Printer className="h-3.5 w-3.5" aria-hidden="true" />
            Print
          </Button>
        </div>
      </div>

      {/* Filters */}
      <Card className="no-print p-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <label className="space-y-1 text-xs">
            <span className="font-medium text-[#5E706A] dark:text-[#96B0A8]">Station</span>
            <select
              value={stationId}
              onChange={(e) => setStationId(e.target.value)}
              className="h-9 w-full rounded-xl border border-[#DCEAE0] bg-white px-3 text-xs font-medium text-[#1B2B27] dark:border-[#244139] dark:bg-[#0F1E1A] dark:text-[#E6F5EA]"
            >
              <option value="all">All Stations</option>
              {stations.map((st) => (
                <option key={st.id} value={st.id}>
                  {st.name}
                </option>
              ))}
            </select>
          </label>
          <label className="space-y-1 text-xs">
            <span className="font-medium text-[#5E706A] dark:text-[#96B0A8]">From Date</span>
            <Input
              type="date"
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
            />
          </label>
          <label className="space-y-1 text-xs">
            <span className="font-medium text-[#5E706A] dark:text-[#96B0A8]">To Date</span>
            <Input
              type="date"
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
            />
          </label>
        </div>
      </Card>

      <div className="rounded-2xl bg-[#EFF6FF] p-3.5 text-xs text-[#1E3A8A] dark:bg-[#193B2C] dark:text-[#CBEAD3]">
        <FileText className="mr-1.5 inline h-4 w-4" aria-hidden="true" />
        <strong>Honest Scope Notice:</strong> Optical screening identifies gas-vesicle-bearing cyanobacteria as potential toxin producers. Flagged events require ELISA or LC-MS confirmation before regulatory toxin reporting.
      </div>

      {error && (
        <ErrorBanner
          title="Could not generate report rows"
          message={error instanceof Error ? error.message : 'Unexpected error'}
          onRetry={() => refetch()}
        />
      )}

      {isLoading ? (
        <Skeleton className="h-64 w-full" />
      ) : rows.length === 0 ? (
        <EmptyState
          title="No screening cycles in selected date range"
          description="Expand the date range or switch station selection to inspect archived cycles."
        />
      ) : (
        <Card className="overflow-hidden p-0">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#E5EFE7] bg-[#F8FAFC] text-[11px] font-semibold uppercase tracking-wide text-[#5E706A] dark:border-[#223B34] dark:bg-[#0F1E1A] dark:text-[#96B0A8]">
                <tr>
                  <th className="px-4 py-3">Timestamp</th>
                  <th className="px-4 py-3">Station</th>
                  <th className="px-4 py-3">Cycle ID</th>
                  <th className="px-4 py-3">GPS Coordinates</th>
                  <th className="px-4 py-3">Cells/mL</th>
                  <th className="px-4 py-3">Flagged %</th>
                  <th className="px-4 py-3">Pulse %</th>
                  <th className="px-4 py-3">Risk</th>
                  <th className="px-4 py-3">Lab Confirmation</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EDF5EE] dark:divide-[#203630]">
                {rows.map((r) => (
                  <tr key={`${r.stationId}-${r.cycleId}`}>
                    <td className="px-4 py-3 whitespace-nowrap">{formatTimestamp(r.timestamp)}</td>
                    <td className="px-4 py-3 font-medium">{r.stationName}</td>
                    <td className="px-4 py-3 font-mono">{r.cycleId}</td>
                    <td className="px-4 py-3 font-mono text-[11px] text-[#5E706A] dark:text-[#96B0A8]">
                      <MapPin className="mr-1 inline h-3 w-3 text-[#3B82F6]" />
                      {r.latitude != null && r.longitude != null
                        ? `${r.latitude.toFixed(4)}, ${r.longitude.toFixed(4)}`
                        : '—'}
                    </td>
                    <td className="px-4 py-3 font-semibold">
                      {r.cellsPerMl != null ? formatNumber(r.cellsPerMl) : '—'}
                    </td>
                    <td className="px-4 py-3">
                      {r.toxicFractionPct != null ? `${r.toxicFractionPct.toFixed(1)}%` : '—'}
                    </td>
                    <td className="px-4 py-3">
                      {r.pulseSuccessPct != null ? `${r.pulseSuccessPct.toFixed(1)}%` : '—'}
                    </td>
                    <td className="px-4 py-3">
                      {r.riskLevel ? <RiskBadge risk={r.riskLevel} compact /> : '—'}
                    </td>
                    <td className="px-4 py-3">
                      <Badge
                        tone={
                          r.labConfirmation === 'confirmed_microcystin'
                            ? 'danger'
                            : r.labConfirmation === 'pending_elisa'
                              ? 'warning'
                              : 'neutral'
                        }
                      >
                        {r.labConfirmation.replace(/_/g, ' ')}
                      </Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </div>
  );
}
