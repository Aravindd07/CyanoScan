import {
  classifyRiskFromMetrics,
  DEFAULT_THRESHOLDS,
} from '@/config/thresholds';
import type {
  AlertItem,
  AlertSettings,
  AppSettingsPayload,
  CalibrationPayload,
  CalibrationRun,
  CycleDetectionPoint,
  CycleResultEventData,
  DashboardPayload,
  ForecastDrivers,
  ForecastPayload,
  ForecastPoint,
  LiveTelemetryPoint,
  ParticleClass,
  ParticleRecord,
  ReportLogRow,
  Station,
  WaterQualityMetric,
} from '@/api/contracts';

const NOW = Date.now();
const minsAgo = (m: number) => new Date(NOW - m * 60_000).toISOString();
const hoursAgo = (h: number) => new Date(NOW - h * 3_600_000).toISOString();
const hoursAhead = (h: number) => new Date(NOW + h * 3_600_000).toISOString();

export const INITIAL_STATIONS: Station[] = [
  {
    id: 'st-alpha',
    code: 'ALPHA-01',
    name: 'Station Alpha',
    locationLabel: 'Main Reservoir Intake',
    status: 'online',
    riskLevel: 'elevated',
    riskScore: 62,
    latitude: 44.9182,
    longitude: -93.2614,
    lastSeenAt: minsAgo(1),
    currentCellsPerMl: 18400,
    toxicFractionPct: 21.4,
    pulseSuccessPct: 94.2,
    mjpegStreamUrl: 'mock://stream/st-alpha',
    buoyTrack: [
      { lat: 44.9199, lng: -93.2651, timestamp: hoursAgo(6), cellsPerMl: 14100 },
      { lat: 44.9193, lng: -93.2639, timestamp: hoursAgo(4), cellsPerMl: 15800 },
      { lat: 44.9187, lng: -93.2624, timestamp: hoursAgo(2), cellsPerMl: 17200 },
      { lat: 44.9182, lng: -93.2614, timestamp: minsAgo(1), cellsPerMl: 18400 },
    ],
  },
  {
    id: 'st-beta',
    code: 'BETA-02',
    name: 'Station Beta',
    locationLabel: 'North Shallow Cove',
    status: 'online',
    riskLevel: 'high',
    riskScore: 86,
    latitude: 44.9255,
    longitude: -93.253,
    lastSeenAt: minsAgo(1),
    currentCellsPerMl: 48900,
    toxicFractionPct: 38.6,
    pulseSuccessPct: 91.8,
    mjpegStreamUrl: 'mock://stream/st-beta',
    buoyTrack: [
      { lat: 44.9272, lng: -93.2568, timestamp: hoursAgo(6), cellsPerMl: 34200 },
      { lat: 44.9267, lng: -93.2554, timestamp: hoursAgo(4), cellsPerMl: 39800 },
      { lat: 44.9261, lng: -93.2542, timestamp: hoursAgo(2), cellsPerMl: 44100 },
      { lat: 44.9255, lng: -93.253, timestamp: minsAgo(1), cellsPerMl: 48900 },
    ],
  },
  {
    id: 'st-gamma',
    code: 'GAMMA-03',
    name: 'Station Gamma',
    locationLabel: 'Treatment Plant Weir',
    status: 'online',
    riskLevel: 'low',
    riskScore: 22,
    latitude: 44.9118,
    longitude: -93.271,
    lastSeenAt: minsAgo(1),
    currentCellsPerMl: 4250,
    toxicFractionPct: 6.2,
    pulseSuccessPct: 96.5,
    mjpegStreamUrl: 'mock://stream/st-gamma',
    buoyTrack: [
      { lat: 44.9129, lng: -93.2731, timestamp: hoursAgo(6), cellsPerMl: 3900 },
      { lat: 44.9124, lng: -93.2722, timestamp: hoursAgo(4), cellsPerMl: 4050 },
      { lat: 44.9121, lng: -93.2716, timestamp: hoursAgo(2), cellsPerMl: 4180 },
      { lat: 44.9118, lng: -93.271, timestamp: minsAgo(1), cellsPerMl: 4250 },
    ],
  },
  {
    id: 'st-delta',
    code: 'DELTA-04',
    name: 'Station Delta',
    locationLabel: 'South Buoy Mooring',
    status: 'offline',
    riskLevel: 'low',
    riskScore: 18,
    latitude: 44.9065,
    longitude: -93.2575,
    lastSeenAt: minsAgo(52),
    currentCellsPerMl: 2910,
    toxicFractionPct: 4.8,
    pulseSuccessPct: 88.4,
    mjpegStreamUrl: 'mock://stream/st-delta',
    buoyTrack: [
      { lat: 44.9078, lng: -93.2598, timestamp: hoursAgo(5), cellsPerMl: 3100 },
      { lat: 44.9071, lng: -93.2584, timestamp: hoursAgo(3), cellsPerMl: 2980 },
      { lat: 44.9065, lng: -93.2575, timestamp: minsAgo(52), cellsPerMl: 2910 },
    ],
  },
];

function makeCycles(stationId: string, baseCells: number, baseCyano: number): CycleDetectionPoint[] {
  const offsets = [0.76, 0.82, 0.89, 1.14, 0.96, 1.03, 0.94, 1.0];
  return offsets.map((mult, idx) => {
    const seq = 1041 + idx;
    const prefix = stationId.replace('st-', '').slice(0, 2).toUpperCase();
    const toxicFlaggedCount = Math.max(4, Math.round(baseCyano * mult));
    const nonToxicCount = Math.max(18, Math.round((baseCyano * 2.4) * (1.15 - (mult - 0.85) * 0.4)));
    const uncertainCount = Math.max(2, Math.round(toxicFlaggedCount * 0.18));
    return {
      cycleId: `CY-${prefix}-${seq}`,
      timestamp: minsAgo((8 - idx) * 2),
      label: `C${seq}`,
      toxicFlaggedCount,
      nonToxicCount,
      uncertainCount,
      cellsPerMl: Math.round(baseCells * mult),
      pulseSuccessPct: Number((92.5 + ((idx % 4) * 0.9)).toFixed(1)),
    };
  });
}

export const INITIAL_CYCLES: Record<string, CycleDetectionPoint[]> = {
  'st-alpha': makeCycles('st-alpha', 18400, 26),
  'st-beta': makeCycles('st-beta', 48900, 58),
  'st-gamma': makeCycles('st-gamma', 4250, 9),
  'st-delta': makeCycles('st-delta', 2910, 6),
};

export const INITIAL_PARTICLES: ParticleRecord[] = [
  {
    id: 'PT-9041',
    stationId: 'st-alpha',
    cycleId: 'CY-AL-1048',
    timestamp: minsAgo(1),
    particleClass: 'cyano',
    speciesGroup: 'Microcystis-like colony',
    confidence: 96.4,
    preIntensity: 214,
    postIntensity: 171,
    deltaBrightnessPct: -20.1,
    deltaContrastPct: 34.8,
    sinkingVelocityUmPerS: 28.4,
    areaUm2: 1420,
    circularity: 0.84,
    bbox: { xPct: 22, yPct: 30, wPct: 14, hPct: 16 },
    visualSeed: 101,
    gradCamHotspots: [
      { x: 46, y: 44, radius: 22, weight: 0.94 },
      { x: 58, y: 55, radius: 16, weight: 0.78 },
    ],
    confirmationStatus: 'pending_elisa',
    notes: 'Strong gas-vesicle collapse signature measured post-380 kPa pulse; flag for ELISA toxin check.',
  },
  {
    id: 'PT-9042',
    stationId: 'st-alpha',
    cycleId: 'CY-AL-1048',
    timestamp: minsAgo(1),
    particleClass: 'non_responsive',
    speciesGroup: 'Scenedesmus (harmless green algae)',
    confidence: 94.1,
    preIntensity: 158,
    postIntensity: 156,
    deltaBrightnessPct: -1.3,
    deltaContrastPct: 2.1,
    sinkingVelocityUmPerS: 0.9,
    areaUm2: 680,
    circularity: 0.62,
    bbox: { xPct: 58, yPct: 48, wPct: 11, hPct: 12 },
    visualSeed: 204,
    gradCamHotspots: [{ x: 50, y: 50, radius: 15, weight: 0.31 }],
    confirmationStatus: 'not_required',
    notes: 'No pressure-induced optical shift or settling acceleration; harmless green alga.',
  },
  {
    id: 'PT-9043',
    stationId: 'st-alpha',
    cycleId: 'CY-AL-1047',
    timestamp: minsAgo(3),
    particleClass: 'cyano',
    speciesGroup: 'Dolichospermum-like filament',
    confidence: 91.7,
    preIntensity: 205,
    postIntensity: 169,
    deltaBrightnessPct: -17.6,
    deltaContrastPct: 29.5,
    sinkingVelocityUmPerS: 23.1,
    areaUm2: 1190,
    circularity: 0.41,
    bbox: { xPct: 38, yPct: 62, wPct: 16, hPct: 11 },
    visualSeed: 309,
    gradCamHotspots: [
      { x: 35, y: 49, radius: 18, weight: 0.88 },
      { x: 65, y: 51, radius: 17, weight: 0.82 },
    ],
    confirmationStatus: 'pending_elisa',
    notes: 'Filamentous gas-vesicle clusters collapsed synchronously after pressure pulse.',
  },
  {
    id: 'PT-9044',
    stationId: 'st-alpha',
    cycleId: 'CY-AL-1047',
    timestamp: minsAgo(3),
    particleClass: 'uncertain',
    speciesGroup: 'Co-aggregated organic floc',
    confidence: 64.2,
    preIntensity: 144,
    postIntensity: 135,
    deltaBrightnessPct: -6.3,
    deltaContrastPct: 11.4,
    sinkingVelocityUmPerS: 7.2,
    areaUm2: 1850,
    circularity: 0.53,
    bbox: { xPct: 71, yPct: 25, wPct: 15, hPct: 15 },
    visualSeed: 412,
    gradCamHotspots: [{ x: 52, y: 48, radius: 20, weight: 0.55 }],
    confirmationStatus: 'not_required',
    notes: 'Partial intensity shift likely masked by mineral silt attachment; marked Uncertain.',
  },
  {
    id: 'PT-9045',
    stationId: 'st-alpha',
    cycleId: 'CY-AL-1046',
    timestamp: minsAgo(5),
    particleClass: 'non_responsive',
    speciesGroup: 'Mineral silt / sediment grain',
    confidence: 98.2,
    preIntensity: 122,
    postIntensity: 121,
    deltaBrightnessPct: -0.8,
    deltaContrastPct: 1.2,
    sinkingVelocityUmPerS: 0.4,
    areaUm2: 430,
    circularity: 0.77,
    bbox: { xPct: 14, yPct: 66, wPct: 9, hPct: 10 },
    visualSeed: 515,
    gradCamHotspots: [{ x: 48, y: 52, radius: 14, weight: 0.19 }],
    confirmationStatus: 'not_required',
    notes: 'Inert sediment; constant baseline sinking speed pre/post pulse.',
  },
  {
    id: 'PT-9051',
    stationId: 'st-beta',
    cycleId: 'CY-BE-1048',
    timestamp: minsAgo(1),
    particleClass: 'cyano',
    speciesGroup: 'Microcystis-like dense raft',
    confidence: 97.8,
    preIntensity: 224,
    postIntensity: 172,
    deltaBrightnessPct: -23.2,
    deltaContrastPct: 41.6,
    sinkingVelocityUmPerS: 33.7,
    areaUm2: 2150,
    circularity: 0.79,
    bbox: { xPct: 30, yPct: 34, wPct: 17, hPct: 17 },
    visualSeed: 601,
    gradCamHotspots: [
      { x: 44, y: 46, radius: 24, weight: 0.97 },
      { x: 60, y: 54, radius: 19, weight: 0.91 },
    ],
    confirmationStatus: 'confirmed_microcystin',
    notes: 'Dense Microcystis-like colony; prior intake grab confirmed microcystin-LR via ELISA (2.4 μg/L).',
  },
  {
    id: 'PT-9052',
    stationId: 'st-beta',
    cycleId: 'CY-BE-1048',
    timestamp: minsAgo(1),
    particleClass: 'cyano',
    speciesGroup: 'Aphanizomenon-like bundle',
    confidence: 93.4,
    preIntensity: 209,
    postIntensity: 170,
    deltaBrightnessPct: -18.7,
    deltaContrastPct: 31.2,
    sinkingVelocityUmPerS: 25.9,
    areaUm2: 1380,
    circularity: 0.37,
    bbox: { xPct: 64, yPct: 52, wPct: 16, hPct: 12 },
    visualSeed: 702,
    gradCamHotspots: [{ x: 50, y: 48, radius: 22, weight: 0.89 }],
    confirmationStatus: 'pending_elisa',
    notes: 'Gas-vesicle collapse verified along trichome axis; queued for toxin confirmation.',
  },
  {
    id: 'PT-9053',
    stationId: 'st-beta',
    cycleId: 'CY-BE-1047',
    timestamp: minsAgo(3),
    particleClass: 'uncertain',
    speciesGroup: 'Mixed colony aggregate',
    confidence: 61.8,
    preIntensity: 166,
    postIntensity: 152,
    deltaBrightnessPct: -8.4,
    deltaContrastPct: 14.0,
    sinkingVelocityUmPerS: 9.6,
    areaUm2: 1640,
    circularity: 0.58,
    bbox: { xPct: 18, yPct: 56, wPct: 13, hPct: 14 },
    visualSeed: 803,
    gradCamHotspots: [{ x: 49, y: 50, radius: 18, weight: 0.6 }],
    confirmationStatus: 'not_required',
    notes: 'Borderline optical collapse response near occlusion edge.',
  },
  {
    id: 'PT-9061',
    stationId: 'st-gamma',
    cycleId: 'CY-GA-1048',
    timestamp: minsAgo(1),
    particleClass: 'non_responsive',
    speciesGroup: 'Cyclotella diatom',
    confidence: 95.9,
    preIntensity: 148,
    postIntensity: 147,
    deltaBrightnessPct: -0.7,
    deltaContrastPct: 1.5,
    sinkingVelocityUmPerS: 0.6,
    areaUm2: 520,
    circularity: 0.91,
    bbox: { xPct: 45, yPct: 42, wPct: 10, hPct: 10 },
    visualSeed: 901,
    gradCamHotspots: [{ x: 50, y: 50, radius: 14, weight: 0.22 }],
    confirmationStatus: 'not_required',
    notes: 'Silica frustule diatom; zero gas-vesicle collapse response.',
  },
  {
    id: 'PT-9062',
    stationId: 'st-gamma',
    cycleId: 'CY-GA-1047',
    timestamp: minsAgo(3),
    particleClass: 'cyano',
    speciesGroup: 'Microcystis-like single cluster',
    confidence: 89.2,
    preIntensity: 198,
    postIntensity: 166,
    deltaBrightnessPct: -16.2,
    deltaContrastPct: 26.8,
    sinkingVelocityUmPerS: 21.5,
    areaUm2: 890,
    circularity: 0.81,
    bbox: { xPct: 26, yPct: 37, wPct: 11, hPct: 12 },
    visualSeed: 955,
    gradCamHotspots: [{ x: 52, y: 47, radius: 20, weight: 0.85 }],
    confirmationStatus: 'non_toxic_strain',
    notes: 'Gas vesicles present (flagged optically); archived lab check confirmed non-toxigenic strain.',
  },
  {
    id: 'PT-9071',
    stationId: 'st-delta',
    cycleId: 'CY-DE-1048',
    timestamp: minsAgo(52),
    particleClass: 'non_responsive',
    speciesGroup: 'Chlorella-like cluster',
    confidence: 92.6,
    preIntensity: 152,
    postIntensity: 150,
    deltaBrightnessPct: -1.3,
    deltaContrastPct: 1.9,
    sinkingVelocityUmPerS: 0.7,
    areaUm2: 490,
    circularity: 0.88,
    bbox: { xPct: 40, yPct: 45, wPct: 10, hPct: 10 },
    visualSeed: 988,
    gradCamHotspots: [{ x: 50, y: 50, radius: 14, weight: 0.25 }],
    confirmationStatus: 'not_required',
    notes: 'Last frame archived before South Buoy mooring lost telemetry link.',
  },
];

export const INITIAL_WATER_QUALITY: Record<string, WaterQualityMetric[]> = {
  'st-alpha': [
    { key: 'temperatureC', label: 'Water Temp', value: 23.4, unit: '掳C', min: 5, max: 35, optimalMin: 12, optimalMax: 24, status: 'optimal' },
    { key: 'turbidityNtu', label: 'Turbidity', value: 6.8, unit: 'NTU', min: 0, max: 30, optimalMin: 0.5, optimalMax: 8, status: 'optimal' },
    { key: 'ph', label: 'pH Level', value: 8.3, unit: 'pH', min: 5.5, max: 9.5, optimalMin: 6.5, optimalMax: 8.2, status: 'watch' },
    { key: 'lightPar', label: 'Light (PAR)', value: 780, unit: 'μmol/m²/s', min: 0, max: 1800, optimalMin: 150, optimalMax: 950, status: 'optimal' },
  ],
  'st-beta': [
    { key: 'temperatureC', label: 'Water Temp', value: 26.8, unit: '掳C', min: 5, max: 35, optimalMin: 12, optimalMax: 24, status: 'alert' },
    { key: 'turbidityNtu', label: 'Turbidity', value: 12.4, unit: 'NTU', min: 0, max: 30, optimalMin: 0.5, optimalMax: 8, status: 'watch' },
    { key: 'ph', label: 'pH Level', value: 8.9, unit: 'pH', min: 5.5, max: 9.5, optimalMin: 6.5, optimalMax: 8.2, status: 'alert' },
    { key: 'lightPar', label: 'Light (PAR)', value: 1120, unit: 'μmol/m²/s', min: 0, max: 1800, optimalMin: 150, optimalMax: 950, status: 'watch' },
  ],
  'st-gamma': [
    { key: 'temperatureC', label: 'Water Temp', value: 19.6, unit: '掳C', min: 5, max: 35, optimalMin: 12, optimalMax: 24, status: 'optimal' },
    { key: 'turbidityNtu', label: 'Turbidity', value: 2.3, unit: 'NTU', min: 0, max: 30, optimalMin: 0.5, optimalMax: 8, status: 'optimal' },
    { key: 'ph', label: 'pH Level', value: 7.4, unit: 'pH', min: 5.5, max: 9.5, optimalMin: 6.5, optimalMax: 8.2, status: 'optimal' },
    { key: 'lightPar', label: 'Light (PAR)', value: 420, unit: 'μmol/m²/s', min: 0, max: 1800, optimalMin: 150, optimalMax: 950, status: 'optimal' },
  ],
  'st-delta': [
    { key: 'temperatureC', label: 'Water Temp', value: 20.1, unit: '掳C', min: 5, max: 35, optimalMin: 12, optimalMax: 24, status: 'optimal' },
    { key: 'turbidityNtu', label: 'Turbidity', value: 4.1, unit: 'NTU', min: 0, max: 30, optimalMin: 0.5, optimalMax: 8, status: 'optimal' },
    { key: 'ph', label: 'pH Level', value: 7.6, unit: 'pH', min: 5.5, max: 9.5, optimalMin: 6.5, optimalMax: 8.2, status: 'optimal' },
    { key: 'lightPar', label: 'Light (PAR)', value: 510, unit: 'μmol/m²/s', min: 0, max: 1800, optimalMin: 150, optimalMax: 950, status: 'optimal' },
  ],
};

export const INITIAL_DRIVERS: Record<string, ForecastDrivers> = {
  'st-alpha': { temperatureC: 23.4, solarPar: 780, turbidityNtu: 6.8, nutrientIndex: 0.64, windSpeedMs: 2.1, residenceTimeDays: 14 },
  'st-beta': { temperatureC: 26.8, solarPar: 1120, turbidityNtu: 12.4, nutrientIndex: 0.85, windSpeedMs: 1.2, residenceTimeDays: 21 },
  'st-gamma': { temperatureC: 19.6, solarPar: 420, turbidityNtu: 2.3, nutrientIndex: 0.31, windSpeedMs: 3.4, residenceTimeDays: 6 },
  'st-delta': { temperatureC: 20.1, solarPar: 510, turbidityNtu: 4.1, nutrientIndex: 0.38, windSpeedMs: 2.9, residenceTimeDays: 9 },
};

export function generateForecastSeries(
  baseCells: number,
  drivers: ForecastDrivers,
): ForecastPoint[] {
  const hours = [6, 12, 18, 24, 36, 48, 60, 72];
  const growthFactor =
    1 +
    ((drivers.temperatureC - 20) * 0.025 +
      (drivers.solarPar - 500) / 3500 +
      (drivers.nutrientIndex - 0.5) * 0.6 -
      (drivers.windSpeedMs - 2) * 0.04);

  return hours.map((h) => {
    const stepRatio = h / 72;
    const diurnal = 1 + 0.07 * Math.sin((h / 24) * Math.PI * 2);
    const predicted = Math.max(
      1200,
      Math.round(baseCells * Math.pow(Math.max(0.72, growthFactor), stepRatio * 2.2) * diurnal),
    );
    const spread = Math.round(predicted * (0.1 + stepRatio * 0.19));
    return {
      hourOffset: h,
      label: `+${h}h`,
      timestamp: hoursAhead(h),
      predictedCellsPerMl: predicted,
      lowerBound: Math.max(500, predicted - spread),
      upperBound: predicted + spread,
      riskLevel: classifyRiskFromMetrics(predicted, (predicted / 1200) * 0.9, DEFAULT_THRESHOLDS),
    };
  });
}

export const INITIAL_ALERTS: AlertItem[] = [
  {
    id: 'AL-301',
    stationId: 'st-beta',
    stationName: 'Station Beta',
    cycleId: 'CY-BE-1048',
    severity: 'critical',
    title: 'High gas-vesicle cyanobacteria density (48,900 cells/mL)',
    message:
      'Pressure-pulse screening flagged 38.6% gas-vesicle-bearing particles in North Shallow Cove. Potential toxin producer detected; send grab sample for ELISA / LC-MS confirmation.',
    timestamp: minsAgo(2),
    acknowledged: false,
    recommendedAction: 'Dispatch intake grab sample for Microcystin ELISA and shift intake depth to 6 m.',
  },
  {
    id: 'AL-302',
    stationId: 'st-alpha',
    stationName: 'Station Alpha',
    cycleId: 'CY-AL-1048',
    severity: 'warning',
    title: 'Elevated screening level at Main Intake (18,400 cells/mL)',
    message:
      'Flagged Microcystis-like colonies crossed the 15,000 cells/mL screening threshold. Pulse collapse capture remains healthy at 94.2%.',
    timestamp: minsAgo(8),
    acknowledged: false,
    recommendedAction: 'Increase screening cadence check and prepare powdered activated carbon dosing stand-by.',
  },
  {
    id: 'AL-303',
    stationId: 'st-delta',
    stationName: 'Station Delta',
    cycleId: 'CY-DE-1048',
    severity: 'warning',
    title: 'Station Delta telemetry link offline (> 45 min)',
    message:
      'South Buoy Mooring stopped reporting cycle packets. Optical tube pump status unknown.',
    timestamp: minsAgo(48),
    acknowledged: false,
    recommendedAction: 'Inspect LoRa/cellular gateway power and buoy solar battery voltage.',
  },
  {
    id: 'AL-304',
    stationId: 'st-gamma',
    stationName: 'Station Gamma',
    cycleId: 'CY-GA-1042',
    severity: 'info',
    title: 'ELISA result logged: non-toxigenic Microcystis strain',
    message:
      'Prior gas-vesicle positive flag from cycle CY-GA-1042 confirmed < 0.15 μg/L microcystin by lab LC-MS (harmless strain).',
    timestamp: hoursAgo(3),
    acknowledged: true,
    acknowledgedBy: 'Dr. Maya Lin',
    acknowledgedAt: hoursAgo(2),
    recommendedAction: 'Retain optical calibration record for local strain library.',
  },
];

export const INITIAL_ALERT_SETTINGS: AlertSettings = {
  smsEnabled: true,
  emailEnabled: true,
  telegramEnabled: true,
  smsRecipient: '+1-555-0148',
  emailRecipient: 'water-ops@clearview-utility.org',
  telegramChatId: '@clearview_bloom_ops',
  cellsWarningThreshold: DEFAULT_THRESHOLDS.cellsPerMlWarning,
  cellsCriticalThreshold: DEFAULT_THRESHOLDS.cellsPerMlCritical,
  toxicFractionWarningPct: DEFAULT_THRESHOLDS.toxicFractionWarningPct,
  pulseSuccessMinPct: DEFAULT_THRESHOLDS.pulseSuccessMinPct,
};

export const INITIAL_CALIBRATION_RUNS: CalibrationRun[] = [
  {
    id: 'CAL-210',
    timestamp: hoursAgo(4),
    operator: 'Dr. Maya Lin',
    status: 'passed',
    opticalDriftPct: 0.7,
    pulsePressureKpa: 382,
    pulseDriftKpa: 2.1,
    deltaBrightnessDirection: 'measured_decrease',
    measuredDeltaBrightnessPct: -19.4,
    simulantRecoveryPct: 96.2,
    labProtocolStage: 'simulant_validated',
    notes:
      'Hollow-glass microsphere + buoyant polymer simulant validated. Brightness drop direction (-19.4%) and +26 μm/s sink response confirmed experimentally on test loop.',
  },
  {
    id: 'CAL-209',
    timestamp: hoursAgo(28),
    operator: 'J. Alvarez',
    status: 'passed',
    opticalDriftPct: 1.1,
    pulsePressureKpa: 380,
    pulseDriftKpa: 3.4,
    deltaBrightnessDirection: 'measured_decrease',
    measuredDeltaBrightnessPct: -18.8,
    simulantRecoveryPct: 95.1,
    labProtocolStage: 'culture_pending_approval',
    notes:
      'Pre-cultured Microcystis validation dossier submitted for biosafety lab approval; bench simulant baseline passed.',
  },
  {
    id: 'CAL-208',
    timestamp: hoursAgo(52),
    operator: 'Automated Nightly',
    status: 'drift_warning',
    opticalDriftPct: 3.4,
    pulsePressureKpa: 371,
    pulseDriftKpa: -9.0,
    deltaBrightnessDirection: 'measured_decrease',
    measuredDeltaBrightnessPct: -16.2,
    simulantRecoveryPct: 89.4,
    labProtocolStage: 'simulant_validated',
    notes: 'Minor biofilm on clear optical tube flushed automatically with deionized backwash.',
  },
];

export const INITIAL_APP_SETTINGS: AppSettingsPayload = {
  apiBaseUrl: '/api/v1',
  wsUrl: typeof window !== 'undefined'
    ? `${window.location.protocol === 'https:' ? 'wss:' : 'ws:'}//${window.location.host}/ws/telemetry`
    : 'ws://localhost:5173/ws/telemetry',
  apiKeyMasked: 'cs_live_鈥⑩€⑩€⑩€⑩€⑩€⑩€⑩€⑩€⑩€⑩€⑩€⑩€⑩€⑩€⑩€?f4a',
  telegramWebhookMasked: 'tg_bot_鈥⑩€⑩€⑩€⑩€⑩€⑩€⑩€⑩€⑩€⑩€⑩€⑩€⑩€?3c1',
  thresholds: {
    cellsPerMlWarning: DEFAULT_THRESHOLDS.cellsPerMlWarning,
    cellsPerMlCritical: DEFAULT_THRESHOLDS.cellsPerMlCritical,
    toxicFractionWarningPct: DEFAULT_THRESHOLDS.toxicFractionWarningPct,
    toxicFractionCriticalPct: DEFAULT_THRESHOLDS.toxicFractionCriticalPct,
    pulseSuccessMinPct: DEFAULT_THRESHOLDS.pulseSuccessMinPct,
  },
};

// Mutable in-memory store used by MSW handlers so updates persist across navigation
export class MockDatabase {
  stations: Station[] = structuredClone(INITIAL_STATIONS);
  cyclesByStation: Record<string, CycleDetectionPoint[]> = structuredClone(INITIAL_CYCLES);
  particles: ParticleRecord[] = structuredClone(INITIAL_PARTICLES);
  waterQualityByStation: Record<string, WaterQualityMetric[]> = structuredClone(INITIAL_WATER_QUALITY);
  driversByStation: Record<string, ForecastDrivers> = structuredClone(INITIAL_DRIVERS);
  alerts: AlertItem[] = structuredClone(INITIAL_ALERTS);
  alertSettings: AlertSettings = structuredClone(INITIAL_ALERT_SETTINGS);
  calibrationRuns: CalibrationRun[] = structuredClone(INITIAL_CALIBRATION_RUNS);
  appSettings: AppSettingsPayload = structuredClone(INITIAL_APP_SETTINGS);
  liveSeriesByStation: Record<string, LiveTelemetryPoint[]> = {};
  private cycleCounter = 1049;
  private particleCounter = 9100;

  constructor() {
    for (const station of this.stations) {
      const cycles = this.cyclesByStation[station.id] ?? [];
      this.liveSeriesByStation[station.id] = cycles.map((c) => ({
        timestamp: c.timestamp,
        label: new Date(c.timestamp).toLocaleTimeString('en-US', {
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
        }),
        cellsPerMl: c.cellsPerMl,
        cycleId: c.cycleId,
      }));
    }
  }

  getDashboard(stationId: string): DashboardPayload | null {
    const station = this.stations.find((s) => s.id === stationId);
    if (!station) return null;

    const cycleCounts = this.cyclesByStation[station.id] ?? [];
    const stationParticles = this.particles.filter((p) => p.stationId === station.id);
    const featuredParticle =
      stationParticles.find((p) => p.particleClass === 'cyano') ??
      stationParticles[0] ??
      this.particles[0];
    const selectedParticleDefault = stationParticles[0] ?? featuredParticle;

    const latestCycle = cycleCounts[cycleCounts.length - 1];
    const totalCyano = cycleCounts.reduce((acc, c) => acc + c.toxicFlaggedCount, 0);
    const totalNonResp = cycleCounts.reduce((acc, c) => acc + c.nonToxicCount, 0);
    const totalUncertain = cycleCounts.reduce((acc, c) => acc + c.uncertainCount, 0);

    const avgConfidence =
      stationParticles.length > 0
        ? stationParticles.reduce((acc, p) => acc + (p.confidence ?? 0), 0) / stationParticles.length
        : 91.2;

    const drivers = this.driversByStation[station.id] ?? INITIAL_DRIVERS['st-alpha'];

    return {
      station,
      cycleCounts,
      featuredParticle,
      selectedParticleDefault,
      riskLevel: station.riskLevel,
      riskScore: station.riskScore,
      pulseSuccessPct: station.pulseSuccessPct,
      pulsePressureKpa: 382,
      pulseDurationMs: 45,
      liveCellsPerMl: station.currentCellsPerMl,
      liveSeries: this.liveSeriesByStation[station.id] ?? [],
      classificationCounts: {
        cyanoCount: totalCyano,
        nonResponsiveCount: totalNonResp,
        uncertainCount: totalUncertain,
        totalCount: totalCyano + totalNonResp + totalUncertain,
      },
      forecast72h: generateForecastSeries(station.currentCellsPerMl, drivers),
      waterQuality: this.waterQualityByStation[station.id] ?? INITIAL_WATER_QUALITY['st-alpha'],
      toxicFractionPct: station.toxicFractionPct,
      modelConfidencePct: Number(avgConfidence.toFixed(1)),
      latestCycleId: latestCycle?.cycleId ?? 'CY-0000',
      updatedAt: station.lastSeenAt,
      honestScopeNote:
        'Screening flags gas-vesicle-containing cyanobacteria (potential toxin producers). Confirm flagged samples via ELISA or LC-MS.',
    };
  }

  getForecast(stationId: string, override?: Partial<ForecastDrivers>): ForecastPayload | null {
    const station = this.stations.find((s) => s.id === stationId);
    if (!station) return null;
    const baseDrivers = this.driversByStation[station.id] ?? INITIAL_DRIVERS['st-alpha'];
    const merged: ForecastDrivers = { ...baseDrivers, ...override };
    const series = generateForecastSeries(station.currentCellsPerMl, merged);
    const peak = Math.max(...series.map((s) => s.predictedCellsPerMl));
    return {
      stationId: station.id,
      stationName: station.name,
      generatedAt: new Date().toISOString(),
      modelVersion: 'HydroBloom-Ensemble v2.4',
      drivers: merged,
      series,
      summary:
        peak >= this.appSettings.thresholds.cellsPerMlCritical
          ? `72-hour projection reaches ${peak.toLocaleString()} cells/mL under warm stratification; prepare confirmatory ELISA sampling.`
          : `72-hour trajectory peaks near ${peak.toLocaleString()} cells/mL with moderate wind mixing.`,
    };
  }

  getCalibration(): CalibrationPayload {
    const latest = this.calibrationRuns[0];
    return {
      overallStatus: latest?.status === 'passed' ? 'healthy' : 'drift_warning',
      lastCheckedAt: latest?.timestamp ?? new Date().toISOString(),
      opticalDriftPct: latest?.opticalDriftPct ?? 0.7,
      pulseDriftKpa: latest?.pulseDriftKpa ?? 2.1,
      experimentalSignatureNote:
        'Brightness change direction (-18.8% to -23.2% post-pulse scatter drop) and settling shift are measured experimentally on hollow-vesicle simulants and confirmed prior to deployment鈥攏ever assumed.',
      runs: this.calibrationRuns,
    };
  }

  runSelfCheck(): CalibrationPayload {
    const now = new Date().toISOString();
    const id = `CAL-${211 + this.calibrationRuns.length}`;
    const newRun: CalibrationRun = {
      id,
      timestamp: now,
      operator: 'Dr. Maya Lin (Self-Check)',
      status: 'passed',
      opticalDriftPct: Number((0.4 + Math.random() * 0.5).toFixed(2)),
      pulsePressureKpa: 381,
      pulseDriftKpa: Number((1.0 + Math.random() * 1.4).toFixed(1)),
      deltaBrightnessDirection: 'measured_decrease',
      measuredDeltaBrightnessPct: Number((-19.2 - Math.random() * 1.5).toFixed(1)),
      simulantRecoveryPct: Number((95.8 + Math.random() * 1.9).toFixed(1)),
      labProtocolStage: 'simulant_validated',
      notes:
        'Automated 45 ms pressure-pulse self-check passed; dark-frame baseline and simulant optical response verified within tolerance.',
    };
    this.calibrationRuns = [newRun, ...this.calibrationRuns];
    return this.getCalibration();
  }

  getReports(stationId?: string): ReportLogRow[] {
    const stations =
      stationId && stationId !== 'all'
        ? this.stations.filter((s) => s.id === stationId)
        : this.stations;
    const rows: ReportLogRow[] = [];
    for (const st of stations) {
      const cycles = this.cyclesByStation[st.id] ?? [];
      for (const c of cycles) {
        const frac = Number(
          (
            (c.toxicFlaggedCount / Math.max(1, c.toxicFlaggedCount + c.nonToxicCount + c.uncertainCount)) *
            100
          ).toFixed(1),
        );
        const riskLevel = classifyRiskFromMetrics(c.cellsPerMl, frac);
        rows.push({
          cycleId: c.cycleId,
          stationId: st.id,
          stationName: st.name,
          latitude: st.latitude,
          longitude: st.longitude,
          timestamp: c.timestamp,
          cellsPerMl: c.cellsPerMl,
          toxicFractionPct: frac,
          pulseSuccessPct: c.pulseSuccessPct,
          riskLevel,
          labConfirmation:
            st.id === 'st-beta' && riskLevel === 'high'
              ? 'confirmed_microcystin'
              : riskLevel === 'low'
                ? 'not_required'
                : 'pending_elisa',
        });
      }
    }
    return rows.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
  }

  emitCycleResult(stationId?: string): CycleResultEventData {
    const onlineStations = this.stations.filter((s) => s.status === 'online');
    const target =
      (stationId && this.stations.find((s) => s.id === stationId && s.status === 'online')) ||
      onlineStations[0] ||
      this.stations[0];

    const seq = this.cycleCounter++;
    const prefix = target.id.replace('st-', '').slice(0, 2).toUpperCase();
    const cycleId = `CY-${prefix}-${seq}`;
    const now = new Date().toISOString();

    const jitter = 0.94 + Math.random() * 0.13;
    const nextCells = Math.max(1200, Math.round(target.currentCellsPerMl * jitter));
    const nextFrac = Number(
      Math.min(65, Math.max(3.5, target.toxicFractionPct + (Math.random() - 0.48) * 2.4)).toFixed(1),
    );
    const nextPulse = Number(Math.min(99.1, Math.max(84.0, target.pulseSuccessPct + (Math.random() - 0.5) * 1.4)).toFixed(1));
    const riskLevel = classifyRiskFromMetrics(nextCells, nextFrac, {
      ...DEFAULT_THRESHOLDS,
      ...this.appSettings.thresholds,
    });
    const riskScore = Math.min(
      98,
      Math.max(12, Math.round((nextCells / 60000) * 60 + nextFrac * 0.9)),
    );

    const toxicFlaggedCount = Math.max(4, Math.round((nextCells / 900) * (nextFrac / 25)));
    const nonToxicCount = Math.max(16, Math.round(toxicFlaggedCount * (100 / Math.max(10, nextFrac) - 0.8)));
    const uncertainCount = Math.max(2, Math.round(toxicFlaggedCount * 0.16));

    target.currentCellsPerMl = nextCells;
    target.toxicFractionPct = nextFrac;
    target.pulseSuccessPct = nextPulse;
    target.riskLevel = riskLevel;
    target.riskScore = riskScore;
    target.lastSeenAt = now;

    const cyclePoint: CycleDetectionPoint = {
      cycleId,
      timestamp: now,
      label: `C${seq}`,
      toxicFlaggedCount,
      nonToxicCount,
      uncertainCount,
      cellsPerMl: nextCells,
      pulseSuccessPct: nextPulse,
    };

    const existingCycles = this.cyclesByStation[target.id] ?? [];
    this.cyclesByStation[target.id] = [...existingCycles.slice(-7), cyclePoint];

    const series = this.liveSeriesByStation[target.id] ?? [];
    this.liveSeriesByStation[target.id] = [
      ...series.slice(-14),
      {
        timestamp: now,
        label: new Date(now).toLocaleTimeString('en-US', {
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
        }),
        cellsPerMl: nextCells,
        cycleId,
      },
    ];

    const classes: ParticleClass[] = ['cyano', 'non_responsive', 'uncertain'];
    const pickedClass = classes[seq % 3 === 0 ? 1 : seq % 5 === 0 ? 2 : 0];
    const isCyano = pickedClass === 'cyano';
    const newParticle: ParticleRecord = {
      id: `PT-${this.particleCounter++}`,
      stationId: target.id,
      cycleId,
      timestamp: now,
      particleClass: pickedClass,
      speciesGroup:
        pickedClass === 'cyano'
          ? 'Microcystis-like colony'
          : pickedClass === 'non_responsive'
            ? 'Scenedesmus / inert particle'
            : 'Aggregated floc',
      confidence: Number((pickedClass === 'uncertain' ? 62 + Math.random() * 10 : 90 + Math.random() * 8).toFixed(1)),
      preIntensity: isCyano ? 212 : 154,
      postIntensity: isCyano ? 170 : 152,
      deltaBrightnessPct: isCyano ? Number((-18.2 - Math.random() * 4).toFixed(1)) : -1.1,
      deltaContrastPct: isCyano ? Number((30 + Math.random() * 8).toFixed(1)) : 1.8,
      sinkingVelocityUmPerS: isCyano ? Number((24 + Math.random() * 8).toFixed(1)) : 0.8,
      areaUm2: isCyano ? 1320 : 620,
      circularity: isCyano ? 0.82 : 0.68,
      bbox: {
        xPct: 12 + ((seq * 19) % 68),
        yPct: 18 + ((seq * 23) % 58),
        wPct: 13,
        hPct: 14,
      },
      visualSeed: seq,
      gradCamHotspots: [{ x: 48, y: 48, radius: 21, weight: isCyano ? 0.93 : 0.28 }],
      confirmationStatus: isCyano ? 'pending_elisa' : 'not_required',
      notes: isCyano
        ? 'Live pressure-pulse capture flagged gas-vesicle collapse; ELISA confirmation advised.'
        : 'Routine flow capture from cycle telemetry.',
    };
    this.particles = [newParticle, ...this.particles.slice(0, 59)];

    return {
      stationId: target.id,
      cycleId,
      timestamp: now,
      cellsPerMl: nextCells,
      toxicFlaggedCount,
      nonToxicCount,
      uncertainCount,
      toxicFractionPct: nextFrac,
      modelConfidencePct: newParticle.confidence,
      pulseSuccessPct: nextPulse,
      riskLevel,
      riskScore,
      newParticle,
    };
  }
}

export const mockDb = new MockDatabase();
