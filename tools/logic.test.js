const test = require('node:test');
const assert = require('node:assert');
const L = require('../app/src/main/assets/www/logic.js');

test('distanza: un millesimo di grado di latitudine sono circa 111 m', () => {
  const d = L.distance({ lat: 45, lon: 7 }, { lat: 45.001, lon: 7 });
  assert.ok(Math.abs(d - 111.2) < 1);
});

test('bagni privati esclusi, locali inclusi', () => {
  const el = (tags) => ({ type: 'node', id: 1, lat: 45, lon: 7, tags });
  assert.strictEqual(L.toToilet(el({ amenity: 'toilets', access: 'private' })), null);
  assert.strictEqual(L.toToilet(el({ amenity: 'toilets', fee: 'no' })).tags[0], 'Gratis');
  const bar = L.toToilet(el({ amenity: 'bar', toilets: 'yes' }));
  assert.strictEqual(bar.kind, 'Bagno in bar');
  assert.ok(bar.tags.includes('Forse solo clienti: chiedi'));
});

test('icona fuori mappa fermata sul bordo, nella stessa direzione', () => {
  const p = L.clampToBox({ x: 200, y: 500 }, { x: 300, y: -300 }, { left: 40, right: 360, top: 100, bottom: 700 });
  assert.deepStrictEqual(p, { x: 250, y: 100, outside: true });
});

test('icona più grande avvicinandosi', () => {
  assert.strictEqual(L.iconSize(2000), 30);
  assert.strictEqual(L.iconSize(50), 68);
  assert.ok(L.iconSize(200) > L.iconSize(500));
});
