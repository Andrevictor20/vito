export interface RouteMapData {
  origin?: string;
  destination?: string;
  originLat?: number;
  originLng?: number;
  destLat?: number;
  destLng?: number;
  durationText?: string;
  distanceText?: string;
  leaveAt?: string;
  trafficStatus?: string;
}

export interface GoogleMapsM3Palette {
  surface: string;
  surfaceContainer: string;
  outline: string;
  onSurface: string;
  onSurfaceVariant: string;
  primary: string;
  onPrimary: string;
  primaryContainer: string;
  onPrimaryContainer: string;
  destination: string;
  destinationContainer: string;
  routeStroke: string;
  routeCasing: string;
  etaGood: string;
  etaGoodContainer: string;
  controlBg: string;
  controlBorder: string;
  mapBg: string;
}

/**
 * Paleta Material Design 3 inspirada no Google Maps, adaptada para tema claro/escuro.
 */
export function getGoogleMapsM3Palette(isDark: boolean): GoogleMapsM3Palette {
  if (isDark) {
    return {
      surface: '#1E1F20',
      surfaceContainer: '#282A2C',
      outline: '#3C4043',
      onSurface: '#E3E3E3',
      onSurfaceVariant: '#9AA0A6',
      primary: '#8AB4F8',
      onPrimary: '#041E49',
      primaryContainer: '#1A3152',
      onPrimaryContainer: '#D2E3FC',
      destination: '#F28B82',
      destinationContainer: 'rgba(242,139,130,0.16)',
      routeStroke: '#669DF6',
      routeCasing: '#174EA6',
      etaGood: '#81C995',
      etaGoodContainer: 'rgba(129,201,149,0.16)',
      controlBg: 'rgba(32,33,36,0.92)',
      controlBorder: 'rgba(255,255,255,0.12)',
      mapBg: '#202124',
    };
  }
  return {
    surface: '#FFFFFF',
    surfaceContainer: '#F0F4F9',
    outline: '#E0E3E7',
    onSurface: '#1F1F1F',
    onSurfaceVariant: '#5F6368',
    primary: '#1A73E8',
    onPrimary: '#FFFFFF',
    primaryContainer: '#E8F0FE',
    onPrimaryContainer: '#174EA6',
    destination: '#EA4335',
    destinationContainer: '#FCE8E6',
    routeStroke: '#4285F4',
    routeCasing: '#185ABC',
    etaGood: '#137333',
    etaGoodContainer: '#E6F4EA',
    controlBg: 'rgba(255,255,255,0.96)',
    controlBorder: 'rgba(60,64,67,0.12)',
    mapBg: '#E8EAED',
  };
}

/**
 * Monta URL oficial do Google Maps para navegação/visualização externa da rota.
 */
export function buildGoogleMapsDirectionsUrl(origin?: string, destination?: string): string {
  const dest = (destination || '').trim();
  const orig = (origin || '').trim();
  const params = new URLSearchParams({ api: '1' });
  if (orig) params.set('origin', orig);
  if (dest) params.set('destination', dest);
  if (!orig && !dest) {
    return 'https://www.google.com/maps';
  }
  return `https://www.google.com/maps/dir/?${params.toString()}`;
}

function escapeJsonForScript(value: unknown): string {
  return JSON.stringify(value)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

/**
 * Gera HTML autônomo com Leaflet, geocodificação Nominatim e traçado de rota real OSRM.
 */
export function buildRouteMapHtml(data: RouteMapData, isDark: boolean): string {
  const safePayload = escapeJsonForScript({
    origin: (data.origin || '').trim(),
    destination: (data.destination || '').trim(),
    originLat: typeof data.originLat === 'number' && data.originLat !== 0 ? data.originLat : null,
    originLng: typeof data.originLng === 'number' && data.originLng !== 0 ? data.originLng : null,
    destLat: typeof data.destLat === 'number' && data.destLat !== 0 ? data.destLat : null,
    destLng: typeof data.destLng === 'number' && data.destLng !== 0 ? data.destLng : null,
    durationText: data.durationText || '',
    distanceText: data.distanceText || '',
    leaveAt: data.leaveAt || '',
  });

  const palette = getGoogleMapsM3Palette(isDark);
  const tileUrl = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
  const tileFilterCss = isDark
    ? '.leaflet-tile-pane { filter: invert(100%) hue-rotate(180deg) brightness(86%) contrast(94%) saturate(0.75); }'
    : '.leaflet-tile-pane { filter: saturate(0.82) brightness(1.03) contrast(0.95); }';
  const bg = palette.mapBg;
  const ink = palette.onSurface;
  const muted = palette.onSurfaceVariant;
  const accent = palette.routeStroke;
  const routeCasing = palette.routeCasing;
  const destAccent = palette.destination;
  const pillBg = palette.controlBg;
  const pillBorder = palette.controlBorder;
  const originHalo = isDark ? 'rgba(138,180,248,0.28)' : 'rgba(26,115,232,0.22)';

  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no" />
<link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css" />
<style>
  html, body, #map { margin: 0; padding: 0; width: 100%; height: 100%; background: ${bg}; font-family: Roboto, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; overflow: hidden; }
  ${tileFilterCss}
  .leaflet-control-attribution { font-size: 8.5px !important; opacity: 0.65; background: ${pillBg} !important; padding: 1px 5px !important; border-radius: 6px 0 0 0; color: ${muted} !important; }
  .leaflet-control-attribution a { color: ${muted} !important; }
  .leaflet-control-zoom { border: 1px solid ${pillBorder} !important; border-radius: 18px !important; overflow: hidden; box-shadow: 0 2px 8px rgba(0,0,0,0.18) !important; margin-right: 10px !important; margin-bottom: 10px !important; }
  .leaflet-control-zoom a { background: ${pillBg} !important; color: ${ink} !important; border-color: ${pillBorder} !important; width: 32px !important; height: 32px !important; line-height: 32px !important; font-size: 16px !important; font-weight: 500 !important; }
  .origin-dot { width: 14px; height: 14px; border-radius: 50%; background: #ffffff; border: 4px solid ${palette.primary}; box-shadow: 0 0 0 6px ${originHalo}, 0 2px 6px rgba(0,0,0,0.22); box-sizing: border-box; }
  .dest-pin-wrap { position: relative; width: 24px; height: 24px; }
  .dest-pin { width: 20px; height: 20px; border-radius: 50% 50% 50% 0; background: ${destAccent}; transform: rotate(-45deg); border: 2px solid #ffffff; box-shadow: 0 4px 10px rgba(0,0,0,0.32); position: relative; }
  .dest-pin::after { content: ''; width: 7px; height: 7px; border-radius: 50%; background: #ffffff; position: absolute; top: 50%; left: 50%; transform: translate(-50%, -50%); }
  .eta-callout { display: inline-block; width: max-content; transform: translate(-50%, -135%); background: ${palette.surface}; color: ${palette.onSurface}; border: 1px solid ${palette.outline}; border-radius: 999px; padding: 3px 9px; font-size: 11px; font-weight: 700; line-height: 1.2; white-space: nowrap; box-shadow: 0 2px 8px rgba(0,0,0,0.22); }
  .map-fallback { position: absolute; inset: 0; display: none; flex-direction: column; align-items: center; justify-content: center; gap: 6px; padding: 16px; text-align: center; color: ${ink}; background: ${bg}; z-index: 900; }
  .map-fallback small { color: ${muted}; font-size: 12px; }
</style>
</head>
<body>
<div id="map"></div>
<div id="fallback" class="map-fallback">
  <strong id="fb-title">Rota pronta</strong>
  <small id="fb-sub">Toque em Abrir no Maps para visualizar o trajeto completo.</small>
</div>
<script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
<script>
(function() {
  var DATA = ${safePayload};
  var fb = document.getElementById('fallback');
  function showFallback(msg) {
    if (!fb) return;
    document.getElementById('fb-title').textContent = (DATA.origin && DATA.destination) ? (DATA.origin + ' → ' + DATA.destination) : (DATA.destination || DATA.origin || 'Mapa de rota');
    if (msg) document.getElementById('fb-sub').textContent = msg;
    fb.style.display = 'flex';
  }
  if (typeof L === 'undefined') {
    showFallback('Mapa indisponível offline. Abra no Maps para navegar.');
    return;
  }
  var map = L.map('map', { zoomControl: false, attributionControl: true }).setView([-23.5505, -46.6333], 12);
  if (map.attributionControl && map.attributionControl.setPrefix) { map.attributionControl.setPrefix(false); }
  L.control.zoom({ position: 'bottomright' }).addTo(map);
  L.tileLayer('${tileUrl}', { maxZoom: 19, attribution: '© OpenStreetMap' }).addTo(map);

  function parseCoord(text) {
    if (!text) return null;
    var m = text.match(/^\\s*(-?\\d+(?:\\.\\d+)?)\\s*,\\s*(-?\\d+(?:\\.\\d+)?)\\s*$/);
    if (!m) return null;
    return { lat: parseFloat(m[1]), lng: parseFloat(m[2]) };
  }

  function geocode(query, latVal, lngVal) {
    if (typeof latVal === 'number' && typeof lngVal === 'number') {
      return Promise.resolve({ lat: latVal, lng: lngVal });
    }
    var direct = parseCoord(query);
    if (direct) return Promise.resolve(direct);
    if (!query) return Promise.resolve(null);
    return fetch('https://nominatim.openstreetmap.org/search?format=json&limit=1&q=' + encodeURIComponent(query))
      .then(function(r) { return r.json(); })
      .then(function(arr) {
        if (arr && arr.length > 0) return { lat: parseFloat(arr[0].lat), lng: parseFloat(arr[0].lon) };
        return null;
      })
      .catch(function() { return null; });
  }

  Promise.all([
    geocode(DATA.origin, DATA.originLat, DATA.originLng),
    geocode(DATA.destination, DATA.destLat, DATA.destLng)
  ]).then(function(pts) {
    var orig = pts[0], dest = pts[1];
    if (!orig && !dest) {
      showFallback('Informe origem e destino para exibir o traçado.');
      return;
    }
    var markers = [];
    if (orig) {
      var oMarker = L.marker([orig.lat, orig.lng], {
        icon: L.divIcon({ className: 'origin-dot', iconSize: [14, 14], iconAnchor: [7, 7] })
      }).addTo(map);
      if (DATA.origin) oMarker.bindPopup('Origem: ' + DATA.origin);
      markers.push([orig.lat, orig.lng]);
    }
    if (dest) {
      var dMarker = L.marker([dest.lat, dest.lng], {
        icon: L.divIcon({ className: '', html: '<div class="dest-pin"></div>', iconSize: [24, 24], iconAnchor: [12, 24] })
      }).addTo(map);
      if (DATA.destination) dMarker.bindPopup('Destino: ' + DATA.destination);
      markers.push([dest.lat, dest.lng]);
    }
    if (orig && dest) {
      var osrmUrl = 'https://router.project-osrm.org/route/v1/driving/' + orig.lng + ',' + orig.lat + ';' + dest.lng + ',' + dest.lat + '?overview=full&geometries=geojson';
      fetch(osrmUrl)
        .then(function(r) { return r.json(); })
        .then(function(res) {
          if (res && res.routes && res.routes[0] && res.routes[0].geometry && res.routes[0].geometry.coordinates) {
            var latlngs = res.routes[0].geometry.coordinates.map(function(c) { return [c[1], c[0]]; });
            L.polyline(latlngs, { color: '${routeCasing}', weight: 8, opacity: 0.9, lineCap: 'round', lineJoin: 'round' }).addTo(map);
            var line = L.polyline(latlngs, { color: '${accent}', weight: 5, opacity: 1, lineCap: 'round', lineJoin: 'round' }).addTo(map);
            if (DATA.durationText && latlngs.length > 2) {
              var mid = latlngs[Math.floor(latlngs.length / 2)];
              L.marker(mid, {
                interactive: false,
                icon: L.divIcon({ className: '', html: '<div class="eta-callout">' + DATA.durationText + '</div>', iconSize: [0, 0], iconAnchor: [0, 0] })
              }).addTo(map);
            }
            map.fitBounds(line.getBounds(), { padding: [30, 30] });
            return;
          }
          var fallbackLine = L.polyline(markers, { color: '${accent}', weight: 4, dashArray: '6 6', lineCap: 'round' }).addTo(map);
          map.fitBounds(fallbackLine.getBounds(), { padding: [30, 30] });
        })
        .catch(function() {
          var fallbackLine = L.polyline(markers, { color: '${accent}', weight: 4, dashArray: '6 6', lineCap: 'round' }).addTo(map);
          map.fitBounds(fallbackLine.getBounds(), { padding: [30, 30] });
        });
    } else if (markers.length === 1) {
      map.setView(markers[0], 14);
    }
  });
})();
</script>
</body>
</html>`;
}
