import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  Bell,
  Check,
  CheckCircle2,
  Info,
  Mail,
  MessageSquare,
  Send,
  ShieldAlert,
} from 'lucide-react';
import { cyanoscanApi, queryKeys } from '@/api/client';
import type { AlertSeverity, AlertSettings } from '@/api/contracts';
import { formatTimestamp } from '@/lib/utils';
import { Card, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState, ErrorBanner } from '@/components/common/StateFeedback';

const SEVERITY_META: Record<
  AlertSeverity,
  { label: string; tone: 'danger' | 'warning' | 'green'; icon: typeof ShieldAlert }
> = {
  critical: { label: 'Critical', tone: 'danger', icon: ShieldAlert },
  warning: { label: 'Warning', tone: 'warning', icon: AlertTriangle },
  info: { label: 'Info', tone: 'green', icon: Info },
};

export function AlertsPage() {
  const queryClient = useQueryClient();
  const [filterStatus, setFilterStatus] = useState<'all' | 'active' | 'acknowledged'>('all');
  const [settingsForm, setSettingsForm] = useState<AlertSettings | null>(null);
  const [savedNotice, setSavedNotice] = useState(false);

  const alertsQuery = useQuery({
    queryKey: queryKeys.alerts(),
    queryFn: () => cyanoscanApi.fetchAlerts(),
  });

  const settingsQuery = useQuery({
    queryKey: queryKeys.alertSettings,
    queryFn: cyanoscanApi.fetchAlertSettings,
  });

  useEffect(() => {
    if (settingsQuery.data) {
      setSettingsForm(settingsQuery.data);
    }
  }, [settingsQuery.data]);

  const ackMutation = useMutation({
    mutationFn: (alertId: string) => cyanoscanApi.acknowledgeAlert(alertId, 'Dr. Maya Lin'),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.alerts() });
    },
  });

  const saveSettingsMutation = useMutation({
    mutationFn: (payload: AlertSettings) => cyanoscanApi.saveAlertSettings(payload),
    onSuccess: (updated) => {
      setSettingsForm(updated);
      queryClient.setQueryData(queryKeys.alertSettings, updated);
      setSavedNotice(true);
      setTimeout(() => setSavedNotice(false), 3000);
    },
  });

  const alerts = (alertsQuery.data ?? []).filter((a) => {
    if (filterStatus === 'active') return !a.acknowledged;
    if (filterStatus === 'acknowledged') return a.acknowledged;
    return true;
  });

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-[#1B2B27] dark:text-[#E6F5EA]">
            Screening Alerts &amp; Escalation Rules
          </h1>
          <p className="text-xs text-[#8A9A95]">
            Acknowledge bloom screening flags and configure SMS, Email, and Telegram notifications
          </p>
        </div>

        <div className="inline-flex rounded-xl bg-white p-1 shadow-card dark:bg-[#132420]">
          {(['all', 'active', 'acknowledged'] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setFilterStatus(tab)}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold capitalize transition-colors ${
                filterStatus === tab
                  ? 'bg-[#1E3A8A] text-white dark:bg-[#3B82F6] dark:text-[#0E1E19]'
                  : 'text-[#5E706A] dark:text-[#96B0A8]'
              }`}
            >
              {tab}
            </button>
          ))}
        </div>
      </div>

      {alertsQuery.error && (
        <ErrorBanner
          title="Unable to fetch alerts"
          message={
            alertsQuery.error instanceof Error
              ? alertsQuery.error.message
              : 'Network error'
          }
          onRetry={() => alertsQuery.refetch()}
        />
      )}

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        {/* Alerts List */}
        <div className="space-y-3 xl:col-span-7">
          {alertsQuery.isLoading ? (
            <Skeleton className="h-64 w-full" />
          ) : alerts.length === 0 ? (
            <EmptyState
              title="No alerts in this view"
              description="All matching screening alerts have been handled."
            />
          ) : (
            alerts.map((alert) => {
              const meta = SEVERITY_META[alert.severity];
              const Icon = meta.icon;
              return (
                <Card key={alert.id} className="space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge tone={meta.tone}>
                          <Icon className="h-3 w-3" aria-hidden="true" />
                          <span>{meta.label}</span>
                        </Badge>
                        <span className="text-xs font-semibold text-[#1E3A8A] dark:text-[#93C5FD]">
                          {alert.stationName} · {alert.cycleId}
                        </span>
                        <span className="text-[11px] text-[#8A9A95]">
                          {formatTimestamp(alert.timestamp)}
                        </span>
                      </div>
                      <h2 className="text-sm font-semibold text-[#1B2B27] dark:text-[#E6F5EA]">
                        {alert.title}
                      </h2>
                    </div>

                    {alert.acknowledged ? (
                      <Badge tone="green">
                        <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                        Acknowledged
                      </Badge>
                    ) : (
                      <Button
                        variant="default"
                        size="sm"
                        disabled={ackMutation.isPending}
                        onClick={() => ackMutation.mutate(alert.id)}
                      >
                        <Check className="h-3.5 w-3.5" aria-hidden="true" />
                        Acknowledge
                      </Button>
                    )}
                  </div>

                  <p className="text-xs leading-relaxed text-[#5E706A] dark:text-[#96B0A8]">
                    {alert.message}
                  </p>

                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[#F4FBF5] px-3 py-2 text-[11px] dark:bg-[#0F1E1A]">
                    <span>
                      <strong className="text-[#1E3A8A] dark:text-[#93C5FD]">
                        Next step:
                      </strong>{' '}
                      {alert.recommendedAction}
                    </span>
                    {alert.acknowledged && alert.acknowledgedBy && (
                      <span className="text-[#8A9A95]">
                        By {alert.acknowledgedBy}
                      </span>
                    )}
                  </div>
                </Card>
              );
            })
          )}
        </div>

        {/* Threshold & Channel Settings */}
        <Card className="h-fit xl:col-span-5">
          <CardHeader>
            <div className="flex items-center gap-2">
              <Bell className="h-4 w-4 text-[#1E3A8A] dark:text-[#3B82F6]" />
              <CardTitle>Notification Channels &amp; Thresholds</CardTitle>
            </div>
            {savedNotice && <Badge tone="green">Saved</Badge>}
          </CardHeader>

          {!settingsForm ? (
            <Skeleton className="h-64 w-full" />
          ) : (
            <form
              className="space-y-4 text-xs"
              onSubmit={(e) => {
                e.preventDefault();
                saveSettingsMutation.mutate(settingsForm);
              }}
            >
              <div className="space-y-3 rounded-2xl bg-[#F8FAFC] p-3.5 dark:bg-[#0F1E1A]">
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-2 font-semibold">
                    <MessageSquare className="h-3.5 w-3.5 text-[#1E3A8A] dark:text-[#3B82F6]" />
                    SMS Alerts
                  </span>
                  <Switch
                    checked={settingsForm.smsEnabled}
                    onCheckedChange={(v) =>
                      setSettingsForm({ ...settingsForm, smsEnabled: v })
                    }
                    aria-label="Enable SMS alerts"
                  />
                </div>
                <Input
                  value={settingsForm.smsRecipient}
                  onChange={(e) =>
                    setSettingsForm({ ...settingsForm, smsRecipient: e.target.value })
                  }
                  placeholder="+1-555-0148"
                  aria-label="SMS recipient phone number"
                />

                <div className="flex items-center justify-between pt-1">
                  <span className="inline-flex items-center gap-2 font-semibold">
                    <Mail className="h-3.5 w-3.5 text-[#1E3A8A] dark:text-[#3B82F6]" />
                    Email Digest &amp; Critical
                  </span>
                  <Switch
                    checked={settingsForm.emailEnabled}
                    onCheckedChange={(v) =>
                      setSettingsForm({ ...settingsForm, emailEnabled: v })
                    }
                    aria-label="Enable Email alerts"
                  />
                </div>
                <Input
                  type="email"
                  value={settingsForm.emailRecipient}
                  onChange={(e) =>
                    setSettingsForm({ ...settingsForm, emailRecipient: e.target.value })
                  }
                  aria-label="Email recipient address"
                />

                <div className="flex items-center justify-between pt-1">
                  <span className="inline-flex items-center gap-2 font-semibold">
                    <Send className="h-3.5 w-3.5 text-[#1E3A8A] dark:text-[#3B82F6]" />
                    Telegram Bot Channel
                  </span>
                  <Switch
                    checked={settingsForm.telegramEnabled}
                    onCheckedChange={(v) =>
                      setSettingsForm({ ...settingsForm, telegramEnabled: v })
                    }
                    aria-label="Enable Telegram alerts"
                  />
                </div>
                <Input
                  value={settingsForm.telegramChatId}
                  onChange={(e) =>
                    setSettingsForm({ ...settingsForm, telegramChatId: e.target.value })
                  }
                  aria-label="Telegram channel or chat ID"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <label className="space-y-1">
                  <span className="font-medium text-[#5E706A] dark:text-[#96B0A8]">
                    Warning cells/mL
                  </span>
                  <Input
                    type="number"
                    value={settingsForm.cellsWarningThreshold}
                    onChange={(e) =>
                      setSettingsForm({
                        ...settingsForm,
                        cellsWarningThreshold: Number(e.target.value),
                      })
                    }
                  />
                </label>
                <label className="space-y-1">
                  <span className="font-medium text-[#5E706A] dark:text-[#96B0A8]">
                    Critical cells/mL
                  </span>
                  <Input
                    type="number"
                    value={settingsForm.cellsCriticalThreshold}
                    onChange={(e) =>
                      setSettingsForm({
                        ...settingsForm,
                        cellsCriticalThreshold: Number(e.target.value),
                      })
                    }
                  />
                </label>
                <label className="space-y-1">
                  <span className="font-medium text-[#5E706A] dark:text-[#96B0A8]">
                    Toxic Fraction Warning %
                  </span>
                  <Input
                    type="number"
                    value={settingsForm.toxicFractionWarningPct}
                    onChange={(e) =>
                      setSettingsForm({
                        ...settingsForm,
                        toxicFractionWarningPct: Number(e.target.value),
                      })
                    }
                  />
                </label>
                <label className="space-y-1">
                  <span className="font-medium text-[#5E706A] dark:text-[#96B0A8]">
                    Min Pulse Success %
                  </span>
                  <Input
                    type="number"
                    value={settingsForm.pulseSuccessMinPct}
                    onChange={(e) =>
                      setSettingsForm({
                        ...settingsForm,
                        pulseSuccessMinPct: Number(e.target.value),
                      })
                    }
                  />
                </label>
              </div>

              <Button
                type="submit"
                variant="default"
                className="w-full"
                disabled={saveSettingsMutation.isPending}
              >
                {saveSettingsMutation.isPending ? 'Saving...' : 'Save Alert Rules'}
              </Button>
            </form>
          )}
        </Card>
      </div>
    </div>
  );
}
