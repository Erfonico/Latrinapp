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

  // Punto sul bordo del riquadro, sulla linea che va da "from" verso "to".
  function clampToBox(from, to, box) {
    let s = 1;
    const dx = to.x - from.x, dy = to.y - from.y;
    if (to.x < box.left) s = Math.min(s, (box.left - from.x) / dx);
    if (to.x > box.right) s = Math.min(s, (box.right - from.x) / dx);
    if (to.y < box.top) s = Math.min(s, (box.top - from.y) / dy);
    if (to.y > box.bottom) s = Math.min(s, (box.bottom - from.y) / dy);
    return { x: from.x + dx * s, y: from.y + dy * s, outside: s < 1 };
  }

  // Più sei vicino, più l'icona è grande: 30 px da 800 m, 68 px sotto i 100 m.
  function iconSize(metres) {
    const k = Math.min(1, Math.max(0, (800 - metres) / 700));
    return Math.round(30 + 38 * k);
  }

  const api = { distance, toToilet, parseHours, openState, clampToBox, iconSize };
  if (typeof module !== 'undefined') module.exports = api; else root.Logic = api;
})(this);
