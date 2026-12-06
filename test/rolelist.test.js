import { test } from 'node:test';
import assert from 'node:assert/strict';
import { roleListText, roleTitle } from '../public/js/rolelist.js';

test('roleTitle: drops emoji and title-cases Vietnamese', () => {
  assert.equal(roleTitle('SÓI TRI 👁️‍🗨️'), 'Sói Tri');
  assert.equal(roleTitle('PHÓNG HỎA 🔥'), 'Phóng Hỏa');
  assert.equal(roleTitle('  dân   thường '), 'Dân Thường');
  assert.equal(roleTitle('ĐỨA TRẺ HOANG (SÓI)'), 'Đứa Trẻ Hoang (Sói)');
});

test('roleListText: group chat format, totals by quantity, each role once', () => {
  const text = roleListText([
    { name: 'SÓI TRI 👁️‍🗨️', faction: 'wolf', quantity: 1 },
    { name: 'SÓI LỬA 🔥', faction: 'wolf', quantity: 1 },
    { name: 'SÓI TRÙM', faction: 'wolf', quantity: 1 },
    { name: 'CUPID 💘', faction: 'solo', quantity: 1 },
    { name: 'DÂN THƯỜNG', faction: 'villager', quantity: 4 },
    { name: 'TIÊN TRI 🔮', faction: 'villager', quantity: 1 },
    { name: 'KẺ NGỐ 🤡', faction: 'neutral', quantity: 1 },
    { name: 'GẤU', faction: 'unknown', quantity: 1 },
    { name: 'BỎ', faction: 'villager', quantity: 0 },
  ]);
  assert.equal(text, [
    'BẢNG ROLE',
    '🔴 🐺SÓI (3)', 'Sói Tri - Sói Lửa - Sói Trùm',
    '🔵 ⚔️SOLO (1)', 'Cupid',
    '🟢 🌿 DÂN LÀNG (5)', 'Dân Thường - Tiên Tri',
    '🟡 👤 KHÁC (2)', 'Kẻ Ngố - Gấu',
  ].join('\n'));
  assert.equal(roleListText([]), 'BẢNG ROLE');
});
