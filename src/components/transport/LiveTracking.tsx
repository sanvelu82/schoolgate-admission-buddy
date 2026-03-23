import { useEffect, useMemo, useRef, useState } from "react";
import { CircleMarker, MapContainer, Marker, Polyline, Popup, TileLayer, Tooltip, useMap } from "react-leaflet";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { Maximize2, Minimize2, Bus as BusIcon, Map as MapIcon, LayoutGrid } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  subscribeBuses,
  subscribeStops,
  subscribeRoutes,
  subscribeBusLocations,
  type Bus,
  type BusStop,
  type Route,
  type BusLocation,
} from "@/lib/transportService";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
delete (L.Icon.Default.prototype as any)._getIconUrl;
L.Icon.Default.mergeOptions({
  iconUrl: "https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon.png",
  iconRetinaUrl: "https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon-2x.png",
  shadowUrl: "https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png",
});

type TrackViewMode = "all" | "split";

type LiveBus = {
  bus: Bus;
  location: BusLocation;
  route?: Route;
  routeStops: Array<{ id: string; name: string; lat: number; lng: number; time?: string }>;
};

const START_COLOR = "#16a34a";
const END_COLOR = "#dc2626";
const MID_COLOR = "#2563eb";

const normalizeKey = (value?: string) => (value ?? "").trim().toLowerCase();
const normalizeLooseKey = (value?: string) => normalizeKey(value).replace(/[^a-z0-9]/g, "");
const approxMetersBetween = (a: BusLocation, b: BusLocation) => {
  const latMeters = (b.latitude - a.latitude) * 111320;
  const avgLatRad = ((a.latitude + b.latitude) / 2) * (Math.PI / 180);
  const lngMeters = (b.longitude - a.longitude) * 111320 * Math.cos(avgLatRad);
  return Math.hypot(latMeters, lngMeters);
};

const DEFAULT_CENTER: [number, number] = [11.0168, 76.9558];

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
      ">${index + 1}</div>
    `,
    iconSize: [26, 26],
    iconAnchor: [13, 13],
    popupAnchor: [0, -16],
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

function RouteMapTiles() {
  const [useFallbackTiles, setUseFallbackTiles] = useState(false);

  if (!useFallbackTiles) {
    return (
      <TileLayer
        url="https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png"
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> &copy; <a href="https://carto.com/attributions">CARTO</a>'
        eventHandlers={{
          tileerror: () => setUseFallbackTiles(true),
        }}
      />
    );
  }

  return (
    <TileLayer
      url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
      attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
    />
  );
}

function decodePolyline(encoded: string): Array<[number, number]> {
  if (!encoded) return [];
  const coordinates: Array<[number, number]> = [];
  let index = 0;
  let lat = 0;
  let lng = 0;

  while (index < encoded.length) {
    let b;
    let shift = 0;
    let result = 0;
    do {
      b = encoded.charCodeAt(index++) - 63;
      result |= (b & 0x1f) << shift;
      shift += 5;
    } while (b >= 0x20);
    const dlat = (result & 1) !== 0 ? ~(result >> 1) : (result >> 1);
    lat += dlat;

    shift = 0;
    result = 0;
    do {
      b = encoded.charCodeAt(index++) - 63;
      result |= (b & 0x1f) << shift;
      shift += 5;
    } while (b >= 0x20);
    const dlng = (result & 1) !== 0 ? ~(result >> 1) : (result >> 1);
    lng += dlng;

    coordinates.push([lat / 1e5, lng / 1e5]);
  }

  return coordinates;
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

function buildJunctionHighlights(points: Array<[number, number]>) {
  const turnSegments: Array<[[number, number], [number, number]]> = [];
  const turnPoints: Array<[number, number]> = [];
  if (points.length < 3) {
    return { turnSegments, turnPoints };
  }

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
}

function FitLiveBounds({ buses }: { buses: LiveBus[] }) {
  const map = useMap();
  const didInitialFitRef = useRef(false);

  useEffect(() => {
    if (buses.length === 0) return;
    if (didInitialFitRef.current) return;

    const points = buses.map((b) => L.latLng(b.location.latitude, b.location.longitude));
    const bounds = L.latLngBounds(points);
    if (bounds.isValid()) {
      map.fitBounds(bounds, { padding: [42, 42], animate: true });
      didInitialFitRef.current = true;
    }
  }, [buses, map]);

  return null;
}

function createBusMarkerIcon(color: string, heading = 0): L.DivIcon {
  const angle = Number.isFinite(heading) ? heading : 0;
  return L.divIcon({
    className: "",
    html: `
      <div style="
        width: 70px;
        height: 70px;
        display: flex;
        align-items: center;
        justify-content: center;
      ">
        <div style="
          position: relative;
          width: 54px;
          height: 54px;
          display: flex;
          align-items: center;
          justify-content: center;
        ">
          <div style="
            position: absolute;
            width: 54px;
            height: 54px;
            border-radius: 9999px;
            background: rgba(255,255,255,0.65);
          "></div>
          <div style="
            width: 44px;
            height: 44px;
            border-radius: 9999px;
            background: #ffffff;
            box-shadow: 0 2px 8px rgba(15,23,42,0.35);
            display: flex;
            align-items: center;
            justify-content: center;
            transform: rotate(${angle}deg);
          ">
            <svg width="30" height="30" viewBox="0 0 24 24" fill="${color}" aria-hidden="true">
              <path d="M12 2L4.5 20.29l.71.71L12 18l6.79 3 .71-.71z" />
            </svg>
          </div>
        </div>
      </div>
    `,
    iconSize: [70, 70],
    iconAnchor: [35, 35],
    popupAnchor: [0, -20],
  });
}

function RoutePolylineLayer({ route }: { route?: Route }) {
  if (!route?.encodedPolyline) return null;
  const points = decodePolyline(route.encodedPolyline);
  if (points.length < 2) return null;
  const junctionHighlights = buildJunctionHighlights(points);

  return (
    <>
      <Polyline positions={points} pathOptions={{ color: "#ffffff", weight: 10, opacity: 0.92 }} />
      <Polyline positions={points} pathOptions={{ color: "#2563eb", weight: 6, opacity: 0.95 }} />
      <Polyline positions={points} pathOptions={{ color: "#60a5fa", weight: 2, opacity: 0.9 }} />

      {junctionHighlights.turnSegments.map((segment, index) => (
        <Polyline
          key={`junction-path-${route.id ?? "route"}-${index}`}
          positions={segment}
          pathOptions={{ color: "#f59e0b", weight: 8, opacity: 0.92 }}
        />
      ))}
      {junctionHighlights.turnPoints.map((point, index) => (
        <CircleMarker
          key={`junction-point-${route.id ?? "route"}-${index}`}
          center={point}
          radius={5}
          pathOptions={{ color: "#ffffff", weight: 2, fillColor: "#f59e0b", fillOpacity: 1 }}
        >
          <Tooltip direction="top" offset={[0, -8]}>
            <span className="text-[11px] font-semibold">Next path this way</span>
          </Tooltip>
        </CircleMarker>
      ))}
    </>
  );
}

function RouteStopsLayer({
  stops,
}: {
  stops: Array<{ id: string; name: string; lat: number; lng: number; time?: string }>;
}) {
  if (stops.length === 0) return null;

  return (
    <>
      {stops.map((stop, idx) => (
        <Marker key={stop.id} position={[stop.lat, stop.lng]} icon={createStopIcon(idx, stops.length)}>
          <Tooltip
            permanent
            direction="top"
            offset={[0, -24]}
            className="!bg-white/95 !border !border-slate-200 !text-slate-800 !shadow-sm !rounded-md !px-2 !py-1 !font-medium"
          >
            <span className="text-[11px] font-medium">
              [{idx + 1}] {stop.name} - {stop.time || "--:--"}
            </span>
          </Tooltip>
          <Popup>
            <div className="text-sm font-semibold">
              [{idx + 1}] {stop.name}
              <p className="text-xs text-slate-600 mt-1">Time: {stop.time || "--:--"}</p>
            </div>
          </Popup>
        </Marker>
      ))}
    </>
  );
}

function SingleBusMapCard({ item }: { item: LiveBus }) {
  const center: [number, number] = [item.location.latitude, item.location.longitude];
  const markerIcon = createBusMarkerIcon("#2563eb", item.location.heading ?? 0);

  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-sm flex items-center justify-between gap-2">
          <span className="truncate">Bus {item.bus.busNumber}</span>
          <Badge variant="secondary">{item.route?.routeName ?? "No route"}</Badge>
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-2">
        <div className="h-[260px] rounded-md overflow-hidden border">
          <MapContainer
            center={center}
            zoom={15}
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
            style={{ height: "100%", minHeight: "320px", width: "100%", borderRadius: "8px", background: "#e2e8f0", zIndex: 0 }}
          >
            <MapResizeHandler />
            <RouteMapTiles />
            <RoutePolylineLayer route={item.route} />
            <RouteStopsLayer stops={item.routeStops} />
            <Marker position={center} icon={markerIcon}>
              <Tooltip
                permanent
                direction="top"
                offset={[0, -24]}
                className="!bg-white/95 !border !border-slate-200 !text-slate-800 !shadow-sm !rounded-md !px-2 !py-1 !font-medium"
              >
                <span className="text-[11px] font-medium">{item.bus.busNumber}</span>
              </Tooltip>
              <Popup>
                <div className="text-sm">
                  <p className="font-semibold">Bus {item.bus.busNumber}</p>
                  <p>Route: {item.route?.routeName ?? "N/A"}</p>
                  <p>Speed: {(item.location.speed ?? 0).toFixed(1)} km/h</p>
                </div>
              </Popup>
            </Marker>
          </MapContainer>
        </div>
        {item.routeStops.length === 0 && (
          <p className="text-[11px] text-muted-foreground text-center">
            📍 Select stops to view route path on map
          </p>
        )}
      </CardContent>
    </Card>
  );
}

function AllBusesMap({ buses, isFullscreen }: { buses: LiveBus[]; isFullscreen: boolean }) {
  return (
    <div className={isFullscreen ? "fixed inset-0 z-[80] bg-white p-4" : "h-[72vh]"}>
      <div className="h-full rounded-lg overflow-hidden border">
        <MapContainer
          center={DEFAULT_CENTER}
          zoom={13}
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
          style={{ height: "100%", minHeight: "320px", width: "100%", borderRadius: "8px", background: "#e2e8f0", zIndex: 0 }}
        >
          <MapResizeHandler />
          <RouteMapTiles />
          <FitLiveBounds buses={buses} />

          {buses.map((item) => (
            <RoutePolylineLayer key={`route-${item.bus.id}-${item.route?.id ?? "none"}`} route={item.route} />
          ))}

          {buses.map((item) => (
            <RouteStopsLayer key={`stops-${item.bus.id}-${item.route?.id ?? "none"}`} stops={item.routeStops} />
          ))}

          {buses.map((item) => (
            <Marker
              key={item.bus.id}
              position={[item.location.latitude, item.location.longitude]}
              icon={createBusMarkerIcon("#0f766e", item.location.heading ?? 0)}
            >
              <Tooltip
                permanent
                direction="top"
                offset={[0, -24]}
                className="!bg-white/95 !border !border-slate-200 !text-slate-800 !shadow-sm !rounded-md !px-2 !py-1 !font-medium"
              >
                <span className="text-[11px] font-medium">{item.bus.busNumber}</span>
              </Tooltip>
              <Popup>
                <div className="text-sm">
                  <p className="font-semibold">Bus {item.bus.busNumber}</p>
                  <p>Route: {item.route?.routeName ?? "N/A"}</p>
                  <p>Speed: {(item.location.speed ?? 0).toFixed(1)} km/h</p>
                </div>
              </Popup>
            </Marker>
          ))}
        </MapContainer>
      </div>
      {buses.every((item) => item.routeStops.length === 0) && (
        <p className="text-[11px] text-muted-foreground text-center mt-1">
          📍 Select stops to view route path on map
        </p>
      )}
    </div>
  );
}

export function LiveTracking() {
  const [buses, setBuses] = useState<Bus[]>([]);
  const [stops, setStops] = useState<BusStop[]>([]);
  const [routes, setRoutes] = useState<Route[]>([]);
  const [locations, setLocations] = useState<Record<string, BusLocation>>({});
  const [mode, setMode] = useState<TrackViewMode>("split");
  const [fullscreen, setFullscreen] = useState(false);
  const [streamError, setStreamError] = useState<string | null>(null);
  const [displayLocations, setDisplayLocations] = useState<Record<string, BusLocation>>({});
  const animationFrameRef = useRef<number | null>(null);

  const stopAnimation = () => {
    if (animationFrameRef.current != null) {
      cancelAnimationFrame(animationFrameRef.current);
      animationFrameRef.current = null;
    }
  };

  const normalizeAngle = (value: number) => {
    let angle = value % 360;
    if (angle < 0) angle += 360;
    return angle;
  };

  const interpolateHeading = (from: number, to: number, t: number) => {
    const a = normalizeAngle(from);
    const b = normalizeAngle(to);
    let delta = b - a;
    if (delta > 180) delta -= 360;
    if (delta < -180) delta += 360;
    return normalizeAngle(a + delta * t);
  };

  const setBrowserFullscreen = async (enable: boolean) => {
    try {
      if (enable) {
        if (!document.fullscreenElement) {
          await document.documentElement.requestFullscreen();
        }
      } else if (document.fullscreenElement) {
        await document.exitFullscreen();
      }
    } catch (error) {
      console.error("Failed to toggle browser fullscreen", error);
    }
  };

  const handleToggleFullscreen = async () => {
    await setBrowserFullscreen(!fullscreen);
  };

  useEffect(() => {
    const unsubBuses = subscribeBuses(setBuses);
    const unsubStops = subscribeStops(setStops);
    const unsubRoutes = subscribeRoutes(setRoutes);
    const unsubLocations = subscribeBusLocations(
      (next) => {
        setStreamError(null);
        setLocations(next);
      },
      (message) => {
        setStreamError(message);
      },
    );
    return () => {
      unsubBuses();
      unsubStops();
      unsubRoutes();
      unsubLocations();
    };
  }, []);

  const liveBuses = useMemo<LiveBus[]>(() => {
    const stopById = new Map<string, BusStop>(stops.filter((s) => s.id).map((s) => [s.id as string, s]));
    const mapRouteStops = (route?: Route) => {
      if (!route?.stopIds?.length) {
        return [] as Array<{ id: string; name: string; lat: number; lng: number; time?: string }>;
      }

      return route.stopIds
        .map((stopId) => {
          const stop = stopById.get(stopId);
          if (!stop) {
            return null;
          }

          const time = route.tripType === "evening" ? stop.eveningTime : stop.morningTime;
          return {
            id: stop.id ?? stopId,
            name: stop.name,
            lat: stop.lat,
            lng: stop.lng,
            time: time || undefined,
          };
        })
        .filter((stop): stop is { id: string; name: string; lat: number; lng: number; time?: string } => stop !== null);
    };

    const locationsByKey = new Map<string, BusLocation>();
    Object.entries(locations).forEach(([key, loc]) => {
      const keyExact = normalizeKey(key);
      const keyLoose = normalizeLooseKey(key);
      const busIdExact = normalizeKey(loc.busId);
      const busIdLoose = normalizeLooseKey(loc.busId);

      if (keyExact) locationsByKey.set(keyExact, loc);
      if (keyLoose) locationsByKey.set(keyLoose, loc);
      if (busIdExact) locationsByKey.set(busIdExact, loc);
      if (busIdLoose) locationsByKey.set(busIdLoose, loc);
    });

    const matched = buses
      .filter((bus) => bus.id)
      .map((bus) => {
        const candidateKeys = [
          normalizeKey(bus.id),
          normalizeLooseKey(bus.id),
          normalizeKey((bus as { busId?: string }).busId),
          normalizeLooseKey((bus as { busId?: string }).busId),
          normalizeKey((bus as { busID?: string }).busID),
          normalizeLooseKey((bus as { busID?: string }).busID),
          normalizeKey(bus.busNumber),
          normalizeLooseKey(bus.busNumber),
          normalizeKey((bus as { registrationNumber?: string }).registrationNumber),
          normalizeLooseKey((bus as { registrationNumber?: string }).registrationNumber),
          normalizeKey((bus as { vehicleNumber?: string }).vehicleNumber),
          normalizeLooseKey((bus as { vehicleNumber?: string }).vehicleNumber),
          normalizeKey((bus as { number?: string }).number),
          normalizeLooseKey((bus as { number?: string }).number),
        ].filter((k) => k.length > 0);

        const location = candidateKeys
          .map((k) => locationsByKey.get(k))
          .find((entry): entry is BusLocation => Boolean(entry));

        if (!location) return null;
        const route = routes.find((r) => r.busId === bus.id);
        return { bus, location, route, routeStops: mapRouteStops(route) } as LiveBus;
      })
      .filter((item): item is LiveBus => item !== null);

    if (matched.length > 0) {
      return matched;
    }

    // Fallback: still render live RTDB entries even when bus master-data mapping fails.
    return Object.entries(locations).map(([key, location]) => {
      const pseudoBus: Bus = {
        id: key,
        busNumber: key,
        capacity: 0,
        isActive: true,
      };

      const route = routes.find((r) => {
        const busIdMatch = normalizeLooseKey(r.busId) === normalizeLooseKey(location.busId);
        const busNumberMatch = normalizeLooseKey(r.busNumber) === normalizeLooseKey(key);
        return busIdMatch || busNumberMatch;
      });

      return {
        bus: pseudoBus,
        location,
        route,
        routeStops: mapRouteStops(route),
      };
    });
  }, [buses, locations, routes, stops]);

  useEffect(() => {
    if (liveBuses.length === 0) {
      stopAnimation();
      setDisplayLocations({});
      return;
    }

    const targetById: Record<string, BusLocation> = {};
    liveBuses.forEach((item) => {
      if (item.bus.id) {
        targetById[item.bus.id] = item.location;
      }
    });

    const startById: Record<string, BusLocation> = {};
    Object.keys(targetById).forEach((busId) => {
      startById[busId] = displayLocations[busId] ?? targetById[busId];
    });

    let maxMoveMeters = 0;
    Object.entries(targetById).forEach(([busId, target]) => {
      const start = startById[busId];
      if (!start) return;
      maxMoveMeters = Math.max(maxMoveMeters, approxMetersBetween(start, target));
    });

    const durationMs =
      maxMoveMeters < 10 ? 1100 :
      maxMoveMeters < 40 ? 900 :
      maxMoveMeters < 120 ? 700 : 450;
    const startTime = performance.now();

    stopAnimation();

    const tick = (now: number) => {
      const elapsed = now - startTime;
      const rawT = Math.min(1, elapsed / durationMs);
      const easeT = 1 - Math.pow(1 - rawT, 3);
      const next: Record<string, BusLocation> = {};

      Object.entries(targetById).forEach(([busId, target]) => {
        const start = startById[busId] ?? target;
        next[busId] = {
          ...target,
          latitude: start.latitude + (target.latitude - start.latitude) * easeT,
          longitude: start.longitude + (target.longitude - start.longitude) * easeT,
          heading: interpolateHeading(start.heading ?? 0, target.heading ?? 0, easeT),
        };
      });

      setDisplayLocations(next);

      if (rawT < 1) {
        animationFrameRef.current = requestAnimationFrame(tick);
      } else {
        animationFrameRef.current = null;
      }
    };

    animationFrameRef.current = requestAnimationFrame(tick);

    return () => {
      stopAnimation();
    };
  }, [liveBuses]);

  useEffect(() => {
    const onFullscreenChange = () => {
      setFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener("fullscreenchange", onFullscreenChange);
    return () => document.removeEventListener("fullscreenchange", onFullscreenChange);
  }, []);

  const renderedLiveBuses = useMemo(
    () =>
      liveBuses.map((item) => {
        const busId = item.bus.id;
        if (!busId) return item;
        return {
          ...item,
          location: displayLocations[busId] ?? item.location,
        };
      }),
    [liveBuses, displayLocations],
  );

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <CardTitle className="text-lg">Live Track</CardTitle>
            <div className="flex items-center gap-2">
              <Badge variant="outline">{renderedLiveBuses.length} buses live</Badge>
              <Badge variant="secondary">{Object.keys(locations).length} RTDB entries</Badge>
              {streamError && <Badge variant="destructive">RTDB read error</Badge>}
              <Button
                variant={mode === "split" ? "default" : "outline"}
                size="sm"
                onClick={() => setMode("split")}
                className="gap-2"
              >
                <LayoutGrid className="h-4 w-4" />
                Separate Maps
              </Button>
              <Button
                variant={mode === "all" ? "default" : "outline"}
                size="sm"
                onClick={() => setMode("all")}
                className="gap-2"
              >
                <MapIcon className="h-4 w-4" />
                Single Map
              </Button>
              {mode === "all" && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={handleToggleFullscreen}
                  className="gap-2"
                >
                  {fullscreen ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
                  {fullscreen ? "Exit Fullscreen" : "Fullscreen"}
                </Button>
              )}
            </div>
          </div>
        </CardHeader>
        <CardContent>
          {streamError && (
            <div className="mb-3 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              Live tracking failed to read Realtime DB: {streamError}
            </div>
          )}

          {renderedLiveBuses.length === 0 && (
            <div className="h-64 border rounded-lg grid place-items-center text-sm text-muted-foreground">
              Live location not available yet.
            </div>
          )}

          {renderedLiveBuses.length > 0 && mode === "split" && (
            <div className="grid grid-cols-1 md:grid-cols-2 2xl:grid-cols-3 gap-4">
              {renderedLiveBuses.map((item) => (
                <SingleBusMapCard key={item.bus.id} item={item} />
              ))}
            </div>
          )}

          {renderedLiveBuses.length > 0 && mode === "all" && (
            <AllBusesMap buses={renderedLiveBuses} isFullscreen={fullscreen} />
          )}
        </CardContent>
      </Card>

      {!fullscreen && renderedLiveBuses.length > 0 && (
        <div className="text-xs text-muted-foreground flex items-center gap-2">
          <BusIcon className="h-3.5 w-3.5" />
          Routes are visualized with the same layered style used in RouteMap.
        </div>
      )}
    </div>
  );
}
