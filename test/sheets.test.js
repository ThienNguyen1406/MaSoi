import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  base64url, signJwt, normName, normFileName, factionFromLabel, vnDateTime, safeText,
  buildResultRows, scanResults, findProfileRow, parseRolesSheet, syncSession, freeProfileRows,
  factionFromFileName, titleFromFileName, autoImport, resolveTabTitle, mergeHandbookRoles,
} from '../src/sheets.js';
import { csvCell, toCsv, exportCsv } from '../src/export.js';

test('freeProfileRows fills B:C gaps first, then rows after the last player (row 4 = index 0)', () => {
  const rows = [['🍓', 'A'], ['', ''], ['🍋', 'B'], []];
  assert.deepEqual(freeProfileRows(rows, 3), [5, 7, 8]);
  assert.deepEqual(freeProfileRows([], 1), [4]);
});

test('findProfileRow matches sheet rows without emoji via the ❔ placeholder', () => {
  assert.equal(findProfileRow([['🍓', 'A'], ['', 'Nghĩa']], '❔', 'Nghĩa'), 5);
  assert.equal(findProfileRow([['🍓', 'A']], '❔', 'A'), 0);
});

const fromB64url = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

test('csv escaping', () => {
  assert.equal(csvCell('abc'), 'abc');
  assert.equal(csvCell('a,b'), '"a,b"');
  assert.equal(csvCell('say "hi"'), '"say ""hi"""');
  assert.equal(csvCell('l1\nl2'), '"l1\nl2"');
  assert.equal(csvCell(null), '');
  assert.equal(csvCell(-3), '-3');
  assert.equal(csvCell('=HYPERLINK("x")'), '"\'=HYPERLINK(""x"")"');
  assert.equal(toCsv([['Tên', 'Sói 🐺']]), '﻿Tên,Sói 🐺\r\n');
});

test('exportCsv: headers, BOM, 400', async () => {
  const env = { DB: { prepare: () => ({ all: async () => ({ results: [{ id: 1, emoji: '🐺', suffix: 1, name: 'An, B', locked: 0, created_at: 0 }] }) }) } };
  const res = await exportCsv(env, 'players');
  assert.equal(res.headers.get('content-type'), 'text/csv; charset=utf-8');
  assert.match(res.headers.get('content-disposition'), /^attachment; filename="ma-soi-players-\d{4}-\d\d-\d\d\.csv"$/);
  const bytes = new Uint8Array(await res.arrayBuffer());
  assert.deepEqual([...bytes.slice(0, 3)], [0xef, 0xbb, 0xbf]);
  assert.match(new TextDecoder().decode(bytes), /^﻿?Mã,Biểu tượng,Hậu tố,Tên,Khóa,Ngày tạo\r\n1,🐺,1,"An, B",Không,/);
  assert.equal((await exportCsv(env, 'nope')).status, 400);
  assert.equal((await exportCsv(env, 'toString')).status, 400);
});

test('base64url', () => {
  assert.equal(base64url('\xff\xfe'), 'w7_Dvg'); // utf-8 of ÿþ, uses - _ and no padding
  assert.equal(base64url(new Uint8Array([251, 255])), '-_8');
});

test('JWT RS256 signs and verifies (escaped \\n PEM)', async () => {
  const { privateKey, publicKey } = await crypto.subtle.generateKey(
    { name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
  const der = new Uint8Array(await crypto.subtle.exportKey('pkcs8', privateKey));
  const b64 = btoa(String.fromCharCode(...der)).match(/.{1,64}/g).join('\\n'); // as pasted into a secret
  const pem = `-----BEGIN PRIVATE KEY-----\\n${b64}\\n-----END PRIVATE KEY-----\\n`;
  const jwt = await signJwt('sa@x.iam.gserviceaccount.com', pem, 1000);
  const [h, c, s] = jwt.split('.');
  assert.deepEqual(JSON.parse(new TextDecoder().decode(fromB64url(h))), { alg: 'RS256', typ: 'JWT' });
  const claims = JSON.parse(new TextDecoder().decode(fromB64url(c)));
  assert.equal(claims.iss, 'sa@x.iam.gserviceaccount.com');
  assert.equal(claims.aud, 'https://oauth2.googleapis.com/token');
  assert.equal(claims.exp - claims.iat, 3600);
  assert.match(claims.scope, /spreadsheets/);
  assert.match(claims.scope, /drive\.readonly/);
  assert.ok(await crypto.subtle.verify('RSASSA-PKCS1-v1_5', publicKey, fromB64url(s), new TextEncoder().encode(`${h}.${c}`)));
});

test('name normalization', () => {
  assert.equal(normName('SÓI TRI 👁️‍🗨️'), 'SÓI TRI');
  assert.equal(normName('  Sói   Con 🐺 '), 'SÓI CON');
  assert.equal(normFileName('A1 - TẠP HOÁ.png'), 'TẠP HOÁ');
  assert.equal(normFileName('B12 - sói tri 👁️.JPG'), 'SÓI TRI');
  assert.equal(factionFromLabel('Phe Sói'), 'wolf');
  assert.equal(factionFromLabel(' phe đặc biệt '), 'neutral');
  assert.equal(factionFromLabel('Phe Không rõ'), 'unknown');
  assert.equal(factionFromLabel('???'), null);
});

test('mergeHandbookRoles: gộp theo tên, field sau chỉ ghi đè khi không rỗng', () => {
  const a = [{ name: 'BẢO VỆ 🛡️', how: 'cũ', faction: 'Phe Dân Làng' }];
  const b = [{ name: 'BẢO VỆ 🛡️', how: 'mới', mvp: '1 MVP' }];
  const m = mergeHandbookRoles(a, b);
  assert.equal(m.length, 1);
  assert.equal(m[0].how, 'mới');
  assert.equal(m[0].faction, 'Phe Dân Làng');
  assert.equal(m[0].mvp, '1 MVP');
});

test('resolveTabTitle: khớp tên tab (không phân biệt hoa thường)', () => {
  const titles = ['Profile', 'Main', 'Winter Season - 2026'];
  assert.equal(resolveTabTitle('Main', titles), 'Main');
  assert.equal(resolveTabTitle('main', titles), 'Main');
  assert.throws(() => resolveTabTitle('Không có', titles), /Tab hiện có:/);
});

test('resolveTabTitle: Main → ROLE khi sheet không có tab Main', () => {
  const titles = ['THÔNG TIN NGƯỜI CHƠI', 'ROLE', 'Winter Season - 2026'];
  assert.equal(resolveTabTitle('Main', titles), 'ROLE');
});

test('autoImport: imports on every cron run once configured', async () => {
  const env = { SHEET_ID: 'x', GOOGLE_SA_EMAIL: 'a', GOOGLE_SA_KEY: 'k',
    DB: { prepare: () => ({ first: async () => ({}), bind: () => ({ run: async () => {} }) }) } };
  assert.deepEqual(await autoImport({ DB: {} }), { skipped: 'not configured' });
  const r = await autoImport(env); // the fake key fails before any network call
  assert.equal(r.skipped, undefined);
  assert.ok(r.roles.error && r.players.error);
});

test('Drive-only cards: faction from file prefix, display title', () => {
  assert.equal(factionFromFileName('S12 - SÓI CON.png'), 'wolf');
  assert.equal(factionFromFileName('D12 - NGUYỆT NỮ.png'), 'villager');
  assert.equal(factionFromFileName('C3 - SÁT THỦ.png'), 'solo');
  assert.equal(factionFromFileName('A1 - TẠP HOÁ.png'), 'neutral');
  assert.equal(factionFromFileName('B8 - BỢM RƯỢU.png'), 'unknown');
  assert.equal(factionFromFileName('E1 - CON L.png'), 'unknown');
  assert.equal(titleFromFileName('B8 - BỢM RƯỢU.png'), 'BỢM RƯỢU');
});

test('vnDateTime / safeText', () => {
  assert.equal(vnDateTime(Date.UTC(2026, 10, 23, 20, 5, 9)), '24/11/2026 03:05:09');
  assert.equal(safeText('=1+1'), "'=1+1");
  assert.equal(safeText('An'), 'An');
});

const SEASON_HEAD = ['Player', 'Role', 'Team', 'Day', 'Match ID', 'Win', 'MVP', 'BONUS', 'XÁC SỐNG 🧟', 'THẨM PHÁN ⚖️', 'COUPLE 💞', 'PHẢN BỘI 🫥', 'HỒI SINH'];

test('buildResultRows: final role, left player, flags', () => {
  const session = { id: 7, started_at: Date.UTC(2026, 0, 2, 13, 0, 0), ended_at: 1, winner_faction: 'wolf', mvp_player_id: 2 };
  const members = [
    { player_id: 1, status: 'left', life: 'alive', name: 'An' },
    { player_id: 2, status: 'approved', life: 'revived', name: 'Bình', bonus: 1, judge: 1 },
    { player_id: 3, status: 'approved', life: 'dead', name: 'Chi', bonus: 1 },
    { player_id: 4, status: 'pending', life: 'alive', name: 'Dũng' },
  ];
  const assignments = [
    { player_id: 1, role_name: 'Tiên Tri', role_faction: 'villager', active: 0 },
    { player_id: 2, role_name: 'Tiên Tri', role_faction: 'villager', active: 0 },
    { player_id: 2, role_name: 'Dân Làng', role_faction: 'villager', active: 0 },
    { player_id: 3, role_name: 'Dân Làng', role_faction: 'villager', active: 0 },
    { player_id: 3, role_name: 'Sói Con', role_faction: 'wolf', active: 1 },
    { player_id: 2, role_name: 'Thợ Săn', role_faction: 'villager', active: 0 }, // last inactive after none active
  ];
  const rows = buildResultRows({ session, members, assignments, winners: [{ player_id: 3 }] }, 42, SEASON_HEAD);
  assert.equal(rows.length, 3);
  assert.ok(rows.every((r) => r.length === 17 && r[4] === 42 && r[3] === '02/01/2026 20:00:00'));
  assert.ok(rows.every((r) => r.slice(13).every((c) => c === ''))); // N:Q blank (no extra fields, old notes wiped)
  assert.deepEqual(rows[0].slice(0, 3), ['An', 'Tiên Tri', 'Phe Dân Làng']);
  assert.deepEqual(rows[1].slice(5, 8), ['FALSE', 'TRUE', 'TRUE']); // F Win, G MVP, H BONUS
  assert.deepEqual(rows[1].slice(8, 12), ['FALSE', 'TRUE', 'FALSE', 'FALSE']); // I Xác sống (GM), J THẨM PHÁN (web), K Couple, L Phản bội
  assert.deepEqual([rows[0][7], rows[2][7], rows[2][9]], ['FALSE', 'TRUE', 'FALSE']); // several Bonus players; Thẩm Phán only where ticked
  assert.equal(rows[1][1], 'Thợ Săn');
  assert.equal(rows[1][12], 'TRUE'); // M HỒI SINH
  assert.deepEqual([rows[2][1], rows[2][2], rows[2][5], rows[2][12]], ['Sói Con', 'Phe Sói', 'TRUE', 'FALSE']);
  // History has no PHẢN BỘI column: HỒI SINH moves to L
  const hist = buildResultRows({ session, members, assignments, winners: [] }, 42, SEASON_HEAD.filter((h) => !h.startsWith('PHẢN')));
  assert.deepEqual([hist[1][11], hist[1][12]], ['TRUE', '']);
  // couple flag → COUPLE column (K), only for the flagged member
  const cp = buildResultRows({ session, members: members.map((m) => ({ ...m, couple: m.player_id === 2 ? 1 : 0 })), assignments, winners: [] }, 42, SEASON_HEAD);
  assert.deepEqual([cp[0][10], cp[1][10]], ['FALSE', 'TRUE']);
  // revived then died again: still ticked
  const again = buildResultRows({ session, members, assignments, winners: [], revived: [{ player_id: 3 }] }, 42, SEASON_HEAD);
  assert.deepEqual([again[0][12], again[2][12]], ['FALSE', 'TRUE']);
  assert.throws(() => buildResultRows({ session, members, assignments, winners: [] }, 42, []), /Player/);
});

test('scanResults: finds a game rows by Day (start time) + reads Match IDs / findProfileRow', async () => {
  const ms = Date.UTC(2026, 10, 24, 15, 3, 46, 789); // 22:03:46 in Vietnam
  const day = 46350.919282407405; // what Sheets stores for "24/11/2026 22:03:46"
  const vals = [SEASON_HEAD, ['a', '', '', 46349.9950231, 33], ['b', '', '', day, 34], ['c', '', '', '', 'x'], ['d', '', '', day, 34], ['e', '', '', day + 1 / 86400, 35]];
  assert.deepEqual(scanResults(vals, ms), { maxMatchId: 35, existing: [{ row: 3, matchId: 34 }, { row: 5, matchId: 34 }] });
  assert.deepEqual(scanResults([SEASON_HEAD], ms), { maxMatchId: 0, existing: [] });
  assert.throws(() => scanResults([['Player']], ms), /Match ID/);
  const { lastPlayerRow } = await import('../src/sheets.js');
  // rows 4-5 only hold unchecked checkboxes: the table ends at row 3
  assert.equal(lastPlayerRow([SEASON_HEAD, ['a', 'x'], ['b'], ['', '', '', '', '', false], ['', '', '', '', '', false]]), 3);
  assert.equal(findProfileRow([['🐺', 'An'], [], ['🦊', ' Bình ']], '🦊', 'Bình'), 6);
  assert.equal(findProfileRow([['🐺', 'An']], '🐺', 'Bình'), 0);
});

test('parseRolesSheet', () => {
  const roles = parseRolesSheet([
    ['STT', 'Role', 'Name', 'Faction', 'Cách chơi', 'Chức năng', 'Nội tại', 'Lưu ý', 'Độ khó', 'Loại hoạt động'],
    ['1', 'SÓI TRI 👁️‍🗨️', 'x', 'Phe Sói', 'Chơi A', '', 'Nội B', 'Lưu C', 'Dễ', 'Linh hoạt (đêm + ngày)'],
    ['2', '', '', 'Phe Sói'],
    ['3', 'TẠP HOÁ', '', 'Phe Dân Làng', '', '', '', '', '#N/A', 'Ban đêm'],
  ]);
  assert.deepEqual(roles, [
    { name: 'SÓI TRI 👁️‍🗨️', faction: 'wolf', description: 'Chơi A\n\nNội B\n\nLưu C', difficulty: 'Dễ', timing: 'Linh hoạt' },
    { name: 'TẠP HOÁ', faction: 'villager', description: '', difficulty: '', timing: 'Ban đêm' },
  ]);
});

test('missing config -> job failed, no throw', async () => {
  const calls = [];
  const env = { DB: { prepare: (sql) => ({ bind: (...a) => ({ run: async () => calls.push([sql, a]) }) }) } };
  const r = await syncSession(env, 5);
  assert.deepEqual(r, { ok: false, error: 'Chưa cấu hình Google Sheets' });
  assert.match(calls.at(-1)[0], /status='failed', attempts=attempts\+1/);
  assert.deepEqual(calls.at(-1)[1].slice(0, 2), ['session:5', 'Chưa cấu hình Google Sheets']);
});

test('Cave and Nguyệt Nữ map to one card name', async () => {
  const { cardName, normFileName } = await import('../src/sheets.js');
  assert.equal(cardName('CAVE 💃'), 'Nguyệt Nữ/ Cave');
  assert.equal(cardName(normFileName('D12 - NGUYỆT NỮ.png')), 'Nguyệt Nữ/ Cave');
  assert.equal(cardName('SAY RƯỢU 🍺'), 'Bợm Rượu/ Say Rượu');
  assert.equal(cardName(normFileName('B3 - BỢM RƯỢU.png')), 'Bợm Rượu/ Say Rượu');
  assert.equal(cardName('TIÊN TRI'), 'TIÊN TRI');
});

test('parseProfileBoard: numbers, sort, and no private columns', async () => {
  const { parseProfileBoard } = await import('../src/sheets.js');
  const header = ['Rank', 'Emoji', 'Name', 'Name', 'Born', 'ID Lit', ' Game ', 'Win', 'Win rate', ' MVP ', ' Bonus ', ' AFK ', ' Points ', 'Achievement', 'Strengths', 'Style', 'Favorite Role'];
  const b = parseProfileBoard([
    ['23/11/2026'], header,
    ['2', '🍓', 'Ngọc Kem', 'Lê Thị A', '11/01/2003', '123', '  19 ', '  6 ', '26,33%', '  4 ', '  1 ', '  - ', '  28 ', '', 'Lôi kéo', '', 'PHÙ THUỶ'],
    ['1', '🥥', 'Dazieo', 'Trương Văn B', '06/01/2002', '456', '  28 ', '  9 ', '27,67%', '  2 ', '  4 ', '  - ', '  36 '],
    ['', '', '', '', '', '', '', '', '', '', '', '', ''],
  ]);
  assert.equal(b.asOf, '23/11/2026');
  assert.deepEqual(b.players.map((p) => p.name), ['Dazieo', 'Ngọc Kem']);
  assert.equal(b.players[1].winRate, 26.33);
  assert.equal(b.players[0].afk, 0);
  assert.equal(b.players[0].points, 35.5); // 28×0,5 + 9×1,5 + 2×2 + 4
  assert.equal(b.players[1].points, 27.5); // 19×0,5 + 6×1,5 + 4×2 + 1
  assert.deepEqual(b.players.map((p) => p.rank), [1, 2]);
  assert.equal(b.players[1].favoriteRole, 'PHÙ THUỶ');
  const json = JSON.stringify(b);
  for (const secret of ['Lê Thị A', '11/01/2003', '456']) assert.ok(!json.includes(secret), secret);
});

test('pointsOf: league formula incl. AFK penalty and shared ranks', async () => {
  const { pointsOf, parseProfileBoard } = await import('../src/sheets.js');
  assert.equal(pointsOf({ game: 10, win: 4, mvp: 1, bonus: 2, afk: 1 }), 5 + 6 + 2 + 2 - 2);
  const H = ['Rank', 'Emoji', 'Name', 'Game', 'Win', 'Win rate', 'MVP', 'Bonus', 'AFK'];
  const b = parseProfileBoard([[''], H, ['', 'a', 'A', '2', '0', '', '', '', ''], ['', 'b', 'B', '2', '0', '', '', '', ''], ['', 'c', 'C', '0', '0', '', '', '', '']]);
  assert.deepEqual(b.players.map((p) => [p.name, p.rank, p.points]), [['A', 1, 1], ['B', 1, 1], ['C', 3, 0]]);
});

test('Hóa Sói: transformed player is written as Sói Con / Phe Sói and wins with the wolves', () => {
  const session = { id: 9, started_at: Date.UTC(2026, 10, 23, 13), mvp_player_id: 1, bonus_player_id: null };
  const members = [{ player_id: 1, status: 'approved', life: 'alive', name: 'Wolf' }, { player_id: 2, status: 'approved', life: 'alive', name: 'Turned' }];
  const assignments = [
    { player_id: 1, role_name: 'SÓI BĂNG', role_faction: 'wolf', active: 1 },
    { player_id: 2, role_name: 'TIÊN TRI', role_faction: 'villager', active: 0 }, // ended: transformed
    { player_id: 2, role_name: 'SÓI CON 🐺', role_faction: 'wolf', active: 1 },
  ];
  const rows = buildResultRows({ session, members, assignments, winners: [{ player_id: 1 }, { player_id: 2 }] }, 7, SEASON_HEAD);
  assert.deepEqual(rows[1].slice(0, 3), ['Turned', 'SÓI CON 🐺', 'Phe Sói']);
  assert.equal(rows[1][5], 'TRUE'); // Win
});

test('parseAllStars: header-mapped columns, tiers, numbers, no-emoji marks', async () => {
  const { parseAllStars } = await import('../src/sheets.js');
  const hall = parseAllStars([
    ['GIẢI ĐẤU MA SÓI LÀNG BÉO\nALL-STARS\n(Tháng 3.2026 - Tháng 10.2026)'],
    ['30/11/2026'],
    ['Honorary ', 'Rank', 'Level', 'Emoji', 'Nickname', ' Game ', 'Win', 'Win rate', ' MVP ', ' Bonus ', ' Points ', 'Best rank', 'Achievement'],
    ['HUYỀN THOẠI', '1', 'HUYỀN THOẠI', '🥥', 'Dazieo', '  144 ', '  29 ', '49,10%', '  13 ', '  8 ', '  150 ', ' Á quân Mùa Hạ 2026 '],
    ['', '69', '', '#', 'Cá Luộc', '  20 ', '  6 ', '19,33%', '  1 ', '  - ', '  21 ', '#VALUE!', 'Chúa tể ngôn từ'],
    ['', '70', '', '', '', '1'],
  ]);
  assert.equal(hall.asOf, '30/11/2026');
  assert.equal(hall.players.length, 2);
  assert.deepEqual(hall.players[0], { tier: 'HUYỀN THOẠI', rank: 1, emoji: '🥥', name: 'Dazieo', game: 144, win: 29, winRate: '49,10%', mvp: 13, bonus: 8, points: 150, topRank: 'Á quân Mùa Hạ 2026', achievement: '' });
  assert.deepEqual([hall.players[1].tier, hall.players[1].emoji, hall.players[1].bonus, hall.players[1].achievement, hall.players[1].topRank], ['', '❔', 0, 'Chúa tể ngôn từ', '']);
  // the column used to be called "Top rank"
  assert.equal(parseAllStars([[''], [''], ['Nickname', 'Top rank'], ['Dazieo', 'Á quân']]).players[0].topRank, 'Á quân');
  // older layout: private full name / Born / ID Lit columns, nickname in the last "Name" column; private cells never leak
  const old = parseAllStars([[''], [''], ['Honorary ', '', 'Rank', 'Name', 'Born', 'ID Lit', 'Emoji', 'Name', ' Game '],
    ['HUYỀN THOẠI', 'HUYỀN THOẠI', '1', 'Phạm Văn A', '02/10/1990', '6379953767', '🤡', 'Ông Chú', '  179 ']]);
  assert.deepEqual([old.players[0].name, old.players[0].game, old.players[0].rank], ['Ông Chú', 179, 1]);
  for (const secret of ['Phạm Văn A', '02/10/1990', '6379953767']) assert.ok(!JSON.stringify(old).includes(secret), secret);
});

test('lastFilledRow: last row with any content, counting from row 2', async () => {
  const { lastFilledRow } = await import('../src/sheets.js');
  assert.equal(lastFilledRow([]), 1);
  assert.equal(lastFilledRow([['a'], [], [''], ['', 'x'], []]), 5);
  assert.equal(lastFilledRow([[' '], ['b']]), 3);
});

test('formulaColumnGroups: contiguous formula columns of a Profile row', async () => {
  const { formulaColumnGroups } = await import('../src/sheets.js');
  // A, G:K, M:N are formulas (real Profile layout); B:C are names, L is manual AFK
  const row = ['=A151+1', '🥥', 'Dazieo', 'x', '', '', '=countif()', '=countifs()', '=IF()', '=c()', '=c()', '', '=G*0,5', '=x', 'text'];
  assert.deepEqual(formulaColumnGroups(row), [[0, 0], [6, 10], [12, 13]]);
  assert.deepEqual(formulaColumnGroups([]), []);
});

test('parseHowTo: intro lines, section title, glossary header and terms, with Sheet rows', async () => {
  const { parseHowTo } = await import('../src/sheets.js');
  const how = parseHowTo([
    ['Có 2 buổi chính:'],
    ['Ban đêm 🌚: …'],
    [],
    ['', 'GIẢI THÍCH TỪ NGỮ MA SÓI'],
    ['', 'Từ khóa', 'Giải nghĩa ngắn gọn'],
    ['', 'Vote', 'Bỏ phiếu'],
    ['', 'AFK', 'Rời phòng'],
  ]);
  // rows are the Sheet's 1-based rows, so the GM editor can write back to the right one
  assert.deepEqual(how.intro, [{ row: 1, text: 'Có 2 buổi chính:' }, { row: 2, text: 'Ban đêm 🌚: …' }]);
  assert.deepEqual(how.sections, [{ row: 4, title: 'GIẢI THÍCH TỪ NGỮ MA SÓI', head: { row: 5, k: 'Từ khóa', v: 'Giải nghĩa ngắn gọn' },
    terms: [{ row: 6, k: 'Vote', v: 'Bỏ phiếu' }, { row: 7, k: 'AFK', v: 'Rời phòng' }] }]);
});

test('parseHandbook: Main tab → handbook records, by header title, with catalog images', async () => {
  const { parseHandbook } = await import('../src/sheets.js');
  const head = ['STT', 'Role', 'Namnoxe', 'Faction', 'Cách chơi', 'Chức năng', 'Nội tại', 'Lưu ý', 'Difficult', 'Top MVP', 'Best Winrate',
    'Achievement', 'Độ khó', 'Tần suất xuất hiện', 'Loại hoạt động', 'Bản chất', 'Title (most MVP)'];
  const roles = parseHandbook([head,
    ['', 'BẢO VỆ 🛡️', 'x', 'Phe Dân Làng', 'Mỗi đêm chọn 1 người.', 'Bảo vệ 1 người.', '', 'Được bảo vệ bản thân.', '1',
      '🥇 Lowkey — 1 MVP', 'Sói Péo (1 MVP / 8 trận)', ' ', 'Rất dễ', 'Cao', 'Linh hoạt (đêm + ngày)', 'Hỗ trợ', 'Thần Hộ Vệ🛡️'],
    ['', 'HẮC TINH ⚫', '', 'Phe Không rõ', '#N/A'],
    ['', '', '', 'Phe Sói'],
  ], new Map([['BẢO VỆ', 'https://drive.google.com/thumbnail?id=abc&sz=w800']]));
  assert.equal(roles.length, 2);
  assert.deepEqual(roles[0], {
    name: 'BẢO VỆ 🛡️', faction: 'Phe Dân Làng', f: 'dan', img: 'https://drive.google.com/thumbnail?id=abc&sz=w800',
    how: 'Mỗi đêm chọn 1 người.', func: 'Bảo vệ 1 người.', passive: '', note: 'Được bảo vệ bản thân.',
    mvp: '🥇 Lowkey — 1 MVP', winrate: 'Sói Péo (1 MVP / 8 trận)', achv: '', diff: 'Rất dễ', freq: 'Cao', act: 'Linh hoạt', title: 'Thần Hộ Vệ🛡️',
  });
  assert.deepEqual([roles[1].f, roles[1].faction, roles[1].how, roles[1].img], ['khac', 'Phe Không rõ', '', '']);
});

test('parseRoleTops / withMostRoles / roleMostText: most played role per player and per role', async () => {
  const { parseRoleTops, withMostRoles, roleMostText } = await import('../src/sheets.js');
  const H = (p, r) => [p, r, 'Phe Dân Làng'];
  const tops = parseRoleTops([
    H('Dazieo', 'SÓI TRI 👁️‍🗨️'), H('dazieo', 'SÓI TRI 👁️‍🗨️'), H('Dazieo', 'TIÊN TRI 🔮'),
    H('Mao', 'TIÊN TRI 🔮'), H('Mao', 'TIÊN TRI 🔮'), H('Kem', 'TIÊN TRI 🔮'), H('Kem', 'TIÊN TRI 🔮'),
    ['', 'BẢO VỆ'], ['An', ''],
  ]);
  assert.deepEqual(tops.players.dazieo, { role: 'SÓI TRI 👁️‍🗨️', games: 2 });
  assert.deepEqual(tops.roles['TIÊN TRI'], { names: ['Mao', 'Kem'], games: 2 }); // tie: both shown
  assert.equal(roleMostText(tops, 'Sói Tri'), 'Dazieo (2 trận)');
  assert.equal(roleMostText(tops, 'BẢO VỆ'), '');
  assert.equal(roleMostText(null, 'TIÊN TRI'), '');
  const board = withMostRoles({ asOf: 'x', players: [{ name: 'Dazieo', mostRole: '' }, { name: 'Mao', mostRole: 'Tay to' }, { name: 'Ai', mostRole: '' }] }, tops);
  assert.deepEqual(board.players.map((p) => p.mostRole), ['SÓI TRI 👁️‍🗨️ (2 trận)', 'Tay to', '']); // the Sheet's own value wins
});
