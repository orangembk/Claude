const test = require('node:test');
const assert = require('node:assert');
const { core, plain, setup, cert, T2026 } = require('./request-helpers.js');
const Y = { from: '2026-01-01', to: '2026-12-31' };
const me = { id: '김하늘', jobType: '교원' };
const jk = (keyword, rows, period) => plain(core.judgeKeyword(keyword, rows, me, period || Y));

test('judgeKeyword: 연수명에 낱말이 있는 확인된 이수증', () => {
  const row = cert({ 번호: 'k1', 연수명: '2026 학교안전교육 직무연수', 이수일: '2026-05-02', 시간: '900', 이수번호: 'N-9' });
  assert.deepStrictEqual(jk('학교 안전', [row]), { state: '이수', date: '2026-05-02', minutes: 900, certNo: 'N-9', via: '개별', certId: 'k1' });
  assert.strictEqual(jk('학교 안전', [Object.assign({}, row, { 확인: 'FALSE' })]).state, '미이수');
  assert.strictEqual(jk('학교 안전', [Object.assign({}, row, { 이수일: '2025-12-30' })]).state, '미이수');
  assert.strictEqual(jk('학교 안전', [Object.assign({}, row, { 아이디: '박서연' })]).state, '미이수');
  assert.strictEqual(jk('소방', [row]).state, '미이수');
  assert.deepStrictEqual(jk('소방', []), { state: '미이수', date: '', minutes: null, certNo: '', via: '', certId: '' });
});
test('judgeKeyword: 꾸러미 주제에서도 찾고, 가장 늦은 이수증을 쓴다', () => {
  const pack = cert({ 번호: 'p1', 연수명: '(교원)2026년 법정의무연수 꾸러미', 꾸러미: 'TRUE', 주제: '학교안전,인성', 이수일: '2026-03-22', 시간: '1500' });
  assert.strictEqual(jk('학교안전', [pack]).via, '꾸러미');
  const later = cert({ 번호: 'k2', 연수명: '학교안전 심화', 이수일: '2026-09-01' });
  assert.strictEqual(jk('학교안전', [pack, later]).certId, 'k2');
  assert.strictEqual(jk('학교안전', [later, pack]).certId, 'k2');
});

function surveyed() {
  const t = setup();
  t.addCert({ 번호: 'pk', 아이디: '김하늘', 연수명: '(교원)2026년 법정의무연수 꾸러미 과정', 꾸러미: 'TRUE', 꾸러미연도: '2026', 주제: T2026, 시간: '1500', 이수번호: '가상교연-2026-000001' }, 'QUJD');
  t.addCert({ 번호: 'one', 아이디: '박서연', 연수명: '아동학대 신고의무자 교육', 연결연수: '아동학대', 이수일: '2026-04-10', 시간: '120', 이수번호: '가상-77' });
  const id = t.make({ cond: { jobTypes: ['교원'], add: ['오세훈'] } }).data.request.id;
  return Object.assign(t, { id });
}
const byId = (rows) => Object.fromEntries(rows.map((r) => [r.id, r]));

test('request.result: 대상자별 이수 여부', () => {
  const { call, as, id } = surveyed();
  const d = call('request.result', as('박서연'), { id }).data;
  assert.deepStrictEqual(d.rows.map((r) => r.id), ['김하늘', '박서연', '이준호', '정다은', '오세훈']);
  const r = byId(d.rows);
  assert.deepStrictEqual(r['김하늘'], { id: '김하늘', jobType: '교원', dept: '교무부', grade: '3', state: '이수', date: '2026-03-22', minutes: 1500, certNo: '가상교연-2026-000001', via: '꾸러미', hasFile: true });
  assert.strictEqual(r['박서연'].state, '이수');
  assert.strictEqual(r['박서연'].via, '개별');
  assert.strictEqual(r['박서연'].hasFile, false);
  assert.strictEqual(r['이준호'].state, '미이수');
  assert.strictEqual(r['오세훈'].state, '해당 없음');
  assert.deepStrictEqual(d.summary, { done: 2, total: 4 });
  assert.strictEqual(d.request.title, '2026 아동학대 예방교육 이수 조사');
  assert.strictEqual(JSON.stringify(d).includes('certId'), false);
});
test('request.result: 이수 기간 밖의 이수증은 세지 않는다', () => {
  const t = setup();
  t.addCert({ 아이디: '박서연', 연수명: '아동학대', 연결연수: '아동학대', 이수일: '2026-02-10' });
  const id = t.make({ survey: { course: '아동학대', from: '2026-03-01', to: '2026-12-31' } }).data.request.id;
  assert.strictEqual(byId(t.call('request.result', t.as('박서연'), { id }).data.rows)['박서연'].state, '미이수');
});
test('request.result: 낱말 조사', () => {
  const t = setup();
  t.addCert({ 아이디: '오세훈', 연수명: '2026 개인정보 보호 교육', 이수일: '2026-06-01', 시간: '60' });
  const id = t.make({ cond: {}, survey: { keyword: '개인정보보호', from: '2026-01-01', to: '2026-12-31' } }).data.request.id;
  const d = t.call('request.result', t.as('박서연'), { id }).data;
  assert.strictEqual(byId(d.rows)['오세훈'].state, '이수');
  assert.deepStrictEqual(d.summary, { done: 1, total: 6 });
});
test('request.result: 사용 중지되거나 명단에서 빠진 대상자', () => {
  const { store, call, as, id } = surveyed();
  store.update('교직원', '아이디', '정다은', { 상태: '중지' });
  store.remove('교직원', '아이디', '이준호');
  const d = call('request.result', as('박서연'), { id }).data;
  const r = byId(d.rows);
  assert.deepStrictEqual(r['정다은'], { id: '정다은', jobType: '교원', dept: '교무부', grade: '1', state: '사용 중지', date: '', minutes: null, certNo: '', via: '', hasFile: false });
  assert.deepStrictEqual(r['이준호'], { id: '이준호', jobType: '', dept: '', grade: '', state: '명단에 없음', date: '', minutes: null, certNo: '', via: '', hasFile: false });
  assert.deepStrictEqual(d.summary, { done: 2, total: 2 });
});
test('request.result: 만든 사람과 관리자만', () => {
  const { call, as, id } = surveyed();
  assert.strictEqual(call('request.result', as('이준호'), { id }).error.code, 'NOT_FOUND');
  assert.strictEqual(call('request.result', as('김하늘'), { id }).ok, true);
});
test('request.inbox: 내가 대상인 진행 중 요청', () => {
  const { goTo, call, as, make, id } = surveyed();
  const mine = call('request.inbox', as('이준호')).data.items;
  assert.deepStrictEqual(mine, [{ id, title: '2026 아동학대 예방교육 이수 조사', notice: '', maker: '박서연', due: '2026-12-24', late: false, kind: '연수', label: '아동학대', state: '미이수', date: '' }]);
  const done = call('request.inbox', as('김하늘')).data.items[0];
  assert.strictEqual(done.state, '이수');
  assert.strictEqual(done.date, '2026-03-22');
  assert.strictEqual(call('request.inbox', as('오세훈')).data.items[0].state, '해당 없음');
  assert.strictEqual(call('request.inbox', as('한지우')).data.items.length, 0);
  make({ title: '먼저 내는 조사', due: '2026-12-20' });
  assert.deepStrictEqual(call('request.inbox', as('이준호')).data.items.map((i) => i.due), ['2026-12-20', '2026-12-24']);
  goTo('2026-12-24T16:00:00.000Z'); // 한국은 25일
  assert.deepStrictEqual(call('request.inbox', as('이준호')).data.items.map((i) => i.late), [true, true]);
  goTo('2026-12-24T03:00:00.000Z');
  assert.deepStrictEqual(call('request.inbox', as('이준호')).data.items.map((i) => i.late), [true, false]);
  call('request.close', as('박서연'), { id });
  assert.strictEqual(call('request.inbox', as('이준호')).data.items.length, 1);
});
test('request.result: 시간이 모자란 사람도 대상 수에 넣는다(연수를 골라 만든 예전 조사)', () => {
  const t = setup();
  t.store.append('필수연수', { 이름: '학교안전교육', 대상직종: '전체', 주기: '1', 필요시간: '900', 찾는낱말: '학교안전', 꾸러미: '' });
  t.addCert({ 아이디: '오세훈', 연결연수: '학교안전교육', 이수일: '2026-06-01', 시간: '600' });
  const id = t.make({ cond: {}, survey: { course: '학교안전교육', from: '2026-01-01', to: '2026-12-31' } }).data.request.id;
  const d = t.call('request.result', t.as('박서연'), { id }).data;
  assert.strictEqual(d.rows.find((r) => r.id === '오세훈').state, '시간 부족');
  assert.deepStrictEqual(d.summary, { done: 0, total: 6 });
});
