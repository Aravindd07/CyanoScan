import { useMemo } from 'react';
import type { ParticleRecord } from '@/api/contracts';

interface ParticleOpticalRenderProps {
  particle: ParticleRecord;
  mode: 'pre' | 'post';
  showGradCam?: boolean;
  className?: string;
}

/**
 * Deterministic macro-camera optical frame preview for a particle before or after
 * the gas-vesicle pressure pulse, with optional Grad-CAM attention overlay.
 */
export function ParticleOpticalRender({
  particle,
  mode,
  showGradCam = false,
  className = '',
}: ParticleOpticalRenderProps) {
  const nodes = useMemo(() => {
    const seed = particle.visualSeed || 101;
    const isFilament = particle.speciesGroup.toLowerCase().includes('filament') ||
      particle.speciesGroup.toLowerCase().includes('bundle');
    const isSilt = particle.speciesGroup.toLowerCase().includes('silt') ||
      particle.speciesGroup.toLowerCase().includes('diatom');

    const count = isFilament ? 11 : isSilt ? 5 : 14;
    const items: Array<{ cx: number; cy: number; r: number; vesicleOffset: number }> = [];

    for (let i = 0; i < count; i++) {
      const angle = (i / count) * Math.PI * 2 + (seed % 7) * 0.4;
      const dist = isFilament
        ? (i - count / 2) * 7.2
        : 10 + ((seed * (i + 3)) % 22);
      const cx = isFilament
        ? 100 + dist
        : 100 + Math.cos(angle) * dist;
      const cyBase = isFilament
        ? 62 + Math.sin(i * 0.8 + seed) * 9
        : 62 + Math.sin(angle) * dist * 0.82;
      const r = isSilt ? 6 + (i % 4) * 2 : 5.5 + ((seed + i) % 4) * 1.3;
      items.push({
        cx,
        cy: mode === 'post' && particle.particleClass === 'cyano' ? cyBase + 10 : cyBase,
        r,
        vesicleOffset: ((seed + i) % 3) - 1,
      });
    }
    return { items, isSilt };
  }, [particle.visualSeed, particle.speciesGroup, particle.particleClass, mode]);

  const crop = mode === 'pre' ? particle.before_url : particle.after_url;
  if (crop) {
    return <img src={crop} alt={mode === 'pre' ? 'Before pressure' : 'After pressure'}
      className={className} style={{ objectFit:'contain', background:'#142333' }} />;
  }
  const isCyano = particle.particleClass === 'cyano';
  const isUncertain = particle.particleClass === 'uncertain';
  const prePhase = mode === 'pre';

  const cellFill = nodes.isSilt
    ? prePhase
      ? '#8F968E'
      : '#8B928A'
    : isCyano
      ? prePhase
        ? '#88F59A'
        : '#1E6D55'
      : isUncertain
        ? prePhase
          ? '#D6D9B2'
          : '#A9B08A'
        : prePhase
          ? '#65A87D'
          : '#62A37A';

  const vesicleCoreFill = prePhase ? '#E8FFF0' : '#123A2E';
  const uid = `${particle.id}-${mode}`.replace(/[^a-zA-Z0-9_-]/g, '');

  return (
    <svg
      viewBox="0 0 200 130"
      className={className}
      role="img"
      aria-label={`${particle.id} ${prePhase ? 'pre-pulse' : 'post-pulse'} optical frame`}
    >
      <defs>
        <linearGradient id={`bg-${uid}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={prePhase ? '#122923' : '#0B1C18'} />
          <stop offset="100%" stopColor={prePhase ? '#193B32' : '#0E241E'} />
        </linearGradient>
        <radialGradient id={`cam-${uid}`} cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#FF3B30" stopOpacity="0.88" />
          <stop offset="45%" stopColor="#F5B83D" stopOpacity="0.62" />
          <stop offset="78%" stopColor="#2ED84A" stopOpacity="0.26" />
          <stop offset="100%" stopColor="#2ED84A" stopOpacity="0" />
        </radialGradient>
      </defs>

      <rect width="200" height="130" fill={`url(#bg-${uid})`} />

      {/* Optical flow tube horizontal calibration lines */}
      <g stroke="#2ED84A" strokeOpacity="0.14" strokeWidth="0.7" strokeDasharray="3 3">
        <line x1="8" y1="28" x2="192" y2="28" />
        <line x1="8" y1="65" x2="192" y2="65" />
        <line x1="8" y1="102" x2="192" y2="102" />
      </g>

      {/* Colony / Particle cells */}
      <g>
        {nodes.items.map((cell, idx) => (
          <g key={idx}>
            <circle
              cx={cell.cx}
              cy={cell.cy}
              r={cell.r}
              fill={cellFill}
              fillOpacity={prePhase ? 0.88 : 0.94}
              stroke={isCyano ? '#2ED84A' : '#9EB3AB'}
              strokeOpacity={prePhase ? 0.55 : 0.85}
              strokeWidth={prePhase ? 0.9 : 1.3}
            />
            {/* Refractive gas vesicles visible pre-pulse in cyanobacteria */}
            {isCyano && (
              <ellipse
                cx={cell.cx + cell.vesicleOffset}
                cy={cell.cy - 0.5}
                rx={prePhase ? cell.r * 0.48 : cell.r * 0.22}
                ry={prePhase ? cell.r * 0.34 : cell.r * 0.14}
                fill={vesicleCoreFill}
                fillOpacity={prePhase ? 0.92 : 0.55}
              />
            )}
          </g>
        ))}
      </g>

      {/* Sinking velocity vector shown post-pulse for gas-vesicle collapse */}
      {!prePhase && isCyano && (
        <g stroke="#2ED84A" strokeWidth="1.6" fill="none">
          <line x1="168" y1="42" x2="168" y2="86" />
          <polyline points="163,80 168,86 173,80" />
          <text
            x="168"
            y="36"
            textAnchor="middle"
            fill="#9CF6AE"
            fontSize="7.5"
            fontFamily="Poppins, sans-serif"
            stroke="none"
          >
            +{particle.sinkingVelocityUmPerS != null ? particle.sinkingVelocityUmPerS.toFixed(1) : '0.0'} μm/s
          </text>
        </g>
      )}

      {/* Optional Grad-CAM attention overlay */}
      {showGradCam &&
        particle.gradCamHotspots.map((spot, idx) => (
          <circle
            key={idx}
            cx={(spot.x / 100) * 200}
            cy={(spot.y / 100) * 130 + (mode === 'post' && isCyano ? 10 : 0)}
            r={spot.radius * 1.45}
            fill={`url(#cam-${uid})`}
            opacity={spot.weight}
          />
        ))}

      {/* Subtle corner intensity readout */}
      <rect x="8" y="8" width="66" height="16" rx="6" fill="#0B1613" fillOpacity="0.72" />
      <text
        x="14"
        y="19"
        fill="#D9F5DC"
        fontSize="8"
        fontWeight="600"
        fontFamily="Inter, sans-serif"
      >
        {prePhase
          ? `PRE I=${particle.preIntensity ?? '—'}`
          : `POST I=${particle.postIntensity != null ? Math.round(particle.postIntensity) : '—'}`}
      </text>
    </svg>
  );
}
