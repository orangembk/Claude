const test = require('node:test');
const assert = require('node:assert');
const { loadCore } = require('./helpers.js');
const core = loadCore();
const plain = (x) => JSON.parse(JSON.stringify(x));
const p = (id, jobType, dept, grade, role, status) => ({ id, jobType, dept, grade, klass: '', role, isAdmin: false, status: status || '사용 중' });
const staff = [
  p('김하늘', '교원', '교무부', '3', '담임'), p('박서연', '교원', '교무부', '', '비교과'), p('이준호', '교원', '교무부', '', '전담'),
  p('정다은', '교원', '교무부', '1', '담임', '첫 로그인 전'), p('오세훈', '일반직', '행정실', '', ''), p('한지우', '공무직', '행정실', '', '', '잠김'),
  p('가상인', '교원', '교무부', '1', '담임', '사용 중지'), p('미발급', '교원', '교무부', '1', '담임', '미발급'),
];
const pick = (cond) => plain(core.resolveTargets(staff, core.cleanCond(cond)));

test('조건이 없으면 쓸 수 있는 사람 전부', () => {
  assert.deepStrictEqual(pick({}), ['김하늘', '박서연', '이준호', '정다은', '오세훈', '한지우']);
  assert.deepStrictEqual(pick(null), ['김하늘', '박서연', '이준호', '정다은', '오세훈', '한지우']);
});
test('구분 안에서는 하나라도, 구분끼리는 모두', () => {
  assert.deepStrictEqual(pick({ jobTypes: ['교원'], roles: ['담임'] }), ['김하늘', '정다은']);
  assert.deepStrictEqual(pick({ jobTypes: ['일반직', '공무직'] }), ['오세훈', '한지우']);
  assert.deepStrictEqual(pick({ depts: ['행정실'], roles: ['담임'] }), []);
});
test('더하기와 빼기', () => {
  assert.deepStrictEqual(pick({ grades: ['1'], add: ['한지우', '가상인', '없는사람'], remove: ['정다은'] }), ['한지우']);
  assert.deepStrictEqual(pick({ grades: [1], add: [' 김 하늘 '] }), ['김하늘', '정다은']);
});
test('cleanCond는 모양을 다듬는다', () => {
  const c = plain(core.cleanCond({ jobTypes: '교원', add: [' 김 하늘 ', '김하늘', '', null], grades: [3, '3'], x: 1 }));
  assert.deepStrictEqual(c, { jobTypes: [], depts: [], grades: ['3'], roles: [], add: ['김하늘'], remove: [] });
  // 구분 값은 50개까지, 사람(더하기·빼기)은 큰 학교도 잘리지 않게 넉넉히.
  const many = Array.from({ length: 80 }, (_, i) => 'p' + i);
  assert.strictEqual(core.cleanCond({ jobTypes: many }).jobTypes.length, 50);
  assert.strictEqual(core.cleanCond({ add: many }).add.length, 80);
  assert.strictEqual(core.cleanCond({ remove: many }).remove.length, 80);
});
test('50명 넘게 빼도 뺀 사람이 되살아나지 않는다', () => {
  const big = Array.from({ length: 66 }, (_, i) => ({ id: '가상' + i, jobType: '교원', dept: '', grade: '', role: '', status: '사용 중' }));
  const remove = big.slice(0, 55).map((x) => x.id);
  assert.strictEqual(core.resolveTargets(big, core.cleanCond({ remove })).length, 11);
});
test('targetOptions는 쓸 수 있는 사람에게서 나온 값만', () => {
  const o = plain(core.targetOptions(staff));
  assert.deepStrictEqual(o.jobTypes, ['교원', '일반직', '공무직']);
  assert.deepStrictEqual(o.depts, ['교무부', '행정실']);
  assert.deepStrictEqual(o.grades, ['1', '3']);
  assert.deepStrictEqual(o.roles, ['담임', '비교과', '전담']);
  assert.strictEqual(o.staff.length, 6);
  assert.deepStrictEqual(o.staff[0], { id: '김하늘', jobType: '교원', dept: '교무부', grade: '3', role: '담임' });
});
