import { motion } from 'framer-motion';
import {
  AlertTriangle,
  ChevronDown,
  FlaskConical,
  Play,
  ShieldAlert,
  ShieldCheck,
  WifiOff,
} from 'lucide-react';
import type { Station } from '@/api/contracts';
import { RISK_VISUAL_META } from '@/config/thresholds';
import { cn, formatNumber } from '@/lib/utils';
import { Button } from '@/components/ui/button';

interface ActiveStationBannerProps {
  stations: Station[];
  activeStation: Station;
  onSelectStation: (stationId: string) => void;
  onTriggerPulse: () => void;
  isPulsing: boolean;
}

export function ActiveStationBanner({
  stations,
  activeStation,
  onSelectStation,
  onTriggerPulse,
  isPulsing,
}: ActiveStationBannerProps) {
  return (
    <motion.section
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25 }}
      aria-label="Active monitoring station selector"
      className="relative overflow-hidden rounded-[24px] bg-[#1E3A8A] p-5 text-white shadow-card dark:bg-[#17463A]"
    >
      {/* Decorative subtle organic circles */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -right-10 -top-12 h-44 w-44 rounded-full bg-[#3B82F6]/15 blur-xl"
      />

      <div className="relative flex flex-col gap-4 xl:flex-row xl:items-center xl:justify-between">
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-2.5 py-0.5 text-[11px] font-semibold text-[#A7F3B5]">
              <FlaskConical className="h-3.5 w-3.5" aria-hidden="true" />
              2-Min Chemical-Free Screening
            </span>
            <span className="text-[11px] text-[#CBEAD3]">
              Flags gas-vesicle cyanobacteria · Confirm toxin via ELISA / LC-MS
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-xl font-bold tracking-tight sm:text-2xl">
              Active Station
            </h1>

            <div className="relative">
              <label htmlFor="active-station-select" className="sr-only">
                Select active water monitoring station
              </label>
              <select
                id="active-station-select"
                value={activeStation.id}
                onChange={(e) => onSelectStation(e.target.value)}
                className="h-9 appearance-none rounded-xl border border-white/20 bg-white/15 pl-3 pr-9 text-xs font-semibold text-white backdrop-blur-xs focus:outline-none focus:ring-2 focus:ring-[#3B82F6]"
              >
                {stations.map((st) => (
                  <option
                    key={st.id}
                    value={st.id}
                    className="bg-[#1E3A8A] text-white"
                  >
                    {st.name} •{st.locationLabel} ({st.status === 'offline' ? 'Offline' : RISK_VISUAL_META[st.riskLevel].shortLabel})
                  </option>
                ))}
              </select>
              <ChevronDown
                className="pointer-events-none absolute right-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#A7F3B5]"
                aria-hidden="true"
              />
            </div>

            <Button
              variant="primary"
              size="sm"
              onClick={onTriggerPulse}
              disabled={isPulsing || activeStation.status === 'offline'}
              title={
                activeStation.status === 'offline'
                  ? 'Station is offline'
                  : 'Run an immediate optical pressure-pulse cycle'
              }
            >
              <Play className="h-3.5 w-3.5" aria-hidden="true" />
              {isPulsing ? 'Pulsing...' : 'Run Pulse Cycle'}
            </Button>
          </div>
        </div>

        {/* 4 Station Chips with risk-colored dots + explicit icon/text */}
        <div
          className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4 xl:flex xl:flex-wrap"
          role="group"
          aria-label="Reservoir station quick switch chips"
        >
          {stations.slice(0, 4).map((st) => {
            const isSelected = st.id === activeStation.id;
            const isOffline = st.status === 'offline';
            const meta = RISK_VISUAL_META[st.riskLevel];
            const RiskIcon = isOffline
              ? WifiOff
              : st.riskLevel === 'high'
                ? ShieldAlert
                : st.riskLevel === 'elevated'
                  ? AlertTriangle
                  : ShieldCheck;

            return (
              <button
                key={st.id}
                type="button"
                onClick={() => onSelectStation(st.id)}
                aria-pressed={isSelected}
                className={cn(
                  'flex items-center gap-2.5 rounded-2xl px-3.5 py-2 text-left transition-all',
                  isSelected
                    ? 'bg-white text-[#1B2B27] shadow-md'
                    : 'bg-white/10 text-white hover:bg-white/20',
                )}
              >
                <span
                  className={cn(
                    'h-2.5 w-2.5 shrink-0 rounded-full',
                    isOffline ? 'bg-[#8A9A95]' : meta.dotClass,
                  )}
                  aria-hidden="true"
                />
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="truncate text-xs font-semibold">
                      {st.name}
                    </span>
                    <RiskIcon
                      className={cn(
                        'h-3 w-3 shrink-0',
                        isOffline
                          ? 'text-[#8A9A95]'
                          : isSelected
                            ? 'text-[#1E3A8A]'
                            : 'text-[#A7F3B5]',
                      )}
                      aria-hidden="true"
                    />
                  </div>
                  <p
                    className={cn(
                      'text-[10px]',
                      isSelected ? 'text-[#5E706A]' : 'text-[#CBEAD3]',
                    )}
                  >
                    {isOffline
                      ? 'Offline'
                      : `${meta.shortLabel} · ${formatNumber(st.currentCellsPerMl)}/mL`}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </motion.section>
  );
}
