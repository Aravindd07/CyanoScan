import { QueryClientProvider } from '@tanstack/react-query';
import { renderHook, act } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReactNode } from 'react';
import { createAppQueryClient } from '@/App';
import { useWebSocket } from '@/hooks/useWebSocket';
import { useAppStore } from '@/store/useAppStore';

class FakeWebSocket {
  static instances: FakeWebSocket[] = [];
  static OPEN = 1;
  static CONNECTING = 0;
  readyState = 0;
  url: string;
  sent: string[] = [];
  onopen: (() => void) | null = null;
  onmessage: ((ev: { data: string }) => void) | null = null;
  onerror: (() => void) | null = null;
  onclose: (() => void) | null = null;

  constructor(url: string) {
    this.url = url;
    FakeWebSocket.instances.push(this);
  }

  send(data: string) {
    this.sent.push(data);
  }

  close() {
    this.readyState = 3;
  }

  emitOpen() {
    this.readyState = 1;
    this.onopen?.();
  }

  emitMessage(payload: unknown) {
    this.onmessage?.({ data: JSON.stringify(payload) });
  }

  emitClose() {
    this.readyState = 3;
    this.onclose?.();
  }
}

describe('useWebSocket hook', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    FakeWebSocket.instances = [];
    vi.stubGlobal('WebSocket', FakeWebSocket as unknown as typeof WebSocket);
    useAppStore.setState({
      selectedStationId: 'st-alpha',
      wsStatus: 'connecting',
      wsReconnectAttempt: 0,
      lastWsCycleAt: null,
      lastWsCycleId: null,
      liveCycleEventsReceived: 0,
      wsUrl: 'ws://localhost:5173/ws/telemetry',
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('connects, processes cycle_result events, and auto-reconnects on drop', () => {
    const client = createAppQueryClient();
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    );

    const { result } = renderHook(() => useWebSocket(), { wrapper });
    expect(FakeWebSocket.instances).toHaveLength(1);
    const sock1 = FakeWebSocket.instances[0];

    act(() => {
      sock1.emitOpen();
    });
    expect(result.current.status).toBe('connected');
    expect(sock1.sent[0]).toContain('all');

    act(() => {
      sock1.emitMessage({
        type: 'cycle_result',
        data: {
          stationId: 'st-alpha',
          cycleId: 'CY-AL-2001',
          timestamp: '2026-12-11T15:00:00.000Z',
          cellsPerMl: 21500,
          toxicFlaggedCount: 28,
          nonToxicCount: 64,
          uncertainCount: 4,
          toxicFractionPct: 24.5,
          modelConfidencePct: 94.2,
          pulseSuccessPct: 95.1,
          riskLevel: 'elevated',
          riskScore: 66,
        },
      });
    });

    expect(result.current.lastCycleId).toBe('CY-AL-2001');
    expect(useAppStore.getState().liveCycleEventsReceived).toBe(1);

    // Simulate connection drop -> exponential backoff reconnect
    act(() => {
      sock1.emitClose();
    });
    expect(result.current.status).toBe('reconnecting');
    expect(result.current.reconnectAttempt).toBe(1);

    act(() => {
      vi.advanceTimersByTime(1100);
    });
    expect(FakeWebSocket.instances).toHaveLength(2);
  });
});
