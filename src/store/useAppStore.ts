import { create } from 'zustand';
import { DEFAULT_THRESHOLDS, type ThresholdConfig } from '@/config/thresholds';

export type ThemeMode = 'light' | 'dark';
export type ViewDensity = 'comfortable' | 'compact';
export type WsConnectionStatus = 'connecting' | 'connected' | 'reconnecting' | 'disconnected';

interface AppState {
  selectedStationId: string;
  selectedParticleId: string | null;
  drawerParticleId: string | null;
  searchQuery: string;
  theme: ThemeMode;
  viewDensity: ViewDensity;
  wsStatus: WsConnectionStatus;
  wsReconnectAttempt: number;
  lastWsCycleAt: string | null;
  lastWsCycleId: string | null;
  liveCycleEventsReceived: number;
  thresholds: ThresholdConfig;
  apiBaseUrl: string;
  wsUrl: string;
  sidebarOpenMobile: boolean;

  setSelectedStationId: (stationId: string) => void;
  setSelectedParticleId: (particleId: string | null) => void;
  setDrawerParticleId: (particleId: string | null) => void;
  setSearchQuery: (query: string) => void;
  setTheme: (theme: ThemeMode) => void;
  toggleTheme: () => void;
  setViewDensity: (density: ViewDensity) => void;
  setWsStatus: (status: WsConnectionStatus, attempt?: number) => void;
  recordWsCycle: (cycleId: string, timestamp: string) => void;
  updateThresholds: (patch: Partial<ThresholdConfig>) => void;
  setEndpoints: (apiBaseUrl: string, wsUrl: string) => void;
  setSidebarOpenMobile: (open: boolean) => void;
}

function getInitialTheme(): ThemeMode {
  if (typeof window === 'undefined') return 'light';
  try {
    const stored = window.localStorage.getItem('cyanoscan-theme');
    if (stored === 'dark' || stored === 'light') return stored;
  } catch {
    // ignore storage errors in restricted environments
  }
  return 'light';
}

function applyThemeToDom(theme: ThemeMode) {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  if (theme === 'dark') {
    root.classList.add('dark');
  } else {
    root.classList.remove('dark');
  }
  try {
    window.localStorage.setItem('cyanoscan-theme', theme);
  } catch {
    // ignore
  }
}

const initialTheme = getInitialTheme();
applyThemeToDom(initialTheme);

function getDefaultWsUrl(): string {
  if (typeof window === 'undefined') return 'ws://localhost:5173/ws/telemetry';
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${proto}//${window.location.host}/ws/telemetry`;
}

export const useAppStore = create<AppState>((set) => ({
  selectedStationId: 'st-alpha',
  selectedParticleId: null,
  drawerParticleId: null,
  searchQuery: '',
  theme: initialTheme,
  viewDensity: 'comfortable',
  wsStatus: 'connecting',
  wsReconnectAttempt: 0,
  lastWsCycleAt: null,
  lastWsCycleId: null,
  liveCycleEventsReceived: 0,
  thresholds: DEFAULT_THRESHOLDS,
  apiBaseUrl: '/api/v1',
  wsUrl: getDefaultWsUrl(),
  sidebarOpenMobile: false,

  setSelectedStationId: (selectedStationId) =>
    set({ selectedStationId, selectedParticleId: null }),
  setSelectedParticleId: (selectedParticleId) => set({ selectedParticleId }),
  setDrawerParticleId: (drawerParticleId) => set({ drawerParticleId }),
  setSearchQuery: (searchQuery) => set({ searchQuery }),
  setTheme: (theme) => {
    applyThemeToDom(theme);
    set({ theme });
  },
  toggleTheme: () =>
    set((state) => {
      const next: ThemeMode = state.theme === 'light' ? 'dark' : 'light';
      applyThemeToDom(next);
      return { theme: next };
    }),
  setViewDensity: (viewDensity) => set({ viewDensity }),
  setWsStatus: (wsStatus, attempt = 0) =>
    set({ wsStatus, wsReconnectAttempt: attempt }),
  recordWsCycle: (cycleId, timestamp) =>
    set((state) => ({
      lastWsCycleId: cycleId,
      lastWsCycleAt: timestamp,
      liveCycleEventsReceived: state.liveCycleEventsReceived + 1,
    })),
  updateThresholds: (patch) =>
    set((state) => ({
      thresholds: { ...state.thresholds, ...patch },
    })),
  setEndpoints: (apiBaseUrl, wsUrl) => set({ apiBaseUrl, wsUrl }),
  setSidebarOpenMobile: (sidebarOpenMobile) => set({ sidebarOpenMobile }),
}));
