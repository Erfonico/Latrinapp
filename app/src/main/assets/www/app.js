(function () {
  const $ = (id) => document.getElementById(id);
  const ZOOM = 16.5;
  const RADIUS = 1000;        // distanza massima mostrata
  const FETCH = 1200;         // si scarica un po' di più...
  const REFETCH = 200;        // ...così dopo 200 m il chilometro è ancora coperto
  const SHOWN = 60;           // icone al massimo: in centro i locali sono centinaia
  const T = texts(navigator.language);
  const SERVERS = 3;          // gli indirizzi stanno in MainActivity
  const ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4.5" y="2" width="5" height="9" rx="1"/><path d="M4.5 12H20c0 4-2.6 6.4-5.8 7l.8 3H8l.8-3.6C6 17 4.5 14.8 4.5 12z"/></svg>';

  let target = null;          // bagno mostrato nelle schede
  let chosen = null;          // scelto a mano con un tocco
  let fix = null;             // ultima posizione GPS
  let shown = null;           // posizione animata
  let heading = 0, shownHeading = 0, compass = null;
  let zoom = ZOOM;
  let manual = null;          // rotazione scelta a mano; null = segue la direzione
  let look = null;            // punto guardato dopo aver spostato la mappa; null = segue te
  let tween = null, lastFixAt = 0, lastFrameAt = 0;
  let list = [];              // bagni entro 1 km, dal più vicino
  let route = null;           // percorso in corso: { dest, line, at, busy, failed, left }
  let main = null;
  let gpsStatus = '';
  let layout = null, radarKey = '';
  const hoursCache = new Map();
  let toilets = [];
  let fetchedAt = null, lastTry = 0, loading = false, problem = '', errorCode = '';
  let alerted = new Set();
  const buttons = new Map();  // riusati, così un tocco non va perso durante i ridisegni

  try {
    const c = JSON.parse(localStorage.getItem('toilets3'));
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
      doubleClickZoom: false, pitchWithRotate: false, touchPitch: false,
      scrollZoom: false, touchZoomRotate: false, fadeDuration: 0, pixelRatio: Math.min(window.devicePixelRatio || 1, 2) });
    map.on('move', render);
  } catch (e) {
    problem = 'noMap';
  }

  // Le misure dello schermo si leggono solo quando cambiano, non a ogni fotogramma.
  function measure() {
    const top = $('top').getBoundingClientRect().bottom;
    const bottom = $('bottom').getBoundingClientRect().top;
    layout = {
      me: { x: innerWidth / 2, y: Math.max(innerHeight / 2, top + (bottom - top) * 0.68) },
      box: { left: 10, right: innerWidth - 10, top, bottom }
    };
  }

  // Aperto o chiuso: dagli orari di OpenStreetMap, altrimenti stimato dal tipo (guess).
  // Si ricalcola al massimo una volta al minuto per bagno.
  function stateOf(t) {
    const minute = Math.floor(Date.now() / 60000);
    let c = hoursCache.get(t.id);
    if (!c) {
      c = { parsed: t.hours ? Logic.parseHours(t.hours, t, window.opening_hours) : null };
      hoursCache.set(t.id, c);
    }
    if (c.minute !== minute) {
      const now = new Date();
      let open = Logic.openState(c.parsed, now), guess = false;
      if (open === null && !t.own) {
        open = Logic.guessOpen(t.place, now);
        guess = open !== null;
      }
      c.minute = minute; c.state = { open, guess };
    }
    return c.state;
  }

  const nameOf = (t) => t.name || (t.own ? T.publicToilet : T.places[t.place]);
  const stateText = ({ open, guess }) => open === null ? T.unknown
    : open ? (guess ? T.maybeOpen : T.open) : (guess ? T.maybeClosed : T.closed);
  // Il verde è solo per gli orari veri.
  const stateClass = ({ open, guess }) => open === false ? 'no' : open && !guess ? 'yes' : '';

  // Scrive solo se il testo cambia.
  function write(el, text) { if (el.textContent !== text) el.textContent = text; }

  function buttonFor(t) {
    let b = buttons.get(t.id);
    if (b) return b;
    const el = document.createElement('button');
    el.dataset.id = t.id;
    el.hidden = true;
    el.innerHTML = ICON + '<span class="label"><b></b><i></i></span>';
    $('icons').appendChild(el);
    b = { el, label: el.querySelector('.label'), name: el.querySelector('b'), state: el.querySelector('i'), size: 0 };
    buttons.set(t.id, b);
    return b;
  }

  // Ricalcola elenco, stato e schede: quando cambiano posizione, dati o ora.
  function update() {
    list = !fix ? [] : toilets.map((t) => ({ t, d: Logic.distance(fix, t) }))
      .filter((e) => e.d <= RADIUS && e.t.id !== route?.dest.id)
      .sort((a, b) => a.d - b.d);
    // Si tengono i più vicini, più il primo utilizzabile e quello scelto.
    let usable = false;
    list = list.filter((e, i) => {
      const picked = e.t.id === chosen;
      if (i >= SHOWN && usable && !picked) return false;
      Object.assign(e, stateOf(e.t));
      const first = !usable && e.open !== false;
      if (first) usable = true;
      return i < SHOWN || first || picked;
    });
    if (route && fix) {
      const d = Logic.distance(fix, route.dest);
      list.unshift({ t: route.dest, d, ...stateOf(route.dest) });
      route.left = route.line ? Logic.along(fix, route.line).left : d;
    }
    // Un bagno chiuso non viene mai scelto da solo; uno "probabilmente chiuso" solo se non c'è altro.
    main = list.find((e) => e.t.id === chosen) || list.find((e) => e.open !== false) || list.find((e) => e.guess) || null;

    const ids = new Set(list.map((e) => e.t.id));
    for (const [id, b] of buttons) if (!ids.has(id)) { b.el.remove(); buttons.delete(id); }
    for (const e of list) {
      const b = buttonFor(e.t);
      const isMain = e === main;
      const size = isMain ? Logic.iconSize(e.d) : 34;
      if (b.size !== size) { b.size = size; b.el.style.width = b.el.style.height = size + 'px'; }
      b.el.className = 'toilet ' + (isMain ? 'target' : 'other') + (e.open === false ? ' closed' : '');
      write(b.name, nameOf(e.t));
      write(b.state, stateText(e));
      b.state.className = stateClass(e);
      b.el.setAttribute('aria-label', `${nameOf(e.t)}, ${stateText(e)}, ${Math.round(e.d)} ${T.metres}`);
    }
    render();
  }

  // Dove sei tu sullo schermo.
  function here() {
    const p = map.project([shown.lon, shown.lat]);
    return { x: Math.round(p.x * 2) / 2, y: Math.round(p.y * 2) / 2 };
  }

  // Cerchi a 50, 100 e 150 metri, fascio e freccia: si ridisegnano solo se cambiano.
  function radar() {
    const zoom = map.getZoom();
    const { x, y } = here();
    const key = [x, y, zoom.toFixed(3), shown.lat.toFixed(2)].join();
    if (key === radarKey) return point();
    radarKey = key;
    const mpp = 40075016.686 * Math.cos(shown.lat * Math.PI / 180) / (512 * 2 ** zoom);
    let svg = '';
    for (const m of [50, 100, 150]) {
      const r = m / mpp;
      svg += `<circle cx="${x}" cy="${y}" r="${r}" fill="none" stroke="#7CFFB2" stroke-opacity=".3" stroke-width="1.5"/>` +
        `<text x="${x + 4}" y="${y + r - 5}" fill="#9DB8AD" font-size="11">${m} m</text>`;
    }
    svg += `<g id="me"><path d="M${x} ${y}L${x - 75} ${y - 210}Q${x} ${y - 240} ${x + 75} ${y - 210}Z" fill="#7CFFB2" fill-opacity=".09"/>` +
      `<circle cx="${x}" cy="${y}" r="32" fill="#7CFFB2" fill-opacity=".18"/>` +
      `<path d="M${x} ${y - 28}L${x + 22} ${y + 22}L${x} ${y + 11}L${x - 22} ${y + 22}Z" fill="#7CFFB2" stroke="#062017" stroke-width="3" stroke-linejoin="round"/></g>`;
    $('radar').innerHTML = svg;
    point();
  }

  function point() {
    const angle = manual === null ? 0 : shownHeading - manual;
    const { x, y } = here();
    $('me')?.setAttribute('transform', `rotate(${angle} ${x} ${y})`);
  }

  const overlaps = (a, b) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;

  // Sposta solo le icone: è l'unica cosa che gira a ogni fotogramma.
  function render() {
    if (!layout) measure();
    let outside = false;
    drawPath(performance.now());
    if (map && shown) {
      radar();
      const icons = [], labels = [];
      for (const e of main ? [main, ...list.filter((o) => o !== main)] : list) {
        const b = buttons.get(e.t.id);
        const at = map.project([e.t.lon, e.t.lat]);
        const { box } = layout;
        const off = at.x < box.left || at.x > box.right || at.y < box.top || at.y > box.bottom;
        const isMain = e === main;
        const half = b.size / 2;
        const icon = { left: at.x - half, right: at.x + half, top: at.y - half, bottom: at.y + half };
        if (isMain) outside = off;
        const hide = off || (!isMain && icons.some((q) => overlaps(q, icon)));
        if (b.el.hidden !== hide) b.el.hidden = hide;
        if (hide) continue;
        icons.push(icon);
        b.el.style.transform = `translate3d(${icon.left}px, ${icon.top}px, 0)`;
        // Il nome si nasconde solo se finirebbe sopra un altro.
        const label = { left: at.x - 65, right: at.x + 65, top: icon.bottom, bottom: icon.bottom + 32 };
        const covered = !isMain && labels.some((q) => overlaps(q, label));
        b.label.style.visibility = covered ? 'hidden' : 'visible';
        if (!covered) labels.push(label);
      }
    } else {
      for (const b of buttons.values()) b.el.hidden = true;
      $('radar').textContent = ''; radarKey = '';
    }
    cards(outside);
  }

  function cards(outside) {
    $('nearest').hidden = !chosen || !!route;
    $('go').hidden = !main || !map || !!route;
    $('stop').hidden = !route;
    $('check').hidden = !main || main.t.own;
    $('recenter').hidden = manual === null && !look && Math.abs(zoom - ZOOM) < 0.3;
    $('retry').hidden = !problem || !map;
    write($('distance'), main ? Math.round(route?.line ? route.left : main.d) + ' m' : '– m');
    write($('kind'), !main ? '' : main.t.own ? T.publicToilet : T.toiletIn(T.places[main.t.place]));
    write($('status'), gpsStatus ? T[gpsStatus]
      : !fix ? T.searchingGps
      : !main ? (loading ? T.searching : list.length ? T.allClosed : problem === 'download' ? T.noData : T.none)
      : main.d <= 25 ? T.arrived : route ? (route.line ? T.follow : route.failed ? T.routeError : T.routing)
      : outside ? T.offMap : T.onMap);
    write($('name'), main ? nameOf(main.t) : 'Latrinapp');
    write($('open'), main ? stateText(main) : '');
    $('open').className = main ? stateClass(main) : '';
    const tags = !main ? [] : main.t.tags.map((k) => T[k]);
    if (main && main.t.own && main.t.hours) tags.push(T.hours + main.t.hours);
    write($('tags'), problem === 'download' ? `${T.download} (${errorCode})` : problem ? T[problem] : tags.join(' · '));
    if (route?.failed) write($('tags'), T.routeError);
  }

  async function findRoute() {
    const r = route;
    if (!r || r.busy || !fix) return;
    r.busy = true; r.failed = false; r.at = Date.now(); update();
    try {
      const from = `${fix.lon},${fix.lat}`, to = `${r.dest.lon},${r.dest.lat}`;
      const res = await fetch('/route?' + new URLSearchParams({ from, to }));
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const json = await res.json();
      // L'ultimo tratto porta dalla strada fino al bagno.
      r.line = [...json.routes[0].geometry.coordinates, [r.dest.lon, r.dest.lat]];
    } catch (e) {
      r.failed = true;
    }
    r.busy = false;
    if (route === r) { update(); flow(); }
  }

  // Frecce che scorrono lungo il percorso, dal punto in cui ti trovi.
  const GAP = 26, SPEED = 36;   // pixel tra le frecce e pixel al secondo
  function drawPath(now) {
    const canvas = $('path');
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    const width = Math.round(innerWidth * ratio), height = Math.round(innerHeight * ratio);
    if (canvas.width !== width || canvas.height !== height) { canvas.width = width; canvas.height = height; }
    const g = canvas.getContext('2d');
    g.setTransform(ratio, 0, 0, ratio, 0, 0);
    g.clearRect(0, 0, innerWidth, innerHeight);
    if (!route?.line || !map || !shown) return;
    const here = Logic.along(shown, route.line);
    const points = [here.point, ...route.line.slice(here.index + 1)].map((p) => map.project(p));
    g.strokeStyle = '#7CFFB2'; g.lineWidth = 4; g.lineCap = g.lineJoin = 'round';
    let next = (now / 1000 * SPEED) % GAP;
    for (let i = 0; i < points.length - 1; i++) {
      const a = points[i], b = points[i + 1];
      const length = Math.hypot(b.x - a.x, b.y - a.y);
      const angle = Math.atan2(b.y - a.y, b.x - a.x);
      for (; next < length; next += GAP) {
        const x = a.x + (b.x - a.x) * next / length, y = a.y + (b.y - a.y) * next / length;
        if (x < 0 || x > innerWidth || y < 0 || y > innerHeight) continue;
        g.save(); g.translate(x, y); g.rotate(angle);
        g.beginPath(); g.moveTo(-4, -7); g.lineTo(4, 0); g.lineTo(-4, 7); g.stroke();
        g.restore();
      }
      next -= length;
    }
  }

  let flowing = 0;
  function flow() {
    if (flowing) return;
    const step = (now) => {
      drawPath(now);
      flowing = route?.line ? requestAnimationFrame(step) : 0;
    };
    flowing = requestAnimationFrame(step);
  }

  // Vibra una volta quando un bagno entra entro 50 m.
  function checkArrival() {
    if (!fix) return;
    for (const t of toilets) {
      const d = Logic.distance(fix, t);
      if (d <= 50 && !alerted.has(t.id) && stateOf(t).open !== false) {
        // Un solo avviso per i bagni vicini tra loro.
        const already = toilets.some((o) => alerted.has(o.id) && Logic.distance(fix, o) <= 80);
        alerted.add(t.id);
        if (!already) window.Android?.vibrate();
      } else if (d > 80) alerted.delete(t.id);
    }
  }

  async function ask(radius, at) {
    const around = `(around:${radius},${at.lat},${at.lon})`;
    const query = `[out:json][timeout:20];(nwr["amenity"="toilets"]${around};nwr["toilets"="yes"]${around};nwr["amenity"~"^(bar|cafe|restaurant|fast_food|pub|fuel)$"]${around};);out center 2000;`;
    const errors = [];
    let empty = null;
    for (let server = 0; server < SERVERS; server++) {
      const stop = new AbortController();
      const timer = setTimeout(() => stop.abort(), 40000);
      try {
        const res = await fetch('/overpass?' + new URLSearchParams({ server, data: query }), { signal: stop.signal });
        if (!res.ok) throw new Error('HTTP ' + res.status);
        const json = await res.json();
        if (json.remark && !json.elements.length) throw new Error(json.remark);
        const found = json.elements.map(Logic.toToilet).filter(Boolean);
        // Fuori dall'Europa il primo server risponde vuoto: si chiede anche agli altri.
        if (server === 0 && !json.elements.length) { empty = found; continue; }
        return found;
      } catch (e) {
        errors.push(`${server + 1}: ${e.message.startsWith('HTTP') ? e.message : e.name}`);
      } finally { clearTimeout(timer); }
    }
    if (empty) return empty;
    throw new Error(errors.join(', '));
  }

  async function refresh(force) {
    if (!fix || loading) return;
    const stale = !fetchedAt || Logic.distance(fix, fetchedAt) > REFETCH;
    if (!force && (!stale || Date.now() - lastTry < 30000)) return;
    loading = true; lastTry = Date.now(); problem = ''; update();
    const at = { lat: fix.lat, lon: fix.lon };
    try {
      toilets = await ask(FETCH, at); fetchedAt = at;
      hoursCache.clear();
      try { localStorage.setItem('toilets3', JSON.stringify({ toilets, at })); } catch (e) { /* pieno */ }
    } catch (e) {
      problem = 'download';
      errorCode = e.message.slice(0, 80);
    }
    loading = false; checkArrival(); update();
  }

  // La posizione scorre per tutto l'intervallo tra due letture GPS e la rotazione
  // è smorzata in base al tempo, così il movimento non dipende dai fotogrammi.
  let frame = 0;
  function animate(now) {
    frame = 0;
    if (!fix || !map) return;
    const dt = lastFrameAt ? Math.min(100, now - lastFrameAt) : 16;
    lastFrameAt = now;
    const k = Math.min(1, Math.max(0, (now - tween.start) / tween.duration));
    shown = { lat: tween.from.lat + (tween.to.lat - tween.from.lat) * k,
      lon: tween.from.lon + (tween.to.lon - tween.from.lon) * k };
    const turn = ((heading - shownHeading + 540) % 360) - 180;
    shownHeading = (shownHeading + turn * (1 - Math.exp(-dt / 180)) + 360) % 360;
    const { y } = layout.me;
    map.jumpTo({ center: look ?? [shown.lon, shown.lat], bearing: manual ?? shownHeading, zoom,
      padding: { top: Math.max(0, 2 * y - innerHeight), bottom: 0, left: 0, right: 0 } });
    if (k < 1 || Math.abs(turn) > 0.2) wake(); else lastFrameAt = 0;
  }
  function wake() { if (!frame) frame = requestAnimationFrame(animate); }

  function moveTo(point) {
    const now = performance.now();
    const jump = !shown || Logic.distance(shown, point) > 300;
    const duration = jump ? 1 : Math.min(1500, Math.max(300, now - lastFixAt));
    lastFixAt = now;
    if (jump) { shown = point; if (map) map.setZoom(zoom); }
    tween = { from: shown, to: point, start: now, duration };
    wake();
  }

  // Spostamento (un dito), pizzico e rotazione (due dita) sono gestiti qui: quello di MapLibre viene interrotto ogni volta che
  // la mappa segue la posizione o la bussola.
  const fingers = new Map();
  let pinch = null, drag = null;
  // Con un dito solo si sposta la mappa.
  const rest = () => (fingers.size === 1 ? { ...[...fingers.values()][0], moving: false } : null);
  const spread = () => {
    const [a, b] = [...fingers.values()];
    return Math.hypot(a.x - b.x, a.y - b.y);
  };
  const twist = () => {
    const [a, b] = [...fingers.values()];
    return Math.atan2(b.y - a.y, b.x - a.x) * 180 / Math.PI;
  };
  addEventListener('pointerdown', (e) => {
    if (e.target.closest('#top, #bottom')) return;
    if (e.isPrimary) fingers.clear();
    fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    pinch = fingers.size === 2 ? { distance: spread(), zoom, angle: twist(), bearing: null } : null;
    drag = rest();
  });
  addEventListener('pointermove', (e) => {
    if (!fingers.has(e.pointerId)) return;
    fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (!map) return;
    if (drag) {
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      // Sotto questa soglia è un tocco, non uno spostamento.
      if (!drag.moving && Math.hypot(dx, dy) < 10) return;
      map.panBy([-dx, -dy], { duration: 0 });
      drag = { x: e.clientX, y: e.clientY, moving: true };
      look = map.getCenter();
      manual ??= map.getBearing();
      if (tween) wake();
      return;
    }
    if (!pinch) return;
    zoom = Math.min(19, Math.max(13, pinch.zoom + Math.log2(spread() / pinch.distance)));
    // La rotazione parte dopo 10 gradi, così un semplice pizzico non gira la mappa.
    const turned = ((twist() - pinch.angle + 540) % 360) - 180;
    if (pinch.bearing === null && Math.abs(turned) > 10) {
      pinch.bearing = map.getBearing();
      pinch.angle = twist();
    } else if (pinch.bearing !== null) {
      manual = (pinch.bearing - turned + 360) % 360;
    }
    map.jumpTo({ zoom, bearing: manual ?? map.getBearing() });
    if (tween) wake();
  });
  for (const type of ['pointerup', 'pointercancel']) {
    addEventListener(type, (e) => { fingers.delete(e.pointerId); pinch = null; drag = rest(); });
  }

  // In cammino vale la direzione del GPS, da fermi quella della bussola.
  function steer() {
    const walking = fix && fix.speed > 1 && fix.bearing >= 0;
    const next = walking ? fix.bearing : compass;
    if (next == null) return;
    if (Math.abs(((next - heading + 540) % 360) - 180) > 0.5) { heading = next; if (tween) wake(); }
  }

  window.app = {
    onLocation(lat, lon, accuracy, speed, bearing) {
      fix = { lat, lon, accuracy, speed, bearing };
      gpsStatus = '';
      $('settings').hidden = true;
      if (!layout) measure();
      steer(); moveTo({ lat, lon }); checkArrival(); update(); refresh(false);
      // Fuori strada di 40 m: nuovo percorso, al massimo ogni 10 secondi.
      if (route && Date.now() - route.at > 10000 &&
          (!route.line || Logic.along(fix, route.line).off > Math.max(40, accuracy))) findRoute();
    },
    onHeading(deg) { compass = deg; steer(); },
    onStatus(what) {
      gpsStatus = what === 'denied' ? 'denied' : 'off';
      $('settings').hidden = false;
      render();
    }
  };

  $('icons').addEventListener('click', (e) => {
    const b = e.target.closest('.toilet');
    if (b) { chosen = b.dataset.id; update(); }
  });
  $('nearest').addEventListener('click', () => { chosen = null; update(); });
  $('go').addEventListener('click', () => {
    if (!main) return;
    chosen = main.t.id;
    route = { dest: main.t, line: null, at: 0 };
    findRoute();
  });
  $('stop').addEventListener('click', () => { route = null; chosen = null; update(); });
  $('recenter').addEventListener('click', () => {
    manual = null; look = null; zoom = ZOOM;
    if (tween) wake(); else map.jumpTo({ zoom, bearing: heading });
    render();
  });
  $('check').addEventListener('click', () => {
    if (main) location.href = Logic.mapsUrl(nameOf(main.t), main.t);
  });
  $('retry').addEventListener('click', () => refresh(true));
  $('settings').addEventListener('click', () => window.Android?.openSettings());
  function relayout() { measure(); radarKey = ''; if (tween) wake(); render(); }
  addEventListener('resize', relayout);
  const watcher = new ResizeObserver(relayout);
  watcher.observe($('top'));
  watcher.observe($('bottom'));

  document.documentElement.lang = T === texts('it') ? 'it' : 'en';
  $('recenter').setAttribute('aria-label', T.recenter);
  for (const id of ['go', 'check', 'stop', 'nearest', 'retry', 'settings']) $(id).textContent = T[id];
  update();
  // Ogni 15 secondi: nuovi dati se serve, e aperto/chiuso aggiornato.
  setInterval(() => { update(); refresh(false); }, 15000);
})();
