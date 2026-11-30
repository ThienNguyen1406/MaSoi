import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// public/js/theme.js is a plain browser script, so run it against a fake DOM with a fixed clock and URL.
const src = readFileSync(new URL('../public/js/theme.js', import.meta.url), 'utf8');
function seasonAt(iso, search = '') {
  const fixed = new Date(iso);
  const FakeDate = class extends Date { constructor(...a) { super(...(a.length ? a : [fixed])); } static now() { return fixed.getTime(); } };
  const root = { dataset: {} };
  const g = {
    Date: FakeDate, Intl, URLSearchParams, location: { search },
    document: { documentElement: root, querySelector: () => null, getElementById: () => null, addEventListener() {} },
    localStorage: { getItem: () => 'dark', setItem() {} }, matchMedia: () => ({ matches: false }), setInterval() {},
  };
  new Function(...Object.keys(g), src)(...Object.values(g));
  return root.dataset.season ?? '';
}
const SEASON = /const SEASON = '([^']*)'/.exec(src)[1];
const normal = { '30/4': 'april30', '2/9': 'september2' }[SEASON] ?? SEASON;

// Vietnam is UTC+7, so 00:00 on 30/4 in Vietnam is 17:00 UTC on 29/4.
test('30/4 theme turns on at 00:00 Vietnam time and off at the next 00:00', () => {
  assert.equal(seasonAt('2027-04-29T16:59:00Z'), normal);
  assert.equal(seasonAt('2027-04-29T17:00:00Z'), 'april30');
  assert.equal(seasonAt('2027-04-30T16:59:00Z'), 'april30');
  assert.equal(seasonAt('2027-04-30T17:00:00Z'), normal);
});

test('2/9 theme turns on at 00:00 Vietnam time and off at the next 00:00', () => {
  assert.equal(seasonAt('2027-09-01T16:59:00Z'), normal);
  assert.equal(seasonAt('2027-09-01T17:00:00Z'), 'september2');
  assert.equal(seasonAt('2027-09-02T17:00:00Z'), normal);
});

test('?date= and ?season= test hooks', () => {
  assert.equal(seasonAt('2027-01-10T00:00:00Z', '?date=30/4'), 'april30');
  assert.equal(seasonAt('2027-01-10T00:00:00Z', '?date=02/09'), 'september2');
  assert.equal(seasonAt('2027-01-10T00:00:00Z', '?season=2/9'), 'september2');
  assert.equal(seasonAt('2027-04-29T17:30:00Z', '?season=noel'), 'noel'); // ?season wins over the holiday
  assert.equal(seasonAt('2027-04-29T17:30:00Z', '?season='), '');
  assert.equal(seasonAt('2027-01-10T00:00:00Z', '?season=bogus'), normal);
});
