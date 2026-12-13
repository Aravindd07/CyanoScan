import { Outlet } from 'react-router-dom';
import { Sidebar } from './Sidebar';
import { TopBar } from './TopBar';
import { useWebSocket } from '@/hooks/useWebSocket';
import { cn } from '@/lib/utils';
import { useAppStore } from '@/store/useAppStore';

export function AppLayout() {
  const { reconnectNow } = useWebSocket();
  const viewDensity = useAppStore((s) => s.viewDensity);

  return (
    <div className="min-h-screen bg-[#E0F2FE] text-[#1B2B27] dark:bg-[#0C1815] dark:text-[#E6F5EA]">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-xl focus:bg-[#1E3A8A] focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-white"
      >
        Skip to main content
      </a>

      <div
        className={cn(
          'mx-auto flex max-w-[1520px] gap-5 px-3 py-4 sm:px-5 lg:py-5',
          viewDensity === 'compact' ? 'gap-4' : 'gap-6',
        )}
      >
        <Sidebar />
        <div className="flex min-w-0 flex-1 flex-col gap-5">
          <TopBar onReconnectWs={reconnectNow} />
          <main id="main-content" className="min-w-0 flex-1 pb-8" tabIndex={-1}>
            <Outlet />
          </main>
        </div>
      </div>
    </div>
  );
}
