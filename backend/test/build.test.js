const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { execFileSync } = require('node:child_process');
const { makeFakeSpreadsheet, makeFakeDrive } = require('./helpers.js');

const root = path.join(__dirname, '..', '..');
const out = path.join(root, 'backend', 'dist', 'Code.gs');

function loadBuilt(ss, drive) {
  execFileSync('node', [path.join(root, 'backend', 'build.mjs')], { cwd: root });
  const source = fs.readFileSync(out, 'utf8');
  let lockHeld = false;
  const ctx = {
    SpreadsheetApp: { getActiveSpreadsheet: () => ss },
    LockService: { getScriptLock: () => ({ waitLock: () => { lockHeld = true; }, releaseLock: () => { lockHeld = false; } }) },
    ContentService: {
      MimeType: { JSON: 'application/json' },
      createTextOutput: (text) => ({ text, setMimeType(m) { this.mime = m; return this; } }),
    },
    Utilities: {
      DigestAlgorithm: { SHA_256: 'sha256' }, Charset: { UTF_8: 'utf8' },
      computeDigest: (alg, str) => Array.from(require('node:crypto').createHash('sha256').update(str, 'utf8').digest()).map((b) => (b > 127 ? b - 256 : b)),
      getUuid: () => require('node:crypto').randomUUID(),
    },
    isLockHeld: () => lockHeld,
  };
  if (drive) {
    Object.assign(ctx.Utilities, drive.globals.Utilities);
    for (const name of ['DriveApp', 'PropertiesService', 'ScriptApp', 'UrlFetchApp']) ctx[name] = drive.globals[name];
    Object.assign(ctx.SpreadsheetApp, drive.globals.SpreadsheetApp);
  }
  vm.createContext(ctx);
  vm.runInContext(source, ctx);
  return { ctx, source };
}
const post = (ctx, body) => JSON.parse(ctx.doPost({ postData: { contents: body } }).text);

test('빌드 결과에 필요한 전역 함수가 있고 모듈 문법이 없다', () => {
  const { ctx, source } = loadBuilt(makeFakeSpreadsheet({}));
  for (const name of ['doPost', 'doGet', '설치_1_시트준비', '설치_2_관리자만들기', 'handle']) assert.strictEqual(typeof ctx[name], 'function', name);
  assert.strictEqual(/\brequire\(/.test(source), false);
  assert.strictEqual(/^\s*(import|export)\s/m.test(source), false);
  assert.match(source.split('\n')[0], /자동으로 만들어집니다/);
});
test('doPost: 알 수 없는 요청과 JSON이 아닌 본문', () => {
  const { ctx } = loadBuilt(makeFakeSpreadsheet({}));
  assert.strictEqual(post(ctx, JSON.stringify({ action: 'nope' })).error.code, 'UNKNOWN_ACTION');
  assert.strictEqual(post(ctx, 'not json').error.code, 'UNKNOWN_ACTION');
  assert.strictEqual(JSON.parse(ctx.doPost({}).text).error.code, 'UNKNOWN_ACTION');
  assert.strictEqual(ctx.isLockHeld(), false);
});
test('설치 함수로 관리자를 만들고 실제 해시로 로그인한다', () => {
  const ss = makeFakeSpreadsheet({});
  const { ctx } = loadBuilt(ss);
  ctx['설치_1_시트준비']();
  assert.throws(() => ctx['설치_2_관리자만들기'](), /교직원 탭 2행에 관리자 이름과 전화뒷자리를 먼저 적어 주세요/);
  ss.sheets.교직원.data.push(['김하늘', '교원', '교무부', '', '', '', '', 123, '', '', '', '']);
  ctx['설치_2_관리자만들기']();
  const login = post(ctx, JSON.stringify({ action: 'login', payload: { name: '김하늘', password: '0123' } }));
  assert.strictEqual(login.ok, true);
  assert.strictEqual(login.data.user.isAdmin, true);
  assert.strictEqual(login.data.token.length, 64);
  assert.strictEqual(JSON.parse(ctx.doGet().text).data.service, '취합함');
});

test('빌드 결과에 2단계 함수가 있고 문법이 맞다', () => {
  const { source } = loadBuilt(makeFakeSpreadsheet({}));
  for (const name of ['makeDriveFiles', '설치_3_드라이브권한', 'parseCertificateText', 'packageStatus']) {
    assert.match(source, new RegExp('^function ' + name + '\\(', 'm'), name);
  }
  assert.match(source, /handle\(request, [^;]*makeDriveFiles\(lock\), makeClaudeAi\(lock\)\)/);
  assert.doesNotThrow(() => new Function(source));
});
test('빌드한 코드로 이수증을 올리면 드라이브와 시트에 남는다', () => {
  const ss = makeFakeSpreadsheet({});
  const drive = makeFakeDrive();
  const { ctx } = loadBuilt(ss, drive);
  ctx['설치_1_시트준비']();
  ss.sheets.교직원.data.push(['김하늘', '교원', '교무부', '', '', '', '', 123, '', '', '', '']);
  ctx['설치_2_관리자만들기']();
  const call = (action, token, payload) => post(ctx, JSON.stringify({ action, token, payload }));
  const token = call('login', undefined, { name: '김하늘', password: '0123' }).data.token;
  call('changePassword', token, { currentPassword: '0123', newPassword: 'sae-bimil-99' });
  drive.ocrText = require('./fixtures/cert-texts.js').VISUAL_2024;
  const up = call('cert.upload', token, { fileName: '이수증.pdf', mimeType: 'application/pdf', base64: Buffer.from('가짜').toString('base64') });
  assert.strictEqual(up.ok, true, JSON.stringify(up));
  assert.strictEqual(up.data.read, true);
  assert.strictEqual(up.data.cert.endDate, '2024-04-11');
  assert.strictEqual(ss.sheets.이수증.data.length, 2);
  assert.ok(drive.live().some((n) => drive.pathOf(n) === '취합함/이수증/김하늘/이수증.pdf'));
  assert.strictEqual(call('cert.confirm', token, up.data.cert).ok, true);
  assert.strictEqual(call('status.mine', token, { year: 2024 }).data.package.done, 15);
});
test('설치_3_드라이브권한: 글자를 못 읽으면 까닭과 함께 실패한다', () => {
  const drive = makeFakeDrive();
  const { ctx } = loadBuilt(makeFakeSpreadsheet({}), drive);
  drive.failCopy = true;
  assert.throws(() => ctx['설치_3_드라이브권한'](), /글자를 읽지 못했습니다[\s\S]*403/);
  assert.deepStrictEqual(drive.live().filter((n) => n.kind === 'file'), []);
});
test('올리는 동안(드라이브 요청 중)에는 잠금을 풀어 다른 사람이 기다리지 않는다', () => {
  const ss = makeFakeSpreadsheet({});
  const drive = makeFakeDrive();
  const { ctx } = loadBuilt(ss, drive);
  ctx['설치_1_시트준비']();
  ss.sheets.교직원.data.push(['김하늘', '교원', '교무부', '', '', '', '', 123, '', '', '', '']);
  ctx['설치_2_관리자만들기']();
  const call = (action, token, payload) => post(ctx, JSON.stringify({ action, token, payload }));
  const token = call('login', undefined, { name: '김하늘', password: '0123' }).data.token;
  call('changePassword', token, { currentPassword: '0123', newPassword: 'sae-bimil-99' });
  const heldDuringFetch = [];
  drive.onFetch = () => heldDuringFetch.push(ctx.isLockHeld());
  const up = call('cert.upload', token, { fileName: 'a.pdf', mimeType: 'application/pdf', base64: 'AAAA' });
  assert.strictEqual(up.ok, true);
  assert.deepStrictEqual(heldDuringFetch, [false, false]);
  assert.strictEqual(ctx.isLockHeld(), false);
});
test('설치_3_드라이브권한: 확인용 파일을 만들었다가 지운다', () => {
  const drive = makeFakeDrive();
  const { ctx } = loadBuilt(makeFakeSpreadsheet({}), drive);
  ctx['설치_3_드라이브권한']();
  assert.strictEqual(drive.calls.length, 2);
  assert.deepStrictEqual(drive.live().filter((n) => n.kind === 'file'), []);
  assert.ok(drive.live().some((n) => drive.pathOf(n) === '취합함/이수증/설치확인'));
});

test('설치_4_엑셀권한: 서식을 읽고 채우고 묶을 수 있는지 확인한다', () => {
  const drive = makeFakeDrive();
  const { ctx } = loadBuilt(makeFakeSpreadsheet({}), drive);
  ctx['설치_4_엑셀권한']();
  assert.strictEqual(drive.live().filter((n) => n.kind === 'file').length, 0);
  // 날짜 하나와 =로 시작하는 글자 하나를 글자로 적고, 내보낸 엑셀 속을 열어 수식이 없는지 본다.
  assert.deepStrictEqual(drive.written.map((c) => [c.value, c.format, c.formula]), [['2026-01-01', '@', false], ['=1+1', '@', false]]);
  drive.dropWrites = true;
  assert.throws(() => ctx['설치_4_엑셀권한'](), /채운 값 확인 단계/);
  drive.dropWrites = false;
  drive.runFormulas = true;
  assert.throws(() => ctx['설치_4_엑셀권한'](), /채운 값 확인 단계: 수식/);
  drive.runFormulas = false;
  drive.written.length = 0;
  drive.sheetValues = [['다른', '값']];
  assert.throws(() => ctx['설치_4_엑셀권한'](), /엑셀 서식을 읽거나 채우지 못했습니다/);
  drive.sheetValues = [['이름', '이수일']];
  drive.failExport = true;
  assert.throws(() => ctx['설치_4_엑셀권한'](), /엑셀 서식을 읽거나 채우지 못했습니다/);
  drive.failExport = false;
  drive.failCopy = true;
  assert.throws(() => ctx['설치_4_엑셀권한'](), /엑셀 서식을 읽거나 채우지 못했습니다[\s\S]*403/);
});
test('합친 파일에 2단계-나 코드가 순서대로 들어 있다', () => {
  const code = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'dist', 'Code.gs'), 'utf8');
  const at = ['core/certs.js', 'core/targets.js', 'core/requests.js', 'core/survey.js', 'core/xlsx.js', 'core/template.js', 'core/bundle.js', 'core/router.js', 'gas/files.js'].map((f) => code.indexOf('// ===== ' + f + ' ====='));
  assert.strictEqual(at.every((x) => x !== -1), true);
  assert.deepStrictEqual(at, at.slice().sort((a, b) => a - b));
});
test('저장소에 올려 둔 docs/Code.gs는 지금 코드로 만든 것과 같다', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const root = path.join(__dirname, '..', '..');
  require('node:child_process').execFileSync('node', [path.join(root, 'backend/build.mjs')]);
  assert.strictEqual(fs.readFileSync(path.join(root, 'docs', 'Code.gs'), 'utf8'), fs.readFileSync(path.join(root, 'backend', 'dist', 'Code.gs'), 'utf8'));
  assert.ok(fs.readFileSync(path.join(root, 'docs', 'install.md'), 'utf8').includes('docs/Code.gs'));
});
