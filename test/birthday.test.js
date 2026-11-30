import test from 'node:test';
import assert from 'node:assert/strict';
import { birthdayCol, parseBirthday } from '../src/sheets.js';
import { birthdayKeysToday } from '../src/game.js';

test('parseBirthday: Vietnamese day/month order, with or without year', () => {
  assert.equal(parseBirthday('15/3'), '15/3');
  assert.equal(parseBirthday('05/09'), '5/9');
  assert.equal(parseBirthday('15/03/1998'), '15/3');
  assert.equal(parseBirthday('15-3-98'), '15/3');
  assert.equal(parseBirthday('1.12'), '1/12');
  assert.equal(parseBirthday('1998-03-15'), '15/3'); // ISO
  assert.equal(parseBirthday(' 29/2 '), '29/2');
});

test('parseBirthday: a date cell formatted as a number shows its serial', () => {
  assert.equal(parseBirthday('40909'), '1/1'); // 1/1/2012
  assert.equal(parseBirthday('40820'), '4/10'); // 4/10/2011, 89 days earlier
  assert.equal(parseBirthday('39184'), '12/4'); // the real Sheet shows this same cell as "12/04/2007" when formatted as a date
  assert.equal(parseBirthday(40820), '4/10');
});

test('parseBirthday: rejects empty, year-only and impossible dates', () => {
  for (const bad of ['', null, undefined, 'abc', '1989', '2008', '32/1', '0/5', '15/13', '31/4', '30/2', '15/3/19985']) {
    assert.equal(parseBirthday(bad), null, String(bad));
  }
});

test('birthdayCol finds the column by its header title', () => {
  assert.equal(birthdayCol(['STT', 'Emoji', 'Name', 'Họ tên', 'Sinh nhật']), 4);
  assert.equal(birthdayCol(['STT', 'Emoji', 'Name', 'Ngày sinh']), 3);
  assert.equal(birthdayCol(['STT', 'Emoji', 'Name', 'SINH NHAT']), 3);
  // the real Profile header (row 3)
  assert.equal(birthdayCol(['Rank', 'Emoji', 'Name', 'Namnoxe', 'Born', 'ID Lit', ' Game ', 'Win']), 4);
  assert.equal(birthdayCol(['STT', 'Emoji', 'Name', 'Points']), -1);
  assert.equal(birthdayCol(undefined), -1);
});

test('birthdayKeysToday uses Vietnam time (UTC+7)', () => {
  assert.deepEqual(birthdayKeysToday(Date.parse('2027-03-14T16:59:00Z')), ['14/3']); // 23:59 on 14/3 in Vietnam
  assert.deepEqual(birthdayKeysToday(Date.parse('2027-03-14T17:00:00Z')), ['15/3']); // 00:00 on 15/3 in Vietnam
});

test('29/2 birthdays are celebrated on 28/2 in non-leap years only', () => {
  assert.deepEqual(birthdayKeysToday(Date.parse('2027-02-28T05:00:00Z')), ['28/2', '29/2']);
  assert.deepEqual(birthdayKeysToday(Date.parse('2028-02-28T05:00:00Z')), ['28/2']);
  assert.deepEqual(birthdayKeysToday(Date.parse('2028-02-29T05:00:00Z')), ['29/2']);
});
