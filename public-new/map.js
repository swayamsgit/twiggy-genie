'use strict';
/* The tracking map.
 *
 * OpenStreetMap tiles through Leaflet: no key, no card, no billing. The kitchen
 * pin sits on the kitchen's own coordinates and the delivery end sits on the
 * city area the address belongs to, so the route line is a straight estimate,
 * not a claimed road route. Everything is behind this small seam: swapping the
 * provider (or a Google key) means changing this file only.
 *
 * If the tiles never arrive, it degrades to a plain route card rather than an
 * empty grey box.
 */
window.TwiggyMap = (() => {
  let map = null;
  let rider = null;
  let raf = null;
  let progress = 0;
  let lastKey = '';

  const distance = (a, b) => {
    const dLat = (b.lat - a.lat) * Math.PI / 180;
    const dLng = (b.lng - a.lng) * Math.PI / 180;
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * Math.PI / 180) * Math.cos(b.lat * Math.PI / 180) * Math.sin(dLng / 2) ** 2;
    return 6371 * 2 * Math.asin(Math.sqrt(h));
  };

  function fallback(el, from, to, km) {
    el.innerHTML = `<div class="routeCard"><svg viewBox="0 0 300 90" aria-hidden="true" preserveAspectRatio="none">` +
      `<path d="M18 66 Q150 6 282 40" fill="none" stroke="#f0d9c8" stroke-width="4" stroke-linecap="round" stroke-dasharray="1 9"/>` +
      `<path d="M18 66 Q150 6 282 40" fill="none" stroke="#ba0929" stroke-width="3" stroke-linecap="round" stroke-dasharray="300" stroke-dashoffset="${300 - Math.round(300 * progress)}"/>` +
      `</svg><div class="routeEnds"><span>${from.name}</span><b>${km} km</b><span>${to.label}</span></div></div>`;
  }

  function pin(icon, cls) {
    return L.divIcon({ className: 'mapPin ' + cls, html: `<span>${icon}</span>`, iconSize: [34, 34], iconAnchor: [17, 17] });
  }

  function mount(el, opts) {
    if (!el) return;
    const from = opts.from, to = opts.to;
    if (!from || !to || from.lat == null || to.lat == null) {
      el.innerHTML = '<div class="routeCard unavailable">Route unavailable for this order.</div>';
      return;
    }
    const km = distance(from, to).toFixed(1);
    progress = Math.max(0, Math.min(1, opts.progress || 0));
    const key = [from.lat, from.lng, to.lat, to.lng].join(',');
    if (!window.L) { fallback(el, from, to, km); return; }
    // A re-render replaces the sheet's innerHTML, so a map from the previous
    // render is detached. Rebuild when its container is no longer in the page.
    if (map && lastKey === key && map.getContainer().isConnected) { moveRider(); return; }
    if (map) { try { map.remove(); } catch {} map = null; }
    lastKey = key;
    el.innerHTML = '';
    // His sheet's layout can collapse an empty div to zero height, which makes
    // Leaflet draw into nothing; the height is set here so the map always has a box.
    el.style.height = '190px';
    try {
      map = L.map(el, { zoomControl: false, attributionControl: true, scrollWheelZoom: false, dragging: true, keyboard: false });
      L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 18,
        attribution: '&copy; OpenStreetMap',
      }).on('tileerror', () => { if (map) { map.remove(); map = null; } fallback(el, from, to, km); }).addTo(map);
      const line = L.polyline([[from.lat, from.lng], [to.lat, to.lng]], { color: '#ba0929', weight: 3, opacity: 0.55, dashArray: '2 8' }).addTo(map);
      L.marker([from.lat, from.lng], { icon: pin('★', 'kitchen'), title: from.name }).addTo(map).bindTooltip(from.name, { direction: 'top', offset: [0, -12] });
      L.marker([to.lat, to.lng], { icon: pin('⌂', 'home'), title: to.label }).addTo(map).bindTooltip(to.label, { direction: 'top', offset: [0, -12] });
      rider = L.marker([from.lat, from.lng], { icon: pin('🛵', 'rider'), zIndexOffset: 900 }).addTo(map);
      map.fitBounds(line.getBounds(), { padding: [26, 26] });
      setTimeout(() => { if (map) map.invalidateSize(); }, 60);
      moveRider();
    } catch {
      map = null;
      fallback(el, from, to, km);
    }
  }

  function moveRider() {
    if (!map || !rider || !lastKey) return;
    const [flat, flng, tlat, tlng] = lastKey.split(',').map(Number);
    cancelAnimationFrame(raf);
    const from = [flat, flng], to = [tlat, tlng];
    let shown = -1;
    const step = () => {
      const target = progress;
      if (Math.abs(target - shown) > 0.001) {
        shown = shown < 0 ? target : shown + (target - shown) * 0.12;
        rider.setLatLng([from[0] + (to[0] - from[0]) * shown, from[1] + (to[1] - from[1]) * shown]);
        if (Math.abs(target - shown) > 0.002) raf = requestAnimationFrame(step);
      }
    };
    step();
  }

  function unmount() {
    cancelAnimationFrame(raf);
    if (map) { try { map.remove(); } catch {} }
    map = null; rider = null; lastKey = '';
  }

  return { mount, unmount, setProgress: (p) => { progress = p; moveRider(); } };
})();
