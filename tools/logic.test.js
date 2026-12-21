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
  assert.strictEqual(L.toToilet(el({ amenity: 'toilets', fee: 'no' })).tags[0], 'free');
  const bar = L.toToilet(el({ amenity: 'bar', toilets: 'yes' }));
  assert.strictEqual(bar.place, 'bar');
  assert.ok(bar.tags.includes('askCustomers'));
  assert.ok(L.toToilet(el({ amenity: 'bar' })).tags.includes('unconfirmed'));
  assert.strictEqual(L.toToilet(el({ amenity: 'bar', toilets: 'no' })), null);
});

test('percorso: punto più vicino, scarto e metri che restano', () => {
  const line = [[7, 45], [7, 45.001], [7.001, 45.001]];
  const r = L.along({ lat: 45.0005, lon: 7.0001 }, line);
  assert.strictEqual(r.index, 0);
  assert.ok(Math.abs(r.off - 7.9) < 0.5);
  assert.ok(Math.abs(r.left - (55.6 + 78.6)) < 1);
});

test('icona più grande avvicinandosi', () => {
  assert.strictEqual(L.iconSize(2000), 30);
  assert.strictEqual(L.iconSize(50), 68);
  assert.ok(L.iconSize(200) > L.iconSize(500));
});

test('aperto, chiuso o sconosciuto in base agli orari', () => {
  const OH = require('opening_hours');
  const at = { lat: 45, lon: 7 };
  const state = (hours, date) => L.openState(L.parseHours(hours, at, OH), date);
  const noon = new Date(2026, 11, 21, 12), night = new Date(2026, 11, 21, 23); // lunedì
  assert.strictEqual(state('24/7', night), true);
  assert.strictEqual(state('Mo-Fr 08:00-20:00', noon), true);
  assert.strictEqual(state('Mo-Fr 08:00-20:00', night), false);
  assert.strictEqual(state('Mo-Su 18:00-02:00', new Date(2026, 11, 22, 1)), true);
  assert.strictEqual(state('Mo-Fr 08:00-20:00; PH off', noon), true);
  assert.strictEqual(state('Mo-Sa,PH 08:00-20:00', noon), true);
  assert.strictEqual(state('quando capita', noon), null);
});

test('italiano sui telefoni in italiano, inglese sugli altri, stesse voci', () => {
  const texts = require('../app/src/main/assets/www/i18n.js');
  assert.strictEqual(texts('it-IT').open, 'Aperto');
  assert.strictEqual(texts('fr-FR').open, 'Open');
  assert.deepStrictEqual(Object.keys(texts('it')), Object.keys(texts('en')));
});

test('stima per tipo di locale quando mancano gli orari', () => {
  const at = (h, m = 0) => new Date(2026, 11, 21, h, m);
  assert.strictEqual(L.guessOpen('bar', at(10)), true);
  assert.strictEqual(L.guessOpen('bar', at(22)), false);
  assert.strictEqual(L.guessOpen('restaurant', at(16)), false);
  assert.strictEqual(L.guessOpen('restaurant', at(19)), true);
  assert.strictEqual(L.guessOpen('pub', at(1, 30)), true);
  assert.strictEqual(L.guessOpen('pub', at(3)), false);
  assert.strictEqual(L.guessOpen('fuel', at(3)), null);
});
