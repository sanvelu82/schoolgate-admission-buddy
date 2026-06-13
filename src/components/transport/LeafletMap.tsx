import { useEffect, useRef } from "react";
import { MapContainer, TileLayer, Marker, useMapEvents, useMap } from "react-leaflet";
import L from "leaflet";
import "leaflet/dist/leaflet.css";

// Fix Leaflet default marker icon broken by bundlers (CDN fallback)
// eslint-disable-next-line @typescript-eslint/no-explicit-any
delete (L.Icon.Default.prototype as any)._getIconUrl;
L.Icon.Default.mergeOptions({
  iconUrl: "https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon.png",
  iconRetinaUrl: "https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon-2x.png",
  shadowUrl: "https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png",
});

// Fixes the map not rendering at full size when mounted inside a Dialog/modal
function MapResizeHandler() {
  const map = useMap();
  useEffect(() => {
    const t = setTimeout(() => map.invalidateSize(), 120);
    return () => clearTimeout(t);
  }, [map]);
  return null;
}

// Debounced fly-to — waits 380 ms after the last coordinate change before animating.
// This prevents the map from jerking on every keystroke when the user types manually.
function FlyTo({ lat, lng }: { lat: number; lng: number }) {
  const map = useMap();
  const timer = useRef<ReturnType<typeof setTimeout>>();
  useEffect(() => {
    if (!lat || !lng) return;
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      map.flyTo([lat, lng], map.getZoom() < 12 ? 14 : map.getZoom(), { animate: true, duration: 0.6 });
    }, 380);
    return () => clearTimeout(timer.current);
  }, [lat, lng]);
  return null;
}

function ClickHandler({ onPick }: { onPick: (lat: number, lng: number) => void }) {
  useMapEvents({
    click: (e) =>
      onPick(
        parseFloat(e.latlng.lat.toFixed(6)),
        parseFloat(e.latlng.lng.toFixed(6)),
      ),
  });
  return null;
}

interface Props {
  lat: number;
  lng: number;
  onChange: (lat: number, lng: number) => void;
}

// Default centre requested for manage stops
const DEFAULT_CENTER: [number, number] = [12.326523, 78.045588];

export function LeafletMap({ lat, lng, onChange }: Props) {
  const hasMarker = lat !== 0 && lng !== 0;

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
        style={{ height: "300px", width: "100%", borderRadius: "8px", zIndex: 0 }}
      >
        <MapResizeHandler />
        <TileLayer
          url="https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png"
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> &copy; <a href="https://carto.com/attributions">CARTO</a>'
        />
        <ClickHandler onPick={onChange} />
        {hasMarker && (
          <>
            <Marker position={[lat, lng]} />
            <FlyTo lat={lat} lng={lng} />
          </>
        )}
      </MapContainer>
      <p className="text-[11px] text-muted-foreground text-center">
        📍 Click on the map to drop a pin — or type coordinates in the fields above
      </p>
    </div>
  );
}
