// Funzioni pure (usate dall'app e dai test).
(function (root) {
  const R = 6371000, rad = (d) => d * Math.PI / 180;

  function distance(a, b) {
    const dLat = rad(b.lat - a.lat), dLon = rad(b.lon - a.lon);
    const h = Math.sin(dLat / 2) ** 2 +
      Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(h));
  }

  const PLACES = ['bar', 'cafe', 'restaurant', 'fast_food', 'pub', 'fuel', 'library', 'station',
    'mall', 'supermarket', 'museum'];

  // Da un elemento Overpass a un bagno; null se è privato o senza coordinate.
  // Non contiene testi tradotti: quelli si scelgono quando si disegna.
  function toToilet(el) {
    const t = el.tags || {};
    const lat = el.lat ?? el.center?.lat, lon = el.lon ?? el.center?.lon;
    if (lat == null || lon == null) return null;
    const own = t.amenity === 'toilets';
    const access = own ? t.access : t['toilets:access'];
    if (access === 'private' || access === 'no' || (!own && t.toilets === 'no')) return null;
    const place = [t.amenity, t.shop, t.tourism, t.railway].find((v) => PLACES.includes(v)) || 'other';
    const tags = [];
    const fee = own ? t.fee : t['toilets:fee'];
    if (fee === 'no') tags.push('free');
    if (fee === 'yes') tags.push('paid');
    if ((own ? t.wheelchair : t['toilets:wheelchair']) === 'yes') tags.push('wheelchair');
    if (access === 'customers') tags.push('customers');
    // Bar e simili senza il dato "toilets=yes": il bagno è probabile ma non certo.
    if (!own && t.toilets !== 'yes') tags.push('unconfirmed');
    else if (!own && access !== 'yes' && access !== 'customers') tags.push('askCustomers');
    const hours = (own ? t.opening_hours : t['toilets:opening_hours'] || t.opening_hours) || null;
    return { id: el.type + el.id, lat, lon, own, place, tags, hours, name: t.name || null };
  }

  // Toglie festivi e vacanze scolastiche, che richiedono di sapere il paese.
  function withoutHolidays(hours) {
    return hours.split(';')
      .map((r) => r.trim().replace(/\b(PH|SH)\s*,\s*|\s*,\s*(PH|SH)\b/g, ''))
      .filter((r) => r && !/^(PH|SH)\b/.test(r))
      .join('; ');
  }

  // Lettore degli orari OpenStreetMap; null se il testo non è comprensibile.
  function parseHours(hours, at, OpeningHours) {
    const where = { lat: at.lat, lon: at.lon };
    for (const text of [hours, withoutHolidays(hours)]) {
      if (!text) continue;
      try { return new OpeningHours(text, where); } catch (e) { /* si prova senza festivi */ }
    }
    return null;
  }

  // true aperto, false chiuso, null non si sa.
  function openState(parsed, date) {
    if (!parsed || parsed.getUnknown(date)) return null;
    return parsed.getState(date);
  }

  // Punto del percorso più vicino a "p": segmento, punto, scarto e metri che restano.
  // "line" è una lista di coppie [lon, lat].
  function along(p, line) {
    const k = Math.cos(rad(p.lat));
    const flat = ([lon, lat]) => ({ x: (lon - p.lon) * k, y: lat - p.lat });
    const geo = ([lon, lat]) => ({ lon, lat });
    let best = null;
    for (let i = 0; i < line.length - 1; i++) {
      const a = flat(line[i]), b = flat(line[i + 1]);
      const dx = b.x - a.x, dy = b.y - a.y;
      const t = Math.max(0, Math.min(1, -(a.x * dx + a.y * dy) / (dx * dx + dy * dy || 1)));
      const off = Math.hypot(a.x + dx * t, a.y + dy * t);
      if (!best || off < best.off) {
        best = { off, index: i, point: [line[i][0] + (line[i + 1][0] - line[i][0]) * t,
          line[i][1] + (line[i + 1][1] - line[i][1]) * t] };
      }
    }
    let left = 0, from = best.point;
    for (const to of line.slice(best.index + 1)) { left += distance(geo(from), geo(to)); from = to; }
    return { index: best.index, point: best.point, off: distance(p, geo(best.point)), left };
  }

  // Fasce tipiche, usate solo quando OpenStreetMap non dice gli orari.
  // Minuti dalla mezzanotte; una fine oltre 1440 arriva al giorno dopo.
  const h = (from, to) => [from * 60, to * 60];
  const TYPICAL = { bar: [h(7, 20)], cafe: [h(7, 20)], restaurant: [h(12, 15), h(19, 23)],
    fast_food: [h(11, 24)], pub: [h(17, 26)] };

  // true o false secondo il tipo di locale; null se non si fanno stime.
  function guessOpen(place, date) {
    if (!TYPICAL[place]) return null;
    const m = date.getHours() * 60 + date.getMinutes();
    return TYPICAL[place].some(([from, to]) => (m >= from && m < to) || m + 1440 < to);
  }

  // Ricerca del locale su Google Maps, centrata sul punto.
  function mapsUrl(name, at) {
    return `https://www.google.com/maps/search/${encodeURIComponent(name)}/@${at.lat},${at.lon},18z`;
  }

  // Più sei vicino, più l'icona è grande: 30 px da 800 m, 68 px sotto i 100 m.
  function iconSize(metres) {
    const k = Math.min(1, Math.max(0, (800 - metres) / 700));
    return Math.round(30 + 38 * k);
  }

  const api = { distance, toToilet, parseHours, openState, guessOpen, mapsUrl, along, iconSize };
  if (typeof module !== 'undefined') module.exports = api; else root.Logic = api;
})(this);
