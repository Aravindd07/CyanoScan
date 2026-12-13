import type { RiskLevel } from '@/api/contracts';

export interface ThresholdConfig {
  cellsPerMlWarning: number;
  cellsPerMlCritical: number;
  toxicFractionWarningPct: number;
  toxicFractionCriticalPct: number;
  pulseSuccessMinPct: number;
  modelConfidenceMinPct: number;
  cycleCadenceLabelSeconds: number;
  mockWebSocketIntervalMs: number;
  waterQuality: {
    temperatureC: { min: number; max: number; optimalMin: number; optimalMax: number; unit: string };
    turbidityNtu: { min: number; max: number; optimalMin: number; optimalMax: number; unit: string };
    ph: { min: number; max: number; optimalMin: number; optimalMax: number; unit: string };
    lightPar: { min: number; max: number; optimalMin: number; optimalMax: number; unit: string };
  };
}

export const DEFAULT_THRESHOLDS: ThresholdConfig = {
  cellsPerMlWarning: 20000,
  cellsPerMlCritical: 100000,
  toxicFractionWarningPct: 18,
  toxicFractionCriticalPct: 35,
  pulseSuccessMinPct: 85,
  modelConfidenceMinPct: 78,
  cycleCadenceLabelSeconds: 120,
  mockWebSocketIntervalMs: 10000,
  waterQuality: {
    temperatureC: { min: 5, max: 35, optimalMin: 12, optimalMax: 24, unit: '掳C' },
    turbidityNtu: { min: 0, max: 30, optimalMin: 0.5, optimalMax: 8, unit: 'NTU' },
    ph: { min: 5.5, max: 9.5, optimalMin: 6.5, optimalMax: 8.2, unit: 'pH' },
    lightPar: { min: 0, max: 1800, optimalMin: 150, optimalMax: 950, unit: 'μmol/m²/s' },
  },
};

export interface RiskVisualMeta {
  label: string;
  shortLabel: string;
  color: string;
  badgeBg: string;
  badgeText: string;
  dotClass: string;
  description: string;
}

export const RISK_VISUAL_META: Record<RiskLevel, RiskVisualMeta> = {
  low: {
    label: 'Low Risk',
    shortLabel: 'Low',
    color: '#3B82F6',
    badgeBg: 'bg-[#DBEAFE] dark:bg-[#193B2C]',
    badgeText: 'text-[#1E3A8A] dark:text-[#93C5FD]',
    dotClass: 'bg-[#3B82F6]',
    description: 'Gas-vesicle flagged cell concentration within baseline intake range.',
  },
  elevated: {
    label: 'Elevated Risk',
    shortLabel: 'Elevated',
    color: '#F5B83D',
    badgeBg: 'bg-[#FEF6E2] dark:bg-[#3A2E14]',
    badgeText: 'text-[#9A6708] dark:text-[#F8CC6B]',
    dotClass: 'bg-[#F5B83D]',
    description: 'Increased gas-vesicle cyanobacteria detected; schedule ELISA / LC-MS check.',
  },
  high: {
    label: 'High Risk',
    shortLabel: 'High',
    color: '#E5484D',
    badgeBg: 'bg-[#FDECEC] dark:bg-[#3E1B1D]',
    badgeText: 'text-[#B42328] dark:text-[#FF8C90]',
    dotClass: 'bg-[#E5484D]',
    description: 'Potential toxin-producing bloom threshold exceeded; confirm via ELISA or LC-MS.',
  },
};

export function classifyRiskFromMetrics(
  cellsPerMl: number,
  toxicFractionPct: number,
  config: ThresholdConfig = DEFAULT_THRESHOLDS,
): RiskLevel {
  if (cellsPerMl >= config.cellsPerMlCritical || toxicFractionPct >= config.toxicFractionCriticalPct) {
    return 'high';
  }
  if (cellsPerMl >= config.cellsPerMlWarning || toxicFractionPct >= config.toxicFractionWarningPct) {
    return 'elevated';
  }
  return 'low';
}
