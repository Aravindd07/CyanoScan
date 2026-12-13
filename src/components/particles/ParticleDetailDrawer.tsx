import { useState } from 'react';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { FlaskConical, X } from 'lucide-react';
import type { ConfirmationStatus, ParticleRecord } from '@/api/contracts';
import { cyanoscanApi } from '@/api/client';
import { formatTimestamp } from '@/lib/utils';
import { BeforeAfterSlider } from './BeforeAfterSlider';
import { ParticleClassBadge } from '@/components/common/StateFeedback';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';

interface ParticleDetailDrawerProps {
  particle: ParticleRecord | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

const CONFIRMATION_LABELS: Record<ConfirmationStatus, string> = {
  not_required: 'Not required (non-cyano)',
  pending_elisa: 'Pending ELISA / LC-MS',
  confirmed_microcystin: 'Confirmed Toxin (ELISA/LC-MS)',
  non_toxic_strain: 'Non-toxigenic strain verified',
};

export function ParticleDetailDrawer({
  particle,
  open,
  onOpenChange,
}: ParticleDetailDrawerProps) {
  const [gradCam, setGradCam] = useState(true);
  const queryClient = useQueryClient();

  const updateConfirmation = useMutation({
    mutationFn: ({ id, status }: { id: string; status: ConfirmationStatus }) =>
      cyanoscanApi.updateParticleConfirmation(id, status),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['particles'] });
    },
  });

  if (!particle) return null;

  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-[#0C1815]/50 backdrop-blur-sm data-[state=open]:animate-in data-[state=closed]:animate-out" />
        <DialogPrimitive.Content
          aria-describedby="particle-drawer-desc"
          className="fixed inset-y-0 right-0 z-50 flex w-full max-w-lg flex-col overflow-y-auto bg-white p-6 shadow-2xl dark:bg-[#132420] sm:rounded-l-[24px]"
        >
          <div className="flex items-start justify-between gap-3 border-b border-[#E5EFE7] pb-4 dark:border-[#223B34]">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <DialogPrimitive.Title className="text-lg font-semibold text-[#1B2B27] dark:text-[#E6F5EA]">
                  Particle {particle.id}
                </DialogPrimitive.Title>
                <ParticleClassBadge particleClass={particle.particleClass} />
              </div>
              <p id="particle-drawer-desc" className="mt-1 text-xs text-[#8A9A95]">
                Cycle {particle.cycleId} · {formatTimestamp(particle.timestamp)}
              </p>
            </div>
            <DialogPrimitive.Close asChild>
              <Button variant="ghost" size="icon" aria-label="Close particle details">
                <X className="h-4 w-4" />
              </Button>
            </DialogPrimitive.Close>
          </div>

          <div className="mt-5 space-y-5">
            <BeforeAfterSlider
              particle={particle}
              showGradCam={gradCam}
              onToggleGradCam={setGradCam}
            />

            {/* Signature Metrics */}
            <div className="rounded-[18px] bg-[#F4FBF5] p-4 dark:bg-[#0F1E1A]">
              <div className="mb-2.5 flex items-center justify-between">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-[#1E3A8A] dark:text-[#93C5FD]">
                  Measured Optical &amp; Settling Signature
                </h3>
                <Badge tone="green">
                  {particle.confidence != null ? `${particle.confidence.toFixed(1)}% conf.` : 'Pending'}
                </Badge>
              </div>
              <dl className="grid grid-cols-2 gap-3 text-xs">
                <div>
                  <dt className="text-[#8A9A95]">Species Group</dt>
                  <dd className="font-semibold text-[#1B2B27] dark:text-[#E6F5EA]">
                    {particle.speciesGroup}
                  </dd>
                </div>
                <div>
                  <dt className="text-[#8A9A95]">Δ Brightness (Measured)</dt>
                  <dd className="font-semibold text-[#1B2B27] dark:text-[#E6F5EA]">
                    {particle.deltaBrightnessPct != null ? `${particle.deltaBrightnessPct.toFixed(1)}%` : '—'} (I: {particle.preIntensity ?? '—'} to{particle.postIntensity != null ? particle.postIntensity.toFixed(1) : '—'})
                  </dd>
                </div>
                <div>
                  <dt className="text-[#8A9A95]">Δ Contrast</dt>
                  <dd className="font-semibold text-[#1B2B27] dark:text-[#E6F5EA]">
                    {particle.deltaContrastPct != null ? `${particle.deltaContrastPct >= 0 ? '+' : ''}${particle.deltaContrastPct.toFixed(1)}%` : '—'}
                  </dd>
                </div>
                <div>
                  <dt className="text-[#8A9A95]">Post-Pulse Sinking (Δvz)</dt>
                  <dd className="font-semibold text-[#1B2B27] dark:text-[#E6F5EA]">
                    {particle.sinkingVelocityUmPerS != null ? `+${particle.sinkingVelocityUmPerS.toFixed(1)} μm/s` : '—'}
                  </dd>
                </div>
                <div>
                  <dt className="text-[#8A9A95]">Projected Area</dt>
                  <dd className="font-semibold text-[#1B2B27] dark:text-[#E6F5EA]">
                    {particle.areaUm2 != null ? `${particle.areaUm2} μm²` : '—'}
                  </dd>
                </div>
                <div>
                  <dt className="text-[#8A9A95]">Circularity</dt>
                  <dd className="font-semibold text-[#1B2B27] dark:text-[#E6F5EA]">
                    {particle.circularity.toFixed(2)}
                  </dd>
                </div>
              </dl>
              <p className="mt-3 text-[11px] leading-relaxed text-[#5E706A] dark:text-[#96B0A8]">
                The prototype measures image changes. Physical calibration and field validation remain pending.
              </p>
            </div>

            {/* Honest Scope & Confirmatory Lab Status */}
            <div className="rounded-[18px] border border-[#DCEAE0] p-4 dark:border-[#244139]">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#1E3A8A] dark:text-[#93C5FD]">
                <FlaskConical className="h-4 w-4" aria-hidden="true" />
                <span>Confirmatory Toxin Assay (ELISA / LC-MS)</span>
              </div>
              <p className="mt-1.5 text-xs text-[#5E706A] dark:text-[#96B0A8]">
                {particle.notes}
              </p>
              <div className="mt-3">
                <label
                  htmlFor="particle-confirmation-select"
                  className="mb-1 block text-[11px] font-medium text-[#8A9A95]"
                >
                  Lab Confirmation Status
                </label>
                <select
                  id="particle-confirmation-select"
                  value={particle.confirmationStatus}
                  disabled={updateConfirmation.isPending}
                  onChange={(e) =>
                    updateConfirmation.mutate({
                      id: particle.id,
                      status: e.target.value as ConfirmationStatus,
                    })
                  }
                  className="h-9 w-full rounded-xl border border-[#DCEAE0] bg-white px-3 text-xs font-medium text-[#1B2B27] dark:border-[#244139] dark:bg-[#0F1E1A] dark:text-[#E6F5EA]"
                >
                  {Object.entries(CONFIRMATION_LABELS).map(([val, label]) => (
                    <option key={val} value={val}>
                      {label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
