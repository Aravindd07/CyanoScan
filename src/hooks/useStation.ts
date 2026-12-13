import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { cyanoscanApi, queryKeys } from '@/api/client';
import type { StationStatus } from '@/api/contracts';
import { useAppStore } from '@/store/useAppStore';

export function useStations() {
  return useQuery({
    queryKey: queryKeys.stations,
    queryFn: cyanoscanApi.fetchStations,
    staleTime: 15_000,
  });
}

export function useStation(stationIdOverride?: string) {
  const storeStationId = useAppStore((s) => s.selectedStationId);
  const setSelectedStationId = useAppStore((s) => s.setSelectedStationId);
  const activeStationId = stationIdOverride ?? storeStationId;

  const stationsQuery = useStations();
  const dashboardQuery = useQuery({
    queryKey: queryKeys.dashboard(activeStationId),
    queryFn: () => cyanoscanApi.fetchDashboard(activeStationId),
    staleTime: 8_000,
    enabled: Boolean(activeStationId),
  });

  const activeStation =
    dashboardQuery.data?.station ??
    stationsQuery.data?.find((s) => s.id === activeStationId) ??
    stationsQuery.data?.[0];

  const isOffline = activeStation?.status === 'offline';

  return {
    activeStationId,
    setSelectedStationId,
    stations: stationsQuery.data ?? [],
    stationsLoading: stationsQuery.isLoading,
    stationsError: stationsQuery.error,
    activeStation,
    dashboard: dashboardQuery.data,
    dashboardLoading: dashboardQuery.isLoading,
    dashboardError: dashboardQuery.error,
    refetchDashboard: dashboardQuery.refetch,
    isOffline,
  };
}

export function useTriggerManualPulse() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (stationId: string) => cyanoscanApi.triggerManualPulse(stationId),
    onSuccess: (_data, stationId) => {
      queryClient.invalidateQueries({ queryKey: queryKeys.dashboard(stationId) });
      queryClient.invalidateQueries({ queryKey: queryKeys.stations });
      queryClient.invalidateQueries({ queryKey: ['particles'] });
    },
  });
}

export function useToggleStationStatus() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ stationId, status }: { stationId: string; status: StationStatus }) =>
      cyanoscanApi.updateStation(stationId, { status }),
    onSuccess: (_data, vars) => {
      queryClient.invalidateQueries({ queryKey: queryKeys.stations });
      queryClient.invalidateQueries({ queryKey: queryKeys.dashboard(vars.stationId) });
    },
  });
}
