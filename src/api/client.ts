import type {
  AlertItem,
  AlertSettings,
  AppSettingsPayload,
  CalibrationPayload,
  ConfirmationStatus,
  CycleResultEventData,
  DashboardPayload,
  ForecastDrivers,
  ForecastPayload,
  HardwareStatusPayload,
  ParticleClass,
  ParticleRecord,
  ReportLogRow,
  Station,
  StationStatus,
} from './contracts';
import { useAppStore } from '@/store/useAppStore';

export class ApiError extends Error {
  status: number;
  details?: string;

  constructor(message: string, status: number, details?: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.details = details;
  }
}

function getBaseUrl(): string {
  return useAppStore.getState().apiBaseUrl || '/api/v1';
}

async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const url = `${getBaseUrl()}${path}`;
  const res = await fetch(url, {
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers ?? {}),
    },
    ...init,
  });

  if (!res.ok) {
    let message = `Request failed (${res.status})`;
    try {
      const body = (await res.json()) as { detail?: string; error?: string; message?: string };
      message =
        (typeof body.detail === 'string' ? body.detail : undefined) ||
        body.error ||
        body.message ||
        message;
    } catch {
      // ignore json parse failure
    }
    throw new ApiError(message, res.status);
  }

  return (await res.json()) as T;
}

export const queryKeys = {
  stations: ['stations'] as const,
  dashboard: (stationId: string) => ['dashboard', stationId] as const,
  particles: (params: ParticleQueryParams) => ['particles', params] as const,
  particle: (id: string) => ['particle', id] as const,
  forecast: (stationId: string, drivers?: Partial<ForecastDrivers>) =>
    ['forecast', stationId, drivers ?? {}] as const,
  alerts: (stationId?: string) => ['alerts', stationId ?? 'all'] as const,
  alertSettings: ['alert-settings'] as const,
  calibration: ['calibration'] as const,
  hardware: ['system-hardware'] as const,
  reports: (params: ReportQueryParams) => ['reports', params] as const,
  settings: ['app-settings'] as const,
  search: (query: string) => ['global-search', query] as const,
};

export interface ParticleQueryParams {
  stationId?: string;
  particleClass?: ParticleClass | 'all';
  search?: string;
  sortBy?: 'timestamp' | 'confidence' | 'deltaBrightnessPct' | 'sinkingVelocityUmPerS';
  sortDir?: 'asc' | 'desc';
}

export interface ReportQueryParams {
  stationId?: string;
  fromDate?: string;
  toDate?: string;
}

export interface ChamberAnalyzeResponse {
  cycle_id: string;
  mode: 'video' | 'image';
  source: string;
  session_id: string;
  particles: ParticleRecord[];
  cells_per_ml?: number | null;
  primary_model?: string | null;
  pair_cnn_status?: string;
  review_count?: number;
  summary_source?: 'groq' | 'local' | 'local_fallback';
  toxic_particle_count?: number;
  non_responsive_count?: number;
  uncertain_count?: number;
  ai_analysis?: string | null;
  alignment_verified?: boolean;
  alignment_method?: string;
  inference_device?: string;
  inference_ms?: number;
}

export interface GlobalSearchResult {
  stations: Station[];
  particles: ParticleRecord[];
  cycles: Array<{ cycleId: string; stationId: string; stationName: string; cellsPerMl: number }>;
}

export const cyanoscanApi = {
  fetchStations: () => apiFetch<Station[]>('/stations'),

  updateStation: (
    stationId: string,
    patch: Partial<{ status: StationStatus; mjpegStreamUrl: string }>,
  ) =>
    apiFetch<Station>(`/stations/${encodeURIComponent(stationId)}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    }),

  fetchDashboard: (stationId: string) =>
    apiFetch<DashboardPayload>(`/stations/${encodeURIComponent(stationId)}/dashboard`),

  triggerManualPulse: (stationId: string) =>
    apiFetch<CycleResultEventData>(`/stations/${encodeURIComponent(stationId)}/pulse`, {
      method: 'POST',
    }),

  fetchParticles: (params: ParticleQueryParams = {}) => {
    const qs = new URLSearchParams();
    if (params.stationId && params.stationId !== 'all') qs.set('stationId', params.stationId);
    if (params.particleClass && params.particleClass !== 'all') qs.set('class', params.particleClass);
    if (params.search) qs.set('search', params.search);
    if (params.sortBy) qs.set('sortBy', params.sortBy);
    if (params.sortDir) qs.set('sortDir', params.sortDir);
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return apiFetch<{ items: ParticleRecord[]; total: number }>(`/particles${suffix}`);
  },

  fetchParticleById: (id: string) =>
    apiFetch<ParticleRecord>(`/particles/${encodeURIComponent(id)}`),

  updateParticleConfirmation: (id: string, confirmationStatus: ConfirmationStatus) =>
    apiFetch<ParticleRecord>(`/particles/${encodeURIComponent(id)}/confirmation`, {
      method: 'PATCH',
      body: JSON.stringify({ confirmationStatus }),
    }),

  fetchForecast: (stationId: string, drivers?: Partial<ForecastDrivers>) => {
    const qs = new URLSearchParams();
    if (drivers) {
      Object.entries(drivers).forEach(([k, v]) => {
        if (v !== undefined) qs.set(k, String(v));
      });
    }
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return apiFetch<ForecastPayload>(
      `/stations/${encodeURIComponent(stationId)}/forecast${suffix}`,
    );
  },

  fetchAlerts: (stationId?: string) => {
    const suffix = stationId && stationId !== 'all' ? `?stationId=${encodeURIComponent(stationId)}` : '';
    return apiFetch<AlertItem[]>(`/alerts${suffix}`);
  },

  acknowledgeAlert: (alertId: string, operator = 'Dr. Maya Lin') =>
    apiFetch<AlertItem>(`/alerts/${encodeURIComponent(alertId)}/acknowledge`, {
      method: 'POST',
      body: JSON.stringify({ operator }),
    }),

  fetchAlertSettings: () => apiFetch<AlertSettings>('/alerts/settings'),

  saveAlertSettings: (settings: AlertSettings) =>
    apiFetch<AlertSettings>('/alerts/settings', {
      method: 'PUT',
      body: JSON.stringify(settings),
    }),

  fetchCalibration: () => apiFetch<CalibrationPayload>('/calibration'),

  runCalibrationSelfCheck: () =>
    apiFetch<CalibrationPayload>('/calibration/self-check', {
      method: 'POST',
    }),

  fetchReports: (params: ReportQueryParams = {}) => {
    const qs = new URLSearchParams();
    if (params.stationId && params.stationId !== 'all') qs.set('stationId', params.stationId);
    if (params.fromDate) qs.set('from', params.fromDate);
    if (params.toDate) qs.set('to', params.toDate);
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return apiFetch<ReportLogRow[]>(`/reports${suffix}`);
  },

  fetchAppSettings: () => apiFetch<AppSettingsPayload>('/settings'),

  saveAppSettings: (payload: Partial<AppSettingsPayload>) =>
    apiFetch<AppSettingsPayload>('/settings', {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  globalSearch: (query: string) =>
    apiFetch<GlobalSearchResult>(`/search?q=${encodeURIComponent(query)}`),

  fetchHardwareStatus: () =>
    apiFetch<HardwareStatusPayload>('/system/hardware'),

  analyzeChamberPair: async (params: {
    before: File;
    after: File;
    mode: 'video' | 'image';
    sessionId: string;
    umPerAnalysisPixel?: number;
  }): Promise<ChamberAnalyzeResponse> => {
    const formData = new FormData();
    formData.append('before', params.before);
    formData.append('after', params.after);
    formData.append('mode', params.mode);
    formData.append('session_id', params.sessionId);
    if (params.umPerAnalysisPixel !== undefined) {
      formData.append('um_per_analysis_pixel', String(params.umPerAnalysisPixel));
    }

    const res = await fetch(`${getBaseUrl()}/analyze`, {
      method: 'POST',
      body: formData,
    });

    if (!res.ok) {
      let message = `Upload failed (${res.status})`;
      try {
        const body = (await res.json()) as { detail?: string; error?: string; message?: string };
        message =
          (typeof body.detail === 'string' ? body.detail : undefined) ||
          body.error ||
          body.message ||
          message;
      } catch {
        // ignore json parse failure
      }
      throw new ApiError(message, res.status);
    }

    return (await res.json()) as ChamberAnalyzeResponse;
  },
};
