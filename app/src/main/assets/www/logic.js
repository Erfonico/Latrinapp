// Funzioni pure (usate dall'app e dai test).
(function (root) {
  const R = 6371000, rad = (d) => d * Math.PI / 180;

  function distance(a, b) {
    const dLat = rad(b.lat - a.lat), dLon = rad(b.lon - a.lon);
    const h = Math.sin(dLat / 2) ** 2 +
      Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(h));
  }

  const KINDS = { bar: 'Bar', cafe: 'Caffè', restaurant: 'Ristorante', fast_food: 'Fast food',
    pub: 'Pub', fuel: 'Distributore', library: 'Biblioteca', station: 'Stazione',
    mall: 'Centro commerciale', supermarket: 'Supermercato', museum: 'Museo' };

  // Da un elemento Overpass a un bagno; null se è privato o senza coordinate.
  function toToilet(el) {
    const t = el.tags || {};
    const lat = el.lat ?? el.center?.lat, lon = el.lon ?? el.center?.lon;
    if (lat == null || lon == null) return null;
    const own = t.amenity === 'toilets';
    const access = own ? t.access : t['toilets:access'];
    if (access === 'private' || access === 'no') return null;
    const place = KINDS[t.amenity] || KINDS[t.shop] || KINDS[t.tourism] || KINDS[t.railway] || 'Locale';
    const tags = [];
    const fee = own ? t.fee : t['toilets:fee'];
    if (fee === 'no') tags.push('Gratis');
    if (fee === 'yes') tags.push('A pagamento');
    if ((own ? t.wheelchair : t['toilets:wheelchair']) === 'yes') tags.push('Accessibile in carrozzina');
    if (access === 'customers') tags.push('Solo clienti');
    else if (!own && access !== 'yes') tags.push('Forse solo clienti: chiedi');
    if (own && t.opening_hours) tags.push('Orari: ' + t.opening_hours);
    return { id: el.type + el.id, lat, lon, own,
      name: t.name || (own ? 'Bagno pubblico' : place),
      kind: own ? 'Bagno pubblico' : 'Bagno in ' + place.toLowerCase(), tags };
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

  const api = { distance, toToilet, clampToBox, iconSize };
  if (typeof module !== 'undefined') module.exports = api; else root.Logic = api;
})(this);
