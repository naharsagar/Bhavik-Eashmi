import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AdvancedMarker,
  APIProvider,
  InfoWindow,
  Map as GoogleMap,
  Pin,
  useAdvancedMarkerRef,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import { ExternalLink, LocateFixed, MapPin, Navigation, Plus, Search, Trash2 } from 'lucide-react';
import { useAutocompleteSuggestions } from '../hooks/useAutocompleteSuggestions';
import { COPY, venueKindLabel } from '../i18n';
import { dispatchGmpQuotaExceeded, isGmpQuotaError } from '../lib/mapsQuota';
import { computeRoomState } from '../lib/roomUtils';
import {
  LIMITS,
  VENUE_KINDS,
  type Language,
  type RoomRecord,
  type VenueKind,
  type VenueRecord,
} from '../types';

const MAPS_API_KEY = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY || '').trim();
const DEFAULT_CENTER: google.maps.LatLngLiteral = { lat: 20.5937, lng: 78.9629 };

interface VenueMapViewProps {
  venues: VenueRecord[];
  rooms: RoomRecord[];
  lang: Language;
  readOnly: boolean;
  onAddVenue: (venue: Omit<VenueRecord, 'id' | 'ownerId'>) => Promise<void>;
  onDeleteVenue: (venueId: string) => Promise<void>;
  onNotify: (msg: string, tone?: 'info' | 'error') => void;
}

interface PendingPlace {
  name: string;
  address: string;
  placeId: string;
  lat: number;
  lng: number;
}

function VenueMarkerItem({
  venue,
  isSelected,
  roomStats,
  lang,
  onSelect,
  onCloseInfo,
  onSetDestination,
}: {
  venue: VenueRecord;
  isSelected: boolean;
  roomStats: { total: number; free: number };
  lang: Language;
  onSelect: (id: string) => void;
  onCloseInfo: () => void;
  onSetDestination: (id: string) => void;
}) {
  const t = COPY[lang];
  const [markerRef, marker] = useAdvancedMarkerRef();

  const pinBg =
    venue.kind === 'hotel'
      ? '#166534'
      : venue.kind === 'venue'
      ? '#9a3412'
      : venue.kind === 'transport'
      ? '#1e3a8a'
      : '#334155';

  const mapsLink = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
    `${venue.lat},${venue.lng}`
  )}${venue.placeId ? `&query_place_id=${encodeURIComponent(venue.placeId)}` : ''}`;

  return (
    <>
      <AdvancedMarker
        ref={markerRef}
        position={{ lat: venue.lat, lng: venue.lng }}
        title={venue.name}
        onClick={() => onSelect(venue.id)}
      >
        <Pin background={pinBg} borderColor="#ffffff" glyphColor="#ffffff" scale={1.05} />
      </AdvancedMarker>
      {isSelected && marker && (
        <InfoWindow anchor={marker} maxWidth={260} onCloseClick={onCloseInfo}>
          <div className="p-1 space-y-1.5 text-slate-900 font-sans">
            <div className="font-semibold text-sm leading-snug">{venue.name}</div>
            <div className="text-xs text-slate-600">{venueKindLabel(venue.kind, lang)}</div>
            {venue.address && <p className="text-xs text-slate-600 leading-snug">{venue.address}</p>}
            {roomStats.total > 0 && (
              <div className="text-xs font-medium text-emerald-800 tabular-nums">
                {t.roomsLinkedLabel}: {roomStats.total} ({t.freeLabel}: {roomStats.free})
              </div>
            )}
            {venue.note && <div className="text-xs text-slate-500">{venue.note}</div>}
            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => onSetDestination(venue.id)}
                className="text-xs font-semibold text-slate-900 underline cursor-pointer"
              >
                {t.directionsHeading}
              </button>
              <a
                href={mapsLink}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900"
              >
                <ExternalLink className="w-3 h-3" aria-hidden="true" />
                <span>{t.openInGoogleMaps}</span>
              </a>
            </div>
          </div>
        </InfoWindow>
      )}
    </>
  );
}

function VenueSearchBox({
  lang,
  onPickPlace,
}: {
  lang: Language;
  onPickPlace: (place: PendingPlace) => void;
}) {
  const t = COPY[lang];
  const placesLib = useMapsLibrary('places');
  const [query, setQuery] = useState('');
  const { suggestions, isLoading, error, retry, resetSession } = useAutocompleteSuggestions(
    query,
    'in',
    lang
  );

  const handleSelect = async (suggestion: google.maps.places.AutocompleteSuggestion) => {
    if (!placesLib || !suggestion.placePrediction) return;
    const place = suggestion.placePrediction.toPlace();
    try {
      await place.fetchFields({
        fields: ['id', 'displayName', 'formattedAddress', 'location', 'viewport'],
      });
      const loc = place.location;
      if (!loc) return;
      onPickPlace({
        name: place.displayName || suggestion.placePrediction.text.text || '',
        address: place.formattedAddress || '',
        placeId: place.id || '',
        lat: loc.lat(),
        lng: loc.lng(),
      });
      setQuery('');
      resetSession();
    } catch (err) {
      if (isGmpQuotaError(err)) {
        dispatchGmpQuotaExceeded();
      }
      console.error('Place fetchFields error:', err);
    }
  };

  return (
    <div className="relative">
      <div className="relative">
        <Search
          className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
          aria-hidden="true"
        />
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t.mapSearchPlaceholder}
          className="w-full pl-9 pr-3 py-2.5 text-sm rounded-lg border border-slate-200 bg-white text-slate-900"
        />
      </div>

      {isLoading && (
        <div className="absolute left-0 right-0 mt-1 bg-white border border-slate-200 rounded-lg p-3 text-xs text-slate-500 z-20">
          {lang === 'hi' ? 'स्थान खोजे जा रहे हैं...' : 'Searching places...'}
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="mt-2 p-2.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800 flex items-center justify-between gap-2"
        >
          <span>{lang === 'hi' ? 'खोज में त्रुटि हुई।' : 'Autocomplete request failed.'}</span>
          <button type="button" onClick={retry} className="underline font-semibold cursor-pointer">
            {lang === 'hi' ? 'पुनः प्रयास' : 'Retry'}
          </button>
        </div>
      )}

      {suggestions.length > 0 && (
        <ul className="absolute left-0 right-0 mt-1 bg-white border border-slate-200 rounded-lg divide-y divide-slate-100 max-h-60 overflow-y-auto z-30 shadow-sm">
          {suggestions.map((suggestion) => {
            const pred = suggestion.placePrediction;
            if (!pred) return null;
            return (
              <li key={pred.placeId || pred.text.text}>
                <button
                  type="button"
                  onClick={() => void handleSelect(suggestion)}
                  className="w-full text-left px-3 py-2.5 text-xs hover:bg-slate-50 cursor-pointer flex items-start gap-2"
                >
                  <MapPin className="w-3.5 h-3.5 text-slate-400 mt-0.5 shrink-0" aria-hidden="true" />
                  <span className="text-slate-800 leading-snug">{pred.text.text}</span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

function MapViewportSync({
  venues,
  focusedVenueId,
  routeActive,
}: {
  venues: VenueRecord[];
  focusedVenueId: string | null;
  routeActive: boolean;
}) {
  const map = useMap();
  const venueKey = venues.map((v) => `${v.id}:${v.lat.toFixed(4)},${v.lng.toFixed(4)}`).join('|');

  useEffect(() => {
    if (!map || routeActive || venues.length === 0) return;

    if (focusedVenueId) {
      const target = venues.find((v) => v.id === focusedVenueId);
      if (target) {
        map.panTo({ lat: target.lat, lng: target.lng });
        map.setZoom(15);
        return;
      }
    }

    if (venues.length === 1) {
      map.panTo({ lat: venues[0].lat, lng: venues[0].lng });
      map.setZoom(14);
      return;
    }

    const bounds = new google.maps.LatLngBounds();
    venues.forEach((v) => bounds.extend({ lat: v.lat, lng: v.lng }));
    map.fitBounds(bounds, 56);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, venueKey, focusedVenueId, routeActive]);

  return null;
}

type ComputeRoutesPromise = ReturnType<typeof google.maps.routes.Route.computeRoutes>;

function RouteController({
  origin,
  destination,
  travelMode,
  onSummary,
  onLoading,
  onError,
}: {
  origin: google.maps.LatLngLiteral | null;
  destination: google.maps.LatLngLiteral | null;
  travelMode: 'DRIVING' | 'WALKING';
  onSummary: (summary: { distanceMeters: number; durationMillis: number } | null) => void;
  onLoading: (loading: boolean) => void;
  onError: (err: string | null) => void;
}) {
  const map = useMap();
  const routesLib = useMapsLibrary('routes');
  const polylinesRef = useRef<google.maps.Polyline[]>([]);
  const lastFetchedKeyRef = useRef<string | null>(null);
  const inFlightRef = useRef<{ key: string; promise: ComputeRoutesPromise } | null>(null);

  const onSummaryRef = useRef(onSummary);
  const onLoadingRef = useRef(onLoading);
  const onErrorRef = useRef(onError);
  useEffect(() => {
    onSummaryRef.current = onSummary;
    onLoadingRef.current = onLoading;
    onErrorRef.current = onError;
  });

  const originKey = origin ? `${origin.lat.toFixed(5)},${origin.lng.toFixed(5)}` : '';
  const destKey = destination ? `${destination.lat.toFixed(5)},${destination.lng.toFixed(5)}` : '';

  useEffect(() => {
    if (!originKey || !destKey) {
      polylinesRef.current.forEach((p) => p.setMap(null));
      polylinesRef.current = [];
      lastFetchedKeyRef.current = null;
      inFlightRef.current = null;
      onSummaryRef.current(null);
      onErrorRef.current(null);
      onLoadingRef.current(false);
      return;
    }

    if (!routesLib || !map) return;

    const requestKey = `${originKey}->${destKey}:${travelMode}`;
    if (lastFetchedKeyRef.current === requestKey) {
      polylinesRef.current.forEach((p) => {
        if (p.getMap() !== map) p.setMap(map);
      });
      return;
    }

    let cancelled = false;
    let activePromise: ComputeRoutesPromise;

    if (inFlightRef.current?.key === requestKey) {
      activePromise = inFlightRef.current.promise;
    } else {
      polylinesRef.current.forEach((p) => p.setMap(null));
      polylinesRef.current = [];
      lastFetchedKeyRef.current = null;

      const [oLat, oLng] = originKey.split(',').map(Number);
      const [dLat, dLng] = destKey.split(',').map(Number);

      const request: google.maps.routes.ComputeRoutesRequest = {
        origin: { lat: oLat, lng: oLng },
        destination: { lat: dLat, lng: dLng },
        travelMode,
        fields: ['path', 'distanceMeters', 'durationMillis', 'viewport'],
      };

      activePromise = routesLib.Route.computeRoutes(request);
      inFlightRef.current = { key: requestKey, promise: activePromise };
    }

    onLoadingRef.current(true);
    onErrorRef.current(null);

    activePromise
      .then(({ routes }) => {
        if (cancelled) return;
        if (inFlightRef.current?.key === requestKey) inFlightRef.current = null;
        lastFetchedKeyRef.current = requestKey;
        onLoadingRef.current(false);

        if (!routes || routes.length === 0) {
          onSummaryRef.current(null);
          onErrorRef.current('NO_ROUTE');
          return;
        }

        const primaryRoute = routes[0];
        const newPolylines = primaryRoute.createPolylines();
        newPolylines.forEach((poly: google.maps.Polyline) => {
          poly.setOptions({
            strokeColor: '#0f172a',
            strokeWeight: 5,
            strokeOpacity: 0.85,
          });
          poly.setMap(map);
        });
        polylinesRef.current = newPolylines;

        if (primaryRoute.viewport) {
          map.fitBounds(primaryRoute.viewport, 60);
        }

        onSummaryRef.current({
          distanceMeters: primaryRoute.distanceMeters ?? 0,
          durationMillis: primaryRoute.durationMillis ?? 0,
        });
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        if (inFlightRef.current?.key === requestKey) inFlightRef.current = null;
        lastFetchedKeyRef.current = requestKey;
        onLoadingRef.current(false);
        onSummaryRef.current(null);
        if (isGmpQuotaError(err)) {
          dispatchGmpQuotaExceeded();
        }
        console.error('Error computing routes:', err);
        onErrorRef.current(err instanceof Error ? err.message : 'ROUTE_ERROR');
      });

    return () => {
      cancelled = true;
    };
  }, [routesLib, map, originKey, destKey, travelMode]);

  useEffect(() => {
    return () => {
      polylinesRef.current.forEach((p) => p.setMap(null));
      polylinesRef.current = [];
    };
  }, []);

  return null;
}

export function VenueMapView({
  venues,
  rooms,
  lang,
  readOnly,
  onAddVenue,
  onDeleteVenue,
  onNotify,
}: VenueMapViewProps) {
  const t = COPY[lang];
  const [pendingPlace, setPendingPlace] = useState<PendingPlace | null>(null);
  const [pendingKind, setPendingKind] = useState<VenueKind>('hotel');
  const [pendingNote, setPendingNote] = useState('');
  const [selectedVenueId, setSelectedVenueId] = useState<string | null>(null);
  const [originChoice, setOriginChoice] = useState<string>('');
  const [destChoice, setDestChoice] = useState<string>('');
  const [travelMode, setTravelMode] = useState<'DRIVING' | 'WALKING'>('DRIVING');
  const [myCoords, setMyCoords] = useState<google.maps.LatLngLiteral | null>(null);
  const [routeSummary, setRouteSummary] = useState<{
    distanceMeters: number;
    durationMillis: number;
  } | null>(null);
  const [routeLoading, setRouteLoading] = useState(false);
  const [routeError, setRouteError] = useState<string | null>(null);

  const statsByVenue: Record<string, { total: number; free: number }> = {};
  rooms.forEach((r) => {
    if (!r.venueId) return;
    if (!statsByVenue[r.venueId]) statsByVenue[r.venueId] = { total: 0, free: 0 };
    statsByVenue[r.venueId].total += 1;
    if (computeRoomState(r) === 'free') statsByVenue[r.venueId].free += 1;
  });

  const resolveEndpoint = (choice: string): google.maps.LatLngLiteral | null => {
    if (!choice) return null;
    if (choice === '__me__') return myCoords;
    const found = venues.find((v) => v.id === choice);
    return found ? { lat: found.lat, lng: found.lng } : null;
  };

  const originPoint = resolveEndpoint(originChoice);
  const destPoint = resolveEndpoint(destChoice);
  const routeActive = Boolean(originPoint && destPoint);

  const handleUseMyLocation = () => {
    if (!navigator.geolocation) {
      onNotify(
        lang === 'hi' ? 'इस ब्राउज़र में लोकेशन उपलब्ध नहीं है।' : 'Geolocation is not supported.',
        'error'
      );
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setMyCoords({ lat: pos.coords.latitude, lng: pos.coords.longitude });
        setOriginChoice('__me__');
      },
      () => {
        onNotify(
          lang === 'hi' ? 'वर्तमान लोकेशन की अनुमति नहीं मिली।' : 'Unable to access current location.',
          'error'
        );
      }
    );
  };

  const handleSavePendingVenue = useCallback(async () => {
    if (!pendingPlace || readOnly) return;
    await onAddVenue({
      name: pendingPlace.name.slice(0, LIMITS.venueName),
      address: pendingPlace.address.slice(0, LIMITS.venueAddress),
      placeId: pendingPlace.placeId.slice(0, LIMITS.venuePlaceId),
      lat: pendingPlace.lat,
      lng: pendingPlace.lng,
      kind: pendingKind,
      note: pendingNote.trim().slice(0, LIMITS.venueNote),
    });
    setPendingPlace(null);
    setPendingNote('');
    setPendingKind('hotel');
  }, [pendingPlace, pendingKind, pendingNote, readOnly, onAddVenue]);

  if (!MAPS_API_KEY) {
    return (
      <section className="bg-white border border-slate-200 rounded-xl p-8 text-center space-y-2">
        <h2 className="text-lg font-semibold text-slate-900">{t.mapTitle}</h2>
        <p className="text-sm text-slate-600">
          {lang === 'hi'
            ? 'Google Maps API कुंजी उपलब्ध नहीं है। कृपया मैप सेटअप पूरा करें।'
            : 'Google Maps API key is not configured yet. Please complete Maps setup.'}
        </p>
      </section>
    );
  }

  return (
    <APIProvider apiKey={MAPS_API_KEY} language={lang} region="IN" libraries={['marker', 'places']}>
      <section className="space-y-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-lg font-semibold text-slate-900">{t.mapTitle}</h2>
          <a
            href="https://cloud.google.com/maps-platform/terms?utm_campaign=gmp_mcp_codeassist_v1_aistudio"
            target="_blank"
            rel="noopener noreferrer"
            className="text-xs text-slate-500 hover:text-slate-800 underline"
          >
            {t.mapsDisclaimer}
          </a>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
          {/* Left Panel: Search, Pin, Saved Venues, Directions */}
          <div className="lg:col-span-4 space-y-4 flex flex-col">
            {!readOnly && (
              <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
                <VenueSearchBox lang={lang} onPickPlace={setPendingPlace} />

                {pendingPlace ? (
                  <div className="pt-2 border-t border-slate-100 space-y-2.5">
                    <div>
                      <div className="text-sm font-semibold text-slate-900">{pendingPlace.name}</div>
                      <div className="text-xs text-slate-500 mt-0.5">{pendingPlace.address}</div>
                    </div>
                    <div className="grid grid-cols-1 gap-2">
                      <select
                        value={pendingKind}
                        onChange={(e) => setPendingKind(e.target.value as VenueKind)}
                        className="px-3 py-2 text-xs rounded-lg border border-slate-200 bg-white text-slate-900"
                      >
                        {VENUE_KINDS.map((k) => (
                          <option key={k} value={k}>
                            {venueKindLabel(k, lang)}
                          </option>
                        ))}
                      </select>
                      <input
                        type="text"
                        value={pendingNote}
                        maxLength={LIMITS.venueNote}
                        onChange={(e) => setPendingNote(e.target.value)}
                        placeholder={t.venueNotePlaceholder}
                        className="px-3 py-2 text-xs rounded-lg border border-slate-200 bg-white text-slate-900"
                      />
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => void handleSavePendingVenue()}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-slate-900 text-white hover:bg-slate-800 cursor-pointer whitespace-nowrap"
                      >
                        <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>{t.addVenueBtn}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setPendingPlace(null)}
                        className="px-3 py-2 text-xs font-semibold rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 cursor-pointer whitespace-nowrap"
                      >
                        {t.cancel}
                      </button>
                    </div>
                  </div>
                ) : (
                  <p className="text-xs text-slate-500 leading-relaxed">{t.mapAddVenueHint}</p>
                )}
              </div>
            )}

            {/* Saved Venues List */}
            <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-slate-900">{t.savedVenuesHeading}</h3>
                <span className="text-xs text-slate-500 tabular-nums">{venues.length}</span>
              </div>

              {venues.length === 0 ? (
                <p className="text-xs text-slate-500 py-3 text-center">{t.noVenuesSaved}</p>
              ) : (
                <ul className="divide-y divide-slate-100">
                  {venues.map((v) => {
                    const stats = statsByVenue[v.id] || { total: 0, free: 0 };
                    const active = selectedVenueId === v.id;
                    return (
                      <li
                        key={v.id}
                        className={`py-2.5 flex items-start justify-between gap-2 ${
                          active ? 'bg-slate-50 -mx-2 px-2 rounded-lg' : ''
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => setSelectedVenueId(v.id)}
                          className="text-left min-w-0 flex-1 cursor-pointer"
                        >
                          <div className="text-sm font-semibold text-slate-900 truncate">{v.name}</div>
                          <div className="text-xs text-slate-500 flex items-center gap-1.5 flex-wrap">
                            <span>{venueKindLabel(v.kind, lang)}</span>
                            {stats.total > 0 && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="tabular-nums">
                                  {stats.total} {t.roomsLinkedLabel} ({stats.free} {t.freeLabel})
                                </span>
                              </>
                            )}
                          </div>
                          {v.note && <div className="text-xs text-slate-500 mt-0.5 truncate">{v.note}</div>}
                        </button>
                        {!readOnly && (
                          <button
                            type="button"
                            onClick={() => void onDeleteVenue(v.id)}
                            aria-label={t.remove}
                            className="p-1.5 rounded-md text-slate-400 hover:text-red-700 hover:bg-red-50 cursor-pointer shrink-0"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>

            {/* Modern Routes API Directions Panel */}
            {venues.length >= 1 && (
              <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-1.5">
                    <Navigation className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{t.directionsHeading}</span>
                  </h3>
                  <button
                    type="button"
                    onClick={handleUseMyLocation}
                    className="inline-flex items-center gap-1 text-xs font-medium text-slate-700 hover:text-slate-900 underline cursor-pointer whitespace-nowrap"
                  >
                    <LocateFixed className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{t.myLocation}</span>
                  </button>
                </div>

                <div className="grid grid-cols-1 gap-2">
                  <select
                    value={originChoice}
                    onChange={(e) => setOriginChoice(e.target.value)}
                    aria-label={t.originLabel}
                    className="px-3 py-2 text-xs rounded-lg border border-slate-200 bg-white text-slate-900"
                  >
                    <option value="">{t.originLabel}...</option>
                    {myCoords && <option value="__me__">{t.myLocation}</option>}
                    {venues.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.name}
                      </option>
                    ))}
                  </select>

                  <select
                    value={destChoice}
                    onChange={(e) => setDestChoice(e.target.value)}
                    aria-label={t.destLabel}
                    className="px-3 py-2 text-xs rounded-lg border border-slate-200 bg-white text-slate-900"
                  >
                    <option value="">{t.destLabel}...</option>
                    {venues.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                    <button
                      type="button"
                      onClick={() => setTravelMode('DRIVING')}
                      className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                        travelMode === 'DRIVING'
                          ? 'bg-white text-slate-900 shadow-sm'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {t.driveMode}
                    </button>
                    <button
                      type="button"
                      onClick={() => setTravelMode('WALKING')}
                      className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                        travelMode === 'WALKING'
                          ? 'bg-white text-slate-900 shadow-sm'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {t.walkMode}
                    </button>
                  </div>

                  {(originChoice || destChoice) && (
                    <button
                      type="button"
                      onClick={() => {
                        setOriginChoice('');
                        setDestChoice('');
                        setRouteSummary(null);
                        setRouteError(null);
                      }}
                      className="text-xs font-medium text-slate-600 hover:text-slate-900 underline cursor-pointer whitespace-nowrap"
                    >
                      {t.clearRoute}
                    </button>
                  )}
                </div>

                {routeLoading && (
                  <p className="text-xs text-slate-500">{t.calculatingRoute}</p>
                )}
                {routeError && (
                  <p className="text-xs text-red-700">{t.routeError}</p>
                )}
                {routeSummary && !routeLoading && (
                  <div className="pt-2 border-t border-slate-100 flex items-center gap-4 text-xs text-slate-700 tabular-nums">
                    <span>
                      {t.routeDistance}:{' '}
                      <strong className="font-mono font-semibold text-slate-900">
                        {(routeSummary.distanceMeters / 1000).toFixed(1)} km
                      </strong>
                    </span>
                    <span>
                      {t.routeDuration}:{' '}
                      <strong className="font-mono font-semibold text-slate-900">
                        {Math.max(1, Math.round(routeSummary.durationMillis / 60000))} min
                      </strong>
                    </span>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Right Panel: Interactive Google Map */}
          <div className="lg:col-span-8 bg-white border border-slate-200 rounded-xl overflow-hidden min-h-[480px] h-[560px]">
            <GoogleMap
              mapId="DEMO_MAP_ID"
              defaultCenter={DEFAULT_CENTER}
              defaultZoom={5}
              gestureHandling="greedy"
              streetViewControl={false}
              mapTypeControl={false}
              internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
              className="w-full h-full"
            >
              <MapViewportSync
                venues={venues}
                focusedVenueId={selectedVenueId}
                routeActive={routeActive}
              />

              {venues.map((v) => (
                <VenueMarkerItem
                  key={v.id}
                  venue={v}
                  isSelected={selectedVenueId === v.id}
                  roomStats={statsByVenue[v.id] || { total: 0, free: 0 }}
                  lang={lang}
                  onSelect={setSelectedVenueId}
                  onCloseInfo={() => setSelectedVenueId(null)}
                  onSetDestination={(id) => {
                    setDestChoice(id);
                    if (!originChoice && myCoords) {
                      setOriginChoice('__me__');
                    } else if (!originChoice && venues.length >= 2) {
                      const other = venues.find((item) => item.id !== id);
                      if (other) setOriginChoice(other.id);
                    }
                  }}
                />
              ))}

              <RouteController
                origin={originPoint}
                destination={destPoint}
                travelMode={travelMode}
                onSummary={setRouteSummary}
                onLoading={setRouteLoading}
                onError={setRouteError}
              />
            </GoogleMap>
          </div>
        </div>
      </section>
    </APIProvider>
  );
}
