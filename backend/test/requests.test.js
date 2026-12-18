const test = require('node:test');
const assert = require('node:assert');
const { setup } = require('./request-helpers.js');
const NOT_FOUND = '요청을 찾을 수 없습니다.';

test('request.options: 고를 수 있는 값과 기본 이수 기간', () => {
  const { call, as } = setup();
  const d = call('request.options', as('박서연')).data;
  assert.strictEqual(d.courses.length, 16);
  assert.deepStrictEqual(d.period, { from: '2026-01-01', to: '2026-12-31' });
  assert.deepStrictEqual(d.jobTypes, ['교원', '일반직', '공무직']);
  assert.deepStrictEqual(Object.keys(d.staff[0]).sort(), ['dept', 'grade', 'id', 'jobType', 'role']);
});
test('request.preview: 조건에 맞는 사람', () => {
  const { call, as } = setup();
  assert.deepStrictEqual(call('request.preview', as('박서연'), { cond: { roles: ['담임'] } }).data.ids, ['김하늘', '정다은']);
});
test('request.create: 대상을 확정해 적는다', () => {
  const { store, make } = setup();
  const r = make();
  assert.strictEqual(r.ok, true);
  const q = r.data.request;
  assert.strictEqual(q.targetCount, 4);
  assert.strictEqual(q.status, '진행');
  assert.strictEqual(q.kind, '연수');
  assert.strictEqual(q.maker, '박서연');
  assert.strictEqual(q.due, '2026-12-24');
  assert.deepStrictEqual(q.survey, { course: '아동학대', keyword: '', from: '2026-01-01', to: '2026-12-31', label: '아동학대', minutes: null });
  assert.strictEqual(q.copies, false);
  assert.strictEqual(q.createdAt, '2026-12-18T03:00:00.000Z');
  assert.deepStrictEqual(store.tabs['요청대상'].map((x) => x['아이디']), ['김하늘', '박서연', '이준호', '정다은']);
  assert.strictEqual(store.tabs['요청대상'][0]['요청'], q.id);
});
test('request.create: 낱말 조사와 사본', () => {
  const { make } = setup();
  const q = make({ survey: { keyword: ' 학교 안전 ', from: '2026-03-01', to: '2026-12-31' }, copies: true, reason: '교육청 제출용 사본 첨부' }).data.request;
  assert.strictEqual(q.survey.keyword, '학교 안전');
  assert.strictEqual(q.survey.label, '학교 안전');
  assert.strictEqual(q.copies, true);
  assert.strictEqual(q.reason, '교육청 제출용 사본 첨부');
});
test('request.create: 잘못된 입력은 까닭을 알려 준다', () => {
  const { make, store } = setup();
  const msg = (over) => { const r = make(over); assert.strictEqual(r.ok, false, JSON.stringify(over)); assert.strictEqual(r.error.code, 'INVALID'); return r.error.message; };
  assert.strictEqual(msg({ title: '  ' }), '제목을 100자 안으로 적어 주세요.');
  assert.strictEqual(msg({ title: '가'.repeat(101) }), '제목을 100자 안으로 적어 주세요.');
  assert.strictEqual(msg({ notice: '가'.repeat(2001) }), '안내문은 2000자까지 적을 수 있습니다.');
  assert.strictEqual(msg({ due: '2026-12-17' }), '기한은 오늘 이후 날짜로 골라 주세요.');
  assert.strictEqual(msg({ due: '2026-02-30' }), '기한은 오늘 이후 날짜로 골라 주세요.');
  assert.strictEqual(msg({ due: '' }), '기한은 오늘 이후 날짜로 골라 주세요.');
  assert.strictEqual(msg({ cond: { depts: ['없는부서'] } }), '대상자가 한 명도 없습니다. 대상 조건을 확인해 주세요.');
  assert.strictEqual(msg({ survey: {} }), '확인할 연수를 고르거나 낱말을 적어 주세요.');
  assert.strictEqual(msg({ survey: { course: '아동학대', keyword: '아동' } }), '확인할 연수를 고르거나 낱말을 적어 주세요.');
  assert.strictEqual(msg({ survey: { keyword: '가' } }), '낱말은 2자 이상 30자 이하로 적어 주세요.');
  assert.strictEqual(msg({ survey: { course: '없는연수' } }), '고른 연수가 기준표에 없습니다. 다시 골라 주세요.');
  assert.strictEqual(msg({ survey: { course: '아동학대', from: '2026-12-31', to: '2026-01-01' } }), '이수 기간을 2026-01-01처럼 적고, 시작이 끝보다 뒤가 되지 않게 해 주세요.');
  assert.strictEqual(msg({ survey: { course: '아동학대', from: '올해', to: '2026-01-01' } }), '이수 기간을 2026-01-01처럼 적고, 시작이 끝보다 뒤가 되지 않게 해 주세요.');
  assert.strictEqual(msg({ copies: true, reason: '제출용' }), '이수증 사본을 받으려면 사유를 5자 이상 200자 이하로 적어 주세요.');
  assert.strictEqual(msg({ kind: '파일' }), '아직 준비 중인 종류입니다.');
  assert.strictEqual(store.tabs['요청'].length, 0);
  assert.strictEqual(store.tabs['요청대상'].length, 0);
});
test('오늘이 기한인 요청은 만들 수 있다', () => {
  const { make } = setup();
  assert.strictEqual(make({ due: '2026-12-18' }).ok, true);
});
test('request.mine: 내가 만든 것만, 관리자는 전체도', () => {
  const { call, as, make } = setup();
  make();
  make({ title: '둘째 조사' });
  assert.deepStrictEqual(call('request.mine', as('박서연')).data.requests.map((r) => r.title).sort(), ['2026 아동학대 예방교육 이수 조사', '둘째 조사']);
  assert.strictEqual(call('request.mine', as('이준호')).data.requests.length, 0);
  assert.strictEqual(call('request.mine', as('이준호'), { all: true }).data.requests.length, 0);
  assert.strictEqual(call('request.mine', as('김하늘')).data.requests.length, 0);
  assert.strictEqual(call('request.mine', as('김하늘'), { all: true }).data.requests.length, 2);
});
test('만든 사람도 관리자도 아니면 찾을 수 없다고 답한다', () => {
  const { call, as, make, store } = setup();
  const id = make().data.request.id;
  for (const action of ['request.get', 'request.close', 'request.delete', 'request.setTargets']) {
    const r = call(action, as('이준호'), { id, ids: ['이준호'] });
    assert.strictEqual(r.error.code, 'NOT_FOUND', action);
    assert.strictEqual(r.error.message, NOT_FOUND);
  }
  assert.strictEqual(call('request.get', as('박서연'), { id: 'nope' }).error.code, 'NOT_FOUND');
  assert.strictEqual(store.tabs['요청'][0]['상태'], '진행');
  assert.strictEqual(store.tabs['요청대상'].length, 4);
  assert.deepStrictEqual(call('request.get', as('김하늘'), { id }).data.targets, ['김하늘', '박서연', '이준호', '정다은']);
});
test('request.setTargets: 대상을 고친다', () => {
  const { call, as, make } = setup();
  const id = make().data.request.id;
  const r = call('request.setTargets', as('박서연'), { id, ids: ['김하늘', '한지우', '없는사람', '한지우'] });
  assert.strictEqual(r.data.request.targetCount, 2);
  assert.deepStrictEqual(call('request.get', as('박서연'), { id }).data.targets, ['김하늘', '한지우']);
  assert.strictEqual(call('request.setTargets', as('박서연'), { id, ids: [] }).error.message, '대상자가 한 명도 없습니다. 대상 조건을 확인해 주세요.');
  assert.strictEqual(call('request.close', as('박서연'), { id }).ok, true);
  assert.strictEqual(call('request.get', as('박서연'), { id }).data.request.status, '마감');
  assert.strictEqual(call('request.setTargets', as('박서연'), { id, ids: ['김하늘'] }).error.message, '마감한 요청은 고칠 수 없습니다.');
});
test('request.delete: 요청과 대상을 지운다', () => {
  const { call, as, make, store } = setup();
  const id = make().data.request.id;
  const other = make({ title: '남는 조사' }).data.request.id;
  assert.strictEqual(call('request.delete', as('박서연'), { id }).ok, true);
  assert.strictEqual(call('request.get', as('박서연'), { id }).error.code, 'NOT_FOUND');
  assert.deepStrictEqual(store.tabs['요청'].map((r) => r['번호']), [other]);
  assert.strictEqual(store.tabs['요청대상'].every((r) => r['요청'] === other), true);
});
test('명단이 바뀌어도 이미 만든 요청의 대상은 그대로다', () => {
  const { call, as, make, store } = setup();
  const id = make().data.request.id;
  store.append('교직원', { 아이디: '새교원', 직종: '교원', 부서: '교무부', 상태: '사용' });
  assert.strictEqual(call('request.get', as('박서연'), { id }).data.request.targetCount, 4);
});
test('시트의 대상조건·설정이 망가져 있어도 목록은 나온다', () => {
  const { call, as, make, store } = setup();
  make();
  store.tabs['요청'][0]['대상조건'] = '{망가짐';
  store.tabs['요청'][0]['설정'] = '';
  const q = call('request.mine', as('박서연')).data.requests[0];
  assert.deepStrictEqual(q.cond.jobTypes, []);
  assert.strictEqual(q.survey.label, '');
});

test('request.setTargets: 50명이 넘는 학교에서도 고른 사람이 잘리지 않는다', () => {
  const { call, as, make, store, platform } = setup();
  const { core } = require('./request-helpers.js');
  for (let i = 0; i < 60; i++) {
    store.append('교직원', { 아이디: '가상' + i, 직종: '교원', 부서: '교무부', 학년: '', 반: '', 교원구분: '', 관리자: '', 전화뒷자리: '1234', 비밀번호: '', 상태: '', 첫로그인: '', 실패횟수: '', 잠긴때: '' });
  }
  core.issueAccounts(store, platform);
  const made = make({ cond: {} }).data.request;
  assert.strictEqual(made.targetCount, 66);
  const ids = call('request.get', as('박서연'), { id: made.id }).data.targets.slice(0, 65);
  assert.strictEqual(call('request.setTargets', as('박서연'), { id: made.id, ids }).data.request.targetCount, 65);
  assert.strictEqual(call('request.get', as('박서연'), { id: made.id }).data.targets.length, 65);
});
test('대상자 줄은 한 번에 묶어 적는다', () => {
  const { call, as, make, store } = setup();
  const batches = [];
  const single = [];
  const append = store.append;
  store.append = (tab, row) => { single.push(tab); append(tab, row); };
  store.appendMany = (tab, rows) => { batches.push([tab, rows.length]); rows.forEach((r) => append(tab, r)); };
  const id = make().data.request.id;
  call('request.setTargets', as('박서연'), { id, ids: ['김하늘', '오세훈'] });
  assert.deepStrictEqual(batches, [['요청대상', 4], ['요청대상', 2]]);
  assert.strictEqual(single.includes('요청대상'), false);
  assert.strictEqual(store.readAll('요청대상').length, 2);
});
