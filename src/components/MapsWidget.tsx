import { useEffect, useRef, useState } from 'react';
import {
  AdvancedMarker,
  Map as GoogleMap,
  Pin,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import { Compass, MapPin, Navigation } from 'lucide-react';
import type { Language, LatLng } from '../types/menu';
import { haversineKm } from '../lib/pricingEngine';

const ATTRIBUTION_IDS = ['gmp_mcp_codeassist_v1_aistudio'];

export interface RouteMetrics {
  distanceKm: number;
  etaMinutes: number;
  source: 'google_routes' | 'estimate_fallback';
}

interface MapPolylineLike {
  setMap: (map: unknown) => void;
  getMap: () => unknown;
  setOptions: (opts: {
    strokeColor?: string;
    strokeWeight?: number;
    strokeOpacity?: number;
  }) => void;
}

interface ComputedRouteLike {
  createPolylines: () => MapPolylineLike[];
  viewport?: unknown;
  distanceMeters?: number;
  durationMillis?: number;
}

interface RoutesResponseLike {
  routes?: ComputedRouteLike[];
}

interface RoutesLibLike {
  Route: {
    computeRoutes: (req: {
      origin: LatLng;
      destination: LatLng;
      travelMode: 'DRIVING';
      fields: string[];
    }) => Promise<RoutesResponseLike>;
  };
}

interface MapFitBoundsLike {
  fitBounds: (bounds: unknown, padding?: number) => void;
  panTo: (center: LatLng) => void;
}

function serializeCoords(value: LatLng | null | undefined): string {
  if (!value || Number.isNaN(value.lat) || Number.isNaN(value.lng)) return '';
  return `${value.lat.toFixed(5)},${value.lng.toFixed(5)}`;
}

interface RouteOverlayProps {
  origin: LatLng;
  destination: LatLng;
  strokeColor?: string;
  onMetrics: (metrics: RouteMetrics) => void;
}

function RouteOverlay({
  origin,
  destination,
  strokeColor = '#2d6a5c',
  onMetrics,
}: RouteOverlayProps) {
  const map = useMap() as unknown as MapFitBoundsLike | null;
  const routesLib = useMapsLibrary('routes') as unknown as RoutesLibLike | null;
  const polylinesRef = useRef<MapPolylineLike[]>([]);
  const lastFetchedKeyRef = useRef<string | null>(null);
  const inFlightRef = useRef<{
    key: string;
    promise: Promise<RoutesResponseLike>;
  } | null>(null);
  const originRef = useRef(origin);
  const destRef = useRef(destination);
  const onMetricsRef = useRef(onMetrics);

  useEffect(() => {
    originRef.current = origin;
    destRef.current = destination;
    onMetricsRef.current = onMetrics;
  });

  const originKey = serializeCoords(origin);
  const destinationKey = serializeCoords(destination);

  useEffect(() => {
    if (!originKey || !destinationKey) {
      polylinesRef.current.forEach((p) => p.setMap(null));
      polylinesRef.current = [];
      return;
    }

    // Immediate straight-line estimate so delivery quote responds quickly before SDK finishes
    const fallbackKm = Math.max(
      0.5,
      Math.round(haversineKm(originRef.current, destRef.current) * 1.28 * 10) / 10
    );
    const fallbackMins = Math.max(6, Math.round(fallbackKm * 3.2 + 4));

    if (!routesLib || !map) {
      onMetricsRef.current({
        distanceKm: fallbackKm,
        etaMinutes: fallbackMins,
        source: 'estimate_fallback',
      });
      return;
    }

    const requestKey = `${originKey}->${destinationKey}:DRIVING`;
    if (lastFetchedKeyRef.current === requestKey) {
      polylinesRef.current.forEach((p) => {
        if (p.getMap() !== map) p.setMap(map);
      });
      return;
    }

    let cancelled = false;
    const reuseInFlight = inFlightRef.current?.key === requestKey;
    let activePromise: Promise<RoutesResponseLike>;

    if (reuseInFlight && inFlightRef.current) {
      activePromise = inFlightRef.current.promise;
    } else {
      polylinesRef.current.forEach((p) => p.setMap(null));
      polylinesRef.current = [];
      lastFetchedKeyRef.current = null;

      activePromise = routesLib.Route.computeRoutes({
        origin: { lat: originRef.current.lat, lng: originRef.current.lng },
        destination: { lat: destRef.current.lat, lng: destRef.current.lng },
        travelMode: 'DRIVING',
        fields: ['path', 'distanceMeters', 'durationMillis', 'viewport'],
      });
      inFlightRef.current = { key: requestKey, promise: activePromise };
    }

    activePromise
      .then(({ routes }: RoutesResponseLike) => {
        if (cancelled) return;
        if (inFlightRef.current?.key === requestKey) {
          inFlightRef.current = null;
        }
        lastFetchedKeyRef.current = requestKey;

        if (!routes || routes.length === 0) {
          onMetricsRef.current({
            distanceKm: fallbackKm,
            etaMinutes: fallbackMins,
            source: 'estimate_fallback',
          });
          return;
        }

        const primaryRoute = routes[0];
        const newPolylines = primaryRoute.createPolylines();
        newPolylines.forEach((polyline) => {
          polyline.setOptions({
            strokeColor,
            strokeWeight: 5,
            strokeOpacity: 0.9,
          });
          polyline.setMap(map);
        });
        polylinesRef.current = newPolylines;

        if (primaryRoute.viewport) {
          map.fitBounds(primaryRoute.viewport, 48);
        }

        const distanceKm = Math.round(((primaryRoute.distanceMeters ?? 0) / 1000) * 100) / 100;
        const etaMinutes = Math.max(1, Math.round((primaryRoute.durationMillis ?? 0) / 60000));
        onMetricsRef.current({
          distanceKm: distanceKm > 0 ? distanceKm : fallbackKm,
          etaMinutes: etaMinutes > 0 ? etaMinutes : fallbackMins,
          source: 'google_routes',
        });
      })
      .catch(() => {
        if (cancelled) return;
        // Latch request key so failed requests never auto-retry in a loop
        if (inFlightRef.current?.key === requestKey) {
          inFlightRef.current = null;
        }
        lastFetchedKeyRef.current = requestKey;
        onMetricsRef.current({
          distanceKm: fallbackKm,
          etaMinutes: fallbackMins,
          source: 'estimate_fallback',
        });
      });

    return () => {
      cancelled = true;
    };
  }, [routesLib, map, originKey, destinationKey, strokeColor]);

  useEffect(() => {
    return () => {
      polylinesRef.current.forEach((p) => p.setMap(null));
      polylinesRef.current = [];
    };
  }, []);

  return null;
}

function MapAutoRecenter({ center }: { center: LatLng }) {
  const map = useMap();
  const key = serializeCoords(center);
  useEffect(() => {
    if (map && key) {
      map.panTo(center);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, key]);
  return null;
}

export interface DeliveryLocationPickerMapProps {
  branchCoords: LatLng;
  branchLabel: string;
  customerCoords: LatLng | null;
  onSelectCoords: (coords: LatLng) => void;
  onRouteMetrics: (metrics: RouteMetrics) => void;
  lang: Language;
  mapsAvailable: boolean;
}

export function DeliveryLocationPickerMap({
  branchCoords,
  branchLabel,
  customerCoords,
  onSelectCoords,
  onRouteMetrics,
  lang,
  mapsAvailable,
}: DeliveryLocationPickerMapProps) {
  const [locating, setLocating] = useState(false);
  const [gpsError, setGpsError] = useState('');

  const handleUseGps = () => {
    setGpsError('');
    if (!navigator.geolocation) {
      setGpsError(
        lang === 'ar'
          ? 'المتصفح لا يدعم تحديد الموقع. استخدم النقر على الخريطة أو المواقع التجريبية.'
          : 'Geolocation is not supported. Click the map or select a test drop-off.'
      );
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocating(false);
        const coords = {
          lat: Math.round(pos.coords.latitude * 100000) / 100000,
          lng: Math.round(pos.coords.longitude * 100000) / 100000,
        };
        onSelectCoords(coords);
        const dist = Math.max(0.5, Math.round(haversineKm(branchCoords, coords) * 1.28 * 10) / 10);
        if (!mapsAvailable) {
          onRouteMetrics({
            distanceKm: dist,
            etaMinutes: Math.max(6, Math.round(dist * 3.2 + 4)),
            source: 'estimate_fallback',
          });
        }
      },
      () => {
        setLocating(false);
        setGpsError(
          lang === 'ar'
            ? 'تعذّر الوصول للموقع. اضغط على الخريطة لتثبيت الدبوس أو اختر عنواناً تجريبياً.'
            : 'Location permission declined. Click on the map or pick a test drop-off preset.'
        );
      },
      { enableHighAccuracy: false, timeout: 8000 }
    );
  };

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-[#4a575c] flex items-center gap-1.5">
          <MapPin className="w-3.5 h-3.5 text-[#2d6a5c] shrink-0" />
          <span>
            {lang === 'ar'
              ? 'اضغط على الخريطة لتحديد موقع التوصيل (بيانات تجريبية)'
              : 'Click on the map to pin your drop-off location (test pin)'}
          </span>
        </p>
        <button
          type="button"
          onClick={handleUseGps}
          disabled={locating}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#dce2e0] bg-white text-xs font-medium text-[#161d21] hover:bg-[#f2f5f4] transition-colors disabled:opacity-60"
        >
          <Compass className="w-3.5 h-3.5 text-[#2d6a5c]" />
          {locating
            ? lang === 'ar'
              ? 'جارٍ التحديد...'
              : 'Locating...'
            : lang === 'ar'
            ? 'استخدام موقعي'
            : 'Use GPS'}
        </button>
      </div>

      {gpsError && (
        <p className="text-xs text-[#946200] bg-[#fcf6e8] border border-[#ebd7a7] rounded-lg px-3 py-2">
          {gpsError}
        </p>
      )}

      {mapsAvailable ? (
        <div className="w-full h-64 rounded-xl overflow-hidden border border-[#dce2e0] bg-[#eef1f0]">
          <GoogleMap
            mapId="DEMO_MAP_ID"
            internalUsageAttributionIds={ATTRIBUTION_IDS}
            defaultCenter={customerCoords || branchCoords}
            defaultZoom={12}
            gestureHandling="greedy"
            streetViewControl={false}
            mapTypeControl={false}
            fullscreenControl={false}
            onClick={(ev) => {
              const ll = ev.detail.latLng;
              if (!ll) return;
              const nextCoords = {
                lat: Math.round(ll.lat * 100000) / 100000,
                lng: Math.round(ll.lng * 100000) / 100000,
              };
              onSelectCoords(nextCoords);
            }}
          >
            <AdvancedMarker position={branchCoords} title={branchLabel}>
              <Pin background="#243640" glyphColor="#ffffff" borderColor="#ffffff" />
            </AdvancedMarker>

            {customerCoords && (
              <>
                <AdvancedMarker
                  position={customerCoords}
                  title={lang === 'ar' ? 'موقع التوصيل' : 'Drop-off Pin'}
                >
                  <Pin background="#c85a2b" glyphColor="#ffffff" borderColor="#ffffff" />
                </AdvancedMarker>
                <RouteOverlay
                  origin={branchCoords}
                  destination={customerCoords}
                  strokeColor="#2d6a5c"
                  onMetrics={onRouteMetrics}
                />
              </>
            )}

            {!customerCoords && <MapAutoRecenter center={branchCoords} />}
          </GoogleMap>
        </div>
      ) : (
        <div className="w-full rounded-xl border border-[#e3e7e6] bg-[#f7f9f8] p-5 text-center space-y-2">
          <MapPin className="w-6 h-6 mx-auto text-[#5d6b70]" />
          <p className="text-sm font-medium text-[#161d21]">
            {lang === 'ar'
              ? 'الخريطة التفاعلية غير متوفرة مؤقتاً'
              : 'Interactive map unavailable — using distance estimate fallback'}
          </p>
          <p className="text-xs text-[#5d6b70]">
            {lang === 'ar'
              ? 'يمكنك اختيار إحدى النقاط التجريبية أدناه لحساب رسوم التوصيل التقديرية.'
              : 'Select one of the test drop-off presets below to calculate an estimated delivery fee.'}
          </p>
        </div>
      )}
    </div>
  );
}

export interface LiveTrackingMapProps {
  restaurantCoords: LatLng;
  customerCoords: LatLng | null;
  driverCoords: LatLng | null;
  driverLabel?: string;
  onRouteMetrics?: (metrics: RouteMetrics) => void;
  lang: Language;
  mapsAvailable: boolean;
}

export function LiveTrackingMap({
  restaurantCoords,
  customerCoords,
  driverCoords,
  driverLabel,
  onRouteMetrics,
  lang,
  mapsAvailable,
}: LiveTrackingMapProps) {
  const noop = useRef(() => {}).current;
  const activeOrigin = driverCoords || restaurantCoords;

  if (!customerCoords) {
    return (
      <div className="w-full h-56 rounded-xl border border-[#e3e7e6] bg-[#f7f9f8] flex flex-col items-center justify-center p-6 text-center gap-2">
        <Navigation className="w-6 h-6 text-[#5d6b70]" />
        <p className="text-sm font-medium text-[#161d21]">
          {lang === 'ar' ? 'طلب استلام من الفرع (Pickup)' : 'Branch Pickup Order'}
        </p>
        <p className="text-xs text-[#5d6b70]">
          {lang === 'ar'
            ? 'لا يوجد مسار توصيل لهذا الطلب.'
            : 'No delivery route required for pickup orders.'}
        </p>
      </div>
    );
  }

  if (!mapsAvailable) {
    const estKm = Math.round(haversineKm(activeOrigin, customerCoords) * 1.28 * 10) / 10;
    return (
      <div className="w-full h-56 rounded-xl border border-[#e3e7e6] bg-[#f7f9f8] flex flex-col items-center justify-center p-6 text-center gap-2">
        <MapPin className="w-6 h-6 text-[#2d6a5c]" />
        <p className="text-sm font-medium text-[#161d21]">
          {lang === 'ar' ? 'تتبع الخريطة في وضع الاحتياط' : 'Map Tracking Fallback View'}
        </p>
        <p className="text-xs text-[#5d6b70] tabular-nums">
          {lang === 'ar'
            ? `المسافة التقديرية المتبقية: ~${estKm.toFixed(1)} كم`
            : `Estimated remaining distance: ~${estKm.toFixed(1)} km`}
        </p>
        {driverCoords && (
          <p className="text-xs text-[#2d6a5c] font-medium">
            {driverLabel || 'Driver'} · {driverCoords.lat.toFixed(4)}, {driverCoords.lng.toFixed(4)}
          </p>
        )}
      </div>
    );
  }

  return (
    <div className="w-full h-72 rounded-xl overflow-hidden border border-[#dce2e0] bg-[#eef1f0]">
      <GoogleMap
        mapId="DEMO_MAP_ID"
        internalUsageAttributionIds={ATTRIBUTION_IDS}
        defaultCenter={driverCoords || restaurantCoords}
        defaultZoom={12}
        gestureHandling="greedy"
        streetViewControl={false}
        mapTypeControl={false}
        fullscreenControl={false}
      >
        <AdvancedMarker
          position={restaurantCoords}
          title={lang === 'ar' ? 'الفرع (تجريبي)' : 'Test Branch'}
        >
          <Pin background="#243640" glyphColor="#ffffff" borderColor="#ffffff" />
        </AdvancedMarker>

        <AdvancedMarker
          position={customerCoords}
          title={lang === 'ar' ? 'موقع التسليم' : 'Customer Drop-off'}
        >
          <Pin background="#c85a2b" glyphColor="#ffffff" borderColor="#ffffff" />
        </AdvancedMarker>

        {driverCoords && (
          <AdvancedMarker
            position={driverCoords}
            title={driverLabel || (lang === 'ar' ? 'السائق' : 'Driver')}
          >
            <Pin background="#2d6a5c" glyphColor="#ffffff" borderColor="#ffffff" scale={1.15} />
          </AdvancedMarker>
        )}

        <RouteOverlay
          origin={activeOrigin}
          destination={customerCoords}
          strokeColor={driverCoords ? '#c85a2b' : '#2d6a5c'}
          onMetrics={onRouteMetrics || noop}
        />
      </GoogleMap>
    </div>
  );
}
