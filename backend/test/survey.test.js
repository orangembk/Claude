const test = require('node:test');
const assert = require('node:assert');
const { core, plain, setup, cert, T2026 } = require('./request-helpers.js');
const Y = { from: '2026-01-01', to: '2026-12-31' };
const me = { id: '김하늘', jobType: '교원' };
const jk = (keyword, rows, period) => plain(core.judgeKeyword(keyword, rows, me, period || Y));

test('judgeKeyword: 연수명에 낱말이 있는 확인된 이수증', () => {
  const row = cert({ 번호: 'k1', 연수명: '2026 학교안전교육 직무연수', 이수일: '2026-05-02', 시간: '900', 이수번호: 'N-9' });
  assert.deepStrictEqual(jk('학교 안전', [row]), { state: '이수', date: '2026-05-02', minutes: 900, certNo: 'N-9', via: '개별', certId: 'k1', total: null, certIds: ['k1'] });
  assert.strictEqual(jk('학교 안전', [Object.assign({}, row, { 확인: 'FALSE' })]).state, '미이수');
  assert.strictEqual(jk('학교 안전', [Object.assign({}, row, { 이수일: '2025-12-30' })]).state, '미이수');
  assert.strictEqual(jk('학교 안전', [Object.assign({}, row, { 아이디: '박서연' })]).state, '미이수');
  assert.strictEqual(jk('소방', [row]).state, '미이수');
  assert.deepStrictEqual(jk('소방', []), { state: '미이수', date: '', minutes: null, certNo: '', via: '', certId: '', total: null, certIds: [] });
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
  assert.deepStrictEqual(r['김하늘'], { id: '김하늘', jobType: '교원', dept: '교무부', grade: '3', state: '이수', date: '2026-03-22', minutes: 1500, total: null, certNo: '가상교연-2026-000001', via: '꾸러미', hasFile: true });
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
  assert.deepStrictEqual(r['정다은'], { id: '정다은', jobType: '교원', dept: '교무부', grade: '1', state: '사용 중지', date: '', minutes: null, total: null, certNo: '', via: '', hasFile: false });
  assert.deepStrictEqual(r['이준호'], { id: '이준호', jobType: '', dept: '', grade: '', state: '명단에 없음', date: '', minutes: null, total: null, certNo: '', via: '', hasFile: false });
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
  assert.deepStrictEqual(mine, [{ id, title: '2026 아동학대 예방교육 이수 조사', notice: '', maker: '박서연', due: '2026-12-24', late: false, kind: '연수', label: '아동학대', state: '미이수', date: '', total: null, need: null }]);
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

// ---- 필요 시간이 있는 조사: 기간 안 이수증의 시간을 더한다 ----
const safety = (o) => cert(Object.assign({ 연수명: '학교안전교육 직무연수', 이수일: '2026-05-02', 시간: '600' }, o));
test('judgeKeyword: 필요 시간이 있으면 기간 안 이수증의 시간을 더한다', () => {
  const rows = [safety({ 번호: 's1', 이수번호: 'A-1' }), safety({ 번호: 's2', 이수일: '2026-09-01', 시간: '300', 이수번호: 'A-2' }), safety({ 번호: 's3', 이수일: '2025-09-01' }), safety({ 번호: 's4', 아이디: '박서연' })];
  const j = plain(core.judgeKeyword('학교안전', rows, me, Y, 900));
  assert.deepStrictEqual(j, { state: '이수', date: '2026-09-01', minutes: 300, certNo: 'A-2', via: '개별', certId: 's2', total: 900, certIds: ['s1', 's2'] });
  const lack = plain(core.judgeKeyword('학교안전', rows.slice(0, 1), me, Y, 900));
  assert.strictEqual(lack.state, '시간 부족');
  assert.strictEqual(lack.total, 600);
  assert.deepStrictEqual(lack.certIds, ['s1']);
  assert.strictEqual(core.judgeKeyword('학교안전', [], me, Y, 900).state, '미이수');
});
test('judgeKeyword: 시간을 모르는 이수증이나 꾸러미 이수증이 있으면 시간을 따지지 않는다', () => {
  assert.deepStrictEqual(plain(core.judgeKeyword('학교안전', [safety({ 번호: 'u1', 시간: '' })], me, Y, 900)).state, '이수');
  assert.strictEqual(core.judgeKeyword('학교안전', [safety({ 번호: 'u1', 시간: '' })], me, Y, 900).total, null);
  const pack = cert({ 번호: 'p1', 꾸러미: 'TRUE', 주제: '학교안전,인성', 시간: '60' });
  const j = core.judgeKeyword('학교안전', [pack], me, Y, 900);
  assert.strictEqual(j.state, '이수');
  assert.strictEqual(j.total, null);
});
test('필요 시간이 있는 조사: 만들기, 결과, 받은 요청', () => {
  const t = setup();
  const bad = t.make({ cond: {}, survey: { keyword: '학교안전', from: '2026-01-01', to: '2026-12-31', hours: '열다섯' } });
  assert.deepStrictEqual(bad.error, { code: 'INVALID', message: '필요 시간은 비워 두거나 0보다 큰 숫자로 적어 주세요.' });
  assert.strictEqual(t.make({ cond: {}, survey: { keyword: '학교안전', from: '2026-01-01', to: '2026-12-31', hours: 0 } }).ok, false);
  const made = t.make({ cond: {}, survey: { keyword: '학교안전', from: '2026-01-01', to: '2026-12-31', hours: '15' } });
  assert.strictEqual(made.ok, true, JSON.stringify(made));
  assert.strictEqual(made.data.request.survey.minutes, 900);
  assert.strictEqual(t.make({ cond: {}, survey: { keyword: '학교안전', from: '2026-01-01', to: '2026-12-31' } }).data.request.survey.minutes, null);
  const id = made.data.request.id;
  t.addCert(safety({ 아이디: '오세훈' }));
  t.addCert(safety({ 아이디: '한지우' }));
  t.addCert(safety({ 아이디: '한지우', 이수일: '2026-10-01', 시간: '300' }));
  const d = t.call('request.result', t.as('박서연'), { id }).data;
  const row = (n) => d.rows.find((r) => r.id === n);
  assert.strictEqual(row('오세훈').state, '시간 부족');
  assert.strictEqual(row('오세훈').total, 600);
  assert.strictEqual(row('오세훈').minutes, 600);
  assert.strictEqual(row('한지우').state, '이수');
  assert.strictEqual(row('한지우').minutes, 900);
  assert.strictEqual(row('김하늘').total, null);
  assert.deepStrictEqual(d.summary, { done: 1, total: 6 });
  const item = t.call('request.inbox', t.as('오세훈')).data.items.find((x) => x.id === id);
  assert.strictEqual(item.state, '시간 부족');
  assert.strictEqual(item.total, 600);
  assert.strictEqual(item.need, 900);
});
test('필요 시간이 있는 조사의 묶음에는 더한 이수증이 모두 들어간다', () => {
  const t = setup();
  const id = t.make({ cond: {}, copies: true, reason: '교육청 제출용', survey: { keyword: '학교안전', from: '2026-01-01', to: '2026-12-31', hours: 15 } }).data.request.id;
  t.addCert(safety({ 아이디: '한지우', 파일이름: '가.pdf' }), 'AAAA');
  t.addCert(safety({ 아이디: '한지우', 이수일: '2026-10-01', 시간: '300', 파일이름: '나.pdf' }), 'BBBB');
  t.addCert(safety({ 아이디: '오세훈', 파일이름: '다.pdf' }), 'CCCC');
  const list = t.call('request.bundle.list', t.as('박서연'), { id }).data;
  assert.deepStrictEqual(list.items.map((x) => x.id), ['한지우', '한지우']);
  assert.strictEqual(new Set(list.items.map((x) => x.name)).size, 2);
});
