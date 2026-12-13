import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Eye, EyeOff, Key, Radio, Save, Sliders } from 'lucide-react';
import { cyanoscanApi, queryKeys } from '@/api/client';
import type { AppSettingsPayload } from '@/api/contracts';
import { useStations, useToggleStationStatus } from '@/hooks/useStation';
import { useAppStore } from '@/store/useAppStore';
import { Card, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';

export function SettingsPage() {
  const queryClient = useQueryClient();
  const theme = useAppStore((s) => s.theme);
  const setTheme = useAppStore((s) => s.setTheme);
  const updateThresholds = useAppStore((s) => s.updateThresholds);
  const setEndpoints = useAppStore((s) => s.setEndpoints);

  const { data: stations = [] } = useStations();
  const toggleStationStatus = useToggleStationStatus();

  const { data: settings, isLoading } = useQuery({
    queryKey: queryKeys.settings,
    queryFn: cyanoscanApi.fetchAppSettings,
  });

  const [form, setForm] = useState<AppSettingsPayload | null>(null);
  const [revealKeys, setRevealKeys] = useState(false);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    if (settings) setForm(settings);
  }, [settings]);

  const saveMutation = useMutation({
    mutationFn: (payload: AppSettingsPayload) => cyanoscanApi.saveAppSettings(payload),
    onSuccess: (updated) => {
      setForm(updated);
      queryClient.setQueryData(queryKeys.settings, updated);
      updateThresholds(updated.thresholds);
      setEndpoints(updated.apiBaseUrl, updated.wsUrl);
      setSaved(true);
      setTimeout(() => setSaved(false), 3000);
    },
  });

  if (isLoading || !form) {
    return <Skeleton className="h-96 w-full" />;
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-[#1B2B27] dark:text-[#E6F5EA]">
            System Settings &amp; Station Controls
          </h1>
          <p className="text-xs text-[#8A9A95]">
            Configure screening thresholds, station online/offline simulation, API endpoints, and theme
          </p>
        </div>
        {saved && <Badge tone="green">Settings saved</Badge>}
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Thresholds & API Endpoints */}
        <Card className="lg:col-span-7">
          <CardHeader>
            <div className="flex items-center gap-2">
              <Sliders className="h-4 w-4 text-[#1E3A8A] dark:text-[#3B82F6]" />
              <CardTitle>Thresholds &amp; Backend Endpoints</CardTitle>
            </div>
          </CardHeader>

          <form
            className="space-y-4 text-xs"
            onSubmit={(e) => {
              e.preventDefault();
              saveMutation.mutate(form);
            }}
          >
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="space-y-1">
                <span className="font-medium text-[#5E706A] dark:text-[#96B0A8]">
                  Warning Density (cells/mL)
                </span>
                <Input
                  type="number"
                  value={form.thresholds.cellsPerMlWarning}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      thresholds: {
                        ...form.thresholds,
                        cellsPerMlWarning: Number(e.target.value),
                      },
                    })
                  }
                />
              </label>

              <label className="space-y-1">
                <span className="font-medium text-[#5E706A] dark:text-[#96B0A8]">
                  Critical Density (cells/mL)
                </span>
                <Input
                  type="number"
                  value={form.thresholds.cellsPerMlCritical}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      thresholds: {
                        ...form.thresholds,
                        cellsPerMlCritical: Number(e.target.value),
                      },
                    })
                  }
                />
              </label>

              <label className="space-y-1">
                <span className="font-medium text-[#5E706A] dark:text-[#96B0A8]">
                  Toxic Fraction Warning (%)
                </span>
                <Input
                  type="number"
                  value={form.thresholds.toxicFractionWarningPct}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      thresholds: {
                        ...form.thresholds,
                        toxicFractionWarningPct: Number(e.target.value),
                      },
                    })
                  }
                />
              </label>

              <label className="space-y-1">
                <span className="font-medium text-[#5E706A] dark:text-[#96B0A8]">
                  Min Pulse Success (%)
                </span>
                <Input
                  type="number"
                  value={form.thresholds.pulseSuccessMinPct}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      thresholds: {
                        ...form.thresholds,
                        pulseSuccessMinPct: Number(e.target.value),
                      },
                    })
                  }
                />
              </label>
            </div>

            <div className="space-y-3 border-t border-[#E5EFE7] pt-3 dark:border-[#223B34]">
              <label className="block space-y-1">
                <span className="font-medium text-[#5E706A] dark:text-[#96B0A8]">
                  REST API Base URL
                </span>
                <Input
                  value={form.apiBaseUrl}
                  onChange={(e) => setForm({ ...form, apiBaseUrl: e.target.value })}
                />
              </label>
              <label className="block space-y-1">
                <span className="font-medium text-[#5E706A] dark:text-[#96B0A8]">
                  WebSocket Telemetry URL
                </span>
                <Input
                  value={form.wsUrl}
                  onChange={(e) => setForm({ ...form, wsUrl: e.target.value })}
                />
              </label>
            </div>

            <div className="space-y-2 rounded-2xl bg-[#F8FAFC] p-3.5 dark:bg-[#0F1E1A]">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 font-semibold">
                  <Key className="h-3.5 w-3.5 text-[#1E3A8A] dark:text-[#3B82F6]" />
                  API &amp; Webhook Credentials
                </span>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setRevealKeys((r) => !r)}
                >
                  {revealKeys ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                  {revealKeys ? 'Mask' : 'Reveal'}
                </Button>
              </div>
              <p className="font-mono text-[11px] text-[#5E706A] dark:text-[#96B0A8]">
                API Key: {revealKeys ? 'Set on the backend host' : form.apiKeyMasked}
              </p>
              <p className="font-mono text-[11px] text-[#5E706A] dark:text-[#96B0A8]">
                Telegram Webhook: {revealKeys ? 'Set on the backend host' : form.telegramWebhookMasked}
              </p>
            </div>

            <Button type="submit" variant="default" disabled={saveMutation.isPending}>
              <Save className="h-3.5 w-3.5" aria-hidden="true" />
              {saveMutation.isPending ? 'Saving...' : 'Save Configuration'}
            </Button>
          </form>
        </Card>

        {/* Station Online/Offline Management & Appearance */}
        <div className="space-y-5 lg:col-span-5">
          <Card>
            <CardHeader>
              <div className="flex items-center gap-2">
                <Radio className="h-4 w-4 text-[#1E3A8A] dark:text-[#3B82F6]" />
                <CardTitle>Stations Connectivity</CardTitle>
              </div>
              <span className="cyano-pill-tag">{stations.length} buoys</span>
            </CardHeader>
            <div className="space-y-3 text-xs">
              {stations.map((st) => {
                const online = st.status === 'online';
                return (
                  <div
                    key={st.id}
                    className="flex items-center justify-between rounded-2xl border border-[#E5EFE7] p-3 dark:border-[#223B34]"
                  >
                    <div>
                      <p className="font-semibold text-[#1B2B27] dark:text-[#E6F5EA]">
                        {st.name}
                      </p>
                      <p className="text-[11px] text-[#8A9A95]">
                        {st.code} · {st.locationLabel}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <Badge tone={online ? 'green' : 'neutral'}>
                        {online ? 'Online' : 'Offline'}
                      </Badge>
                      <Switch
                        checked={online}
                        onCheckedChange={(checked) =>
                          toggleStationStatus.mutate({
                            stationId: st.id,
                            status: checked ? 'online' : 'offline',
                          })
                        }
                        aria-label={`Toggle ${st.name} online status`}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Appearance</CardTitle>
              <Badge tone="teal">{theme === 'dark' ? 'Dark Mode' : 'Light Mode'}</Badge>
            </CardHeader>
            <div className="flex items-center justify-between text-xs">
              <span>Dark theme interface</span>
              <Switch
                checked={theme === 'dark'}
                onCheckedChange={(checked) => setTheme(checked ? 'dark' : 'light')}
                aria-label="Toggle dark mode"
              />
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}
