import { http, HttpResponse, ws } from 'msw';
import type {
  AlertSettings,
  AppSettingsPayload,
  ConfirmationStatus,
  ForecastDrivers,
  ParticleClass,
  StationStatus,
} from '@/api/contracts';
import { DEFAULT_THRESHOLDS } from '@/config/thresholds';
import { mockDb } from './data';

const telemetryWs = ws.link(/\/ws\/telemetry$/);

export const handlers = [
  // Stations list
  http.get('*/api/v1/stations', () => {
    return HttpResponse.json(mockDb.stations);
  }),

  // Update station (status online/offline or stream url)
  http.patch('*/api/v1/stations/:stationId', async ({ params, request }) => {
    const stationId = String(params.stationId);
    const station = mockDb.stations.find((s) => s.id === stationId);
    if (!station) {
      return HttpResponse.json({ error: `Station ${stationId} not found` }, { status: 404 });
    }
    const body = (await request.json()) as Partial<{
      status: StationStatus;
      mjpegStreamUrl: string;
    }>;
    if (body.status) {
      station.status = body.status;
      if (body.status === 'online') {
        station.lastSeenAt = new Date().toISOString();
      }
    }
    if (body.mjpegStreamUrl !== undefined) {
      station.mjpegStreamUrl = body.mjpegStreamUrl;
    }

    telemetryWs.broadcast(
      JSON.stringify({
        type: 'station_status',
        data: {
          stationId: station.id,
          status: station.status,
          updatedAt: new Date().toISOString(),
        },
      }),
    );

    return HttpResponse.json(station);
  }),

  // Station dashboard payload
  http.get('*/api/v1/stations/:stationId/dashboard', ({ params }) => {
    const stationId = String(params.stationId);
    const payload = mockDb.getDashboard(stationId);
    if (!payload) {
      return HttpResponse.json({ error: `Station ${stationId} not found` }, { status: 404 });
    }
    return HttpResponse.json(payload);
  }),

  // Trigger manual pressure pulse
  http.post('*/api/v1/stations/:stationId/pulse', ({ params }) => {
    const stationId = String(params.stationId);
    const station = mockDb.stations.find((s) => s.id === stationId);
    if (!station) {
      return HttpResponse.json({ error: `Station ${stationId} not found` }, { status: 404 });
    }
    if (station.status === 'offline') {
      return HttpResponse.json(
        { error: `${station.name} is offline and cannot execute a pressure pulse.` },
        { status: 409 },
      );
    }
    const evt = mockDb.emitCycleResult(stationId);
    telemetryWs.broadcast(JSON.stringify({ type: 'cycle_result', data: evt }));
    return HttpResponse.json(evt);
  }),

  // Particles table query
  http.get('*/api/v1/particles', ({ request }) => {
    const url = new URL(request.url);
    const stationId = url.searchParams.get('stationId');
    const particleClass = url.searchParams.get('class') as ParticleClass | null;
    const search = (url.searchParams.get('search') ?? '').trim().toLowerCase();
    const sortBy = url.searchParams.get('sortBy') ?? 'timestamp';
    const sortDir = url.searchParams.get('sortDir') ?? 'desc';

    let items = [...mockDb.particles];
    if (stationId && stationId !== 'all') {
      items = items.filter((p) => p.stationId === stationId);
    }
    if (particleClass) {
      items = items.filter((p) => p.particleClass === particleClass);
    }
    if (search) {
      items = items.filter(
        (p) =>
          p.id.toLowerCase().includes(search) ||
          p.cycleId.toLowerCase().includes(search) ||
          p.speciesGroup.toLowerCase().includes(search),
      );
    }

    items.sort((a, b) => {
      const dir = sortDir === 'asc' ? 1 : -1;
      if (sortBy === 'confidence') return ((a.confidence ?? 0) - (b.confidence ?? 0)) * dir;
      if (sortBy === 'deltaBrightnessPct') {
        return ((a.deltaBrightnessPct ?? 0) - (b.deltaBrightnessPct ?? 0)) * dir;
      }
      if (sortBy === 'sinkingVelocityUmPerS') {
        return ((a.sinkingVelocityUmPerS ?? 0) - (b.sinkingVelocityUmPerS ?? 0)) * dir;
      }
      return (new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime()) * dir;
    });

    return HttpResponse.json({ items, total: items.length });
  }),

  // Single particle
  http.get('*/api/v1/particles/:id', ({ params }) => {
    const particle = mockDb.particles.find((p) => p.id === String(params.id));
    if (!particle) {
      return HttpResponse.json({ error: 'Particle not found' }, { status: 404 });
    }
    return HttpResponse.json(particle);
  }),

  // Update confirmatory ELISA/LC-MS status on particle
  http.patch('*/api/v1/particles/:id/confirmation', async ({ params, request }) => {
    const particle = mockDb.particles.find((p) => p.id === String(params.id));
    if (!particle) {
      return HttpResponse.json({ error: 'Particle not found' }, { status: 404 });
    }
    const body = (await request.json()) as { confirmationStatus: ConfirmationStatus };
    particle.confirmationStatus = body.confirmationStatus;
    return HttpResponse.json(particle);
  }),

  // 72h Forecast
  http.get('*/api/v1/stations/:stationId/forecast', ({ params, request }) => {
    const stationId = String(params.stationId);
    const url = new URL(request.url);
    const override: Partial<ForecastDrivers> = {};
    const driverKeys: Array<keyof ForecastDrivers> = [
      'temperatureC',
      'solarPar',
      'turbidityNtu',
      'nutrientIndex',
      'windSpeedMs',
      'residenceTimeDays',
    ];
    for (const k of driverKeys) {
      const val = url.searchParams.get(k);
      if (val !== null && val !== '' && !Number.isNaN(Number(val))) {
        override[k] = Number(val);
      }
    }
    const forecast = mockDb.getForecast(stationId, override);
    if (!forecast) {
      return HttpResponse.json({ error: `Station ${stationId} not found` }, { status: 404 });
    }
    return HttpResponse.json(forecast);
  }),

  // Alerts list
  http.get('*/api/v1/alerts', ({ request }) => {
    const url = new URL(request.url);
    const stationId = url.searchParams.get('stationId');
    const items =
      stationId && stationId !== 'all'
        ? mockDb.alerts.filter((a) => a.stationId === stationId)
        : mockDb.alerts;
    return HttpResponse.json(items);
  }),

  // Acknowledge alert
  http.post('*/api/v1/alerts/:id/acknowledge', async ({ params, request }) => {
    const alert = mockDb.alerts.find((a) => a.id === String(params.id));
    if (!alert) {
      return HttpResponse.json({ error: 'Alert not found' }, { status: 404 });
    }
    const body = (await request.json().catch(() => ({}))) as { operator?: string };
    alert.acknowledged = true;
    alert.acknowledgedBy = body.operator || 'Dr. Maya Lin';
    alert.acknowledgedAt = new Date().toISOString();
    return HttpResponse.json(alert);
  }),

  // Alert notification & threshold settings
  http.get('*/api/v1/alerts/settings', () => {
    return HttpResponse.json(mockDb.alertSettings);
  }),

  http.put('*/api/v1/alerts/settings', async ({ request }) => {
    const body = (await request.json()) as AlertSettings;
    mockDb.alertSettings = { ...mockDb.alertSettings, ...body };
    return HttpResponse.json(mockDb.alertSettings);
  }),

  // Calibration
  http.get('*/api/v1/calibration', () => {
    return HttpResponse.json(mockDb.getCalibration());
  }),

  http.post('*/api/v1/calibration/self-check', () => {
    return HttpResponse.json(mockDb.runSelfCheck());
  }),

  // Reports
  http.get('*/api/v1/reports', ({ request }) => {
    const url = new URL(request.url);
    const stationId = url.searchParams.get('stationId') ?? undefined;
    const from = url.searchParams.get('from');
    const to = url.searchParams.get('to');
    let rows = mockDb.getReports(stationId);
    if (from) {
      const fromTs = new Date(from).getTime();
      if (!Number.isNaN(fromTs)) {
        rows = rows.filter((r) => new Date(r.timestamp).getTime() >= fromTs);
      }
    }
    if (to) {
      const toTs = new Date(to).getTime() + 86_400_000;
      if (!Number.isNaN(toTs)) {
        rows = rows.filter((r) => new Date(r.timestamp).getTime() <= toTs);
      }
    }
    return HttpResponse.json(rows);
  }),

  // App Settings
  http.get('*/api/v1/settings', () => {
    return HttpResponse.json(mockDb.appSettings);
  }),

  http.put('*/api/v1/settings', async ({ request }) => {
    const body = (await request.json()) as Partial<AppSettingsPayload>;
    mockDb.appSettings = {
      ...mockDb.appSettings,
      ...body,
      thresholds: {
        ...mockDb.appSettings.thresholds,
        ...(body.thresholds ?? {}),
      },
    };
    return HttpResponse.json(mockDb.appSettings);
  }),

  // Global search
  http.get('*/api/v1/search', ({ request }) => {
    const url = new URL(request.url);
    const q = (url.searchParams.get('q') ?? '').trim().toLowerCase();
    if (!q) {
      return HttpResponse.json({ stations: [], particles: [], cycles: [] });
    }

    const stations = mockDb.stations.filter(
      (s) =>
        s.name.toLowerCase().includes(q) ||
        s.code.toLowerCase().includes(q) ||
        s.locationLabel.toLowerCase().includes(q),
    );
    const particles = mockDb.particles
      .filter(
        (p) =>
          p.id.toLowerCase().includes(q) ||
          p.cycleId.toLowerCase().includes(q) ||
          p.speciesGroup.toLowerCase().includes(q),
      )
      .slice(0, 6);

    const cycles: Array<{
      cycleId: string;
      stationId: string;
      stationName: string;
      cellsPerMl: number;
    }> = [];
    for (const st of mockDb.stations) {
      const list = mockDb.cyclesByStation[st.id] ?? [];
      for (const c of list) {
        if (c.cycleId.toLowerCase().includes(q)) {
          cycles.push({
            cycleId: c.cycleId,
            stationId: st.id,
            stationName: st.name,
            cellsPerMl: c.cellsPerMl,
          });
        }
      }
    }

    return HttpResponse.json({ stations, particles, cycles: cycles.slice(0, 6) });
  }),

  // WebSocket mock emitting a cycle_result event every 10 seconds
  telemetryWs.addEventListener('connection', ({ client }) => {
    let activeStationId = 'st-alpha';

    // Send initial cycle sync shortly after connection
    const initialTimer = setTimeout(() => {
      try {
        const evt = mockDb.emitCycleResult(activeStationId);
        client.send(JSON.stringify({ type: 'cycle_result', data: evt }));
      } catch {
        // client closed before initial tick
      }
    }, 1500);

    const interval = setInterval(() => {
      try {
        const station = mockDb.stations.find((s) => s.id === activeStationId);
        const targetId =
          station && station.status === 'online' ? activeStationId : 'st-alpha';
        const evt = mockDb.emitCycleResult(targetId);
        client.send(JSON.stringify({ type: 'cycle_result', data: evt }));
      } catch {
        // ignore if socket is closing
      }
    }, DEFAULT_THRESHOLDS.mockWebSocketIntervalMs);

    client.addEventListener('message', (event) => {
      try {
        const raw = typeof event.data === 'string' ? event.data : '';
        const msg = JSON.parse(raw) as { type?: string; stationId?: string };
        if (msg.type === 'subscribe' && msg.stationId) {
          activeStationId = msg.stationId;
        } else if (msg.type === 'ping') {
          client.send(JSON.stringify({ type: 'pong', timestamp: new Date().toISOString() }));
        }
      } catch {
        // ignore malformed client frames
      }
    });

    client.addEventListener('close', () => {
      clearTimeout(initialTimer);
      clearInterval(interval);
    });
  }),
];
