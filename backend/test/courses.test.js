const test = require('node:test');
const assert = require('node:assert');
const { loadCore, makeMemStore } = require('./helpers.js');
const core = loadCore();
const plain = (x) => JSON.parse(JSON.stringify(x));
const defaults = () => makeMemStore({ 필수연수: plain(core.DEFAULT_COURSES) });
const row = (o) => Object.assign({ 이름: '', 대상직종: '', 주기: '', 필요시간: '', 찾는낱말: '', 꾸러미: '' }, o);

test('기본 기준표는 16개이고 모두 교원 대상 꾸러미 연수다', () => {
  const list = plain(core.listCourses(defaults()));
  assert.strictEqual(list.length, 16);
  assert.ok(list.every((c) => c.inPackage === true && c.cycleYears === 1 && c.minutes === null));
  assert.ok(list.every((c) => core.courseAppliesTo(c, '교원') && !core.courseAppliesTo(c, '공무직')));
  assert.deepStrictEqual(list.map((c) => c.name).slice(0, 3), ['긴급복지', '장애인식', '장애인학대']);
});
test('주제 맞추기: 변형된 이름도 맞는 연수로 이어지고 비슷한 이름끼리 섞이지 않는다', () => {
  const courses = core.listCourses(defaults());
  const cases = { '다문화5': '다문화교육', '4대폭력예방': '4대폭력', '장애인식1': '장애인식', '장애인학대': '장애인학대',
    '학교폭력2': '학교폭력', '적극행정3시간': '적극행정', '공직자안\n보1': '공직자안보', '통일의식': '', '교': '', '': '' };
  Object.keys(cases).forEach((topic) => assert.strictEqual(core.matchTopic(courses, topic), cases[topic], topic));
});
test('연수명 맞추기', () => {
  const courses = core.listCourses(defaults());
  assert.strictEqual(core.matchCourseName(courses, '학교폭력 예방 및 대처 역량 강화'), '학교폭력');
  assert.strictEqual(core.matchCourseName(courses, '수업 나눔 직무연수'), '');
});
test('여러 낱말이 맞으면 가장 긴 낱말의 연수를 고른다', () => {
  const store = makeMemStore({ 필수연수: [row({ 이름: '폭력일반', 대상직종: '전체', 찾는낱말: '폭력' }), row({ 이름: '학교폭력', 대상직종: '전체' })] });
  assert.strictEqual(core.matchTopic(core.listCourses(store), '학교폭력2'), '학교폭력');
});
test('대상직종: 전체·쉼표 목록·빈칸', () => {
  const store = makeMemStore({ 필수연수: [
    row({ 이름: '가', 대상직종: '전체' }), row({ 이름: '나', 대상직종: '교원, 일반직' }), row({ 이름: '다', 대상직종: '' }),
  ] });
  const [a, b, c] = core.listCourses(store);
  assert.strictEqual(core.courseAppliesTo(a, '공무직'), true);
  assert.strictEqual(core.courseAppliesTo(b, '일반직'), true);
  assert.strictEqual(core.courseAppliesTo(b, '공무직'), false);
  assert.strictEqual(core.courseAppliesTo(c, '교원'), false);
});
test('관리자가 고친 줄을 너그럽게 읽는다', () => {
  const store = makeMemStore({ 필수연수: [
    row({ 이름: '' , 대상직종: '전체' }),
    row({ 이름: ' 심폐소생술 ', 대상직종: '전체', 주기: '2', 필요시간: '60', 찾는낱말: '심폐소생, CPR' }),
    row({ 이름: '안전', 대상직종: '교원', 주기: 'abc', 필요시간: '', 찾는낱말: '', 꾸러미: 'TRUE' }),
    row({ 이름: '영', 대상직종: '교원', 주기: '0' }),
  ] });
  const list = plain(core.listCourses(store));
  assert.strictEqual(list.length, 3);
  assert.deepStrictEqual(list[0], { name: '심폐소생술', jobs: '전체', cycleYears: 2, minutes: 60, keywords: ['심폐소생', 'CPR'], inPackage: false });
  assert.deepStrictEqual(list[1], { name: '안전', jobs: ['교원'], cycleYears: 1, minutes: null, keywords: ['안전'], inPackage: true });
  assert.strictEqual(list[2].cycleYears, 1);
});

test('주제가 연수 이름과 똑같으면 찾는 낱말이 달라도 그 연수다', () => {
  const { loadCore, makeMemStore } = require('./helpers.js');
  const c = loadCore();
  const courses = c.listCourses(makeMemStore({ 필수연수: [
    { 이름: '청렴 교육', 대상직종: '전체', 주기: '', 필요시간: '', 찾는낱말: '부패방지', 꾸러미: 'TRUE' },
    { 이름: '안전', 대상직종: '전체', 주기: '', 필요시간: '', 찾는낱말: '청렴교육과정', 꾸러미: 'TRUE' },
  ] }));
  assert.strictEqual(c.matchTopic(courses, '청렴교육'), '청렴 교육');
  assert.strictEqual(c.matchTopic(courses, '청렴 교육 2'), '청렴 교육');
  assert.strictEqual(c.matchTopic(courses, '부패방지1'), '청렴 교육');
});
