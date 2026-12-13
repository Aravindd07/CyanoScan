export type RiskLevel = 'low' | 'elevated' | 'high';
export type StationStatus = 'online' | 'offline' | 'calibrating';
export type ParticleClass = 'cyano' | 'non_responsive' | 'uncertain';
export type ConfirmationStatus =
  | 'not_required'
  | 'pending_elisa'
  | 'confirmed_microcystin'
  | 'non_toxic_strain';

export type AlertSeverity = 'critical' | 'warning' | 'info';

export interface BuoyTrackPoint {
  lat: number;
  lng: number;
  timestamp: string;
  cellsPerMl: number;
}

export interface Station {
  id: string;
  code: string;
  name: string;
  locationLabel: string;
  status: StationStatus;
  riskLevel: RiskLevel;
  riskScore: number;
  latitude: number;
  longitude: number;
  lastSeenAt: string;
  currentCellsPerMl: number;
  toxicFractionPct: number;
  pulseSuccessPct: number;
  mjpegStreamUrl: string;
  buoyTrack: BuoyTrackPoint[];
}

export interface CycleDetectionPoint {
  cycleId: string;
  timestamp: string;
  label: string;
  toxicFlaggedCount: number;
  nonToxicCount: number;
  uncertainCount: number;
  cellsPerMl: number;
  pulseSuccessPct: number;
}

export interface GradCamHotspot {
  x: number;
  y: number;
  radius: number;
  weight: number;
}

export interface ParticleRecord {
  primary_model?: string;
  pair_cnn_score?: number | null;
  pair_cnn_label?: 'responsive' | 'non_responsive' | null;
  model_comparison?: 'agree' | 'review' | 'uncertain' | 'unavailable';
  vertical_shift_px?: number;
  before_url?: string | null;
  after_url?: string | null;
  id: string;
  stationId: string;
  cycleId: string;
  timestamp: string;
  particleClass: ParticleClass;
  speciesGroup: string;
  confidence: number | null;
  preIntensity: number | null;
  postIntensity: number | null;
  deltaBrightnessPct: number | null;
  deltaContrastPct: number | null;
  sinkingVelocityUmPerS: number | null;
  areaUm2: number | null;
  circularity: number;
  bbox: {
    xPct: number;
    yPct: number;
    wPct: number;
    hPct: number;
  };
  visualSeed: number;
  gradCamHotspots: GradCamHotspot[];
  confirmationStatus: ConfirmationStatus;
  notes: string;
}

export interface LiveTelemetryPoint {
  timestamp: string;
  label: string;
  cellsPerMl: number;
  cycleId: string;
}

export interface WaterQualityMetric {
  key: 'temperatureC' | 'turbidityNtu' | 'ph' | 'lightPar';
  label: string;
  value: number;
  unit: string;
  min: number;
  max: number;
  optimalMin: number;
  optimalMax: number;
  status: 'optimal' | 'watch' | 'alert';
}

export interface ForecastPoint {
  hourOffset: number;
  label: string;
  timestamp: string;
  predictedCellsPerMl: number;
  lowerBound: number;
  upperBound: number;
  riskLevel: RiskLevel;
}

export interface ForecastDrivers {
  temperatureC: number;
  solarPar: number;
  turbidityNtu: number;
  nutrientIndex: number;
  windSpeedMs: number;
  residenceTimeDays: number;
}

export interface ClassificationSummary {
  cyanoCount: number;
  nonResponsiveCount: number;
  uncertainCount: number;
  totalCount: number;
}

export interface DashboardPayload {
  station: Station;
  cycleCounts: CycleDetectionPoint[];
  featuredParticle: ParticleRecord;
  selectedParticleDefault: ParticleRecord;
  riskLevel: RiskLevel;
  riskScore: number;
  pulseSuccessPct: number;
  pulsePressureKpa: number;
  pulseDurationMs: number;
  liveCellsPerMl: number;
  liveSeries: LiveTelemetryPoint[];
  classificationCounts: ClassificationSummary;
  forecast72h: ForecastPoint[];
  waterQuality: WaterQualityMetric[];
  toxicFractionPct: number;
  modelConfidencePct: number;
  latestCycleId: string;
  updatedAt: string;
  honestScopeNote: string;
}

export interface ForecastPayload {
  stationId: string;
  stationName: string;
  generatedAt: string;
  modelVersion: string;
  drivers: ForecastDrivers;
  series: ForecastPoint[];
  summary: string;
}

export interface AlertItem {
  id: string;
  stationId: string;
  stationName: string;
  cycleId: string;
  severity: AlertSeverity;
  title: string;
  message: string;
  timestamp: string;
  acknowledged: boolean;
  acknowledgedBy?: string;
  acknowledgedAt?: string;
  recommendedAction: string;
}

export interface AlertSettings {
  smsEnabled: boolean;
  emailEnabled: boolean;
  telegramEnabled: boolean;
  smsRecipient: string;
  emailRecipient: string;
  telegramChatId: string;
  cellsWarningThreshold: number;
  cellsCriticalThreshold: number;
  toxicFractionWarningPct: number;
  pulseSuccessMinPct: number;
}

export interface CalibrationRun {
  id: string;
  timestamp: string;
  operator: string;
  status: 'passed' | 'drift_warning' | 'failed';
  opticalDriftPct: number;
  pulsePressureKpa: number;
  pulseDriftKpa: number;
  deltaBrightnessDirection: 'measured_decrease' | 'measured_increase';
  measuredDeltaBrightnessPct: number;
  simulantRecoveryPct: number;
  labProtocolStage: 'simulant_validated' | 'culture_pending_approval' | 'culture_validated';
  notes: string;
}

export interface CalibrationPayload {
  overallStatus: 'healthy' | 'drift_warning' | 'recalibration_required';
  lastCheckedAt: string;
  opticalDriftPct: number;
  pulseDriftKpa: number;
  experimentalSignatureNote: string;
  runs: CalibrationRun[];
}

export interface ReportLogRow {
  cycleId: string;
  stationId: string;
  stationName: string;
  latitude: number;
  longitude: number;
  timestamp: string;
  cellsPerMl: number;
  toxicFractionPct: number;
  pulseSuccessPct: number;
  riskLevel: RiskLevel;
  labConfirmation: ConfirmationStatus;
}

export interface AppSettingsPayload {
  apiBaseUrl: string;
  wsUrl: string;
  apiKeyMasked: string;
  telegramWebhookMasked: string;
  thresholds: {
    cellsPerMlWarning: number;
    cellsPerMlCritical: number;
    toxicFractionWarningPct: number;
    toxicFractionCriticalPct: number;
    pulseSuccessMinPct: number;
  };
}

export interface CycleResultEventData {
  stationId: string;
  cycleId: string;
  timestamp: string;
  cellsPerMl: number | null;
  toxicFlaggedCount: number;
  nonToxicCount: number;
  uncertainCount: number;
  toxicFractionPct: number | null;
  modelConfidencePct: number | null;
  pulseSuccessPct: number | null;
  riskLevel: RiskLevel | null;
  riskScore: number | null;
  gps?: { lat: number; lng: number; accuracy_m?: number };
  newParticle?: ParticleRecord;
  alertTriggered?: AlertItem;
}

export interface HardwareStatusPayload {
  cudaAvailable: boolean;
  device: string;
  gpuName: string | null;
  torchVersion: string;
  cudnnBenchmark: boolean;
  yoloBackend: string;
  cnnBackend: string;
  onnxProviders: string[];
  lastInferenceMs: number | null;
}

export type WsServerEvent =
  | {
      type: 'cycle_result';
      data: CycleResultEventData;
    }
  | {
      type: 'risk_update';
      data: CycleResultEventData;
    }
  | {
      type: 'alert';
      data: AlertItem;
    }
  | {
      type: 'station_status';
      data: {
        stationId: string;
        status: StationStatus;
        updatedAt: string;
      };
    }
  | {
      type: 'status';
      data: Station;
    }
  | {
      type: 'pong';
      timestamp: string;
    };
