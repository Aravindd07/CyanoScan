import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  CircleMarker,
  MapContainer,
  Polygon,
  Polyline,
  Popup,
  TileLayer,
} from 'react-leaflet';
import { ArrowRight, Navigation, WifiOff } from 'lucide-react';
import { useStations } from '@/hooks/useStation';
import { RISK_VISUAL_META } from '@/config/thresholds';
import type { Station } from '@/api/contracts';
import { formatNumber, formatRelativeTime } from '@/lib/utils';
import { useAppStore } from '@/store/useAppStore';
import { Card, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { RiskBadge } from '@/components/common/StateFeedback';

const RESERVOIR_SHORELINE: Array<[number, number]> = [
  [44.9295, -93.268],
  [44.9285, -93.251],
  [44.921, -93.247],
  [44.911, -93.2515],
  [44.904, -93.2585],
  [44.9085, -93.2735],
  [44.919, -93.276],
  [44.9265, -93.2715],
];

export function StationsMapPage() {
  const navigate = useNavigate();
  const { data: stations = [] } = useStations();
  const selectedStationId = useAppStore((s) => s.selectedStationId);
  const setSelectedStationId = useAppStore((s) => s.setSelectedStationId);
  const [focusedStation, setFocusedStation] = useState<Station | null>(null);

  const summaryStation =
    focusedStation ??
    stations.find((s) => s.id === selectedStationId) ??
    stations[0];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-[#1B2B27] dark:text-[#E6F5EA]">
            Reservoir Stations &amp; Buoy GPS Map
          </h1>
          <p className="text-xs text-[#8A9A95]">
            Click any monitoring station or buoy trail to view live screening risk and GPS track
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-xs">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-[#3B82F6]" /> Low
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-[#F5B83D]" /> Elevated
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-[#E5484D]" /> High
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-[#8A9A95]" /> Offline
          </span>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <Card className="overflow-hidden p-3 lg:col-span-8">
          <div className="h-[460px] w-full overflow-hidden rounded-[18px] bg-[#E3F4E6] dark:bg-[#10241E]">
            <MapContainer
              center={[44.9165, -93.261]}
              zoom={14}
              scrollWheelZoom={true}
              className="h-full w-full"
            >
              <TileLayer
                attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
                url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
              />

              {/* Reservoir Polygon Overlay (visible even when offline) */}
              <Polygon
                positions={RESERVOIR_SHORELINE}
                pathOptions={{
                  color: '#1E3A8A',
                  weight: 2,
                  fillColor: '#7FD7B5',
                  fillOpacity: 0.38,
                }}
              />

              {stations.map((st) => {
                const isOffline = st.status === 'offline';
                const markerColor = isOffline
                  ? '#8A9A95'
                  : RISK_VISUAL_META[st.riskLevel].color;
                const trackCoords = st.buoyTrack.map(
                  (pt) => [pt.lat, pt.lng] as [number, number],
                );
                const lastBuoy = st.buoyTrack[st.buoyTrack.length - 1];

                return (
                  <div key={st.id}>
                    {trackCoords.length > 1 && (
                      <Polyline
                        positions={trackCoords}
                        pathOptions={{
                          color: markerColor,
                          weight: 3,
                          dashArray: '5 6',
                          opacity: 0.85,
                        }}
                      />
                    )}

                    {/* Last buoy position marker */}
                    {lastBuoy && (
                      <CircleMarker
                        center={[lastBuoy.lat, lastBuoy.lng]}
                        radius={12}
                        pathOptions={{
                          color: '#1E3A8A',
                          weight: 2.5,
                          fillColor: markerColor,
                          fillOpacity: 0.9,
                        }}
                        eventHandlers={{
                          click: () => setFocusedStation(st),
                        }}
                      >
                        <Popup>
                          <div className="space-y-1 text-xs">
                            <p className="font-bold text-[#1B2B27]">
                              {st.name} ({st.code})
                            </p>
                            <p className="text-[#5E706A]">{st.locationLabel}</p>
                            <p>
                              Status:{' '}
                              <strong>
                                {isOffline ? 'Offline' : RISK_VISUAL_META[st.riskLevel].label}
                              </strong>
                            </p>
                            <p>
                              Cells: <strong>{formatNumber(st.currentCellsPerMl)}/mL</strong>
                            </p>
                            <p>
                              GPS: {lastBuoy.lat.toFixed(4)}, {lastBuoy.lng.toFixed(4)}
                            </p>
                          </div>
                        </Popup>
                      </CircleMarker>
                    )}
                  </div>
                );
              })}
            </MapContainer>
          </div>
        </Card>

        {/* Station Summary Side Card */}
        <Card className="flex flex-col justify-between lg:col-span-4">
          {summaryStation ? (
            <div className="space-y-4">
              <CardHeader className="mb-0">
                <div>
                  <CardTitle>{summaryStation.name}</CardTitle>
                  <p className="text-[11px] text-[#8A9A95]">
                    {summaryStation.code} · {summaryStation.locationLabel}
                  </p>
                </div>
                {summaryStation.status === 'offline' ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-[#EEF2F0] px-2.5 py-0.5 text-[11px] font-semibold text-[#53645E]">
                    <WifiOff className="h-3 w-3" /> Offline
                  </span>
                ) : (
                  <RiskBadge risk={summaryStation.riskLevel} />
                )}
              </CardHeader>

              <div className="grid grid-cols-2 gap-3 rounded-2xl bg-[#F4FBF5] p-3.5 text-xs dark:bg-[#0F1E1A]">
                <div>
                  <p className="text-[#8A9A95]">Cells / mL</p>
                  <p className="text-lg font-bold text-[#1B2B27] dark:text-[#E6F5EA]">
                    {formatNumber(summaryStation.currentCellsPerMl)}
                  </p>
                </div>
                <div>
                  <p className="text-[#8A9A95]">Toxic Fraction</p>
                  <p className="text-lg font-bold text-[#1E3A8A] dark:text-[#93C5FD]">
                    {summaryStation.toxicFractionPct.toFixed(1)}%
                  </p>
                </div>
                <div>
                  <p className="text-[#8A9A95]">Pulse Success</p>
                  <p className="font-semibold">{summaryStation.pulseSuccessPct}%</p>
                </div>
                <div>
                  <p className="text-[#8A9A95]">Last Report</p>
                  <p className="font-semibold">
                    {formatRelativeTime(summaryStation.lastSeenAt)}
                  </p>
                </div>
              </div>

              <div>
                <h3 className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-[#1B2B27] dark:text-[#E6F5EA]">
                  <Navigation className="h-3.5 w-3.5 text-[#3B82F6]" />
                  Recent Buoy GPS Track ({summaryStation.buoyTrack.length} fixes)
                </h3>
                <div className="space-y-1.5 text-[11px]">
                  {summaryStation.buoyTrack.map((pt, idx) => (
                    <div
                      key={pt.timestamp + idx}
                      className="flex items-center justify-between rounded-xl bg-[#F8FCF9] px-3 py-1.5 dark:bg-[#10201B]"
                    >
                      <span className="font-mono text-[#5E706A] dark:text-[#96B0A8]">
                        {pt.lat.toFixed(4)}, {pt.lng.toFixed(4)}
                      </span>
                      <span className="font-semibold">
                        {formatNumber(pt.cellsPerMl)} /mL
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="flex flex-wrap gap-2 pt-2">
                <Button
                  variant="default"
                  size="sm"
                  className="flex-1"
                  onClick={() => {
                    setSelectedStationId(summaryStation.id);
                    navigate('/');
                  }}
                >
                  Open Dashboard
                  <ArrowRight className="h-3.5 w-3.5" />
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    setSelectedStationId(summaryStation.id);
                    navigate('/live-feed');
                  }}
                >
                  Live Feed
                </Button>
              </div>
            </div>
          ) : null}
        </Card>
      </div>
    </div>
  );
}
