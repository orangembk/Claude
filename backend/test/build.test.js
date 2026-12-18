const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { execFileSync } = require('node:child_process');
const { makeFakeSpreadsheet } = require('./helpers.js');

const root = path.join(__dirname, '..', '..');
const out = path.join(root, 'backend', 'dist', 'Code.gs');

function loadBuilt(ss) {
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
