const test = require('node:test');
const assert = require('node:assert');
const { loadCore, makeMemStore, makePlatform } = require('./helpers.js');
const core = loadCore();
const row = (o) => Object.assign({아이디:'',직종:'교원',부서:'교무부',학년:'',반:'',교원구분:'',관리자:'',전화뒷자리:'',비밀번호:'',상태:'',첫로그인:'',실패횟수:''}, o);
const plain = (x) => JSON.parse(JSON.stringify(x));
const ADMIN_ACTIONS = ['admin.staff.list', 'admin.staff.issue', 'admin.staff.unlock', 'admin.staff.resetPassword', 'admin.staff.deactivate', 'admin.settings.set'];

function setup() {
  const platform = makePlatform({});
  const store = makeMemStore({ 교직원: [
    row({아이디:'김하늘', 전화뒷자리:'0123', 관리자:'TRUE'}),
    row({아이디:'박서연', 전화뒷자리:'4821'}),
    row({아이디:'정다은', 전화뒷자리:'0007'}),
  ], 세션: [], 설정: [{항목:'학교이름', 값:'마천초등학교'}] });
  core.issueAccounts(store, platform);
  const call = (action, token, payload) => core.handle({ action, token, payload }, store, platform);
  const signIn = (name, pw, change) => {
    const token = call('login', undefined, { name, password: pw }).data.token;
    if (change) assert.strictEqual(call('changePassword', token, { currentPassword: pw, newPassword: 'sae-bimil-99' }).ok, true);
    return token;
  };
  return { store, platform, call, admin: signIn('김하늘', '0123', true), staff: signIn('박서연', '4821', true), fresh: signIn('정다은', '0007', false) };
}

test('알 수 없는 action', () => {
  const { store, platform, call } = setup();
  assert.strictEqual(call('nope').error.code, 'UNKNOWN_ACTION');
  assert.strictEqual(core.handle(null, store, platform).error.code, 'UNKNOWN_ACTION');
  assert.strictEqual(core.handle('x', store, platform).error.code, 'UNKNOWN_ACTION');
  assert.strictEqual(call('constructor').error.code, 'UNKNOWN_ACTION');
});
test('토큰이 없으면 AUTH', () => {
  const { call } = setup();
  assert.strictEqual(call('me').error.code, 'AUTH');
  assert.strictEqual(call('admin.staff.list', 'garbage').error.code, 'AUTH');
});
test('비밀번호를 바꾸기 전에는 me·changePassword·logout만 된다', () => {
  const { call, fresh } = setup();
  assert.strictEqual(call('settings.get', fresh).error.code, 'MUST_CHANGE_PASSWORD');
  assert.strictEqual(call('me', fresh).ok, true);
  assert.strictEqual(call('changePassword', fresh, { currentPassword: '0007', newPassword: 'sae-bimil-99' }).ok, true);
  assert.strictEqual(call('settings.get', fresh).ok, true);
});
test('일반 교직원은 admin action을 못 한다', () => {
  const { call, staff } = setup();
  for (const a of ADMIN_ACTIONS) assert.strictEqual(call(a, staff, { id: '김하늘', last4: '1234' }).error.code, 'FORBIDDEN', a);
});
test('관리자는 명단을 보고, 응답에 비밀번호가 없다', () => {
  const { call, admin } = setup();
  const r = call('admin.staff.list', admin);
  assert.strictEqual(r.data.staff.length, 3);
  for (const s of r.data.staff) {
    assert.strictEqual('비밀번호' in s, false);
    assert.strictEqual('tokenHash' in s, false);
  }
});
test('me: 사용자와 학교 이름', () => {
  const { call, admin } = setup();
  const r = call('me', admin);
  assert.strictEqual(r.data.user.id, '김하늘');
  assert.strictEqual(r.data.user.isAdmin, true);
  assert.strictEqual('tokenHash' in r.data.user, false);
  assert.strictEqual(r.data.settings.schoolName, '마천초등학교');
});
test('admin.staff: 자기 자신은 중지할 수 없고 없는 사람은 NOT_FOUND', () => {
  const { call, admin } = setup();
  const self = call('admin.staff.deactivate', admin, { id: ' 김 하늘' });
  assert.strictEqual(self.error.code, 'INVALID');
  assert.strictEqual(self.error.message, '자기 계정은 사용 중지할 수 없습니다.');
  assert.strictEqual(call('admin.staff.deactivate', admin, { id: '없는사람' }).error.code, 'NOT_FOUND');
  assert.strictEqual(call('admin.staff.unlock', admin, { id: '없는사람' }).error.code, 'NOT_FOUND');
  assert.strictEqual(call('admin.staff.resetPassword', admin, { id: '없는사람', last4: '1234' }).error.code, 'NOT_FOUND');
  const bad = call('admin.staff.resetPassword', admin, { id: '박서연', last4: 'abcd' });
  assert.strictEqual(bad.error.code, 'INVALID');
  assert.strictEqual(bad.error.message, '전화 뒷자리는 숫자 4자리여야 합니다.');
  assert.strictEqual(call('admin.staff.resetPassword', admin, { id: '박서연', last4: '12' }).ok, true);
  assert.strictEqual(call('admin.staff.deactivate', admin, { id: '박서연' }).ok, true);
  assert.strictEqual(call('admin.staff.unlock', admin, {}).error.code, 'NOT_FOUND');
});
test('admin.staff.issue: 결과를 돌려준다', () => {
  const { store, call, admin } = setup();
  store.append('교직원', row({아이디:'한지우', 전화뒷자리:'2718'}));
  assert.deepStrictEqual(plain(call('admin.staff.issue', admin).data), { issued: ['한지우'], skipped: [] });
});
test('설정: 기본값, 저장, 검증', () => {
  const { store, call, admin, staff } = setup();
  assert.deepStrictEqual(plain(call('settings.get', staff).data), { schoolName: '마천초등학교', yearStart: '01-01', packagePublic: true, aiEnabled: false, aiModel: 'claude-haiku-5-5' });
  const bad = call('admin.settings.set', admin, { yearStart: '3월' });
  assert.strictEqual(bad.error.code, 'INVALID');
  assert.strictEqual(bad.error.message, '기준 연도 시작일은 03-01처럼 월-일로 적어 주세요.');
  assert.strictEqual(call('admin.settings.set', admin, { yearStart: '13-40' }).error.code, 'INVALID');
  assert.strictEqual(call('admin.settings.set', admin, { schoolName: '  ' }).error.message, '학교 이름을 적어 주세요.');
  const r = call('admin.settings.set', admin, { yearStart: '03-01', aiEnabled: true, packagePublic: false });
  assert.strictEqual(r.data.yearStart, '03-01');
  assert.strictEqual(r.data.aiEnabled, true);
  assert.strictEqual(r.data.packagePublic, false);
  assert.strictEqual(call('settings.get', staff).data.yearStart, '03-01');
  assert.strictEqual(store.tabs.설정.filter((s) => s.항목 === '학교이름').length, 1);
});
test('설정: 허용되지 않은 키는 무시한다', () => {
  const { store, call, admin } = setup();
  assert.strictEqual(call('admin.settings.set', admin, { apiKey: 'x', __proto__: { a: 1 } }).ok, true);
  assert.strictEqual(store.tabs.설정.some((s) => s.항목 === 'apiKey'), false);
});
test('처리 중 예외는 SERVER 오류로 바꾼다', () => {
  const { store, platform, admin } = setup();
  const broken = Object.assign({}, store, { readAll: () => { throw new Error('시트 고장'); } });
  const r = core.handle({ action: 'me', token: admin }, broken, platform);
  assert.strictEqual(r.error.code, 'SERVER');
  assert.strictEqual(r.error.message.includes('시트 고장'), false);
});
