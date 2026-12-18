// 드라이브 연결(files.js)을 가짜 드라이브로 돌려 본다. 실제 구글에서의 동작은 설치 안내의 확인표로 확인한다.
const test = require('node:test');
const assert = require('node:assert');
const { loadCore, makeFakeDrive } = require('./helpers.js');
const b64 = (s) => Buffer.from(s).toString('base64');

function setup() {
  const drive = makeFakeDrive();
  const ctx = loadCore(['files.js'], drive.globals);
  return { drive, files: ctx.makeDriveFiles() };
}

test('save: 취합함/이수증/<아이디> 폴더에 비공개 파일로 저장하고 폴더를 다시 쓴다', () => {
  const { drive, files } = setup();
  const id = files.save('김하늘', '이수증.pdf', 'application/pdf', b64('내용'));
  const id2 = files.save('김하늘', '둘째.pdf', 'application/pdf', b64('둘째'));
  files.save('박서연', 'a.png', 'image/png', b64('사진'));
  assert.strictEqual(drive.pathOf(drive.nodes[id]), '취합함/이수증/김하늘/이수증.pdf');
  assert.strictEqual(drive.nodes[id].mimeType, 'application/pdf');
  assert.strictEqual(Buffer.from(drive.nodes[id].bytes).toString(), '내용');
  assert.strictEqual(drive.nodes[id].parent, drive.nodes[id2].parent);
  const folders = drive.live().filter((n) => n.kind === 'folder').map(drive.pathOf).sort();
  assert.deepStrictEqual(folders, ['', '취합함', '취합함/이수증', '취합함/이수증/김하늘', '취합함/이수증/박서연']);
  assert.strictEqual(drive.props['folder.취합함/이수증/김하늘'], drive.nodes[id].parent);
});
test('save: 기억해 둔 폴더가 휴지통에 갔으면 새로 만든다', () => {
  const { drive, files } = setup();
  const first = files.save('김하늘', 'a.pdf', 'application/pdf', b64('1'));
  drive.nodes[drive.nodes[first].parent].trashed = true;
  const second = files.save('김하늘', 'b.pdf', 'application/pdf', b64('2'));
  assert.notStrictEqual(drive.nodes[second].parent, drive.nodes[first].parent);
  assert.strictEqual(drive.nodes[drive.nodes[second].parent].trashed, false);
});
test('save: 아이디에 경로 글자가 있어도 폴더 하나만 만든다', () => {
  const { drive, files } = setup();
  const id = files.save('a/b', 'a.pdf', 'application/pdf', b64('1'));
  assert.strictEqual(drive.nodes[drive.nodes[id].parent].name, 'a_b');
});
test('extractText: 구글 문서로 바꿔 글자를 받고 임시 문서를 치운다', () => {
  const { drive, files } = setup();
  const id = files.save('김하늘', '이수증.pdf', 'application/pdf', b64('내용'));
  drive.ocrText = '과 정 명 : 가짜 연수';
  assert.strictEqual(files.extractText(id), '과 정 명 : 가짜 연수');
  const [copy, exported] = drive.calls;
  assert.match(copy.url, new RegExp('^https://www\\.googleapis\\.com/drive/v3/files/' + id + '/copy'));
  assert.strictEqual(copy.options.method, 'post');
  assert.strictEqual(copy.options.headers.Authorization, 'Bearer fake-token');
  assert.deepStrictEqual(JSON.parse(copy.options.payload), { mimeType: 'application/vnd.google-apps.document', name: '임시-글자뽑기' });
  assert.match(exported.url, /\/export\?mimeType=text%2Fplain$/);
  assert.strictEqual(exported.options.headers.Authorization, 'Bearer fake-token');
  assert.deepStrictEqual(drive.live().filter((n) => n.name === '임시-글자뽑기'), []);
  assert.strictEqual(drive.nodes[id].trashed, false);
});
test('extractText: 어느 단계가 실패해도 빈 글자를 돌려주고 임시 문서를 남기지 않는다', () => {
  const { drive, files } = setup();
  const id = files.save('김하늘', '이수증.jpg', 'image/jpeg', b64('사진'));
  drive.failCopy = true;
  assert.strictEqual(files.extractText(id), '');
  drive.failCopy = false;
  drive.failExport = true;
  assert.strictEqual(files.extractText(id), '');
  assert.deepStrictEqual(drive.live().filter((n) => n.name === '임시-글자뽑기'), []);
  assert.strictEqual(files.extractText('없는파일'), '');
});
test('read·remove: 올린 내용을 돌려주고, 지우면 휴지통으로 간다. 없는 파일은 조용히 넘어간다', () => {
  const { drive, files } = setup();
  const id = files.save('김하늘', '이수증.pdf', 'application/pdf', b64('내용'));
  assert.deepStrictEqual(JSON.parse(JSON.stringify(files.read(id))), { fileName: '이수증.pdf', mimeType: 'application/pdf', base64: b64('내용') });
  files.remove(id);
  assert.strictEqual(drive.nodes[id].trashed, true);
  assert.strictEqual(files.read(id), null);
  assert.strictEqual(files.read('없는파일'), null);
  assert.strictEqual(files.remove('없는파일'), undefined);
  assert.strictEqual(files.remove(''), undefined);
});

test('잠금을 넘겨받으면 드라이브 일을 하는 동안 잠금을 풀고, 끝나면 다시 잡는다', () => {
  const drive = makeFakeDrive();
  const log = [];
  let held = true;
  const lock = { releaseLock: () => { held = false; log.push('풀기'); }, waitLock: () => { held = true; log.push('잡기'); } };
  drive.onFetch = () => log.push(held ? '잠긴 채 요청' : '요청');
  const files = loadCore(['files.js'], drive.globals).makeDriveFiles(lock);
  const id = files.save('김하늘', 'a.pdf', 'application/pdf', b64('1'));
  assert.deepStrictEqual(log, ['풀기', '잡기']);
  files.extractText(id);
  assert.deepStrictEqual(log, ['풀기', '잡기', '풀기', '요청', '요청', '잡기']);
  assert.strictEqual(held, true);
});
test('잠금을 다시 잡지 못하면 사용자에게 알릴 오류를 던지고, 방금 저장한 파일은 치운다', () => {
  const drive = makeFakeDrive();
  let fail = false;
  const lock = { releaseLock: () => {}, waitLock: () => { if (fail) throw new Error('timeout'); } };
  const files = loadCore(['files.js'], drive.globals).makeDriveFiles(lock);
  const id = files.save('김하늘', 'a.pdf', 'application/pdf', b64('1'));
  fail = true;
  assert.throws(() => files.extractText(id), (e) => e.userMessage === '지금 사용하는 사람이 많습니다. 잠시 뒤 다시 시도해 주세요.');
  assert.throws(() => files.save('김하늘', 'b.pdf', 'application/pdf', b64('2')), (e) => /사용하는 사람이 많습니다/.test(e.userMessage));
  assert.deepStrictEqual(drive.live().filter((n) => n.kind === 'file').map((n) => n.name), ['a.pdf']);
});
test('extractText: 실패한 까닭을 lastError에 남긴다', () => {
  const { drive, files } = setup();
  const id = files.save('김하늘', 'a.jpg', 'image/jpeg', b64('사진'));
  drive.failCopy = true;
  files.extractText(id);
  assert.match(files.lastError(), /403/);
  drive.failCopy = false;
  files.extractText(id);
  assert.strictEqual(files.lastError(), '');
});

// ── 묶음과 엑셀 서식 ──
const un64 = (s) => Buffer.from(s, 'base64').toString('utf8');
test('size: 파일 크기. 없거나 휴지통에 간 파일은 -1', () => {
  const { drive, files } = setup();
  const id = files.save('김하늘', 'a.pdf', 'application/pdf', b64('12345'));
  assert.strictEqual(files.size(id), 5);
  drive.nodes[id].trashed = true;
  assert.strictEqual(files.size(id), -1);
  assert.strictEqual(files.size('없는id'), -1);
  assert.strictEqual(files.size(''), -1);
});
test('zip: 살아 있는 파일만 새 이름으로 묶고, 없는 파일은 알려 준다', () => {
  const { drive, files } = setup();
  const a = files.save('김하늘', 'a.pdf', 'application/pdf', b64('1'));
  const b = files.save('박서연', 'b.jpg', 'image/jpeg', b64('2'));
  const r = files.zip([{ fileId: a, name: '교원_김하늘_아동학대.pdf' }, { fileId: '없음', name: '교원_이준호_아동학대.pdf' }, { fileId: b, name: '교원_박서연_아동학대.jpg' }]);
  assert.strictEqual(un64(r.base64), 'ZIP:교원_김하늘_아동학대.pdf|교원_박서연_아동학대.jpg');
  assert.deepStrictEqual([...r.missing], ['교원_이준호_아동학대.pdf']);
  assert.strictEqual(drive.nodes[a].name, 'a.pdf');
});
test('sheetRows: 엑셀을 구글 시트로 바꿔 보이는 값을 읽고 임시 파일을 치운다', () => {
  const { drive, files } = setup();
  drive.sheetValues = Array.from({ length: 320 }, (_, r) => Array.from({ length: 45 }, (_, c) => r + ':' + c));
  const rows = files.sheetRows('서식.xlsx', b64('엑셀내용'));
  assert.strictEqual(rows.length, 300);
  assert.strictEqual(rows[0].length, 40);
  assert.strictEqual(rows[299][39], '299:39');
  const temp = Object.values(drive.nodes).filter((n) => n.kind === 'file');
  assert.deepStrictEqual(temp.map((n) => drive.pathOf(n)).sort(), ['취합함/임시/임시-서식', '취합함/임시/임시-서식.xlsx']);
  assert.strictEqual(temp.every((n) => n.trashed), true);
  const copy = drive.calls.find((c) => /\/copy/.test(c.url));
  assert.strictEqual(JSON.parse(copy.options.payload).mimeType, 'application/vnd.google-apps.spreadsheet');
});
test('sheetRows: 어느 단계가 실패해도 null을 돌려주고 임시 파일을 남기지 않는다', () => {
  const { drive, files } = setup();
  drive.failCopy = true;
  assert.strictEqual(files.sheetRows('서식.xlsx', b64('x')), null);
  assert.match(files.lastError(), /403/);
  drive.failCopy = false;
  drive.failOpen = true;
  assert.strictEqual(files.sheetRows('서식.xlsx', b64('x')), null);
  assert.match(files.lastError(), /열 수 없음/);
  assert.strictEqual(drive.live().filter((n) => n.kind === 'file').length, 0);
});
test('sheetFill: 칸을 글자로 써넣고 엑셀로 돌려받는다', () => {
  const { drive, files } = setup();
  const out = files.sheetFill('서식.xlsx', b64('x'), [{ row: 1, col: 1, value: '2026-01-01' }, { row: 2, col: 0, value: '=1+1' }]);
  assert.deepStrictEqual(drive.written.map((w) => ({ ...w })), [{ row: 2, col: 2, format: '@', value: '2026-01-01', formula: false }, { row: 3, col: 1, format: '@', value: '=1+1', formula: false }]);
  assert.strictEqual(drive.flushed, 1);
  assert.match(un64(out), /^XLSX:/);
  assert.match(drive.calls[drive.calls.length - 1].url, /export\?mimeType=application%2Fvnd\.openxmlformats-officedocument\.spreadsheetml\.sheet/);
  assert.strictEqual(drive.live().filter((n) => n.kind === 'file').length, 0);
});
test('sheetFill: 내보내기가 실패하면 null이고 임시 파일은 치운다', () => {
  const { drive, files } = setup();
  drive.failExport = true;
  assert.strictEqual(files.sheetFill('서식.xlsx', b64('x'), []), null);
  assert.notStrictEqual(files.lastError(), '');
  assert.strictEqual(drive.live().filter((n) => n.kind === 'file').length, 0);
});
test('묶음과 서식 일도 잠금을 풀고 한다', () => {
  const drive = makeFakeDrive();
  const log = [];
  const lock = { releaseLock: () => log.push('풀기'), waitLock: () => log.push('잡기') };
  const files = loadCore(['files.js'], drive.globals).makeDriveFiles(lock);
  files.zip([]);
  files.sheetRows('a.xlsx', b64('x'));
  files.sheetFill('a.xlsx', b64('x'), []);
  assert.deepStrictEqual(log, ['풀기', '잡기', '풀기', '잡기', '풀기', '잡기']);
});

test('sheetFill: =로 시작하는 값은 작은따옴표를 붙여 글자로 적는다', () => {
  const drive = makeFakeDrive();
  const files = loadCore(['files.js'], drive.globals).makeDriveFiles();
  assert.ok(files.sheetFill('서식.xlsx', Buffer.from('x').toString('base64'), [{ row: 0, col: 0, value: '=1+1' }, { row: 1, col: 0, value: "'따옴표" }]));
  assert.deepStrictEqual(drive.written.map((c) => [c.value, c.formula]), [['=1+1', false], ["'따옴표", false]]);
});
test('saveIn: 넘겨받은 경로의 폴더에 저장하고, 경로의 빗금은 밑줄로 바꾼다', () => {
  const { drive, files } = setup();
  const id = files.saveIn(['취합함', '요청', 'ab12_계획서/제출'], '계획서.hwpx', 'application/octet-stream', b64('내용'));
  const id2 = files.saveIn(['취합함', '요청', 'ab12_계획서/제출'], '둘째.pdf', 'application/pdf', b64('2'));
  assert.strictEqual(drive.pathOf(drive.nodes[id]), '취합함/요청/ab12_계획서_제출/계획서.hwpx');
  assert.strictEqual(drive.nodes[id].parent, drive.nodes[id2].parent);
  assert.strictEqual(Buffer.from(drive.nodes[id].bytes).toString(), '내용');
});

test('tableCreate: 요청 폴더에 스프레드시트를 만들고 줄을 글자 그대로 적는다', () => {
  const { drive, files } = setup();
  const id = files.tableCreate(['취합함', '요청', 'ab12_조사'], '조사', [['담당', '상태', '고친때', '비고'], ['김하늘', '', '', '=1+1']]);
  assert.strictEqual(drive.pathOf(drive.nodes[id]), '취합함/요청/ab12_조사/조사');
  assert.deepStrictEqual(files.tableRows(id), [['담당', '상태', '고친때', '비고'], ['김하늘', '', '', '=1+1']]);
  assert.strictEqual(drive.nodes[id].formats.every((f) => f === '@'), true);
});
test('tableSetRows, tableAppend: 줄을 바꾸고 더한다', () => {
  const { files } = setup();
  const id = files.tableCreate(['취합함', '요청', 'x'], '조사', [['담당', '상태', '고친때', '비고'], ['김하늘', '', '', '']]);
  files.tableSetRows(id, [{ index: 1, values: ['김하늘', '제출함', '2026-12-18', "'따옴표"] }]);
  files.tableAppend(id, [['박서연', '', '', '']]);
  assert.deepStrictEqual(files.tableRows(id), [['담당', '상태', '고친때', '비고'], ['김하늘', '제출함', '2026-12-18', "'따옴표"], ['박서연', '', '', '']]);
});
test('tableRows: 휴지통에 간 시트는 null, remove로 휴지통에 보낸다', () => {
  const { files } = setup();
  const id = files.tableCreate(['취합함', '요청', 'x'], '조사', [['담당', '상태', '고친때', '비고']]);
  files.remove(id);
  assert.strictEqual(files.tableRows(id), null);
  assert.strictEqual(files.tableRows('없는것'), null);
});
