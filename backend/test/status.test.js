const test = require('node:test');
const assert = require('node:assert');
const { loadCore, makeMemStore } = require('./helpers.js');
const core = loadCore();
const plain = (x) => JSON.parse(JSON.stringify(x));

const T2026 = '긴급복지,장애인식,장애인학대,부정청탁,부패방지,정보공개,감염병예방,공직자안보,인성,교육활동침해,아동학대,학교폭력,다문화교육,적극행정,이해충돌방지,4대폭력';
const T2025 = '긴급복지,장애인식,장애인학대,부정청탁,부패방지,정보공개,감염병예방,공직자안보,인성,교육활동침해,아동학대,학교폭력,다문화,적극행정,이해충돌방지';
const courses = core.listCourses(makeMemStore({ 필수연수: plain(core.DEFAULT_COURSES).concat([
  { 이름: '심폐소생술', 대상직종: '전체', 주기: '2', 필요시간: '240', 찾는낱말: '심폐소생', 꾸러미: '' },
]) }));
const course = (name) => courses.find((c) => c.name === name);
let seq = 0;
const cert = (o) => Object.assign({ 번호: 'c' + (++seq), 아이디: '김하늘', 연수명: '', 시작일: '', 이수일: '2026-03-22', 시간: '', 이수번호: '', 꾸러미: '', 꾸러미연도: '', 주제: '', 연결연수: '', 확인: 'TRUE' }, o);
const pack = (o) => cert(Object.assign({ 꾸러미: 'TRUE', 주제: T2026, 시간: '1500', 이수번호: 'N-1' }, o));
const teacher = { id: '김하늘', jobType: '교원' };
const worker = { id: '한지우', jobType: '공무직' };
const P = (start, year) => core.periodOf(start, year);
const Y2026 = P('01-01', 2026);

test('periodOf: 기준 연도의 시작과 끝', () => {
  assert.deepStrictEqual(plain(P('01-01', 2026)), { year: 2026, from: '2026-01-01', to: '2026-12-31', label: '2026년' });
  assert.deepStrictEqual(plain(P('03-01', 2026)), { year: 2026, from: '2026-03-01', to: '2027-02-28', label: '2026학년도' });
  assert.strictEqual(P('03-01', 2027).to, '2028-02-29');
});
test('currentYear: 지금이 속한 기준 연도(한국 시각)', () => {
  assert.strictEqual(core.currentYear('03-01', new Date('2026-02-28T03:00:00Z')), 2025);
  assert.strictEqual(core.currentYear('03-01', new Date('2026-03-01T03:00:00Z')), 2026);
  assert.strictEqual(core.currentYear('01-01', new Date('2026-12-18T00:00:00Z')), 2026);
  // 한국 시각으로는 이미 새해
  assert.strictEqual(core.currentYear('01-01', new Date('2026-12-31T15:30:00Z')), 2027);
});
test('꾸러미 이수증 한 장이 주제에 적힌 연수를 모두 채운다', () => {
  const rows = [pack({})];
  const s = plain(core.packageStatus(courses, rows, teacher, Y2026));
  assert.deepStrictEqual(s, { state: '이수', done: 16, total: 16, missing: [], date: '2026-03-22' });
  const j = plain(core.judgeCourse(course('학교폭력'), rows, teacher, Y2026));
  assert.deepStrictEqual(j, { state: '이수', date: '2026-03-22', minutes: 1500, certNo: 'N-1', via: '꾸러미', certId: rows[0].번호, total: null, need: null });
});
test('주제에 없는 연수는 빠진 연수로 센다', () => {
  const s = plain(core.packageStatus(courses, [pack({ 주제: T2025 })], teacher, Y2026));
  assert.strictEqual(s.state, '이수 · 빠진 연수 1개');
  assert.deepStrictEqual(s.missing, ['4대폭력']);
  assert.strictEqual(s.done, 15);
});
test('빠진 연수를 개별 이수증으로 채우면 이수가 된다', () => {
  const rows = [pack({ 주제: T2025 }), cert({ 연결연수: '4대폭력', 이수일: '2026-09-01' })];
  assert.strictEqual(core.packageStatus(courses, rows, teacher, Y2026).state, '이수');
  assert.strictEqual(core.judgeCourse(course('4대폭력'), rows, teacher, Y2026).via, '개별');
});
test('꾸러미 없이 개별 이수증만 있으면 일부 이수, 하나도 없으면 미이수', () => {
  const rows = ['긴급복지', '인성', '학교폭력'].map((name) => cert({ 연결연수: name }));
  const s = plain(core.packageStatus(courses, rows, teacher, Y2026));
  assert.strictEqual(s.state, '일부 이수 (3/16)');
  assert.strictEqual(s.date, '');
  assert.strictEqual(core.packageStatus(courses, [], teacher, Y2026).state, '미이수');
});
test('확인하지 않은·기간 밖·남의 이수증은 쓰지 않는다', () => {
  assert.strictEqual(core.packageStatus(courses, [pack({ 확인: 'FALSE' })], teacher, Y2026).state, '미이수');
  assert.strictEqual(core.packageStatus(courses, [pack({ 이수일: '2025-12-31' })], teacher, Y2026).state, '미이수');
  assert.strictEqual(core.packageStatus(courses, [pack({ 이수일: '2027-01-01' })], teacher, Y2026).state, '미이수');
  assert.strictEqual(core.packageStatus(courses, [pack({ 아이디: '박서연' })], teacher, Y2026).state, '미이수');
  assert.strictEqual(core.packageStatus(courses, [pack({ 이수일: '' })], teacher, Y2026).state, '미이수');
});
test('기준 연도 시작이 03-01이면 2월 이수증은 전 학년도에 속한다', () => {
  const rows = [pack({ 이수일: '2026-02-28' })];
  assert.strictEqual(core.packageStatus(courses, rows, teacher, P('03-01', 2025)).state, '이수');
  assert.strictEqual(core.packageStatus(courses, rows, teacher, P('03-01', 2026)).state, '미이수');
});
test('직종에 해당하지 않는 연수는 해당 없음', () => {
  assert.strictEqual(core.packageStatus(courses, [], worker, Y2026).state, '해당 없음');
  assert.strictEqual(core.judgeCourse(course('인성'), [], worker, Y2026).state, '해당 없음');
  assert.deepStrictEqual(plain(core.myStatus(courses, [], worker, Y2026)).map((r) => r.course), ['심폐소생술']);
  assert.strictEqual(core.myStatus(courses, [], teacher, Y2026).length, 17);
});
test('주기가 2년인 연수는 지난해 이수증도 인정한다', () => {
  const c = course('심폐소생술');
  assert.strictEqual(core.judgeCourse(c, [cert({ 연결연수: '심폐소생술', 이수일: '2025-06-01', 시간: '240' })], teacher, Y2026).state, '이수');
  assert.strictEqual(core.judgeCourse(c, [cert({ 연결연수: '심폐소생술', 이수일: '2024-06-01', 시간: '240' })], teacher, Y2026).state, '미이수');
});
test('필요시간이 있는 연수는 주기 안 이수증의 시간을 더한다', () => {
  const c = course('심폐소생술');
  const rows = [
    cert({ 연결연수: '심폐소생술', 이수일: '2025-06-01', 시간: '120', 이수번호: 'A-1' }),
    cert({ 연결연수: '심폐소생술', 이수일: '2026-04-01', 시간: '120', 이수번호: 'A-2' }),
  ];
  const j = core.judgeCourse(c, rows, teacher, Y2026);
  assert.strictEqual(j.state, '이수');
  assert.strictEqual(j.total, 240);
  assert.strictEqual(j.need, 240);
  assert.strictEqual(j.date, '2026-04-01');
  assert.strictEqual(j.certNo, 'A-2');
});
test('더한 시간이 모자라면 시간 부족', () => {
  const c = course('심폐소생술');
  const j = core.judgeCourse(c, [cert({ 연결연수: '심폐소생술', 시간: '120' })], teacher, Y2026);
  assert.strictEqual(j.state, '시간 부족');
  assert.strictEqual(j.total, 120);
  assert.strictEqual(j.need, 240);
  assert.strictEqual(j.date, '2026-03-22');
  // 주기 밖 이수증, 남의 이수증, 확인하지 않은 이수증은 더하지 않는다
  const more = [
    cert({ 연결연수: '심폐소생술', 시간: '120' }),
    cert({ 연결연수: '심폐소생술', 이수일: '2024-06-01', 시간: '120' }),
    cert({ 연결연수: '심폐소생술', 아이디: '박서연', 시간: '120' }),
    cert({ 연결연수: '심폐소생술', 시간: '120', 확인: '' }),
  ];
  assert.strictEqual(core.judgeCourse(c, more, teacher, Y2026).total, 120);
});
test('시간을 모르는 이수증이 있으면 이수로 본다', () => {
  const j = core.judgeCourse(course('심폐소생술'), [cert({ 연결연수: '심폐소생술', 시간: '' })], teacher, Y2026);
  assert.strictEqual(j.state, '이수');
  assert.strictEqual(j.total, null);
});
test('꾸러미 이수증이 덮는 연수는 시간을 따지지 않는다', () => {
  const store = makeMemStore({ 필수연수: [{ 이름: '인성', 대상직종: '교원', 주기: '1', 필요시간: '600', 찾는낱말: '인성', 꾸러미: 'TRUE' }] });
  const c = core.listCourses(store)[0];
  const j = core.judgeCourse(c, [pack({})], teacher, Y2026);
  assert.strictEqual(j.state, '이수');
  assert.strictEqual(j.total, null);
});
test('근거가 둘이면 이수일이 늦은 것을 쓴다', () => {
  const rows = [pack({ 이수일: '2026-03-22' }), cert({ 연결연수: '인성', 이수일: '2026-10-05', 이수번호: 'N-9' })];
  const j = core.judgeCourse(course('인성'), rows, teacher, Y2026);
  assert.strictEqual(j.date, '2026-10-05');
  assert.strictEqual(j.certNo, 'N-9');
});
test('미이수 결과의 모양', () => {
  assert.deepStrictEqual(plain(core.judgeCourse(course('인성'), [], teacher, Y2026)),
    { state: '미이수', date: '', minutes: null, certNo: '', via: '', certId: '', total: null, need: null });
});
