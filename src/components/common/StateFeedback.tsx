import * as React from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  HelpCircle,
  Inbox,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  WifiOff,
} from 'lucide-react';
import type { ParticleClass, RiskLevel, Station } from '@/api/contracts';
import { RISK_VISUAL_META } from '@/config/thresholds';
import { formatRelativeTime } from '@/lib/utils';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';

export function RiskBadge({
  risk,
  showDot = true,
  compact = false,
}: {
  risk: RiskLevel;
  showDot?: boolean;
  compact?: boolean;
}) {
  const meta = RISK_VISUAL_META[risk];
  const Icon =
    risk === 'high' ? ShieldAlert : risk === 'elevated' ? AlertTriangle : ShieldCheck;
  const tone = risk === 'high' ? 'danger' : risk === 'elevated' ? 'warning' : 'green';

  return (
    <Badge tone={tone} aria-label={`Risk status: ${meta.label}`}>
      {showDot && <span className={`h-2 w-2 rounded-full ${meta.dotClass}`} aria-hidden="true" />}
      <Icon className="h-3 w-3 shrink-0" aria-hidden="true" />
      <span>{compact ? meta.shortLabel : meta.label}</span>
    </Badge>
  );
}

export function ParticleClassBadge({ particleClass }: { particleClass: ParticleClass }) {
  if (particleClass === 'cyano') {
    return (
      <Badge tone="green" aria-label="Classification: Cyano (gas-vesicle positive)">
        <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
        <span>Cyano</span>
      </Badge>
    );
  }
  if (particleClass === 'non_responsive') {
    return (
      <Badge tone="neutral" aria-label="Classification: Non-responsive particle">
        <span className="h-2 w-2 rounded-full bg-[#8A9A95]" aria-hidden="true" />
        <span>Non-responsive</span>
      </Badge>
    );
  }
  return (
    <Badge tone="warning" aria-label="Classification: Uncertain particle">
      <HelpCircle className="h-3 w-3" aria-hidden="true" />
      <span>Uncertain</span>
    </Badge>
  );
}

export function ErrorBanner({
  title = 'Failed to load telemetry',
  message,
  onRetry,
}: {
  title?: string;
  message: string;
  onRetry?: () => void;
}) {
  return (
    <div
      role="alert"
      className="flex flex-wrap items-center justify-between gap-3 rounded-[20px] border border-[#E5484D]/35 bg-[#FDECEC] px-4 py-3 text-sm text-[#8F1D21] dark:bg-[#3A191C] dark:text-[#FFB3B6]"
    >
      <div className="flex items-start gap-3">
        <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-[#E5484D]" aria-hidden="true" />
        <div>
          <p className="font-semibold">{title}</p>
          <p className="text-xs opacity-90">{message}</p>
        </div>
      </div>
      {onRetry && (
        <Button variant="outline" size="sm" onClick={onRetry}>
          <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
          Retry
        </Button>
      )}
    </div>
  );
}

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="cyano-card flex flex-col items-center justify-center gap-2 py-12 px-6 text-center">
      <div className="flex h-12 w-12 items-center justify-center rounded-full bg-[#DBEAFE] text-[#1E3A8A] dark:bg-[#193B2C] dark:text-[#93C5FD]">
        <Inbox className="h-6 w-6" aria-hidden="true" />
      </div>
      <h3 className="text-sm font-semibold text-[#1B2B27] dark:text-[#E6F5EA]">{title}</h3>
      <p className="max-w-md text-xs text-[#8A9A95] dark:text-[#96B0A8]">{description}</p>
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}

export function StationOfflineBanner({
  station,
  onBringOnline,
}: {
  station: Station;
  onBringOnline?: () => void;
}) {
  return (
    <div
      role="status"
      aria-live="polite"
      className="flex flex-wrap items-center justify-between gap-3 rounded-[20px] border border-[#F5B83D]/45 bg-[#FEF6E2] px-4 py-3 text-sm text-[#7A5005] dark:border-[#F5B83D]/30 dark:bg-[#332810] dark:text-[#FAD480]"
    >
      <div className="flex items-start gap-3">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#F5B83D]/20 text-[#9A6708] dark:text-[#FAD480]">
          <WifiOff className="h-4 w-4" aria-hidden="true" />
        </div>
        <div>
          <p className="font-semibold">
            Station Offline •{station.name} ({station.code})
          </p>
          <p className="text-xs opacity-90">
            Last telemetry packet received {formatRelativeTime(station.lastSeenAt)}. Displaying last cached cycle; pressure-pulse screening is paused until link recovery.
          </p>
        </div>
      </div>
      {onBringOnline && (
        <Button variant="outline" size="sm" onClick={onBringOnline}>
          Simulate Reconnect
        </Button>
      )}
    </div>
  );
}

export function DashboardSkeleton() {
  return (
    <div className="space-y-5" aria-busy="true" aria-label="Loading dashboard telemetry">
      <Skeleton className="h-32 w-full rounded-[24px]" />
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <Skeleton className="h-72 lg:col-span-5" />
        <Skeleton className="h-72 lg:col-span-4" />
        <div className="space-y-4 lg:col-span-3">
          <Skeleton className="h-24" />
          <Skeleton className="h-20" />
          <Skeleton className="h-24" />
        </div>
      </div>
      <div className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-12">
        <Skeleton className="h-64 xl:col-span-3" />
        <Skeleton className="h-64 xl:col-span-4" />
        <Skeleton className="h-64 xl:col-span-5" />
      </div>
    </div>
  );
}
