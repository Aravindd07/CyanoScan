import { useState } from 'react';
import { Eye, SlidersHorizontal } from 'lucide-react';
import type { ParticleRecord } from '@/api/contracts';
import { ParticleOpticalRender } from './ParticleOpticalRender';
import { Switch } from '@/components/ui/switch';
import { Badge } from '@/components/ui/badge';

interface BeforeAfterSliderProps {
  particle: ParticleRecord;
  showGradCam?: boolean;
  onToggleGradCam?: (next: boolean) => void;
  compact?: boolean;
}

export function BeforeAfterSlider({
  particle,
  showGradCam: controlledGradCam,
  onToggleGradCam,
  compact = false,
}: BeforeAfterSliderProps) {
  const [splitPct, setSplitPct] = useState(50);
  const [internalGradCam, setInternalGradCam] = useState(false);

  const gradCam = controlledGradCam ?? internalGradCam;
  const handleGradCamChange = (next: boolean) => {
    if (onToggleGradCam) {
      onToggleGradCam(next);
    } else {
      setInternalGradCam(next);
    }
  };

  return (
    <div className="space-y-2.5">
      <div
        className={`relative overflow-hidden rounded-[18px] border border-[#DCEAE0] bg-[#0B1C18] dark:border-[#244139] ${
          compact ? 'h-36' : 'h-48'
        }`}
      >
        {/* Base layer: Post-Pulse */}
        <ParticleOpticalRender
          particle={particle}
          mode="post"
          showGradCam={gradCam}
          className="h-full w-full object-cover"
        />

        {/* Clipped overlay: Pre-Pulse */}
        <div
          className="absolute inset-0 overflow-hidden"
          style={{ clipPath: `inset(0 ${100 - splitPct}% 0 0)` }}
        >
          <ParticleOpticalRender
            particle={particle}
            mode="pre"
            showGradCam={gradCam}
            className="h-full w-full object-cover"
          />
        </div>

        {/* Vertical divider handle */}
        <div
          className="pointer-events-none absolute inset-y-0 w-0.5 bg-[#3B82F6] shadow-[0_0_8px_rgba(46,216,74,0.85)]"
          style={{ left: `${splitPct}%` }}
          aria-hidden="true"
        >
          <div className="absolute top-1/2 -left-3 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-full bg-[#3B82F6] text-[#0F241C] shadow">
            <SlidersHorizontal className="h-3.5 w-3.5" />
          </div>
        </div>

        {/* Corner mode tags */}
        <div className="pointer-events-none absolute bottom-2 left-2 flex items-center gap-1.5">
          <Badge tone="teal" className="bg-[#1E3A8A]/90 text-[10px] text-white">
            Before Pulse
          </Badge>
        </div>
        <div className="pointer-events-none absolute bottom-2 right-2 flex items-center gap-1.5">
          <Badge tone="green" className="bg-[#0E241E]/90 text-[10px] text-[#93C5FD]">
            After Pulse ({particle.deltaBrightnessPct != null ? `${particle.deltaBrightnessPct > 0 ? '+' : ''}${particle.deltaBrightnessPct.toFixed(1)}%` : '—'})
          </Badge>
        </div>
      </div>

      {/* Accessible range input & Grad-CAM toggle */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <label className="flex flex-1 min-w-[140px] items-center gap-2 text-xs text-[#8A9A95]">
          <span className="sr-only">Before and after pulse comparison slider</span>
          <span className="text-[11px] font-medium text-[#1B2B27] dark:text-[#E0F2FE]">
            Split {splitPct}%
          </span>
          <input
            type="range"
            min={0}
            max={100}
            value={splitPct}
            onChange={(e) => setSplitPct(Number(e.target.value))}
            aria-label="Compare before and after pressure pulse"
            className="h-1.5 flex-1 cursor-pointer accent-[#3B82F6]"
          />
        </label>

        {!particle.before_url && <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-[#1B2B27] dark:text-[#E0F2FE]">
          <Eye className="h-3.5 w-3.5 text-[#1E3A8A] dark:text-[#3B82F6]" aria-hidden="true" />
          <span>Grad-CAM</span>
          <Switch
            checked={gradCam}
            onCheckedChange={handleGradCamChange}
            aria-label="Toggle Grad-CAM attention overlay"
          />
        </label>}
      </div>
    </div>
  );
}
