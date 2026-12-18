const test = require('node:test');
const assert = require('node:assert');
const { loadCore, makeMemStore, makePlatform } = require('./helpers.js');
const core = loadCore();
const row = (o) => Object.assign({아이디:'',직종:'교원',부서:'교무부',학년:'',반:'',교원구분:'',관리자:'',전화뒷자리:'',비밀번호:'',상태:'',첫로그인:'',실패횟수:''}, o);
const T0 = new Date('2026-12-18T00:00:00.000Z');
const after = (min) => new Date(T0.getTime() + min * 60000);

function setup() {
  const platform = makePlatform({ now: T0 });
  const store = makeMemStore({ 교직원: [
    row({아이디:'김하늘', 전화뒷자리:'123', 학년:'3', 교원구분:'담임'}),
    row({아이디:'박서연', 전화뒷자리:'4821'}),
    row({아이디:'미발급씨'}),
  ], 세션: [] });
  core.issueAccounts(store, platform);
  return { store, platform };
}

test('login: 성공하면 토큰과 사용자를 준다', () => {
  const { store, platform } = setup();
  const r = core.login(store, platform, ' 김 하늘', '0123');
  assert.strictEqual(r.ok, true);
  assert.strictEqual(r.data.token.length, 64);
  assert.strictEqual(r.data.user.id, '김하늘');
  assert.strictEqual(r.data.user.mustChangePassword, true);
  assert.strictEqual('tokenHash' in r.data.user, false);
  assert.strictEqual(store.tabs.세션.length, 1);
  assert.notStrictEqual(store.tabs.세션[0].토큰해시, r.data.token);
});
test('login: 풀린 자모(NFD) 이름으로도 된다', () => {
  const { store, platform } = setup();
  assert.strictEqual(core.login(store, platform, '김하늘'.normalize('NFD'), '0123').ok, true);
});
test('login: 없는 이름과 틀린 비밀번호는 같은 오류', () => {
  const { store, platform } = setup();
  const a = core.login(store, platform, '없는사람', '0123');
  const b = core.login(store, platform, '김하늘', '9999');
  assert.strictEqual(a.error.code, 'BAD_LOGIN');
  assert.strictEqual(b.error.code, 'BAD_LOGIN');
  assert.strictEqual(a.error.message, b.error.message);
});
test('login: 5번 틀리면 잠기고 맞는 비밀번호도 안 된다', () => {
  const { store, platform } = setup();
  for (let i = 0; i < 4; i++) assert.strictEqual(core.login(store, platform, '김하늘', 'x').error.code, 'BAD_LOGIN');
  const locked = core.login(store, platform, '김하늘', 'x');
  assert.strictEqual(locked.error.code, 'LOCKED');
  assert.strictEqual(locked.error.message, '비밀번호를 5번 틀려 잠겼습니다. 5분 뒤에 다시 시도하거나 관리자에게 풀어 달라고 요청하세요.');
  assert.strictEqual(core.login(store, platform, '김하늘', '0123').error.code, 'LOCKED');
  assert.strictEqual(store.tabs.세션.length, 0);
  core.unlockAccount(store, '김하늘');
  assert.strictEqual(core.login(store, platform, '김하늘', '0123').ok, true);
});
test('login: 잠긴 뒤 5분이 지나면 저절로 풀린다', () => {
  const { store, platform } = setup();
  const t0 = platform.now().getTime();
  for (let i = 0; i < 5; i++) core.login(store, platform, '김하늘', 'x');
  assert.strictEqual(store.tabs.교직원[0].잠긴때, new Date(t0).toISOString());
  platform.setNow(new Date(t0 + 5 * 60 * 1000 - 1));
  assert.strictEqual(core.login(store, platform, '김하늘', '0123').error.code, 'LOCKED');
  // 잠긴 동안의 시도는 잠금 시간을 늘리지 않는다
  assert.strictEqual(store.tabs.교직원[0].잠긴때, new Date(t0).toISOString());
  platform.setNow(new Date(t0 + 5 * 60 * 1000));
  assert.strictEqual(core.login(store, platform, '김하늘', '0123').ok, true);
  assert.strictEqual(store.tabs.교직원[0].실패횟수, '0');
});
test('login: 풀린 뒤 또 틀리면 처음부터 다시 센다', () => {
  const { store, platform } = setup();
  const t0 = platform.now().getTime();
  for (let i = 0; i < 5; i++) core.login(store, platform, '김하늘', 'x');
  platform.setNow(new Date(t0 + 6 * 60 * 1000));
  assert.strictEqual(core.login(store, platform, '김하늘', 'x').error.code, 'BAD_LOGIN');
  assert.strictEqual(store.tabs.교직원[0].실패횟수, '1');
  for (let i = 0; i < 3; i++) assert.strictEqual(core.login(store, platform, '김하늘', 'x').error.code, 'BAD_LOGIN');
  assert.strictEqual(core.login(store, platform, '김하늘', 'x').error.code, 'LOCKED');
  assert.strictEqual(store.tabs.교직원[0].잠긴때, new Date(t0 + 6 * 60 * 1000).toISOString());
});
test('login: 잠긴 때가 적혀 있지 않은 옛 잠금은 지금부터 5분으로 센다', () => {
  const { store, platform } = setup();
  const t0 = platform.now().getTime();
  store.update('교직원', '아이디', '김하늘', { 실패횟수: '5' });
  assert.strictEqual(core.login(store, platform, '김하늘', '0123').error.code, 'LOCKED');
  platform.setNow(new Date(t0 + 5 * 60 * 1000));
  assert.strictEqual(core.login(store, platform, '김하늘', '0123').ok, true);
});
test('명단의 잠김 표시도 5분이 지나면 사라진다', () => {
  const { store, platform } = setup();
  const t0 = platform.now().getTime();
  for (let i = 0; i < 5; i++) core.login(store, platform, '김하늘', 'x');
  const statusOf = () => core.listStaff(store, platform.now()).find((p) => p.id === '김하늘').status;
  assert.strictEqual(statusOf(), '잠김');
  platform.setNow(new Date(t0 + 5 * 60 * 1000));
  assert.notStrictEqual(statusOf(), '잠김');
});
test('login: 성공하면 실패횟수가 0으로 돌아간다', () => {
  const { store, platform } = setup();
  core.login(store, platform, '김하늘', 'x');
  core.login(store, platform, '김하늘', 'x');
  assert.strictEqual(store.tabs.교직원[0].실패횟수, '2');
  core.login(store, platform, '김하늘', '0123');
  assert.strictEqual(store.tabs.교직원[0].실패횟수, '0');
});
test('login: 중지·미발급 계정은 BAD_LOGIN', () => {
  const { store, platform } = setup();
  core.deactivateAccount(store, '박서연');
  assert.strictEqual(core.login(store, platform, '박서연', '4821').error.code, 'BAD_LOGIN');
  assert.strictEqual(core.login(store, platform, '미발급씨', '').error.code, 'BAD_LOGIN');
  assert.strictEqual(core.login(store, platform, '', '').error.code, 'BAD_LOGIN');
});
test('resolveSession: 12시간 동안만 유효하다', () => {
  const { store, platform } = setup();
  const token = core.login(store, platform, '김하늘', '0123').data.token;
  platform.setNow(after(11 * 60 + 59));
  assert.strictEqual(core.resolveSession(store, platform, token).id, '김하늘');
  platform.setNow(after(12 * 60 + 1));
  assert.strictEqual(core.resolveSession(store, platform, token), null);
  assert.strictEqual(store.tabs.세션.length, 0);
});
test('resolveSession: 엉뚱한 토큰은 null', () => {
  const { store, platform } = setup();
  core.login(store, platform, '김하늘', '0123');
  for (const t of ['garbage', '', undefined, null, 123]) assert.strictEqual(core.resolveSession(store, platform, t), null);
});
test('resolveSession: 사용 중지된 사람의 토큰은 null', () => {
  const { store, platform } = setup();
  const token = core.login(store, platform, '박서연', '4821').data.token;
  store.tabs.교직원[1].상태 = '중지';
  assert.strictEqual(core.resolveSession(store, platform, token), null);
});
test('changePassword: 규칙 검사', () => {
  const { store, platform } = setup();
  const token = core.login(store, platform, '김하늘', '0123').data.token;
  const user = core.resolveSession(store, platform, token);
  const short = core.changePassword(store, platform, user, '0123', '1234567');
  assert.strictEqual(short.error.code, 'INVALID');
  assert.strictEqual(short.error.message, '새 비밀번호는 8자 이상이어야 합니다.');
  assert.strictEqual(core.changePassword(store, platform, user, '9999', 'sae-bimil-99').error.code, 'BAD_LOGIN');
  assert.strictEqual(store.tabs.교직원[0].실패횟수, '0');
  platform.setNow(after(1));
  core.resetPassword(store, platform, '박서연', '12345678'.slice(0, 4));
});
test('changePassword: 지금 비밀번호와 같으면 거절', () => {
  const { store, platform } = setup();
  const token = core.login(store, platform, '김하늘', '0123').data.token;
  let user = core.resolveSession(store, platform, token);
  assert.strictEqual(core.changePassword(store, platform, user, '0123', 'sae-bimil-99').ok, true);
  user = core.resolveSession(store, platform, token);
  const same = core.changePassword(store, platform, user, 'sae-bimil-99', 'sae-bimil-99');
  assert.strictEqual(same.error.message, '새 비밀번호가 지금 비밀번호와 같습니다. 다른 비밀번호를 넣어 주세요.');
});
test('changePassword: 성공하면 첫로그인이 풀리고 다른 기기는 로그아웃된다', () => {
  const { store, platform } = setup();
  const other = core.login(store, platform, '김하늘', '0123').data.token;
  const token = core.login(store, platform, '김하늘', '0123').data.token;
  const user = core.resolveSession(store, platform, token);
  const r = core.changePassword(store, platform, user, '0123', 'sae-bimil-99');
  assert.strictEqual(r.ok, true);
  assert.strictEqual(r.data.user.mustChangePassword, false);
  assert.strictEqual('tokenHash' in r.data.user, false);
  assert.strictEqual(core.resolveSession(store, platform, other), null);
  assert.strictEqual(core.resolveSession(store, platform, token).id, '김하늘');
  assert.strictEqual(core.login(store, platform, '김하늘', 'sae-bimil-99').ok, true);
  assert.strictEqual(core.login(store, platform, '김하늘', '0123').error.code, 'BAD_LOGIN');
});
test('logout: 토큰이 무효가 된다', () => {
  const { store, platform } = setup();
  const token = core.login(store, platform, '김하늘', '0123').data.token;
  assert.strictEqual(core.logout(store, platform, token).ok, true);
  assert.strictEqual(core.resolveSession(store, platform, token), null);
});
test('login: 만료된 세션 줄을 치운다(탭을 닫고 떠난 사람의 줄이 쌓이지 않게)', () => {
  const { store, platform } = setup();
  core.login(store, platform, '김하늘', '0123');
  core.login(store, platform, '박서연', '4821');
  platform.setNow(after(12 * 60 - 1));
  const kept = core.login(store, platform, '박서연', '4821');
  assert.strictEqual(store.readAll('세션').length, 3);
  platform.setNow(after(12 * 60 + 1));
  core.login(store, platform, '김하늘', '0123');
  // 처음 두 줄은 만료되어 사라지고, 11시간 59분에 만든 줄과 방금 만든 줄만 남는다.
  assert.strictEqual(store.readAll('세션').length, 2);
  assert.ok(core.resolveSession(store, platform, kept.data.token));
});
