import { useEffect, useMemo, useRef, useState } from "react";
import { MapContainer, TileLayer, Marker, Popup, Polyline, Tooltip, CircleMarker, useMap, useMapEvents } from "react-leaflet";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import type { RouteCheckpoint } from "@/lib/transportService";

// Fix Leaflet default marker icon
// eslint-disable-next-line @typescript-eslint/no-explicit-any
delete (L.Icon.Default.prototype as any)._getIconUrl;
L.Icon.Default.mergeOptions({
  iconUrl: "https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon.png",
  iconRetinaUrl: "https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon-2x.png",
  shadowUrl: "https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png",
});

const START_COLOR = "#16a34a";
const END_COLOR = "#dc2626";
const MID_COLOR = "#2563eb";
const CHECKPOINT_COLOR = "#16a34a";

function getStopColor(index: number, total: number) {
  if (index === 0) return START_COLOR;
  if (index === total - 1) return END_COLOR;
  return MID_COLOR;
}

function createStopIcon(index: number, total: number) {
  const color = getStopColor(index, total);
  return L.divIcon({
    className: "",
    html: `
      <div style="
        width: 26px;
        height: 26px;
        border-radius: 9999px;
        background: ${color};
        border: 3px solid #ffffff;
        box-shadow: 0 2px 8px rgba(15, 23, 42, 0.28);
        color: #ffffff;
        font-weight: 700;
        font-size: 11px;
        display: flex;
        align-items: center;
        justify-content: center;
      ">
        ${index + 1}
      </div>
    `,
    iconSize: [26, 26],
    iconAnchor: [13, 13],
    popupAnchor: [0, -16],
  });
}

function createCheckpointIcon() {
  return L.divIcon({
    className: "",
    html: `
      <div style="
        width: 18px;
        height: 18px;
        border-radius: 9999px;
        background: ${CHECKPOINT_COLOR};
        border: 2px solid #ffffff;
        box-shadow: 0 2px 8px rgba(15, 23, 42, 0.28);
      "></div>
    `,
    iconSize: [18, 18],
    iconAnchor: [9, 9],
    popupAnchor: [0, -10],
  });
}

function MapResizeHandler() {
  const map = useMap();
  useEffect(() => {
    const runInvalidateBurst = () => {
      map.invalidateSize();
      setTimeout(() => map.invalidateSize(), 80);
      setTimeout(() => map.invalidateSize(), 220);
      setTimeout(() => map.invalidateSize(), 500);
    };
    const t = setTimeout(runInvalidateBurst, 100);
    window.addEventListener("resize", runInvalidateBurst);
    document.addEventListener("fullscreenchange", runInvalidateBurst);
    return () => {
      clearTimeout(t);
      window.removeEventListener("resize", runInvalidateBurst);
      document.removeEventListener("fullscreenchange", runInvalidateBurst);
    };
  }, [map]);
  return null;
}

function FitBounds({ points }: { points: Array<{ lat: number; lng: number }> }) {
  const map = useMap();
  const lastSignatureRef = useRef("");
  useEffect(() => {
    if (points.length === 0) return;
    const signature = points.map((p) => `${p.lat.toFixed(5)},${p.lng.toFixed(5)}`).join("|");
    if (lastSignatureRef.current === signature) return;
    lastSignatureRef.current = signature;
    const bounds = L.latLngBounds(points.map((p) => [p.lat, p.lng]));
    map.fitBounds(bounds, { padding: [50, 50], animate: true });
  }, [points, map]);
  return null;
}

function MapClickHandler({
  enabled,
  onMapClick,
}: {
  enabled: boolean;
  onMapClick?: (lat: number, lng: number) => void;
}) {
  useMapEvents({
    click(event) {
      if (!enabled || !onMapClick) return;
      const lat = parseFloat(event.latlng.lat.toFixed(6));
      const lng = parseFloat(event.latlng.lng.toFixed(6));
      onMapClick(lat, lng);
    },
  });
  return null;
}

export interface RouteStop {
  id: string;
  name: string;
  lat: number;
  lng: number;
  time?: string;
  isUTurn?: boolean;
}

interface Props {
  stops: RouteStop[];
  uTurnStopIds?: string[];
  loopToStart?: boolean;
  checkpoints?: RouteCheckpoint[];
  encodedPolyline?: string;
  activeCheckpointSegment?: { fromStopId: string; toStopId: string } | null;
  mapHeight?: number | string;
  editable?: boolean;
  onStopMove?: (stopId: string, lat: number, lng: number) => void | Promise<void>;
  onMapClickForCheckpoint?: (lat: number, lng: number) => void;
  onCheckpointMove?: (checkpointId: string, lat: number, lng: number) => void | Promise<void>;
  compareWithRoutes?: Array<{ stops: RouteStop[]; uTurnStopIds?: string[]; loopToStart?: boolean; checkpoints?: RouteCheckpoint[] }>;
}

// Default centre: Coimbatore, Tamil Nadu
const DEFAULT_CENTER: [number, number] = [11.0168, 76.9558];
const LEG_CACHE = new Map<string, Array<[number, number]>>();

function pointKey(point: [number, number]) {
  return `${point[0].toFixed(5)},${point[1].toFixed(5)}`;
}

function segmentKey(a: [number, number], b: [number, number]) {
  const p1 = pointKey(a);
  const p2 = pointKey(b);
  return p1 < p2 ? `${p1}|${p2}` : `${p2}|${p1}`;
}

function isSamePoint(a: RouteStop, b: RouteStop) {
  return a.lat === b.lat && a.lng === b.lng;
}

function buildUTurnArc(stop: RouteStop): Array<[number, number]> {
  const r = 0.00018;
  return [
    [stop.lat, stop.lng],
    [stop.lat + r * 0.6, stop.lng + r * 0.2],
    [stop.lat + r * 0.8, stop.lng - r * 0.4],
    [stop.lat + r * 0.2, stop.lng - r * 0.7],
    [stop.lat - r * 0.5, stop.lng - r * 0.2],
    [stop.lat, stop.lng],
  ];
}

async function fetchRoadLeg(
  from: RouteStop,
  to: RouteStop,
  signal: AbortSignal,
): Promise<Array<[number, number]>> {
  const cacheKey = `${from.lat.toFixed(6)},${from.lng.toFixed(6)}|${to.lat.toFixed(6)},${to.lng.toFixed(6)}`;
  const cached = LEG_CACHE.get(cacheKey);
  if (cached) return cached;

  const coords = `${from.lng},${from.lat};${to.lng},${to.lat}`;
  const url = `https://router.project-osrm.org/route/v1/driving/${coords}?overview=full&geometries=geojson`;
  let lastError: unknown = null;

  for (let attempt = 1; attempt <= 3; attempt += 1) {
    try {
      const response = await fetch(url, { signal });
      if (!response.ok) {
        throw new Error(`Routing API failed with status ${response.status}`);
      }

      const data = await response.json();
      const geometry = data?.routes?.[0]?.geometry?.coordinates;
      if (!Array.isArray(geometry) || geometry.length === 0) {
        throw new Error("No route geometry returned");
      }

      const converted = geometry.map((point: [number, number]) => [point[1], point[0]] as [number, number]);
      LEG_CACHE.set(cacheKey, converted);
      return converted;
    } catch (error) {
      lastError = error;
      if (attempt < 3) {
        await new Promise((resolve) => setTimeout(resolve, 250 * attempt));
      }
    }
  }

  const fallback: Array<[number, number]> = [[from.lat, from.lng], [to.lat, to.lng]];
  LEG_CACHE.set(cacheKey, fallback);
  return fallback;
}

async function fetchRoadGeometry(
  stops: RouteStop[],
  signal: AbortSignal,
  uTurnStopIds: string[] = [],
  loopToStart = false,
  checkpoints: RouteCheckpoint[] = [],
): Promise<Array<[number, number]>> {
  if (stops.length < 2) return [];

  const uTurnSet = new Set(uTurnStopIds);
  const checkpointsBySegment = new Map<string, RouteCheckpoint[]>();
  checkpoints.forEach((checkpoint) => {
    const key = `${checkpoint.fromStopId}|${checkpoint.toStopId}`;
    const group = checkpointsBySegment.get(key) || [];
    group.push(checkpoint);
    checkpointsBySegment.set(key, group);
  });

  const merged: Array<[number, number]> = [];
  for (let i = 0; i < stops.length - 1; i += 1) {
    const from = stops[i];
    const to = stops[i + 1];

    if (uTurnSet.has(from.id) || isSamePoint(from, to)) {
      const arc = buildUTurnArc(from);
      if (merged.length === 0) {
        merged.push(...arc);
      } else {
        merged.push(...arc.slice(1));
      }
    }

    const segmentCheckpoints = checkpointsBySegment.get(`${from.id}|${to.id}`) || [];
    const viaPoints = [
      { lat: from.lat, lng: from.lng },
      ...segmentCheckpoints.map((cp) => ({ lat: cp.lat, lng: cp.lng })),
      { lat: to.lat, lng: to.lng },
    ];

    for (let legIndex = 0; legIndex < viaPoints.length - 1; legIndex += 1) {
      const legFrom = {
        id: `leg-from-${i}-${legIndex}`,
        name: "Leg From",
        lat: viaPoints[legIndex].lat,
        lng: viaPoints[legIndex].lng,
      } as RouteStop;
      const legTo = {
        id: `leg-to-${i}-${legIndex}`,
        name: "Leg To",
        lat: viaPoints[legIndex + 1].lat,
        lng: viaPoints[legIndex + 1].lng,
      } as RouteStop;
      // eslint-disable-next-line no-await-in-loop
      const leg = await fetchRoadLeg(legFrom, legTo, signal);
      if (merged.length === 0) {
        merged.push(...leg);
      } else {
        merged.push(...leg.slice(1));
      }
    }
  }

  if (loopToStart && stops.length > 2) {
    const from = stops[stops.length - 1];
    const to = stops[0];
    const segmentCheckpoints = checkpointsBySegment.get(`${from.id}|${to.id}`) || [];
    const viaPoints = [
      { lat: from.lat, lng: from.lng },
      ...segmentCheckpoints.map((cp) => ({ lat: cp.lat, lng: cp.lng })),
      { lat: to.lat, lng: to.lng },
    ];
    for (let legIndex = 0; legIndex < viaPoints.length - 1; legIndex += 1) {
      const legFrom = {
        id: `loop-from-${legIndex}`,
        name: "Loop From",
        lat: viaPoints[legIndex].lat,
        lng: viaPoints[legIndex].lng,
      } as RouteStop;
      const legTo = {
        id: `loop-to-${legIndex}`,
        name: "Loop To",
        lat: viaPoints[legIndex + 1].lat,
        lng: viaPoints[legIndex + 1].lng,
      } as RouteStop;
      // eslint-disable-next-line no-await-in-loop
      const leg = await fetchRoadLeg(legFrom, legTo, signal);
      if (merged.length === 0) {
        merged.push(...leg);
      } else {
        merged.push(...leg.slice(1));
      }
    }
  }

  return merged;
}

function segmentLength(a: [number, number], b: [number, number]) {
  const dx = b[1] - a[1];
  const dy = b[0] - a[0];
  return Math.sqrt(dx * dx + dy * dy);
}

function turnAngle(prev: [number, number], curr: [number, number], next: [number, number]) {
  const v1x = curr[1] - prev[1];
  const v1y = curr[0] - prev[0];
  const v2x = next[1] - curr[1];
  const v2y = next[0] - curr[0];
  const mag1 = Math.sqrt(v1x * v1x + v1y * v1y);
  const mag2 = Math.sqrt(v2x * v2x + v2y * v2y);
  if (mag1 === 0 || mag2 === 0) return 0;
  const dot = (v1x * v2x + v1y * v2y) / (mag1 * mag2);
  const clamped = Math.max(-1, Math.min(1, dot));
  return (Math.acos(clamped) * 180) / Math.PI;
}

function decodePolyline(encoded: string): Array<[number, number]> {
  const points: Array<[number, number]> = [];
  let index = 0;
  let lat = 0;
  let lng = 0;

  while (index < encoded.length) {
    let result = 0;
    let shift = 0;
    let b: number;
    do {
      b = encoded.charCodeAt(index) - 63;
      index += 1;
      result |= (b & 0x1f) << shift;
      shift += 5;
    } while (b >= 0x20);
    const deltaLat = (result & 1) ? ~(result >> 1) : (result >> 1);
    lat += deltaLat;

    result = 0;
    shift = 0;
    do {
      b = encoded.charCodeAt(index) - 63;
      index += 1;
      result |= (b & 0x1f) << shift;
      shift += 5;
    } while (b >= 0x20);
    const deltaLng = (result & 1) ? ~(result >> 1) : (result >> 1);
    lng += deltaLng;

    points.push([lat / 1e5, lng / 1e5]);
  }

  return points;
}

export function RouteMap({
  stops,
  uTurnStopIds = [],
  loopToStart = false,
  checkpoints = [],
  encodedPolyline,
  activeCheckpointSegment = null,
  mapHeight = 300,
  editable = false,
  onStopMove,
  onMapClickForCheckpoint,
  onCheckpointMove,
  compareWithRoutes = [],
}: Props) {
  const hasStops = stops.length > 0;
  const [useFallbackTiles, setUseFallbackTiles] = useState(false);
  const [roadCoordinates, setRoadCoordinates] = useState<Array<[number, number]>>([]);
  const [overlapSegments, setOverlapSegments] = useState<Array<[[number, number], [number, number]]>>([]);
  const [routingFailed, setRoutingFailed] = useState(false);
  const [isRouting, setIsRouting] = useState(false);
  const lastGoodRouteRef = useRef<Array<[number, number]>>([]);

  const stopsSignature = useMemo(
    () => JSON.stringify(stops.map((s) => [s.id, s.lat, s.lng])),
    [stops],
  );
  const uTurnSignature = useMemo(
    () => JSON.stringify(uTurnStopIds),
    [uTurnStopIds],
  );
  const checkpointSignature = useMemo(
    () => JSON.stringify(checkpoints.map((c) => [c.id, c.fromStopId, c.toStopId, c.lat, c.lng])),
    [checkpoints],
  );
  const encodedPolylineSignature = useMemo(
    () => encodedPolyline || "",
    [encodedPolyline],
  );
  const compareSignature = useMemo(
    () => JSON.stringify(compareWithRoutes.map((route) => ({
      u: route.uTurnStopIds || [],
      l: route.loopToStart || false,
      c: (route.checkpoints || []).map((cp) => [cp.id, cp.fromStopId, cp.toStopId, cp.lat, cp.lng]),
      s: route.stops.map((s) => [s.id, s.lat, s.lng]),
    }))),
    [compareWithRoutes],
  );

  useEffect(() => {
    const controller = new AbortController();
    if (stops.length < 2) {
      setRoadCoordinates([]);
      setRoutingFailed(false);
      setIsRouting(false);
      return () => controller.abort();
    }

    if (encodedPolyline) {
      try {
        const precomputed = decodePolyline(encodedPolyline);
        if (precomputed.length > 1) {
          setRoadCoordinates(precomputed);
          lastGoodRouteRef.current = precomputed;
          setRoutingFailed(false);
        }
      } catch {
        // Ignore invalid encoded polyline and continue with live routing.
      }
    }

    setIsRouting(true);
    fetchRoadGeometry(stops, controller.signal, uTurnStopIds, loopToStart, checkpoints)
      .then((coords) => {
        setRoadCoordinates(coords);
        if (coords.length > 1) {
          lastGoodRouteRef.current = coords;
        }
        setRoutingFailed(false);
      })
      .catch(() => {
        setRoadCoordinates(lastGoodRouteRef.current);
        setRoutingFailed(true);
      })
      .finally(() => setIsRouting(false));

    return () => controller.abort();
  }, [stopsSignature, uTurnSignature, loopToStart, checkpointSignature, encodedPolylineSignature]);

  const renderedCoordinates = roadCoordinates;
  const fitPoints = roadCoordinates.length > 1
    ? roadCoordinates.map(([lat, lng]) => ({ lat, lng }))
    : stops.map((stop) => ({ lat: stop.lat, lng: stop.lng }));

  useEffect(() => {
    const controller = new AbortController();

    const buildOverlap = async () => {
      if (stops.length < 2 || compareWithRoutes.length === 0) {
        setOverlapSegments([]);
        return;
      }

      try {
        const routedComparisonGeometries: Array<Array<[number, number]>> = [];
        for (const route of compareWithRoutes) {
          // Sequential calls avoid hammering public routing service and reduce transient failures.
          // eslint-disable-next-line no-await-in-loop
          const geometry = await fetchRoadGeometry(
            route.stops,
            controller.signal,
            route.uTurnStopIds || [],
            route.loopToStart || false,
            route.checkpoints || [],
          )
            .catch(() => [] as Array<[number, number]>);
          routedComparisonGeometries.push(geometry);
        }

        const comparisonSegmentKeys = new Set<string>();
        routedComparisonGeometries.forEach((geometry) => {
          for (let i = 0; i < geometry.length - 1; i += 1) {
            comparisonSegmentKeys.add(segmentKey(geometry[i], geometry[i + 1]));
          }
        });

        const currentGeometry = roadCoordinates;
        if (currentGeometry.length < 2) {
          setOverlapSegments([]);
          return;
        }
        const overlaps: Array<[[number, number], [number, number]]> = [];
        for (let i = 0; i < currentGeometry.length - 1; i += 1) {
          const a = currentGeometry[i];
          const b = currentGeometry[i + 1];
          if (comparisonSegmentKeys.has(segmentKey(a, b))) {
            overlaps.push([a, b]);
          }
        }
        setOverlapSegments(overlaps);
      } catch {
        setOverlapSegments([]);
      }
    };

    void buildOverlap();
    return () => controller.abort();
  }, [compareSignature, roadCoordinates, stops.length]);

  const junctionHighlights = useMemo(() => {
    const points = renderedCoordinates;
    const turnSegments: Array<[[number, number], [number, number]]> = [];
    const turnPoints: Array<[number, number]> = [];
    if (points.length < 3) return { turnSegments, turnPoints };

    for (let i = 1; i < points.length - 1; i += 1) {
      const prev = points[i - 1];
      const curr = points[i];
      const next = points[i + 1];
      if (segmentLength(prev, curr) < 0.00005 || segmentLength(curr, next) < 0.00005) continue;
      const angle = turnAngle(prev, curr, next);
      if (angle >= 22) {
        turnSegments.push([curr, next]);
        turnPoints.push(curr);
      }
    }
    return { turnSegments, turnPoints };
  }, [renderedCoordinates]);

  return (
    <div className="space-y-1">
      <MapContainer
        center={DEFAULT_CENTER}
        zoom={12}
        zoomSnap={0}
        zoomDelta={0.2}
        wheelPxPerZoomLevel={220}
        wheelDebounceTime={20}
        scrollWheelZoom="center"
        doubleClickZoom="center"
        touchZoom
        inertia
        inertiaDeceleration={2600}
        inertiaMaxSpeed={1600}
        zoomAnimation
        zoomAnimationThreshold={16}
        fadeAnimation
        markerZoomAnimation
        style={{
          height: typeof mapHeight === "number" ? `${mapHeight}px` : mapHeight,
          minHeight: "320px",
          width: "100%",
          borderRadius: "8px",
          background: "#e2e8f0",
          zIndex: 0,
        }}
      >
        <MapResizeHandler />
        <MapClickHandler enabled={Boolean(editable && activeCheckpointSegment)} onMapClick={onMapClickForCheckpoint} />
        {!useFallbackTiles ? (
          <TileLayer
            url="https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png"
            attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> &copy; <a href="https://carto.com/attributions">CARTO</a>'
            eventHandlers={{
              tileerror: () => setUseFallbackTiles(true),
            }}
          />
        ) : (
          <TileLayer
            url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
            attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
          />
        )}
        {hasStops && <FitBounds points={fitPoints} />}

        {/* Route casing for map contrast */}
        {hasStops && renderedCoordinates.length > 1 && (
          <Polyline positions={renderedCoordinates} color="#ffffff" weight={10} opacity={0.92} />
        )}

        {/* Main colored route path */}
        {hasStops && renderedCoordinates.length > 1 && (
          <Polyline positions={renderedCoordinates} color="#2563eb" weight={6} opacity={0.95} />
        )}

        {/* Route glow effect */}
        {hasStops && renderedCoordinates.length > 1 && (
          <Polyline positions={renderedCoordinates} color="#60a5fa" weight={2} opacity={0.9} />
        )}

        {/* Intersection-only segments with other routes */}
        {overlapSegments.map((segment, index) => (
          <Polyline
            key={`intersection-${index}`}
            positions={segment}
            color="#ef4444"
            weight={7}
            opacity={0.9}
          />
        ))}

        {/* Junction outgoing path highlight for easier branch reading */}
        {junctionHighlights.turnSegments.map((segment, index) => (
          <Polyline
            key={`junction-path-${index}`}
            positions={segment}
            color="#f59e0b"
            weight={8}
            opacity={0.92}
          />
        ))}
        {junctionHighlights.turnPoints.map((point, index) => (
          <CircleMarker
            key={`junction-point-${index}`}
            center={point}
            radius={5}
            pathOptions={{ color: "#ffffff", weight: 2, fillColor: "#f59e0b", fillOpacity: 1 }}
          >
            <Tooltip direction="top" offset={[0, -8]}>
              <span className="text-[11px] font-semibold">Next path this way</span>
            </Tooltip>
          </CircleMarker>
        ))}

        {/* Checkpoints that force the route through expected branch */}
        {checkpoints.map((checkpoint, index) => (
          <Marker
            key={`checkpoint-${checkpoint.id}-${index}`}
            position={[checkpoint.lat, checkpoint.lng]}
            icon={createCheckpointIcon()}
            draggable={editable}
            eventHandlers={{
              dragend: (event) => {
                if (!onCheckpointMove) return;
                const marker = event.target as L.Marker;
                const pos = marker.getLatLng();
                const lat = parseFloat(pos.lat.toFixed(6));
                const lng = parseFloat(pos.lng.toFixed(6));
                void onCheckpointMove(checkpoint.id, lat, lng);
              },
            }}
          >
            <Tooltip direction="top" offset={[0, -14]}>
              <span className="text-[11px] font-semibold">Checkpoint {index + 1}</span>
            </Tooltip>
            <Popup>
              <div className="text-sm font-semibold">Checkpoint {index + 1}</div>
              <p className="text-xs text-slate-600 mt-1">Expected path guide point</p>
            </Popup>
          </Marker>
        ))}

        {/* Markers for each stop */}
        {stops.map((stop, index) => (
          <Marker
            key={`${stop.id}-${index}`}
            position={[stop.lat, stop.lng]}
            icon={createStopIcon(index, stops.length)}
            draggable={editable}
            eventHandlers={{
              dragend: (event) => {
                if (!onStopMove) return;
                const marker = event.target as L.Marker;
                const pos = marker.getLatLng();
                const lat = parseFloat(pos.lat.toFixed(6));
                const lng = parseFloat(pos.lng.toFixed(6));
                void onStopMove(stop.id, lat, lng);
              },
            }}
          >
            <Tooltip
              permanent
              direction="top"
              offset={[0, -24]}
              className="!bg-white/95 !border !border-slate-200 !text-slate-800 !shadow-sm !rounded-md !px-2 !py-1 !font-medium"
            >
              <span className="text-[11px] font-medium">
                [{index + 1}] {stop.name} - {stop.time || "--:--"}
              </span>
            </Tooltip>
            {stop.isUTurn && (
              <Tooltip direction="right" offset={[18, 0]} className="!bg-amber-500 !text-white !border-0 !shadow-sm !rounded-md !px-2 !py-1">
                <span className="text-[11px] font-semibold">U-turn point</span>
              </Tooltip>
            )}
            <Popup>
              <div className="text-sm font-semibold">
                [{index + 1}] {stop.name}
              </div>
              <p className="text-xs text-slate-600 mt-1">Time: {stop.time || "--:--"}</p>
              {stop.isUTurn && <p className="text-xs text-amber-700 mt-1 font-semibold">U-turn configured here</p>}
              {editable && (
                <p className="text-xs text-slate-500 mt-1">Drag marker to correct stop position</p>
              )}
            </Popup>
          </Marker>
        ))}
      </MapContainer>
      {!hasStops && (
        <p className="text-[11px] text-muted-foreground text-center">
          📍 Select stops to view route path on map
        </p>
      )}
      {hasStops && isRouting && renderedCoordinates.length < 2 && (
        <p className="text-[11px] text-muted-foreground text-center">
          Calculating road route...
        </p>
      )}
      {hasStops && !isRouting && routingFailed && renderedCoordinates.length < 2 && (
        <p className="text-[11px] text-amber-700 text-center">
          Could not fetch actual road path right now. Please retry.
        </p>
      )}
      {hasStops && editable && (
        <p className="text-[11px] text-muted-foreground text-center">
          Drag any stop marker to correct split-road routing; coordinates will be saved.
        </p>
      )}
      {hasStops && editable && activeCheckpointSegment && (
        <p className="text-[11px] text-emerald-700 text-center font-medium">
          Click on map to add checkpoint between selected stops.
        </p>
      )}
    </div>
  );
}
