import type { ParticleRecord } from '@/api/contracts';
import { Card, CardHeader, CardTitle } from '@/components/ui/card';
import { BeforeAfterSlider } from '@/components/particles/BeforeAfterSlider';
import { ParticleClassBadge } from '@/components/common/StateFeedback';

interface SelectedParticleCardProps {
  particle: ParticleRecord;
  onOpenDrawer: (particle: ParticleRecord) => void;
}

export function SelectedParticleCard({
  particle,
  onOpenDrawer,
}: SelectedParticleCardProps) {
  return (
    <Card className="flex h-full flex-col justify-between">
      <div>
        <CardHeader>
          <div>
            <CardTitle>Selected Particle</CardTitle>
            <p className="text-[11px] text-[#8A9A95]">
              {particle.id} · {particle.speciesGroup}
            </p>
          </div>
          <ParticleClassBadge particleClass={particle.particleClass} />
        </CardHeader>

        <BeforeAfterSlider particle={particle} compact />
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[#EDF5EE] pt-2.5 text-[11px] dark:border-[#223B34]">
        <span className="text-[#5E706A] dark:text-[#96B0A8]">
          ΔI: <strong>{particle.deltaBrightnessPct != null ? `${particle.deltaBrightnessPct.toFixed(1)}%` : '—'}</strong> · ΔContrast:{' '}
          <strong>{particle.deltaContrastPct != null ? `${particle.deltaContrastPct >= 0 ? '+' : ''}${particle.deltaContrastPct.toFixed(1)}%` : '—'}</strong> · Δvz:{' '}
          <strong>{particle.sinkingVelocityUmPerS != null ? `+${particle.sinkingVelocityUmPerS.toFixed(1)} μm/s` : '—'}</strong>
        </span>
        <button
          type="button"
          onClick={() => onOpenDrawer(particle)}
          className="font-semibold text-[#1E3A8A] hover:underline dark:text-[#3B82F6]"
        >
          Full signature 鈫?        </button>
      </div>
    </Card>
  );
}
