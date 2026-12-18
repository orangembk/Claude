const test = require('node:test');
const assert = require('node:assert');
const { loadCore, makeMemStore, makePlatform } = require('./helpers.js');
const core = loadCore();
const platform = makePlatform({});
const row = (o) => Object.assign({아이디:'',직종:'교원',부서:'교무부',학년:'',반:'',교원구분:'',관리자:'',전화뒷자리:'',비밀번호:'',상태:'',첫로그인:'',실패횟수:''}, o);
const plain = (x) => JSON.parse(JSON.stringify(x));

test('normalizeLast4', () => {
  assert.strictEqual(core.normalizeLast4('123'), '0123');
  assert.strictEqual(core.normalizeLast4(7), '0007');
  assert.strictEqual(core.normalizeLast4('4821'), '4821');
  assert.strictEqual(core.normalizeLast4('12345'), null);
  assert.strictEqual(core.normalizeLast4('12a4'), null);
  assert.strictEqual(core.normalizeLast4(''), null);
});
test('issueAccounts: 새 사람만 발급하고 뒷자리를 지운다', () => {
  const store = makeMemStore({교직원: [
    row({아이디:'김하늘', 전화뒷자리:'123'}),
    row({아이디:'박서연', 상태:'사용', 비밀번호:'v1$1000$aa$bb'}),
    row({아이디:'정다은', 전화뒷자리:''}),
    row({아이디:''}),
  ]});
  const r = plain(core.issueAccounts(store, platform));
  assert.deepStrictEqual(r.issued, ['김하늘']);
  assert.deepStrictEqual(r.skipped, [{id:'정다은', reason:'전화 뒷자리가 비어 있거나 숫자 4자리가 아닙니다.'}]);
  const kim = store.tabs.교직원[0];
  assert.strictEqual(kim.상태, '사용');
  assert.strictEqual(kim.첫로그인, 'TRUE');
  assert.strictEqual(kim.전화뒷자리, '');
  assert.strictEqual(kim.실패횟수, '0');
  assert.strictEqual(core.verifyPassword(platform, '0123', kim.비밀번호), true);
  assert.strictEqual(store.tabs.교직원[1].비밀번호, 'v1$1000$aa$bb');
});
test('issueAccounts: 같은 이름은 모두 건너뛴다', () => {
  const store = makeMemStore({교직원: [
    row({아이디:'이준호', 전화뒷자리:'1111'}), row({아이디:'이 준호', 전화뒷자리:'2222'}),
  ]});
  const r = plain(core.issueAccounts(store, platform));
  assert.deepStrictEqual(r.issued, []);
  assert.strictEqual(r.skipped.length, 2);
  assert.strictEqual(r.skipped[0].reason, '같은 이름이 둘 이상 있습니다. 이름 뒤에 숫자를 붙여 구분해 주세요.');
  assert.strictEqual(store.tabs.교직원[0].상태, '');
});
test('listStaff: 상태 표시', () => {
  const store = makeMemStore({교직원: [
    row({아이디:'가', 상태:''}), row({아이디:'나', 상태:'사용', 첫로그인:'TRUE'}),
    row({아이디:'다', 상태:'사용', 첫로그인:'FALSE'}), row({아이디:'라', 상태:'사용', 첫로그인:'TRUE', 실패횟수:'5'}),
    row({아이디:'마', 상태:'중지'}),
  ]});
  assert.deepStrictEqual(plain(core.listStaff(store).map(s => s.status)), ['미발급','첫 로그인 전','사용 중','잠김','사용 중지']);
  assert.strictEqual('비밀번호' in core.listStaff(store)[0], false);
});
test('resetPassword·unlock·deactivate', () => {
  const store = makeMemStore({교직원: [row({아이디:'김하늘', 상태:'사용', 첫로그인:'FALSE', 실패횟수:'5', 비밀번호:'v1$1000$aa$bb'})],
    세션: [{토큰해시:'x', 아이디:'김하늘', 만료:'2999-01-01T00:00:00.000Z'}]});
  assert.strictEqual(core.unlockAccount(store, '김하늘'), true);
  assert.strictEqual(store.tabs.교직원[0].실패횟수, '0');
  assert.deepStrictEqual(plain(core.resetPassword(store, platform, '김하늘', 'abcd')), {ok:false, reason:'전화 뒷자리는 숫자 4자리여야 합니다.'});
  assert.deepStrictEqual(plain(core.resetPassword(store, platform, '김하늘', '77')), {ok:true});
  assert.strictEqual(core.verifyPassword(platform, '0077', store.tabs.교직원[0].비밀번호), true);
  assert.strictEqual(store.tabs.교직원[0].첫로그인, 'TRUE');
  assert.strictEqual(store.tabs.세션.length, 0);
  assert.strictEqual(core.deactivateAccount(store, '김하늘'), true);
  assert.strictEqual(store.tabs.교직원[0].상태, '중지');
  assert.strictEqual(core.unlockAccount(store, '없는사람'), false);
});
test('resetPassword: 없는 사람·미발급 계정', () => {
  const store = makeMemStore({교직원: [row({아이디:'가'})]});
  assert.deepStrictEqual(plain(core.resetPassword(store, platform, '없는사람', '1234')), {ok:false, reason:'명단에서 찾을 수 없습니다.'});
});
