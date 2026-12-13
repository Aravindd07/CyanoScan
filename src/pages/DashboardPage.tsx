import { useMemo, useState, type FormEvent } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Activity,
  Film,
  Image as ImageIcon,
  ShieldCheck,
  Sparkles,
  UploadCloud,
} from 'lucide-react';
import { Line, LineChart, ResponsiveContainer, Tooltip, YAxis } from 'recharts';
import { cyanoscanApi, type ChamberAnalyzeResponse } from '@/api/client';
import type {
  ClassificationSummary,
  CycleDetectionPoint,

  ParticleClass,
  ParticleRecord,
} from '@/api/contracts';
import { formatNumber } from '@/lib/utils';
import { DetectionsPerCycleChart } from '@/components/dashboard/DetectionsPerCycleChart';
import { FeaturedParticleCard } from '@/components/dashboard/FeaturedParticleCard';
import { ClassificationRecordsCard } from '@/components/dashboard/ClassificationRecordsCard';
import { ParticleDetailDrawer } from '@/components/particles/ParticleDetailDrawer';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardHeader, CardTitle } from '@/components/ui/card';
import { ErrorBanner, ParticleClassBadge } from '@/components/common/StateFeedback';

type BenchUploadMode = 'video' | 'image';

import './pair-review.css';

function Comparison({ particle }: { particle: ParticleRecord }) {
  const score = particle.pair_cnn_score;
  if (score == null) return <span className="pair-missing">No score</span>;
  const state = particle.model_comparison;
  const flag = particle.pair_cnn_label === 'responsive';
  return <div className="pair-score">
    <span>{flag ? 'Response' : 'No response'} · {(100 * (flag ? score : 1 - score)).toFixed(1)}%</span>
    <small data-state={state}>{state === 'review' ? 'Disagree · review' :
      state === 'agree' ? 'Agree' : 'Primary uncertain'}</small>
  </div>;
}

function CompareSummary({ result }: { result: ChamberAnalyzeResponse }) {
  const [disagreements,total] = [result.review_count ?? 0, result.particles.length];
  const n = result.particles.filter(p => p.pair_cnn_score != null).length;
  const state = result.pair_cnn_status;
  return <div className="pair-banner" role="status">
    <div><strong>{result.primary_model ?? 'No primary result'}</strong> · Primary</div>
    <div><strong>Paired CNN</strong> · {state === 'active' ? n + ' of ' + total + ' scored' :
      state === 'no_matches' ? 'No matches' : state === 'no_valid_crops' ? 'No valid crops' :
      state === 'disabled' ? 'Disabled' : 'Unavailable'}</div>
    {n > 0 && <div className="pair-count" data-warn={disagreements > 0}>
      {disagreements} {disagreements === 1 ? 'disagreement' : 'disagreements'}
    </div>}
    <p>Compare simulated optical responses. The paired CNN never changes the primary result. Scores are model outputs, not proof of toxicity.</p>
  </div>;
}

export function DashboardPage() {
  const queryClient = useQueryClient();
  const [drawerParticle, setDrawerParticle] = useState<ParticleRecord | null>(null);

  const [uploadMode, setUploadMode] = useState<BenchUploadMode>('image');
  const [beforeFile, setBeforeFile] = useState<File | null>(null);
  const [afterFile, setAfterFile] = useState<File | null>(null);
  const [sessionId, setSessionId] = useState('chamber-demo-01');
  const [umPerPixel, setUmPerPixel] = useState('2.0');

  const [reviewOnly, setReviewOnly] = useState(false);
  const [analysisResult, setAnalysisResult] = useState<ChamberAnalyzeResponse | null>(null);
  const [analysisHistory, setAnalysisHistory] = useState<ChamberAnalyzeResponse[]>([]);

  const analyzeMutation = useMutation({
    mutationFn: cyanoscanApi.analyzeChamberPair,
    onSuccess: (res) => {
      setReviewOnly(false);
      setAnalysisResult(res);
      setAnalysisHistory((prev) => [...prev.slice(-7), res]);
      queryClient.invalidateQueries({ queryKey: ['particles'] });
    },
  });

  const handleModeChange = (nextMode: BenchUploadMode) => {
    if (nextMode === uploadMode) return;
    setAnalysisResult(null);
    setUploadMode(nextMode);
    setBeforeFile(null);
    setAfterFile(null);
    analyzeMutation.reset();
  };

  const handleAnalyzeSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!beforeFile || !afterFile) return;
    const scaleNum = Number(umPerPixel);
    analyzeMutation.mutate({
      before: beforeFile,
      after: afterFile,
      mode: uploadMode,
      sessionId: sessionId.trim() || 'chamber-demo-01',
      umPerAnalysisPixel: Number.isFinite(scaleNum) && scaleNum > 0 ? scaleNum : undefined,
    });
  };

  const uploadedParticles = analysisResult?.particles ?? [];

  const cycleCounts: CycleDetectionPoint[] = useMemo(
    () =>
      analysisHistory.map((item, idx) => {
        const toxicFlaggedCount =
          item.toxic_particle_count ??
          item.particles.filter((p) => p.particleClass === 'cyano').length;
        const nonToxicCount =
          item.non_responsive_count ??
          item.particles.filter((p) => p.particleClass === 'non_responsive').length;
        const uncertainCount =
          item.uncertain_count ??
          item.particles.filter((p) => p.particleClass === 'uncertain').length;
        return {
          cycleId: item.cycle_id,
          label: `Run ${idx + 1}`,
          timestamp: new Date().toISOString(),
          toxicFlaggedCount,
          nonToxicCount,
          uncertainCount,
          cellsPerMl: item.cells_per_ml ?? 0,
          pulseSuccessPct: 100,
        };
      }),
    [analysisHistory],
  );

  const liveSeries = useMemo(
    () =>
      analysisHistory.map((item, idx) => ({
        timestamp: new Date().toISOString(),
        label: `Run ${idx + 1}`,
        flagged: item.toxic_particle_count ?? 0,
        cycleId: item.cycle_id,
      })),
    [analysisHistory],
  );

  const classificationSummary: ClassificationSummary = useMemo(() => {
    const cyanoCount =
      analysisResult?.toxic_particle_count ??
      uploadedParticles.filter((p) => p.particleClass === 'cyano').length;
    const nonResponsiveCount =
      analysisResult?.non_responsive_count ??
      uploadedParticles.filter((p) => p.particleClass === 'non_responsive').length;
    const uncertainCount =
      analysisResult?.uncertain_count ??
      uploadedParticles.filter((p) => p.particleClass === 'uncertain').length;
    return {
      cyanoCount,
      nonResponsiveCount,
      uncertainCount,
      totalCount: uploadedParticles.length,
    };
  }, [analysisResult, uploadedParticles]);

  const featuredParticle: ParticleRecord | null = useMemo(() => {
    if (!uploadedParticles.length) return null;
    return (
      uploadedParticles.find((p) => p.particleClass === 'cyano') ??
      uploadedParticles[0]
    );
  }, [uploadedParticles]);

  const visibleParticles = reviewOnly
    ? uploadedParticles.filter(p => p.model_comparison === 'review') : uploadedParticles;
  const flaggedCount = classificationSummary.cyanoCount;

  const handleSelectClass = (particleClass: ParticleClass) => {
    const match = uploadedParticles.find((p) => p.particleClass === particleClass);
    if (match) {
      setDrawerParticle(match);
    }
  };

  return (
    <div className="space-y-5">
      {/* Top Hero: Chamber Bench Upload (Static Image Pair & Video) */}
      <Card>
        <CardHeader>
          <div>
            <CardTitle>Chamber Bench Upload</CardTitle>
            <p className="mt-0.5 text-xs text-[#64748B] dark:text-[#94A3B8]">
              Upload pre-pressure and post-pressure captures (.jpg, .jpeg, .png, .mp4, .webm).
            </p>
          </div>
          <div
            role="group"
            aria-label="Upload mode"
            className="inline-flex rounded-full bg-[#EFF6FF] p-1 dark:bg-[#0B1526]"
          >
            <button
              type="button"
              disabled={analyzeMutation.isPending} aria-pressed={uploadMode === 'video'}
              onClick={() => handleModeChange('video')}
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium transition-colors ${
                uploadMode === 'video'
                  ? 'bg-[#1E3A8A] text-white shadow-sm'
                  : 'text-[#475569] hover:text-[#0F172A] dark:text-[#94A3B8] dark:hover:text-[#E2E8F0]'
              }`}
            >
              <Film className="h-3.5 w-3.5" />
              Video Upload
            </button>
            <button
              type="button"
              disabled={analyzeMutation.isPending} aria-pressed={uploadMode === 'image'}
              onClick={() => handleModeChange('image')}
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium transition-colors ${
                uploadMode === 'image'
                  ? 'bg-[#1E3A8A] text-white shadow-sm'
                  : 'text-[#475569] hover:text-[#0F172A] dark:text-[#94A3B8] dark:hover:text-[#E2E8F0]'
              }`}
            >
              <ImageIcon className="h-3.5 w-3.5" />
              Image Upload
            </button>
          </div>
        </CardHeader>

        <form onSubmit={handleAnalyzeSubmit} className="mt-4 space-y-4">
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <label className="block space-y-1.5 text-xs">
              <span className="font-medium text-[#0F172A] dark:text-[#E2E8F0]">
                Before pressure
              </span>
              <input
                key={`before-${uploadMode}`}
                type="file"
                accept={uploadMode === 'image' ? 'image/jpeg,image/png' : 'video/mp4,video/webm,.mov,.avi'} disabled={analyzeMutation.isPending}
                required
                onChange={(e) => { setAnalysisResult(null); setBeforeFile(e.target.files?.[0] ?? null); }}
                className="block w-full rounded-xl border border-[#CBD5E1] bg-[#F8FAFC] px-3 py-2 text-xs text-[#0F172A] file:mr-3 file:rounded-lg file:border-0 file:bg-[#1E3A8A] file:px-3 file:py-1 file:text-xs file:font-medium file:text-white dark:border-[#1E3356] dark:bg-[#0B1526] dark:text-[#E2E8F0]"
              />
            </label>

            <label className="block space-y-1.5 text-xs">
              <span className="font-medium text-[#0F172A] dark:text-[#E2E8F0]">
                After pressure
              </span>
              <input
                key={`after-${uploadMode}`}
                type="file"
                accept={uploadMode === 'image' ? 'image/jpeg,image/png' : 'video/mp4,video/webm,.mov,.avi'} disabled={analyzeMutation.isPending}
                required
                onChange={(e) => { setAnalysisResult(null); setAfterFile(e.target.files?.[0] ?? null); }}
                className="block w-full rounded-xl border border-[#CBD5E1] bg-[#F8FAFC] px-3 py-2 text-xs text-[#0F172A] file:mr-3 file:rounded-lg file:border-0 file:bg-[#1E3A8A] file:px-3 file:py-1 file:text-xs file:font-medium file:text-white dark:border-[#1E3356] dark:bg-[#0B1526] dark:text-[#E2E8F0]"
              />
            </label>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <label className="block space-y-1 text-xs">
              <span className="font-medium text-[#0F172A] dark:text-[#E2E8F0]">Session ID</span>
              <input
                type="text"
                value={sessionId}
                onChange={(e) => setSessionId(e.target.value)}
                required
                className="w-full rounded-xl border border-[#CBD5E1] bg-[#F8FAFC] px-3 py-2 text-xs text-[#0F172A] dark:border-[#1E3356] dark:bg-[#0B1526] dark:text-[#E2E8F0]"
              />
            </label>

            <label className="block space-y-1 text-xs">
              <span className="font-medium text-[#0F172A] dark:text-[#E2E8F0]">
                Scale (μm / pixel)
              </span>
              <input
                type="number"
                step="0.1"
                min="0.1"
                value={umPerPixel}
                onChange={(e) => setUmPerPixel(e.target.value)}
                className="w-full rounded-xl border border-[#CBD5E1] bg-[#F8FAFC] px-3 py-2 text-xs text-[#0F172A] dark:border-[#1E3356] dark:bg-[#0B1526] dark:text-[#E2E8F0]"
              />
            </label>

            <div className="flex items-end">
              <Button
                type="submit"
                variant="primary"
                size="md"
                disabled={!beforeFile || !afterFile || analyzeMutation.isPending}
                className="w-full"
              >
                <UploadCloud className="h-4 w-4" aria-hidden="true" />
                {analyzeMutation.isPending
                  ? 'Analyzing Pair...'
                  : uploadMode === 'image'
                    ? 'Analyze Image Pair'
                    : 'Analyze Video Pair'}
              </Button>
            </div>
          </div>
        </form>

        {analyzeMutation.error && (
          <div className="mt-4">
            <ErrorBanner
              title="Chamber analysis failed"
              message={
                analyzeMutation.error instanceof Error
                  ? analyzeMutation.error.message
                  : 'Unable to analyze uploaded pair'
              }
            />
          </div>
        )}

        {analysisResult && (
          <div className="mt-5 space-y-3 border-t border-[#E2E8F0] pt-4 dark:border-[#1E3356]">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-semibold text-[#0F172A] dark:text-[#E2E8F0]">
                  Cycle {analysisResult.cycle_id}
                </span>
                <Badge tone="green">
                  {analysisResult.mode === 'image' ? 'Image Pair' : 'Video Pair'}
                </Badge>
                {analysisResult.inference_device && (
                  <Badge tone="neutral">
                    {analysisResult.inference_device} · {analysisResult.inference_ms ?? 0} ms
                  </Badge>
                )}
              </div>
              <span className="cyano-pill-tag">{uploadedParticles.length} particles</span>
            </div>

            <CompareSummary result={analysisResult} />
            {!!analysisResult.review_count && <label className="pair-review-filter">
              <input type="checkbox" checked={reviewOnly} onChange={e=>setReviewOnly(e.target.checked)} />
              Show disagreements only
            </label>}
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-[11px] font-semibold uppercase tracking-wide text-[#475569] dark:border-[#1E3356] dark:bg-[#0B1526] dark:text-[#94A3B8]">
                  <tr>
                    <th className="px-3 py-2.5">Before</th>
                    <th className="px-3 py-2.5">After</th>
                    <th className="px-3 py-2.5">Particle ID</th>
                    <th className="px-3 py-2.5">Primary</th>
                    <th className="px-3 py-2.5">Confidence</th>
                    <th className="px-3 py-2.5">Paired CNN</th>
                    <th className="px-3 py-2.5">Brightness Δ</th>
                    <th className="px-3 py-2.5">Contrast Δ</th>
                    <th className="px-3 py-2.5">Vertical shift</th>
                    <th className="px-3 py-2.5">Circularity</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0] dark:divide-[#1E3356]">
                  {uploadedParticles.length === 0 ? (
                    <tr>
                      <td colSpan={10} className="px-3 py-4 text-center text-[#64748B]">
                        No matched particles detected in this pair.
                      </td>
                    </tr>
                  ) : (
                    visibleParticles.map((p) => (
                      <tr key={p.id} className={p.model_comparison === 'review' ? 'pair-review-row' : undefined}>
                        {[p.before_url, p.after_url].map((url, index) => (
                          <td key={index} className="px-3 py-2.5">
                            {url ? (
                              <a href={url} target="_blank" rel="noreferrer">
                                <img src={url} alt={index ? 'After' : 'Before'}
                                  style={{ width: 72, height: 72, minWidth: 72, objectFit: 'contain', borderRadius: 8, background: '#142333' }} />
                              </a>
                            ) : '—'}
                          </td>
                        ))}
                        <td className="px-3 py-2.5 font-semibold"><button className="pair-link" title={p.id} onClick={()=>setDrawerParticle(p)}>{p.id.split('-').pop()}</button></td>
                        <td className="px-3 py-2.5">
                          <ParticleClassBadge particleClass={p.particleClass} />
                        </td>
                        <td className="px-3 py-2.5">
                          {p.confidence != null ? `${p.confidence.toFixed(1)}%` : '—'}
                        </td>
                        <td className="px-3 py-2.5"><Comparison particle={p} /></td>
                        <td className="px-3 py-2.5">
                          {p.deltaBrightnessPct != null ? `${p.deltaBrightnessPct.toFixed(1)}%` : '—'}
                        </td>
                        <td className="px-3 py-2.5">
                          {p.deltaContrastPct != null ? `${p.deltaContrastPct.toFixed(1)}%` : '—'}
                        </td>
                        <td className="px-3 py-2.5">
                          {p.vertical_shift_px != null ? p.vertical_shift_px.toFixed(1) + ' px' : '—'}
                        </td>
                        <td className="px-3 py-2.5">{p.circularity.toFixed(2)}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </Card>

      {/* Essential Analytics Grid Row 1: Detections per cycle | Flagged particles */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div className="lg:col-span-7">
          {cycleCounts.length > 0 ? (
            <DetectionsPerCycleChart cycles={cycleCounts} />
          ) : (
            <Card className="flex h-full min-h-[260px] flex-col justify-between p-5">
              <CardHeader>
                <div>
                  <CardTitle>Detections per cycle</CardTitle>
                  <p className="mt-0.5 text-xs text-[#64748B] dark:text-[#94A3B8]">
                    Optical responses across uploads
                  </p>
                </div>
                <span className="cyano-pill-tag">Awaiting upload</span>
              </CardHeader>
              <div className="flex flex-1 items-center justify-center rounded-2xl border border-dashed border-[#CBD5E1] bg-[#F8FAFC] p-6 text-center text-xs text-[#64748B] dark:border-[#1E3356] dark:bg-[#0B1526] dark:text-[#94A3B8]">
                Upload a before/after pair above to view results.
              </div>
            </Card>
          )}
        </div>

        <div className="lg:col-span-5">
          <Card className="flex h-full flex-col justify-between p-5">
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="flex items-center gap-1.5">
                  <Activity className="h-4 w-4 text-[#3B82F6]" aria-hidden="true" />
                  <h2 className="text-[14px] font-semibold text-[#0F172A] dark:text-[#E2E8F0]">
                    Flagged particles
                  </h2>
                </div>
                <p className="mt-2 text-[34px] font-bold leading-tight tracking-tight text-[#0F172A] dark:text-[#E2E8F0]">
                  {analysisResult ? formatNumber(flaggedCount) : '—'}
                </p>
              </div>
              <span className="cyano-pill-tag">
                {analysisResult?.cycle_id ?? 'No run yet'}
              </span>
            </div>

            <div className="mt-4 h-36 w-full min-w-0">
              {liveSeries.length > 0 ? (
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={liveSeries} margin={{ top: 6, right: 6, left: 6, bottom: 4 }}>
                    <YAxis domain={['auto', 'auto']} hide />
                    <Tooltip
                      contentStyle={{
                        borderRadius: '12px',
                        border: '1px solid #CBD5E1',
                        fontSize: '11px',
                      }}
                      formatter={(val: number) => [formatNumber(val), 'Flagged']}
                      labelFormatter={(label) => `${label}`}
                    />
                    <Line
                      type="monotone"
                      dataKey="flagged"
                      stroke="#3B82F6"
                      strokeWidth={2.8}
                      dot={{ r: 3, fill: '#1E3A8A' }}
                      isAnimationActive={true}
                    />
                  </LineChart>
                </ResponsiveContainer>
              ) : (
                <div className="flex h-full items-center justify-center rounded-2xl border border-dashed border-[#CBD5E1] bg-[#F8FAFC] text-xs text-[#64748B] dark:border-[#1E3356] dark:bg-[#0B1526] dark:text-[#94A3B8]">
                  Run a pair to see the flagged count
                </div>
              )}
            </div>
          </Card>
        </div>
      </div>

      {/* Essential Analytics Grid Row 2: Featured Particle | Classification Records */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div className="lg:col-span-6">
          {featuredParticle ? (
            <FeaturedParticleCard
              particle={featuredParticle}
              onInspect={(pt) => setDrawerParticle(pt)}
            />
          ) : (
            <Card className="flex h-full min-h-[240px] flex-col justify-between p-5">
              <CardHeader>
                <div>
                  <CardTitle>Featured Particle</CardTitle>
                  <p className="mt-0.5 text-xs text-[#64748B] dark:text-[#94A3B8]">
                    Highest-priority particle from uploaded pair
                  </p>
                </div>
                <span className="cyano-pill-tag">Pending</span>
              </CardHeader>
              <div className="flex flex-1 items-center justify-center rounded-2xl border border-dashed border-[#CBD5E1] bg-[#F8FAFC] p-6 text-center text-xs text-[#64748B] dark:border-[#1E3356] dark:bg-[#0B1526] dark:text-[#94A3B8]">
                No uploaded particle inspected yet.
              </div>
            </Card>
          )}
        </div>

        <div className="lg:col-span-6">
          <ClassificationRecordsCard
            summary={classificationSummary}
            onSelectClass={handleSelectClass}
          />
        </div>
      </div>

      {/* Bottom Row: Optional text summary */}
      <Card className="border border-[#BFDBFE] bg-gradient-to-br from-white to-[#EFF6FF] dark:border-[#1E3A8A]/60 dark:from-[#111E36] dark:to-[#0F1F3D]">
        <CardHeader>
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#1E3A8A] text-[#93C5FD]">
              <Sparkles className="h-4 w-4" aria-hidden="true" />
            </div>
            <div>
              <CardTitle>Screening summary</CardTitle>
              <p className="mt-0.5 text-xs text-[#64748B] dark:text-[#94A3B8]">
                Optical screening cannot establish water safety, toxin levels or cell concentration.
              </p>
            </div>
          </div>
          <Badge tone={analysisResult ? 'green' : 'neutral'}>
            <ShieldCheck className="h-3 w-3" />
            {analysisResult ? (analysisResult.summary_source === 'groq' ? 'Groq' : analysisResult.summary_source === 'local_fallback' ? 'Local · Groq unavailable' : 'Local summary') : 'Awaiting upload'}
          </Badge>
        </CardHeader>

        <div className="mt-4 rounded-2xl border border-[#DBEAFE] bg-white/90 p-4 text-xs leading-relaxed text-[#0F172A] dark:border-[#1E3356] dark:bg-[#0B1526]/80 dark:text-[#E2E8F0]">
          {analysisResult?.ai_analysis ? (
            <div className="whitespace-pre-line">{analysisResult.ai_analysis}</div>
          ) : (
            <p className="text-[#64748B] dark:text-[#94A3B8]">
              Upload a before and after pair to review the results.
            </p>
          )}
        </div>
      </Card>

      <ParticleDetailDrawer
        particle={drawerParticle}
        open={Boolean(drawerParticle)}
        onOpenChange={(open) => {
          if (!open) setDrawerParticle(null);
        }}
      />
    </div>
  );
}
