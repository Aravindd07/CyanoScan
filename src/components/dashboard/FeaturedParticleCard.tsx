import { Maximize2 } from 'lucide-react';
import type { ParticleRecord } from '@/api/contracts';
import { Card, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { ParticleClassBadge } from '@/components/common/StateFeedback';
import { ParticleOpticalRender } from '@/components/particles/ParticleOpticalRender';

interface FeaturedParticleCardProps {
  particle: ParticleRecord;
  onInspect: (particle: ParticleRecord) => void;
}

export function FeaturedParticleCard({
  particle,
  onInspect,
}: FeaturedParticleCardProps) {
  return (
    <Card className="flex h-full flex-col justify-between">
      <div>
        <CardHeader>
          <div>
            <CardTitle>Featured Particle</CardTitle>
            <p className="text-[11px] text-[#8A9A95]">
              {particle.id} · {particle.speciesGroup}
            </p>
          </div>
          <span className="cyano-pill-tag">
            {particle.confidence != null ? `${particle.confidence.toFixed(1)}% conf.` : 'Pending'}
          </span>
        </CardHeader>

        {/* Side-by-side Before / After Pressure Pulse Frames */}
        <div className="grid grid-cols-2 gap-2.5">
          <div className="space-y-1">
            <div className="overflow-hidden rounded-2xl border border-[#DCEAE0] dark:border-[#244139]">
              <ParticleOpticalRender
                particle={particle}
                mode="pre"
                className="h-28 w-full object-cover"
              />
            </div>
            <p className="text-center text-[11px] font-medium text-[#5E706A] dark:text-[#96B0A8]">
              Before pulse
            </p>
          </div>
          <div className="space-y-1">
            <div className="overflow-hidden rounded-2xl border border-[#DCEAE0] dark:border-[#244139]">
              <ParticleOpticalRender
                particle={particle}
                mode="post"
                className="h-28 w-full object-cover"
              />
            </div>
            <p className="text-center text-[11px] font-medium text-[#1E3A8A] dark:text-[#93C5FD]">
              After Pulse ({particle.deltaBrightnessPct != null ? `${particle.deltaBrightnessPct.toFixed(1)}%` : '—'})
            </p>
          </div>
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[#EDF5EE] pt-3 dark:border-[#223B34]">
        <div className="flex items-center gap-2">
          <ParticleClassBadge particleClass={particle.particleClass} />
          <span className="text-xs font-semibold text-[#1B2B27] dark:text-[#E6F5EA]">
            Δvz {particle.sinkingVelocityUmPerS != null ? `+${particle.sinkingVelocityUmPerS.toFixed(1)} μm/s` : '—'}
          </span>
        </div>
        <Button
          variant="secondary"
          size="sm"
          onClick={() => onInspect(particle)}
        >
          <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
          Inspect
        </Button>
      </div>
    </Card>
  );
}
