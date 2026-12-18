const test = require('node:test');
const assert = require('node:assert');
const { core, plain, setup, T2026 } = require('./request-helpers.js');
const REASON = '교육청 제출용 사본 첨부';
const names = (base64) => JSON.parse(Buffer.from(base64, 'base64').toString('utf8'));

function ready(over) {
  const t = setup();
  t.addCert({ 번호: 'pk', 아이디: '김하늘', 연수명: '(교원)2026년 법정의무연수 꾸러미 과정', 꾸러미: 'TRUE', 주제: T2026, 시간: '1500', 파일이름: '꾸러미.PDF' }, 'QUJD');
  t.addCert({ 번호: 'one', 아이디: '박서연', 연수명: '아동학대 신고의무자 교육', 연결연수: '아동학대', 이수일: '2026-04-10', 파일이름: '스캔.jpg' }, 'QUJDRA==');
  const id = t.make(Object.assign({ copies: true, reason: REASON }, over || {})).data.request.id;
  return Object.assign(t, { id, me: t.as('박서연') });
}

test('request.bundle.list: 들어갈 파일과 묶음', () => {
  const { call, me, id } = ready();
  const d = call('request.bundle.list', me, { id }).data;
  assert.deepStrictEqual(d.items, [{ id: '김하늘', name: '교원_김하늘_아동학대.pdf' }, { id: '박서연', name: '교원_박서연_아동학대.jpg' }]);
  assert.deepStrictEqual(d.parts, [{ count: 2, bytes: 7 }]);
  assert.deepStrictEqual(d.none, []);
});
test('request.bundle.get: 묶음을 주고 이수증마다 기록을 남긴다', () => {
  const { call, me, id, store } = ready();
  const d = call('request.bundle.get', me, { id, part: 0 }).data;
  assert.strictEqual(d.fileName, '2026 아동학대 예방교육 이수 조사_이수증.zip');
  assert.deepStrictEqual(names(d.base64), ['교원_김하늘_아동학대.pdf', '교원_박서연_아동학대.jpg']);
  assert.deepStrictEqual(d.missing, []);
  assert.deepStrictEqual(store.tabs['열람기록'], [
    { 받은사람: '박서연', 주인: '김하늘', 이수증: 'pk', 연수명: '(교원)2026년 법정의무연수 꾸러미 과정', 요청: id, 요청제목: '2026 아동학대 예방교육 이수 조사', 사유: REASON, 때: '2026-12-18T03:00:00.000Z' },
    { 받은사람: '박서연', 주인: '박서연', 이수증: 'one', 연수명: '아동학대 신고의무자 교육', 요청: id, 요청제목: '2026 아동학대 예방교육 이수 조사', 사유: REASON, 때: '2026-12-18T03:00:00.000Z' },
  ]);
  call('request.bundle.get', me, { id, part: 0 });
  assert.strictEqual(store.tabs['열람기록'].length, 4);
});
test('관리자가 받으면 관리자 이름으로 기록된다', () => {
  const { call, as, id, store } = ready();
  assert.strictEqual(call('request.bundle.get', as('김하늘'), { id, part: 0 }).ok, true);
  assert.strictEqual(store.tabs['열람기록'][0]['받은사람'], '김하늘');
});
test('받을 수 없는 경우에는 기록도 남지 않는다', () => {
  const { call, as, me, id, make, store } = ready();
  const plainId = make({ title: '사본 없는 조사' }).data.request.id;
  for (const action of ['request.bundle.list', 'request.bundle.get']) {
    assert.deepStrictEqual(call(action, me, { id: plainId, part: 0 }).error, { code: 'FORBIDDEN', message: '이 요청은 이수증 사본을 받지 않기로 만든 요청입니다.' });
    assert.strictEqual(call(action, as('김하늘'), { id: plainId, part: 0 }).error.code, 'FORBIDDEN');
    assert.strictEqual(call(action, as('이준호'), { id, part: 0 }).error.code, 'NOT_FOUND');
  }
  for (const part of [5, -1, 1, '0', 0.5, null, undefined]) {
    assert.strictEqual(call('request.bundle.get', me, { id, part }).error.message, '받을 묶음이 없습니다. 목록을 다시 불러와 주세요.', String(part));
  }
  assert.strictEqual(store.tabs['열람기록'].length, 0);
});
test('확인 전 이수증과 대상에서 뺀 사람의 이수증은 들어가지 않는다', () => {
  const { call, me, id, store } = ready();
  store.update('이수증', '번호', 'one', { 확인: 'FALSE' });
  call('request.setTargets', me, { id, ids: ['박서연', '이준호'] });
  const d = call('request.bundle.list', me, { id }).data;
  assert.deepStrictEqual(d.items, []);
  assert.deepStrictEqual(d.parts, []);
  assert.strictEqual(call('request.bundle.get', me, { id, part: 0 }).error.code, 'INVALID');
});
test('조사한 연수와 기간에 맞는 근거 한 장만 들어간다', () => {
  const { call, me, id, addCert } = ready();
  addCert({ 번호: 'old', 아이디: '김하늘', 연수명: '아동학대 2025', 연결연수: '아동학대', 이수일: '2025-05-05' }, 'QQ==');
  addCert({ 번호: 'etc', 아이디: '김하늘', 연수명: '학교폭력 연수', 연결연수: '학교폭력', 이수일: '2026-06-06' }, 'QQ==');
  addCert({ 번호: 'new', 아이디: '김하늘', 연수명: '아동학대 보수교육', 연결연수: '아동학대', 이수일: '2026-11-11', 파일이름: 'x.png' }, 'QQ==');
  assert.deepStrictEqual(call('request.bundle.list', me, { id }).data.items[0], { id: '김하늘', name: '교원_김하늘_아동학대.png' });
});
test('드라이브에서 사라진 파일은 알려 주고 기록하지 않는다', () => {
  const { call, me, id, store, files } = ready();
  delete files.items[store.tabs['이수증'][0]['파일']];
  const d = call('request.bundle.get', me, { id, part: 0 }).data;
  assert.deepStrictEqual(d.missing, ['교원_김하늘_아동학대.pdf']);
  assert.deepStrictEqual(store.tabs['열람기록'].map((r) => r['이수증']), ['one']);
});
test('파일 없이 값만 있는 이수증의 주인은 none에 담긴다', () => {
  const { call, me, id, store } = ready();
  store.update('이수증', '번호', 'one', { 파일: '' });
  const d = call('request.bundle.list', me, { id }).data;
  assert.deepStrictEqual(d.none, ['박서연']);
  assert.strictEqual(d.items.length, 1);
});
test('30MB를 넘으면 여러 묶음으로 나눈다', () => {
  const t = ready({ cond: {} });
  for (const who of ['이준호', '정다은']) t.addCert({ 번호: 'c-' + who, 아이디: who, 연수명: '아동학대', 연결연수: '아동학대', 파일이름: 'a.pdf' }, 'QQ==');
  t.files.size = (fileId) => (t.files.items[fileId] ? 12 * 1024 * 1024 : -1);
  const d = t.call('request.bundle.list', t.me, { id: t.id }).data;
  assert.deepStrictEqual(d.parts, [{ count: 2, bytes: 25165824 }, { count: 2, bytes: 25165824 }]);
  assert.strictEqual(t.call('request.bundle.get', t.me, { id: t.id, part: 1 }).data.fileName, '2026 아동학대 예방교육 이수 조사_이수증_2.zip');
  assert.deepStrictEqual(t.store.tabs['열람기록'].map((r) => r['주인']), ['이준호', '정다은']);
  t.files.size = () => -1; // 크기를 모르면 10MB로 센다
  assert.deepStrictEqual(t.call('request.bundle.list', t.me, { id: t.id }).data.parts.map((p) => p.count), [3, 1]);
});
test('bundleNames_: 같은 이름에는 번호를 붙이고 확장자를 정한다', () => {
  const out = plain(core.bundleNames_([
    { jobType: '교원', id: '김하늘', fileName: 'a.pdf', mimeType: '' }, { jobType: '교원', id: '김하늘', fileName: 'b.PDF', mimeType: '' },
    { jobType: '교원', id: '김하늘', fileName: '확장자없음', mimeType: 'image/png' }, { jobType: '', id: '박/서연', fileName: '', mimeType: '' },
    { jobType: '교원', id: '김하늘', fileName: 'c.pdf', mimeType: '' },
  ], '아동:학대'));
  assert.deepStrictEqual(out, ['교원_김하늘_아동_학대.pdf', '교원_김하늘_아동_학대 (2).pdf', '교원_김하늘_아동_학대.png', '_박_서연_아동_학대.pdf', '교원_김하늘_아동_학대 (3).pdf']);
});
test('access.mine과 admin.access.list', () => {
  const { call, as, me, id, goTo } = ready();
  call('request.bundle.get', me, { id, part: 0 });
  goTo('2026-12-18T05:00:00.000Z');
  call('request.bundle.get', as('박서연'), { id, part: 0 });
  const mine = call('access.mine', as('김하늘')).data.rows;
  assert.strictEqual(mine.length, 2);
  assert.deepStrictEqual(mine[0], { who: '박서연', course: '(교원)2026년 법정의무연수 꾸러미 과정', title: '2026 아동학대 예방교육 이수 조사', reason: REASON, at: '2026-12-18T05:00:00.000Z' });
  assert.strictEqual(call('access.mine', as('이준호')).data.rows.length, 0);
  assert.strictEqual(call('admin.access.list', as('박서연')).error.code, 'FORBIDDEN');
  const all = call('admin.access.list', as('김하늘')).data.rows;
  assert.strictEqual(all.length, 4);
  assert.deepStrictEqual(Object.keys(all[0]).sort(), ['at', 'course', 'owner', 'reason', 'title', 'who']);
  call('request.delete', as('박서연'), { id });
  assert.strictEqual(call('access.mine', as('김하늘')).data.rows.length, 2);
});
