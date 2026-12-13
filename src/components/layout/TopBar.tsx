import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  Bell,
  LayoutGrid,
  Menu,
  Moon,
  Radio,
  Rows3,
  Search,
  Sun,
  User,
  WifiOff,
} from 'lucide-react';
import { cyanoscanApi, queryKeys } from '@/api/client';
import { cn, formatRelativeTime } from '@/lib/utils';
import { useAppStore } from '@/store/useAppStore';
import { RiskBadge } from '@/components/common/StateFeedback';

interface TopBarProps {
  onReconnectWs: () => void;
}

export function TopBar({ onReconnectWs }: TopBarProps) {
  const navigate = useNavigate();
  const [searchOpen, setSearchOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const searchBoxRef = useRef<HTMLDivElement>(null);

  const searchQuery = useAppStore((s) => s.searchQuery);
  const setSearchQuery = useAppStore((s) => s.setSearchQuery);
  const setSelectedStationId = useAppStore((s) => s.setSelectedStationId);
  const setDrawerParticleId = useAppStore((s) => s.setDrawerParticleId);
  const theme = useAppStore((s) => s.theme);
  const toggleTheme = useAppStore((s) => s.toggleTheme);
  const viewDensity = useAppStore((s) => s.viewDensity);
  const setViewDensity = useAppStore((s) => s.setViewDensity);
  const wsStatus = useAppStore((s) => s.wsStatus);
  const setSidebarOpenMobile = useAppStore((s) => s.setSidebarOpenMobile);

  const { data: searchResults } = useQuery({
    queryKey: queryKeys.search(searchQuery),
    queryFn: () => cyanoscanApi.globalSearch(searchQuery),
    enabled: searchQuery.trim().length >= 2,
    staleTime: 5_000,
  });

  const { data: alerts = [] } = useQuery({
    queryKey: queryKeys.alerts(),
    queryFn: () => cyanoscanApi.fetchAlerts(),
    staleTime: 10_000,
  });
  const unacknowledged = alerts.filter((a) => !a.acknowledged);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (searchBoxRef.current && !searchBoxRef.current.contains(e.target as Node)) {
        setSearchOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const hasSearchHits =
    searchResults &&
    (searchResults.stations.length > 0 ||
      searchResults.particles.length > 0 ||
      searchResults.cycles.length > 0);

  return (
    <header className="no-print flex flex-wrap items-center justify-between gap-3">
      {/* Left: Mobile Menu + Global Search */}
      <div className="flex flex-1 items-center gap-2.5 min-w-[220px]">
        <button
          type="button"
          onClick={() => setSidebarOpenMobile(true)}
          className="flex h-10 w-10 items-center justify-center rounded-full bg-white text-[#1B2B27] shadow-card dark:bg-[#132420] dark:text-[#E6F5EA] lg:hidden"
          aria-label="Open navigation menu"
        >
          <Menu className="h-5 w-5" />
        </button>

        <div ref={searchBoxRef} className="relative flex-1 max-w-md">
          <Search
            className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8A9A95]"
            aria-hidden="true"
          />
          <input
            type="search"
            value={searchQuery}
            onFocus={() => setSearchOpen(true)}
            onChange={(e) => {
              setSearchQuery(e.target.value);
              setSearchOpen(true);
            }}
            placeholder="Search station, cycle ID, or particle..."
            aria-label="Global search for stations, cycles, or particles"
            className="h-10 w-full rounded-full bg-white pl-10 pr-4 text-sm text-[#1B2B27] shadow-card placeholder:text-[#8A9A95] focus:outline-none focus:ring-2 focus:ring-[#3B82F6] dark:bg-[#132420] dark:text-[#E6F5EA] dark:border dark:border-[#1E362F]"
          />

          {searchOpen && searchQuery.trim().length >= 2 && (
            <div
              role="region"
              aria-label="Search results"
              className="absolute left-0 right-0 top-12 z-40 rounded-2xl border border-[#DCEAE0] bg-white p-3 shadow-xl dark:border-[#244139] dark:bg-[#132420]"
            >
              {!hasSearchHits ? (
                <p className="py-3 text-center text-xs text-[#8A9A95]">
                  No stations, cycles, or particles matched "{searchQuery}".
                </p>
              ) : (
                <div className="space-y-3 max-h-80 overflow-y-auto text-xs">
                  {searchResults.stations.length > 0 && (
                    <div>
                      <p className="mb-1 px-2 text-[10px] font-semibold uppercase tracking-wider text-[#8A9A95]">
                        Stations
                      </p>
                      {searchResults.stations.map((st) => (
                        <button
                          key={st.id}
                          type="button"
                          onClick={() => {
                            setSelectedStationId(st.id);
                            setSearchOpen(false);
                            navigate('/');
                          }}
                          className="flex w-full items-center justify-between rounded-xl px-2.5 py-2 text-left hover:bg-[#EFF6FF] dark:hover:bg-[#1B332C]"
                        >
                          <span className="font-medium text-[#1B2B27] dark:text-[#E6F5EA]">
                            {st.name} · <span className="text-[#8A9A95]">{st.code}</span>
                          </span>
                          <RiskBadge risk={st.riskLevel} compact />
                        </button>
                      ))}
                    </div>
                  )}

                  {searchResults.cycles.length > 0 && (
                    <div>
                      <p className="mb-1 px-2 text-[10px] font-semibold uppercase tracking-wider text-[#8A9A95]">
                        Cycles
                      </p>
                      {searchResults.cycles.map((c) => (
                        <button
                          key={c.cycleId}
                          type="button"
                          onClick={() => {
                            setSelectedStationId(c.stationId);
                            setSearchOpen(false);
                            navigate('/particles');
                          }}
                          className="flex w-full items-center justify-between rounded-xl px-2.5 py-2 text-left hover:bg-[#EFF6FF] dark:hover:bg-[#1B332C]"
                        >
                          <span className="font-medium text-[#1B2B27] dark:text-[#E6F5EA]">
                            {c.cycleId} ({c.stationName})
                          </span>
                          <span className="text-[#1E3A8A] dark:text-[#93C5FD]">
                            {c.cellsPerMl.toLocaleString()} cells/mL
                          </span>
                        </button>
                      ))}
                    </div>
                  )}

                  {searchResults.particles.length > 0 && (
                    <div>
                      <p className="mb-1 px-2 text-[10px] font-semibold uppercase tracking-wider text-[#8A9A95]">
                        Particles
                      </p>
                      {searchResults.particles.map((pt) => (
                        <button
                          key={pt.id}
                          type="button"
                          onClick={() => {
                            setDrawerParticleId(pt.id);
                            setSearchOpen(false);
                            navigate('/particles');
                          }}
                          className="flex w-full items-center justify-between rounded-xl px-2.5 py-2 text-left hover:bg-[#EFF6FF] dark:hover:bg-[#1B332C]"
                        >
                          <span className="font-medium text-[#1B2B27] dark:text-[#E6F5EA]">
                            {pt.id} · {pt.speciesGroup}
                          </span>
                          <span className="text-[#8A9A95]">{pt.cycleId}</span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Right: WebSocket Live Status, View Toggles, Theme Toggle, Notifications, Avatar */}
      <div className="flex items-center gap-2">
        {/* Live WS Status Pill */}
        <button
          type="button"
          onClick={onReconnectWs}
          title="Click to reconnect WebSocket telemetry stream"
          aria-label={`Telemetry stream status: ${wsStatus}`}
          className={cn(
            'hidden sm:inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[11px] font-semibold shadow-card transition-colors',
            wsStatus === 'connected'
              ? 'bg-white text-[#1E3A8A] dark:bg-[#132420] dark:text-[#93C5FD]'
              : 'bg-[#FEF6E2] text-[#9A6708] dark:bg-[#332810] dark:text-[#FAD480]',
          )}
        >
          {wsStatus === 'connected' ? (
            <>
              <Radio className="h-3.5 w-3.5 text-[#3B82F6] animate-pulse" aria-hidden="true" />
              <span>Live WS</span>
            </>
          ) : (
            <>
              <WifiOff className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{wsStatus === 'reconnecting' ? 'Reconnecting' : 'Connecting'}</span>
            </>
          )}
        </button>

        {/* View-density Toggle Icons */}
        <div
          className="hidden md:flex items-center rounded-full bg-white p-1 shadow-card dark:bg-[#132420]"
          role="group"
          aria-label="Dashboard card density"
        >
          <button
            type="button"
            onClick={() => setViewDensity('comfortable')}
            aria-label="Comfortable grid view"
            aria-pressed={viewDensity === 'comfortable'}
            className={cn(
              'flex h-8 w-8 items-center justify-center rounded-full transition-colors',
              viewDensity === 'comfortable'
                ? 'bg-[#1E3A8A] text-white dark:bg-[#3B82F6] dark:text-[#0E1E19]'
                : 'text-[#8A9A95] hover:text-[#1B2B27]',
            )}
          >
            <LayoutGrid className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => setViewDensity('compact')}
            aria-label="Compact density view"
            aria-pressed={viewDensity === 'compact'}
            className={cn(
              'flex h-8 w-8 items-center justify-center rounded-full transition-colors',
              viewDensity === 'compact'
                ? 'bg-[#1E3A8A] text-white dark:bg-[#3B82F6] dark:text-[#0E1E19]'
                : 'text-[#8A9A95] hover:text-[#1B2B27]',
            )}
          >
            <Rows3 className="h-4 w-4" />
          </button>
        </div>

        {/* Light / Dark Theme Toggle */}
        <button
          type="button"
          onClick={toggleTheme}
          aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
          className="flex h-10 w-10 items-center justify-center rounded-full bg-white text-[#1E3A8A] shadow-card hover:bg-[#EFF6FF] dark:bg-[#132420] dark:text-[#93C5FD] dark:hover:bg-[#1D352F]"
        >
          {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
        </button>

        {/* Notification Bell Popover */}
        <div className="relative">
          <button
            type="button"
            onClick={() => {
              setNotifOpen((prev) => !prev);
              setUserMenuOpen(false);
            }}
            aria-label={`Notifications (${unacknowledged.length} unread)`}
            aria-expanded={notifOpen}
            className="relative flex h-10 w-10 items-center justify-center rounded-full bg-white text-[#1B2B27] shadow-card hover:bg-[#EFF6FF] dark:bg-[#132420] dark:text-[#E6F5EA] dark:hover:bg-[#1D352F]"
          >
            <Bell className="h-4 w-4" />
            {unacknowledged.length > 0 && (
              <span className="absolute right-1.5 top-1.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#E5484D] px-1 text-[9px] font-bold text-white">
                {unacknowledged.length}
              </span>
            )}
          </button>

          {notifOpen && (
            <div className="absolute right-0 top-12 z-40 w-80 rounded-2xl border border-[#DCEAE0] bg-white p-3.5 shadow-xl dark:border-[#244139] dark:bg-[#132420]">
              <div className="mb-2 flex items-center justify-between">
                <span className="text-xs font-semibold text-[#1B2B27] dark:text-[#E6F5EA]">
                  Active Screening Alerts
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setNotifOpen(false);
                    navigate('/alerts');
                  }}
                  className="text-[11px] font-semibold text-[#1E3A8A] hover:underline dark:text-[#3B82F6]"
                >
                  Open Alerts
                </button>
              </div>
              <div className="space-y-2 max-h-60 overflow-y-auto">
                {unacknowledged.length === 0 ? (
                  <p className="py-4 text-center text-xs text-[#8A9A95]">
                    All alerts acknowledged.
                  </p>
                ) : (
                  unacknowledged.map((a) => (
                    <button
                      key={a.id}
                      type="button"
                      onClick={() => {
                        setSelectedStationId(a.stationId);
                        setNotifOpen(false);
                        navigate('/alerts');
                      }}
                      className="block w-full rounded-xl bg-[#F8FAFC] p-2.5 text-left hover:bg-[#DBEAFE] dark:bg-[#0F1E1A] dark:hover:bg-[#1A312B]"
                    >
                      <p className="text-xs font-semibold text-[#1B2B27] dark:text-[#E6F5EA]">
                        {a.stationName} · {a.severity.toUpperCase()}
                      </p>
                      <p className="mt-0.5 line-clamp-2 text-[11px] text-[#5E706A] dark:text-[#96B0A8]">
                        {a.title}
                      </p>
                      <p className="mt-1 text-[10px] text-[#8A9A95]">
                        {formatRelativeTime(a.timestamp)}
                      </p>
                    </button>
                  ))
                )}
              </div>
            </div>
          )}
        </div>

        {/* User Avatar Menu */}
        <div className="relative">
          <button
            type="button"
            onClick={() => {
              setUserMenuOpen((prev) => !prev);
              setNotifOpen(false);
            }}
            aria-label="Operator profile menu"
            aria-expanded={userMenuOpen}
            className="flex items-center gap-2 rounded-full bg-white py-1 pl-1.5 pr-3 shadow-card hover:bg-[#EFF6FF] dark:bg-[#132420] dark:hover:bg-[#1D352F]"
          >
            <div className="flex h-8 w-8 items-center justify-center rounded-full bg-[#1E3A8A] text-white">
              <User className="h-4 w-4" aria-hidden="true" />
            </div>
            <div className="hidden text-left sm:block">
              <p className="text-xs font-semibold leading-none text-[#1B2B27] dark:text-[#E6F5EA]">
                Dr. Maya Lin
              </p>
              <p className="mt-0.5 text-[10px] leading-none text-[#8A9A95]">
                Water Quality Ops
              </p>
            </div>
          </button>

          {userMenuOpen && (
            <div className="absolute right-0 top-12 z-40 w-52 rounded-2xl border border-[#DCEAE0] bg-white p-2 shadow-xl dark:border-[#244139] dark:bg-[#132420]">
              <div className="border-b border-[#E5EFE7] px-3 py-2 dark:border-[#223B34]">
                <p className="text-xs font-semibold text-[#1B2B27] dark:text-[#E6F5EA]">
                  Clearview Reservoir Lab
                </p>
                <p className="text-[11px] text-[#8A9A95]">Shift Lead · ELISA Access</p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setUserMenuOpen(false);
                  navigate('/calibration');
                }}
                className="mt-1 block w-full rounded-xl px-3 py-2 text-left text-xs hover:bg-[#EFF6FF] dark:hover:bg-[#1B332C]"
              >
                Calibration &amp; Drift
              </button>
              <button
                type="button"
                onClick={() => {
                  setUserMenuOpen(false);
                  navigate('/settings');
                }}
                className="block w-full rounded-xl px-3 py-2 text-left text-xs hover:bg-[#EFF6FF] dark:hover:bg-[#1B332C]"
              >
                System Settings
              </button>
              <button
                type="button"
                onClick={() => {
                  setUserMenuOpen(false);
                  navigate('/help');
                }}
                className="block w-full rounded-xl px-3 py-2 text-left text-xs hover:bg-[#EFF6FF] dark:hover:bg-[#1B332C]"
              >
                Honest Scope &amp; Docs
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
