import { useCallback, useEffect, useRef } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import type { DashboardPayload, Station, WsServerEvent } from '@/api/contracts';
import { queryKeys } from '@/api/client';
import { useAppStore } from '@/store/useAppStore';

interface UseWebSocketOptions {
  enabled?: boolean;
}

/**
 * Native WebSocket hook connected to FastAPI `/ws/telemetry` (proxied via Vite in dev)
 * with exponential-backoff auto-reconnect, station subscription, instant cache updates
 * deduplicated by `cycleId`, and query invalidation against SQLite persistence.
 */
export function useWebSocket({ enabled = true }: UseWebSocketOptions = {}) {
  const queryClient = useQueryClient();
  const wsUrl = useAppStore((s) => s.wsUrl);
  const selectedStationId = useAppStore((s) => s.selectedStationId);
  const wsStatus = useAppStore((s) => s.wsStatus);
  const wsReconnectAttempt = useAppStore((s) => s.wsReconnectAttempt);
  const lastWsCycleAt = useAppStore((s) => s.lastWsCycleAt);
  const lastWsCycleId = useAppStore((s) => s.lastWsCycleId);
  const setWsStatus = useAppStore((s) => s.setWsStatus);
  const recordWsCycle = useAppStore((s) => s.recordWsCycle);

  const socketRef = useRef<WebSocket | null>(null);
  const reconnectTimerRef = useRef<number | null>(null);
  const attemptRef = useRef(0);
  const stationIdRef = useRef(selectedStationId);
  stationIdRef.current = selectedStationId;

  const clearTimer = () => {
    if (reconnectTimerRef.current !== null) {
      window.clearTimeout(reconnectTimerRef.current);
      reconnectTimerRef.current = null;
    }
  };

  const connect = useCallback(() => {
    if (!enabled || typeof window === 'undefined' || typeof WebSocket === 'undefined') {
      return;
    }
    clearTimer();

    if (socketRef.current) {
      socketRef.current.onopen = null;
      socketRef.current.onmessage = null;
      socketRef.current.onerror = null;
      socketRef.current.onclose = null;
      if (
        socketRef.current.readyState === WebSocket.OPEN ||
        socketRef.current.readyState === WebSocket.CONNECTING
      ) {
        socketRef.current.close();
      }
    }

    setWsStatus(attemptRef.current > 0 ? 'reconnecting' : 'connecting', attemptRef.current);

    let ws: WebSocket;
    try {
      ws = new WebSocket(wsUrl);
    } catch {
      setWsStatus('disconnected', attemptRef.current);
      return;
    }
    socketRef.current = ws;

    ws.onopen = () => {
      attemptRef.current = 0;
      setWsStatus('connected', 0);
      try {
        // Subscribe to all station broadcasts so both active Live cells/mL and Stations Map stay live
        ws.send(JSON.stringify({ type: 'subscribe', stationId: 'all' }));
      } catch {
        // ignore send errors on immediate close
      }
    };

    ws.onmessage = (event) => {
      try {
        const parsed = JSON.parse(String(event.data)) as WsServerEvent;

        if (parsed.type === 'cycle_result' || parsed.type === 'risk_update') {
          const evt = parsed.data;
          recordWsCycle(evt.cycleId, evt.timestamp);

          // Immediate optimistic map & station summary update (deduplicated by timestamp/cycle)
          queryClient.setQueryData<Station[]>(queryKeys.stations, (prev) =>
            prev?.map((st) => {
              if (st.id !== evt.stationId) return st;
              const nextTrack =
                evt.gps && evt.cellsPerMl != null
                  ? [
                      ...st.buoyTrack.filter((pt) => pt.timestamp !== evt.timestamp).slice(-11),
                      {
                        lat: evt.gps.lat,
                        lng: evt.gps.lng,
                        timestamp: evt.timestamp,
                        cellsPerMl: evt.cellsPerMl,
                      },
                    ]
                  : st.buoyTrack;

              return {
                ...st,
                currentCellsPerMl: evt.cellsPerMl ?? st.currentCellsPerMl,
                toxicFractionPct: evt.toxicFractionPct ?? st.toxicFractionPct,
                pulseSuccessPct: evt.pulseSuccessPct ?? st.pulseSuccessPct,
                riskLevel: evt.riskLevel ?? st.riskLevel,
                riskScore: evt.riskScore ?? st.riskScore,
                lastSeenAt: evt.timestamp,
                latitude: evt.gps?.lat ?? st.latitude,
                longitude: evt.gps?.lng ?? st.longitude,
                buoyTrack: nextTrack,
              };
            }),
          );

          // Immediate live cells/mL & chart update, deduplicated by cycleId so duplicate events never double-count
          queryClient.setQueryData<DashboardPayload>(
            queryKeys.dashboard(evt.stationId),
            (prev) => {
              if (!prev) return prev;
              const alreadySeen = prev.liveSeries.some((p) => p.cycleId === evt.cycleId);
              const labelTime = evt.timestamp.slice(11, 16);
              const cells = evt.cellsPerMl ?? prev.liveCellsPerMl;

              const nextLiveSeries = alreadySeen
                ? prev.liveSeries
                : [
                    ...prev.liveSeries.slice(-14),
                    {
                      timestamp: evt.timestamp,
                      label: labelTime,
                      cellsPerMl: cells,
                      cycleId: evt.cycleId,
                    },
                  ];

              const nextCycles = alreadySeen
                ? prev.cycleCounts
                : [
                    ...prev.cycleCounts.slice(-7),
                    {
                      cycleId: evt.cycleId,
                      timestamp: evt.timestamp,
                      label: labelTime,
                      toxicFlaggedCount: evt.toxicFlaggedCount,
                      nonToxicCount: evt.nonToxicCount,
                      uncertainCount: evt.uncertainCount,
                      cellsPerMl: cells,
                      pulseSuccessPct: evt.pulseSuccessPct ?? prev.pulseSuccessPct,
                    },
                  ];

              return {
                ...prev,
                liveCellsPerMl: cells,
                toxicFractionPct: evt.toxicFractionPct ?? prev.toxicFractionPct,
                pulseSuccessPct: evt.pulseSuccessPct ?? prev.pulseSuccessPct,
                modelConfidencePct: evt.modelConfidencePct ?? prev.modelConfidencePct,
                riskLevel: evt.riskLevel ?? prev.riskLevel,
                riskScore: evt.riskScore ?? prev.riskScore,
                latestCycleId: evt.cycleId,
                updatedAt: evt.timestamp,
                liveSeries: nextLiveSeries,
                cycleCounts: nextCycles,
                classificationCounts: alreadySeen
                  ? prev.classificationCounts
                  : {
                      cyanoCount: prev.classificationCounts.cyanoCount + evt.toxicFlaggedCount,
                      nonResponsiveCount:
                        prev.classificationCounts.nonResponsiveCount + evt.nonToxicCount,
                      uncertainCount:
                        prev.classificationCounts.uncertainCount + evt.uncertainCount,
                      totalCount:
                        prev.classificationCounts.totalCount +
                        evt.toxicFlaggedCount +
                        evt.nonToxicCount +
                        evt.uncertainCount,
                    },
              };
            },
          );

          // Sync authoritative SQLite records from FastAPI
          for (const key of [
            queryKeys.stations,
            queryKeys.dashboard(evt.stationId),
            ['particles'],
            ['alerts'],
            ['reports'],
            ['forecast'],
          ]) {
            queryClient.invalidateQueries({ queryKey: key });
          }
        } else if (parsed.type === 'station_status') {
          const { stationId, status, updatedAt } = parsed.data;
          queryClient.setQueryData<Station[]>(queryKeys.stations, (prev) =>
            prev?.map((st) =>
              st.id === stationId ? { ...st, status, lastSeenAt: updatedAt } : st,
            ),
          );
          queryClient.invalidateQueries({ queryKey: queryKeys.dashboard(stationId) });
        } else if (parsed.type === 'status') {
          const updatedStation = parsed.data;
          queryClient.setQueryData<Station[]>(queryKeys.stations, (prev) =>
            prev?.map((st) => (st.id === updatedStation.id ? updatedStation : st)),
          );
          queryClient.invalidateQueries({ queryKey: queryKeys.dashboard(updatedStation.id) });
        } else if (parsed.type === 'alert') {
          queryClient.invalidateQueries({ queryKey: ['alerts'] });
        }
      } catch {
        // ignore unparseable frame
      }
    };

    ws.onerror = () => {
      // onclose handles reconnect backoff
    };

    ws.onclose = () => {
      if (!enabled) {
        setWsStatus('disconnected', 0);
        return;
      }
      attemptRef.current += 1;
      const delayMs = Math.min(15000, 1000 * Math.pow(1.6, attemptRef.current - 1));
      setWsStatus('reconnecting', attemptRef.current);
      reconnectTimerRef.current = window.setTimeout(() => {
        connect();
      }, delayMs);
    };
  }, [enabled, queryClient, recordWsCycle, setWsStatus, wsUrl]);

  useEffect(() => {
    connect();
    return () => {
      clearTimer();
      if (socketRef.current) {
        socketRef.current.onclose = null;
        socketRef.current.close();
        socketRef.current = null;
      }
    };
  }, [connect]);

  // Notify backend of active station context when switching stations while keeping map-wide updates
  useEffect(() => {
    const ws = socketRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      try {
        ws.send(JSON.stringify({ type: 'subscribe', stationId: 'all' }));
      } catch {
        // ignore
      }
    }
  }, [selectedStationId]);

  const reconnectNow = useCallback(() => {
    attemptRef.current = 0;
    connect();
  }, [connect]);

  return {
    status: wsStatus,
    reconnectAttempt: wsReconnectAttempt,
    lastCycleAt: lastWsCycleAt,
    lastCycleId: lastWsCycleId,
    reconnectNow,
  };
}
