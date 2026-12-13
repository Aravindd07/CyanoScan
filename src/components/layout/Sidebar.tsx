import { NavLink } from 'react-router-dom';
import {
  Activity,
  Bell,
  HelpCircle,
  LayoutDashboard,
  Microscope,
  Settings,
  Video,
  X,
} from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { cyanoscanApi, queryKeys } from '@/api/client';
import { cn } from '@/lib/utils';
import { useAppStore } from '@/store/useAppStore';

export const NAV_ITEMS = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/live-feed', label: 'Live Feed', icon: Video },
  { to: '/particles', label: 'Particles', icon: Microscope },
  { to: '/alerts', label: 'Alerts', icon: Bell, showAlertCount: true },
  { to: '/help', label: 'Help', icon: HelpCircle },
  { to: '/settings', label: 'Settings', icon: Settings },
];

export function Sidebar() {
  const sidebarOpenMobile = useAppStore((s) => s.sidebarOpenMobile);
  const setSidebarOpenMobile = useAppStore((s) => s.setSidebarOpenMobile);

  const { data: alerts = [] } = useQuery({
    queryKey: queryKeys.alerts(),
    queryFn: () => cyanoscanApi.fetchAlerts(),
    staleTime: 10_000,
  });
  const unacknowledgedCount = alerts.filter((a) => !a.acknowledged).length;

  const navContent = (
    <div className="flex h-full flex-col justify-between p-4">
      <div>
        {/* Brand Logo */}
        <div className="mb-6 flex items-center justify-between px-2 pt-1">
          <NavLink
            to="/"
            onClick={() => setSidebarOpenMobile(false)}
            className="flex items-center gap-2.5 focus-visible:outline-none"
          >
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[#1E3A8A] text-[#3B82F6] shadow-sm">
              <Activity className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <span className="block text-[17px] font-bold tracking-tight text-[#0F172A] dark:text-[#E2E8F0]">
                CyanoScan
              </span>
              <span className="block text-[10px] font-medium uppercase tracking-wider text-[#64748B]">
                2-Min Optical Screen
              </span>
            </div>
          </NavLink>
          <button
            type="button"
            onClick={() => setSidebarOpenMobile(false)}
            className="rounded-xl p-1.5 text-[#64748B] hover:bg-[#DBEAFE] lg:hidden"
            aria-label="Close navigation menu"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Navigation Links */}
        <nav aria-label="Main navigation" className="space-y-1">
          {NAV_ITEMS.map(({ to, label, icon: Icon, showAlertCount }) => (
            <NavLink
              key={to}
              to={to}
              end={to === '/'}
              onClick={() => setSidebarOpenMobile(false)}
              className={({ isActive }) =>
                cn(
                  'group flex items-center justify-between rounded-2xl px-3.5 py-2.5 text-[13px] font-medium transition-all',
                  isActive
                    ? 'bg-[#1E3A8A] text-white shadow-sm dark:bg-[#3B82F6] dark:text-[#0B1526]'
                    : 'text-[#475569] hover:bg-[#EFF6FF] hover:text-[#0F172A] dark:text-[#94A3B8] dark:hover:bg-[#17294A] dark:hover:text-[#E2E8F0]',
                )
              }
            >
              {({ isActive }) => (
                <>
                  <span className="flex items-center gap-3">
                    <Icon
                      className={cn(
                        'h-4 w-4 shrink-0',
                        isActive
                          ? 'text-[#93C5FD] dark:text-[#0B1526]'
                          : 'text-[#64748B] group-hover:text-[#1E3A8A] dark:group-hover:text-[#3B82F6]',
                      )}
                      aria-hidden="true"
                    />
                    <span>{label}</span>
                  </span>
                  {showAlertCount && unacknowledgedCount > 0 && (
                    <span
                      className={cn(
                        'inline-flex h-5 min-w-[20px] items-center justify-center rounded-full px-1.5 text-[10px] font-bold',
                        isActive
                          ? 'bg-[#3B82F6] text-white dark:bg-[#0B1526] dark:text-[#93C5FD]'
                          : 'bg-[#E5484D] text-white',
                      )}
                      aria-label={`${unacknowledgedCount} unacknowledged alerts`}
                    >
                      {unacknowledgedCount}
                    </span>
                  )}
                </>
              )}
            </NavLink>
          ))}
        </nav>
      </div>

      {/* Honest Scope Footer Card */}
      <div className="mt-6 space-y-2.5">
        <div className="rounded-2xl bg-[#EFF6FF] p-3.5 text-[11px] leading-relaxed text-[#334155] dark:bg-[#17294A] dark:text-[#93C5FD]">
          <p className="font-semibold text-[#1E3A8A] dark:text-[#93C5FD]">
            Screening Scope
          </p>
          <p className="mt-1">
            Flags gas-vesicle cyanobacteria. Confirm toxic strains via ELISA or LC-MS.
          </p>
        </div>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop Floating Rounded Sidebar */}
      <aside className="no-print hidden w-64 shrink-0 lg:block">
        <div className="sticky top-5 h-[calc(100vh-2.5rem)] overflow-y-auto rounded-[24px] bg-white shadow-sidebar dark:bg-[#111E36] dark:border dark:border-[#1E3356]">
          {navContent}
        </div>
      </aside>

      {/* Mobile Drawer Sidebar */}
      {sidebarOpenMobile && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div
            className="fixed inset-0 bg-[#0B1526]/45 backdrop-blur-sm"
            onClick={() => setSidebarOpenMobile(false)}
          />
          <aside className="relative z-10 h-full w-72 bg-white shadow-2xl dark:bg-[#111E36]">
            {navContent}
          </aside>
        </div>
      )}
    </>
  );
}
