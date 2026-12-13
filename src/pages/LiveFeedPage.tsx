import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  CheckCircle2,
  Clock,
  HelpCircle,
  Pause,
  Play,
  SlidersHorizontal,
  Video,
  Zap,
} from 'lucide-react';
import { cyanoscanApi, queryKeys } from '@/api/client';
import type { ParticleClass, ParticleRecord } from '@/api/contracts';
import { useStation, useTriggerManualPulse } from '@/hooks/useStation';
import { cn, formatShortTime } from '@/lib/utils';
import { Card, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import {
  ParticleClassBadge,
  StationOfflineBanner,
} from '@/components/common/StateFeedback';

const CLASS_BOX_META: Record<
  ParticleClass,
  { border: string; bg: string; label: string; tag: string }
> = {
  cyano: {
    border: 'border-[#3B82F6]',
    bg: 'bg-[#3B82F6] text-[#0E1E19]',
    label: 'Cyano (Vesicle+)',
    tag: 'CYANO',
  },
  non_responsive: {
    border: 'border-[#8A9A95]',
    bg: 'bg-[#5A6A65] text-white',
    label: 'Non-responsive',
    tag: 'NON-RESP',
  },
  uncertain: {
    border: 'border-[#F5B83D]',
    bg: 'bg-[#F5B83D] text-[#1B2B27]',
    label: 'Uncertain',
    tag: 'UNCERTAIN',
  },
};

export function LiveFeedPage() {
  const {
    activeStationId,
    setSelectedStationId,
    stations,
    activeStation,
    dashboard,
    isOffline,
  } = useStation();

  const pulseMutation = useTriggerManualPulse();
  const [pulsePhase, setPulsePhase] = useState<'pre' | 'post'>('post');
  const [paused, setPaused] = useState(false);
  const [countdownSec, setCountdownSec] = useState(10);
  const [selectedParticle, setSelectedParticle] = useState<ParticleRecord | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const { data: particlesData } = useQuery({
    queryKey: queryKeys.particles({ stationId: activeStationId }),
    queryFn: () => cyanoscanApi.fetchParticles({ stationId: activeStationId }),
    enabled: Boolean(activeStationId),
    staleTime: 8_000,
  });

  const particles = (particlesData?.items ?? []).slice(0, 6);

  // Cycle countdown timer (10s in mock mode)
  useEffect(() => {
    if (paused || isOffline) return;
    const timer = window.setInterval(() => {
      setCountdownSec((prev) => (prev <= 1 ? 10 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [paused, isOffline]);

  // Animated flow-tube simulation canvas when using mock://stream/*
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    let tick = 0;

    const draw = () => {
      if (!paused) tick += 0.65;
      const w = canvas.width;
      const h = canvas.height;

      const grad = ctx.createLinearGradient(0, 0, 0, h);
      grad.addColorStop(0, pulsePhase === 'pre' ? '#102922' : '#0A1A15');
      grad.addColorStop(1, pulsePhase === 'pre' ? '#183C33' : '#0D231C');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);

      // Flow tube grid lines
      ctx.strokeStyle = 'rgba(46, 216, 74, 0.12)';
      ctx.lineWidth = 1;
      for (let y = 40; y < h; y += 60) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(w, y);
        ctx.stroke();
      }

      // Background micro-flow streaks
      ctx.fillStyle = 'rgba(217, 245, 220, 0.14)';
      for (let i = 0; i < 28; i++) {
        const px = ((i * 87 + tick * (1.2 + (i % 3) * 0.4)) % (w + 20)) - 10;
        const py = 22 + ((i * 53) % (h - 44));
        ctx.beginPath();
        ctx.arc(px, py, 1.5, 0, Math.PI * 2);
        ctx.fill();
      }

      // Render particles matching bounding box coordinates
      particles.forEach((p, idx) => {
        const cx = ((p.bbox.xPct + p.bbox.wPct / 2) / 100) * w;
        const driftY =
          pulsePhase === 'post' && p.particleClass === 'cyano'
            ? 8 + Math.sin(tick * 0.08 + idx) * 2
            : Math.sin(tick * 0.06 + idx) * 2;
        const cy = ((p.bbox.yPct + p.bbox.hPct / 2) / 100) * h + driftY;

        const isCyano = p.particleClass === 'cyano';
        const isUncertain = p.particleClass === 'uncertain';
        const clusterColor = isCyano
          ? pulsePhase === 'pre'
            ? '#88F59A'
            : '#22745A'
          : isUncertain
            ? '#D2CC89'
            : '#6D9285';

        for (let k = 0; k < 7; k++) {
          const angle = (k / 7) * Math.PI * 2;
          const ox = Math.cos(angle) * 7;
          const oy = Math.sin(angle) * 6;
          ctx.beginPath();
          ctx.arc(cx + ox, cy + oy, 5, 0, Math.PI * 2);
          ctx.fillStyle = clusterColor;
          ctx.fill();

          if (isCyano && pulsePhase === 'pre') {
            ctx.beginPath();
            ctx.arc(cx + ox, cy + oy, 2.2, 0, Math.PI * 2);
            ctx.fillStyle = '#EBFFF0';
            ctx.fill();
          }
        }
      });

      rafId = window.requestAnimationFrame(draw);
    };

    rafId = window.requestAnimationFrame(draw);
    return () => window.cancelAnimationFrame(rafId);
  }, [particles, pulsePhase, paused]);

  const isRealMjpeg =
    !isOffline &&
    (activeStation?.mjpegStreamUrl?.startsWith('/stream/') ||
      activeStation?.mjpegStreamUrl?.startsWith('http://') ||
      activeStation?.mjpegStreamUrl?.startsWith('https://'));

  const mjpegSrc = isRealMjpeg
    ? `${activeStation?.mjpegStreamUrl}?phase=${pulsePhase}${paused ? '&still=true' : ''}&cycle=${encodeURIComponent(dashboard?.latestCycleId ?? '')}`
    : undefined;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-[#1B2B27] dark:text-[#E6F5EA]">
            Live Optical Flow Tube Feed
          </h1>
          <p className="text-xs text-[#8A9A95]">
            MJPEG macro-camera bounding boxes · Toggle pre-pulse vs. post-pulse vesicle collapse
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Select station feed"
            value={activeStationId}
            onChange={(e) => setSelectedStationId(e.target.value)}
            className="h-9 rounded-xl border border-[#DCEAE0] bg-white px-3 text-xs font-semibold text-[#1B2B27] dark:border-[#244139] dark:bg-[#132420] dark:text-[#E6F5EA]"
          >
            {stations.map((st) => (
              <option key={st.id} value={st.id}>
                {st.name} ({st.status})
              </option>
            ))}
          </select>

          <Button
            variant="default"
            size="sm"
            disabled={isOffline || pulseMutation.isPending}
            onClick={() => {
              pulseMutation.mutate(activeStationId);
              setCountdownSec(10);
            }}
          >
            <Zap className="h-3.5 w-3.5" aria-hidden="true" />
            Trigger Pulse
          </Button>
        </div>
      </div>

      {isOffline && activeStation && <StationOfflineBanner station={activeStation} />}

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        {/* Video / Optical Feed Panel */}
        <Card className="xl:col-span-8">
          <CardHeader className="flex-wrap">
            <div className="flex items-center gap-2">
              <div className="flex h-8 w-8 items-center justify-center rounded-full bg-[#1E3A8A] text-[#3B82F6]">
                <Video className="h-4 w-4" aria-hidden="true" />
              </div>
              <div>
                <CardTitle>
                  {activeStation?.name ?? 'Station'} •Clear Tube Stream
                </CardTitle>
                <p className="text-[11px] text-[#8A9A95]">
                  {isRealMjpeg ? activeStation?.mjpegStreamUrl : 'Simulated MJPEG Optical Loop · 382 kPa pulse'}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {/* Pre / Post Toggle */}
              <div
                className="inline-flex rounded-xl bg-[#EEF7F0] p-1 dark:bg-[#0F1E1A]"
                role="group"
                aria-label="Pre-pulse or Post-pulse optical frame toggle"
              >
                <button
                  type="button"
                  onClick={() => setPulsePhase('pre')}
                  aria-pressed={pulsePhase === 'pre'}
                  className={cn(
                    'rounded-lg px-3 py-1 text-xs font-semibold transition-colors',
                    pulsePhase === 'pre'
                      ? 'bg-[#1E3A8A] text-white'
                      : 'text-[#5E706A] dark:text-[#96B0A8]',
                  )}
                >
                  Pre-Pulse
                </button>
                <button
                  type="button"
                  onClick={() => setPulsePhase('post')}
                  aria-pressed={pulsePhase === 'post'}
                  className={cn(
                    'rounded-lg px-3 py-1 text-xs font-semibold transition-colors',
                    pulsePhase === 'post'
                      ? 'bg-[#3B82F6] text-[#0E1E19]'
                      : 'text-[#5E706A] dark:text-[#96B0A8]',
                  )}
                >
                  Post-Pulse
                </button>
              </div>

              <Button
                variant="outline"
                size="sm"
                onClick={() => setPaused((p) => !p)}
                aria-label={paused ? 'Resume stream' : 'Pause stream'}
              >
                {paused ? <Play className="h-3.5 w-3.5" /> : <Pause className="h-3.5 w-3.5" />}
                {paused ? 'Resume' : 'Pause'}
              </Button>
            </div>
          </CardHeader>

          {/* Feed Viewport with Bounding Boxes */}
          <div className="relative aspect-[4/3] w-full overflow-hidden rounded-[18px] border border-[#DCEAE0] bg-[#0B1C18] dark:border-[#244139]">
            {isRealMjpeg && mjpegSrc ? (
              <img
                src={mjpegSrc}
                alt={`Live MJPEG feed from ${activeStation?.name}`}
                className="h-full w-full object-fill"
              />
            ) : (
              <canvas
                ref={canvasRef}
                width={512}
                height={384}
                className="h-full w-full object-fill"
                aria-label="Live optical flow tube stream with particle bounding boxes"
              />
            )}

            {/* Colored + Labeled Detection Boxes */}
            {!isOffline &&
              particles.map((pt) => {
                const meta = CLASS_BOX_META[pt.particleClass];
                const isSelected = selectedParticle?.id === pt.id;
                return (
                  <button
                    key={pt.id}
                    type="button"
                    onClick={() => setSelectedParticle(pt)}
                    style={{
                      left: `${pt.bbox.xPct}%`,
                      top: `${pt.bbox.yPct + (pulsePhase === 'post' && pt.particleClass === 'cyano' ? 4 : 0)}%`,
                      width: `${pt.bbox.wPct}%`,
                      height: `${pt.bbox.hPct}%`,
                    }}
                    aria-label={`${pt.id} ${meta.label} ${pt.confidence != null ? `${pt.confidence}%` : 'pending'} confidence`}
                    className={cn(
                      'absolute rounded-lg border-2 transition-all focus:outline-none',
                      meta.border,
                      isSelected ? 'ring-2 ring-white scale-105' : 'hover:scale-105',
                    )}
                  >
                    <span
                      className={cn(
                        'absolute -top-5 left-0 inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[9px] font-bold shadow-sm whitespace-nowrap',
                        meta.bg,
                      )}
                    >
                      {pt.particleClass === 'cyano' && <CheckCircle2 className="h-2.5 w-2.5" />}
                      {pt.particleClass === 'uncertain' && <HelpCircle className="h-2.5 w-2.5" />}
                      {meta.tag} {pt.confidence != null ? `${pt.confidence.toFixed(0)}%` : '—'}
                    </span>
                  </button>
                );
              })}

            {/* Top HUD Overlay: Cycle Countdown */}
            <div className="pointer-events-none absolute left-3 top-3 flex flex-wrap items-center gap-2">
              <Badge tone="teal" className="bg-[#0B1814]/85 text-white">
                <Clock className="h-3 w-3 text-[#3B82F6]" aria-hidden="true" />
                Next cycle: {isOffline ? 'Paused' : `${countdownSec}s`}
              </Badge>
              <Badge tone="green" className="bg-[#0B1814]/85 text-[#93C5FD]">
                Mode: {pulsePhase === 'pre' ? 'Pre-Pulse Baseline' : 'Post-Pulse Collapse'}
              </Badge>
            </div>
          </div>

          {/* Legend (Icons + Labels + Colors) */}
          <div className="mt-3 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex flex-wrap items-center gap-4">
              <span className="inline-flex items-center gap-1.5 font-medium">
                <span className="h-3 w-3 rounded-xs border-2 border-[#3B82F6] bg-[#3B82F6]/25" />
                Cyano (Gas-vesicle collapse)
              </span>
              <span className="inline-flex items-center gap-1.5 font-medium">
                <span className="h-3 w-3 rounded-xs border-2 border-[#8A9A95] bg-[#8A9A95]/25" />
                Non-responsive
              </span>
              <span className="inline-flex items-center gap-1.5 font-medium">
                <span className="h-3 w-3 rounded-xs border-2 border-[#F5B83D] bg-[#F5B83D]/25" />
                Uncertain
              </span>
            </div>
            <span className="text-[11px] text-[#8A9A95]">
              Cycle {dashboard?.latestCycleId ?? '—'} · Click any box to inspect
            </span>
          </div>
        </Card>

        {/* Right Side: Countdown + Live Frame Log */}
        <Card className="flex flex-col justify-between xl:col-span-4">
          <div>
            <CardHeader>
              <CardTitle>Tracked Frame Detections</CardTitle>
              <span className="cyano-pill-tag">{particles.length} active</span>
            </CardHeader>

            <div className="space-y-2.5">
              {particles.map((pt) => (
                <button
                  key={pt.id}
                  type="button"
                  onClick={() => setSelectedParticle(pt)}
                  className={cn(
                    'flex w-full items-center justify-between rounded-2xl border p-3 text-left transition-colors',
                    selectedParticle?.id === pt.id
                      ? 'border-[#3B82F6] bg-[#EFF6FF] dark:bg-[#193B2C]'
                      : 'border-[#E6EFE8] hover:bg-[#F6FCF7] dark:border-[#223B34] dark:hover:bg-[#19302A]',
                  )}
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-semibold">{pt.id}</span>
                      <ParticleClassBadge particleClass={pt.particleClass} />
                    </div>
                    <p className="mt-1 text-[11px] text-[#5E706A] dark:text-[#96B0A8]">
                      {pt.speciesGroup}
                    </p>
                  </div>
                  <div className="text-right text-[11px]">
                    <p className="font-semibold text-[#1E3A8A] dark:text-[#93C5FD]">
                      ΔI {pt.deltaBrightnessPct != null ? `${pt.deltaBrightnessPct.toFixed(1)}%` : '—'}
                    </p>
                    <p className="text-[#8A9A95]">
                      {pt.sinkingVelocityUmPerS != null ? `+${pt.sinkingVelocityUmPerS.toFixed(1)} μm/s` : 'Pending'} · {formatShortTime(pt.timestamp)}
                    </p>
                  </div>
                </button>
              ))}
            </div>
          </div>

          {selectedParticle && (
            <div className="mt-4 rounded-2xl bg-[#F4FBF5] p-3 text-xs dark:bg-[#0F1E1A]">
              <div className="flex items-center gap-1.5 font-semibold text-[#1E3A8A] dark:text-[#93C5FD]">
                <SlidersHorizontal className="h-3.5 w-3.5" />
                Selected Box: {selectedParticle.id}
              </div>
              <p className="mt-1 text-[11px] text-[#5E706A] dark:text-[#96B0A8]">
                {selectedParticle.notes}
              </p>
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
