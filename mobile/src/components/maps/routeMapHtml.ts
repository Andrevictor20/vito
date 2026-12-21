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

  const tileUrl = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
  const tileFilterCss = isDark
    ? '.leaflet-tile-pane { filter: invert(100%) hue-rotate(180deg) brightness(92%) contrast(88%); }'
    : '';
  const bg = isDark ? '#121316' : '#eff3f8';
  const ink = isDark ? '#f5f6f8' : '#111827';
  const muted = isDark ? '#9aa0aa' : '#6b7280';
  const accent = isDark ? '#38bdf8' : '#0284c7';
  const destAccent = isDark ? '#fb7185' : '#e11d48';
  const pillBg = isDark ? 'rgba(20,22,28,0.82)' : 'rgba(255,255,255,0.88)';
  const pillBorder = isDark ? 'rgba(255,255,255,0.14)' : 'rgba(17,24,39,0.08)';

  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no" />
<link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css" />
<style>
  html, body, #map { margin: 0; padding: 0; width: 100%; height: 100%; background: ${bg}; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; overflow: hidden; }
  ${tileFilterCss}
  .leaflet-control-attribution { font-size: 9px !important; opacity: 0.55; background: transparent !important; color: ${muted} !important; }
  .leaflet-control-attribution a { color: ${muted} !important; }
  .leaflet-control-zoom { border: 1px solid ${pillBorder} !important; border-radius: 12px !important; overflow: hidden; box-shadow: 0 4px 14px rgba(0,0,0,0.15) !important; }
  .leaflet-control-zoom a { background: ${pillBg} !important; color: ${ink} !important; border-color: ${pillBorder} !important; width: 28px !important; height: 28px !important; line-height: 28px !important; font-size: 15px !important; }
  .origin-dot { width: 14px; height: 14px; border-radius: 50%; background: ${accent}; border: 2.5px solid #fff; box-shadow: 0 0 0 5px rgba(2,132,199,0.28); }
  .dest-pin { width: 18px; height: 18px; border-radius: 50% 50% 50% 0; background: ${destAccent}; transform: rotate(-45deg); border: 2.5px solid #fff; box-shadow: 0 4px 10px rgba(0,0,0,0.3); }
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
        icon: L.divIcon({ className: 'dest-pin', iconSize: [18, 18], iconAnchor: [9, 18] })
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
            L.polyline(latlngs, { color: '${accent}', weight: 8, opacity: 0.25 }).addTo(map);
            var line = L.polyline(latlngs, { color: '${accent}', weight: 4.5, opacity: 0.95 }).addTo(map);
            map.fitBounds(line.getBounds(), { padding: [26, 26] });
            return;
          }
          var fallbackLine = L.polyline(markers, { color: '${accent}', weight: 3.5, dashArray: '6 6' }).addTo(map);
          map.fitBounds(fallbackLine.getBounds(), { padding: [28, 28] });
        })
        .catch(function() {
          var fallbackLine = L.polyline(markers, { color: '${accent}', weight: 3.5, dashArray: '6 6' }).addTo(map);
          map.fitBounds(fallbackLine.getBounds(), { padding: [28, 28] });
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
