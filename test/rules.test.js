import test from 'node:test';
import assert from 'node:assert/strict';
import { parseRules } from '../src/sheets.js';

// Shaped like the real "Rules (1)" tab: header row, rules, then rows that only carry a pre-filled STT.
const sheet = [
  ['STT', 'LUẬT', 'HÌNH THỨC', 'BIỆN PHÁP XỬ LÝ'],
  ['1', 'Ban đêm 🌑 thực hiện chức năng nhanh chóng.', 'Game Ma Sói'],
  ['5', 'Không AFK, treo máy.  ', 'Game Ma Sói', 'Chú ý sức khoẻ trước khi chơi '],
  ['15', 'Không bàn về game khác trong Box tổng', 'Sinh hoạt chung'],
  ['16', 'Không chèn mic', '', 'Mỗi người 2 lần mic'],
  ['24'],
  ['25', ''],
];

test('parseRules keeps rules with text, trims cells, skips pre-numbered empty rows', () => {
  assert.deepEqual(parseRules(sheet), [
    { no: '1', text: 'Ban đêm 🌑 thực hiện chức năng nhanh chóng.', group: 'Game Ma Sói', note: '' },
    { no: '5', text: 'Không AFK, treo máy.', group: 'Game Ma Sói', note: 'Chú ý sức khoẻ trước khi chơi' },
    { no: '15', text: 'Không bàn về game khác trong Box tổng', group: 'Sinh hoạt chung', note: '' },
    { no: '16', text: 'Không chèn mic', group: 'Sinh hoạt chung', note: 'Mỗi người 2 lần mic' }, // empty group → the one above
  ]);
});

test('parseRules handles an empty or header-only tab', () => {
  assert.deepEqual(parseRules(undefined), []);
  assert.deepEqual(parseRules([['STT', 'LUẬT']]), []);
  assert.deepEqual(parseRules([['STT', 'LUẬT'], ['', 'Luật không số']]), [{ no: '1', text: 'Luật không số', group: 'Luật chung', note: '' }]);
});
