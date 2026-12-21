(function () {
  const $ = (id) => document.getElementById(id);
  const ZOOM = 16.5;
  const SERVERS = ['https://overpass-api.de/api/interpreter',
    'https://overpass.private.coffee/api/interpreter'];
  const ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4.5" y="2" width="5" height="9" rx="1"/><path d="M4.5 12H20c0 4-2.6 6.4-5.8 7l.8 3H8l.8-3.6C6 17 4.5 14.8 4.5 12z"/></svg>';

  let target = null;          // bagno mostrato nelle schede
  let chosen = null;          // scelto a mano con un tocco
  let fix = null;             // ultima posizione GPS
  let shown = null;           // posizione animata
  let heading = 0, shownHeading = 0, compass = null;
  let toilets = [];
  let fetchedAt = null, lastTry = 0, loading = false, problem = '';
  let alerted = new Set();
  const buttons = new Map();  // riusati, così un tocco non va perso durante i ridisegni

  try {
    const c = JSON.parse(localStorage.getItem('toilets'));
    if (c) { toilets = c.toilets; fetchedAt = c.at; }
  } catch (e) { /* cache assente o rovinata */ }

  // Stile scuro "radar" sui riquadri vettoriali OpenFreeMap (schema OpenMapTiles).
  const line = (id, classes, color, width) => ({
    id, type: 'line', source: 'osm', 'source-layer': 'transportation',
    filter: ['match', ['get', 'class'], classes, true, false],
    layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: { 'line-color': color,
      'line-width': ['interpolate', ['exponential', 1.6], ['zoom'], 13, width / 5, 18, width * 2] } });
  const style = {
    version: 8,
    glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
    sources: { osm: { type: 'vector', url: 'https://tiles.openfreemap.org/planet' } },
    layers: [
      { id: 'bg', type: 'background', paint: { 'background-color': '#0B1614' } },
      { id: 'green', type: 'fill', source: 'osm', 'source-layer': 'landcover',
        filter: ['match', ['get', 'class'], ['grass', 'wood'], true, false], paint: { 'fill-color': '#10241C' } },
      { id: 'park', type: 'fill', source: 'osm', 'source-layer': 'park', paint: { 'fill-color': '#10241C' } },
      { id: 'water', type: 'fill', source: 'osm', 'source-layer': 'water', paint: { 'fill-color': '#0F2B36' } },
      { id: 'building', type: 'fill', source: 'osm', 'source-layer': 'building', paint: { 'fill-color': '#112620' } },
      line('path', ['path', 'track'], '#1C332D', 3),
      line('minor', ['minor', 'service'], '#213A34', 8),
      line('major', ['primary', 'secondary', 'tertiary', 'trunk', 'motorway'], '#2D5046', 12),
      { id: 'names', type: 'symbol', source: 'osm', 'source-layer': 'transportation_name', minzoom: 14,
        layout: { 'symbol-placement': 'line', 'text-field': ['get', 'name'],
          'text-font': ['Noto Sans Regular'], 'text-size': 12 },
        paint: { 'text-color': '#9DB8AD', 'text-halo-color': '#0B1614', 'text-halo-width': 1.5 } }
    ]
  };

  let map = null;
  try {
    map = new maplibregl.Map({ container: 'map', style, center: [12.5, 42], zoom: 5,
      attributionControl: false, dragPan: false, dragRotate: false, keyboard: false,
      doubleClickZoom: false, pitchWithRotate: false, touchPitch: false });
    map.touchZoomRotate.disableRotation();
    map.touchZoomRotate.enable({ around: 'center' });
    map.on('move', draw);
  } catch (e) {
    problem = 'Questo telefono non riesce a disegnare la mappa.';
  }

  function userPoint() {
    const top = $('top').getBoundingClientRect().bottom;
    const bottom = $('bottom').getBoundingClientRect().top;
    return { x: innerWidth / 2, y: Math.max(innerHeight / 2, top + (bottom - top) * 0.68) };
  }

  function draw() {
    const me = userPoint();
    const top = $('top').getBoundingClientRect().bottom;
    const bottom = $('bottom').getBoundingClientRect().top;
    const box = { left: 40, right: innerWidth - 40, top: top + 44, bottom: bottom - 40 };
    if (!map || !shown) { $('radar').textContent = ''; return; }

    // Cerchi a 50, 100 e 150 metri, fascio e freccia.
    const zoom = map.getZoom();
    const mpp = 40075016.686 * Math.cos(shown.lat * Math.PI / 180) / (512 * 2 ** zoom);
    let svg = '';
    for (const m of [50, 100, 150]) {
      const r = m / mpp;
      svg += `<circle cx="${me.x}" cy="${me.y}" r="${r}" fill="none" stroke="#7CFFB2" stroke-opacity=".3" stroke-width="1.5"/>` +
        `<text x="${me.x + 4}" y="${me.y + r - 5}" fill="#9DB8AD" font-size="11">${m} m</text>`;
    }
    const { x, y } = me;
    svg += `<path d="M${x} ${y}L${x - 75} ${y - 210}Q${x} ${y - 240} ${x + 75} ${y - 210}Z" fill="#7CFFB2" fill-opacity=".09"/>` +
      `<circle cx="${x}" cy="${y}" r="32" fill="#7CFFB2" fill-opacity=".18"/>` +
      `<path d="M${x} ${y - 28}L${x + 22} ${y + 22}L${x} ${y + 11}L${x - 22} ${y + 22}Z" fill="#7CFFB2" stroke="#062017" stroke-width="3" stroke-linejoin="round"/>`;
    $('radar').innerHTML = svg;

    const list = toilets.map((t) => ({ t, d: Logic.distance(shown, t) })).sort((a, b) => a.d - b.d);
    const main = list.find((e) => e.t.id === chosen) || list[0];
    const placed = [];
    const used = new Set();
    let others = 0;
    for (const e of main ? [main, ...list.filter((o) => o !== main)] : []) {
      const p = map.project([e.t.lon, e.t.lat]);
      const at = Logic.clampToBox(me, p, box);
      const isMain = e === main;
      const size = isMain ? Logic.iconSize(e.d) : 34;
      if (!isMain) {
        if (at.outside && others >= 4) continue;
        if (placed.some((q) => Math.hypot(q.x - at.x, q.y - at.y) < (q.size + size) / 2)) continue;
        if (at.outside) others++;
      }
      placed.push({ x: at.x, y: at.y, size });
      let b = buttons.get(e.t.id);
      if (!b) {
        b = document.createElement('button');
        b.dataset.id = e.t.id;
        b.innerHTML = ICON;
        buttons.set(e.t.id, b);
        $('icons').appendChild(b);
      }
      used.add(e.t.id);
      b.className = 'toilet ' + (isMain ? 'target' : 'other');
      b.style.cssText = `left:${at.x - size / 2}px;top:${at.y - size / 2}px;width:${size}px;height:${size}px;z-index:${isMain ? 2 : 1}`;
      b.setAttribute('aria-label', `${e.t.name}, ${Math.round(e.d)} metri`);
    }
    for (const [id, b] of buttons) if (!used.has(id)) { b.remove(); buttons.delete(id); }
    cards(main, main && Logic.clampToBox(me, map.project([main.t.lon, main.t.lat]), box).outside);
  }

  function cards(main, outside) {
    target = main || null;
    $('nearest').hidden = !chosen;
    $('retry').hidden = !problem || !map;
    $('distance').textContent = main ? Math.round(main.d) + ' m' : '– m';
    $('kind').textContent = main ? main.t.kind : '';
    $('status').textContent = !fix ? 'Cerco la tua posizione…'
      : !main ? (loading ? 'Cerco i bagni…' : 'Nessun bagno trovato')
      : main.d <= 25 ? 'Sei arrivato' : outside ? 'Fuori mappa, continua' : 'Eccolo sulla mappa';
    $('name').textContent = main ? main.t.name : 'Latrinapp';
    $('tags').textContent = problem || (main ? main.t.tags.join(' · ') : '');
  }

  // Vibra una volta quando un bagno entra entro 50 m.
  function checkArrival() {
    if (!fix) return;
    for (const t of toilets) {
      const d = Logic.distance(fix, t);
      if (d <= 50 && !alerted.has(t.id)) {
        // Un solo avviso per i bagni vicini tra loro.
        const already = toilets.some((o) => alerted.has(o.id) && Logic.distance(fix, o) <= 80);
        alerted.add(t.id);
        if (!already) window.Android?.vibrate();
      } else if (d > 80) alerted.delete(t.id);
    }
  }

  async function ask(radius, at) {
    const around = `(around:${radius},${at.lat},${at.lon})`;
    const query = `[out:json][timeout:20];(nwr["amenity"="toilets"]${around};nwr["toilets"="yes"]${around};);out center 400;`;
    let error;
    for (const url of SERVERS) {
      const stop = new AbortController();
      const timer = setTimeout(() => stop.abort(), 25000);
      try {
        const res = await fetch(url, { method: 'POST', body: new URLSearchParams({ data: query }), signal: stop.signal });
        if (!res.ok) throw new Error('HTTP ' + res.status);
        const json = await res.json();
        if (json.remark && !json.elements.length) throw new Error(json.remark);
        return json.elements.map(Logic.toToilet).filter(Boolean);
      } catch (e) { error = e; } finally { clearTimeout(timer); }
    }
    throw error;
  }

  async function refresh(force) {
    if (!fix || loading) return;
    const stale = !fetchedAt || Logic.distance(fix, fetchedAt) > 400;
    if (!force && (!stale || Date.now() - lastTry < 30000)) return;
    loading = true; lastTry = Date.now(); problem = ''; draw();
    const at = { lat: fix.lat, lon: fix.lon };
    try {
      let found = await ask(1500, at);
      if (!found.length) found = await ask(5000, at);
      toilets = found; fetchedAt = at;
      try { localStorage.setItem('toilets', JSON.stringify({ toilets, at })); } catch (e) { /* pieno */ }
    } catch (e) {
      problem = 'Non riesco a scaricare i bagni: controlla la connessione.';
    }
    loading = false; checkArrival(); draw();
    if (!map) cards(null);
  }

  // Muove la mappa con dolcezza; si ferma quando non c'è più niente da muovere.
  let frame = 0;
  function animate() {
    frame = 0;
    if (!fix || !map) return;
    if (!shown || Logic.distance(shown, fix) > 300) {
      shown = { lat: fix.lat, lon: fix.lon };
      map.setZoom(ZOOM);
    }
    const turn = ((heading - shownHeading + 540) % 360) - 180;
    const move = Logic.distance(shown, fix);
    shownHeading = (shownHeading + turn * 0.2 + 360) % 360;
    shown = { lat: shown.lat + (fix.lat - shown.lat) * 0.15, lon: shown.lon + (fix.lon - shown.lon) * 0.15 };
    const me = userPoint();
    map.jumpTo({ center: [shown.lon, shown.lat], bearing: shownHeading,
      padding: { top: Math.max(0, 2 * me.y - innerHeight), bottom: 0, left: 0, right: 0 } });
    if (Math.abs(turn) > 0.5 || move > 0.5) wake();
  }
  function wake() { if (!frame) frame = requestAnimationFrame(animate); }

  // In cammino vale la direzione del GPS, da fermi quella della bussola.
  function steer() {
    const walking = fix && fix.speed > 1 && fix.bearing >= 0;
    const next = walking ? fix.bearing : compass;
    if (next == null) return;
    if (Math.abs(((next - heading + 540) % 360) - 180) > 2) { heading = next; wake(); }
  }

  window.app = {
    onLocation(lat, lon, accuracy, speed, bearing) {
      fix = { lat, lon, accuracy, speed, bearing };
      $('settings').hidden = true;
      steer(); wake(); checkArrival(); refresh(false);
      if (!map) cards(null);
    },
    onHeading(deg) { compass = deg; steer(); },
    onStatus(what) {
      $('status').textContent = what === 'denied' ? 'Permesso posizione negato' : 'Posizione disattivata';
      $('settings').hidden = false;
    }
  };

  $('icons').addEventListener('click', (e) => {
    const b = e.target.closest('.toilet');
    if (b) { chosen = b.dataset.id; draw(); }
  });
  $('nearest').addEventListener('click', () => { chosen = null; draw(); });
  $('retry').addEventListener('click', () => refresh(true));
  $('settings').addEventListener('click', () => window.Android?.openSettings());
  addEventListener('resize', () => { wake(); draw(); });
  setInterval(() => refresh(false), 15000);
  if (problem) cards(null);
})();
