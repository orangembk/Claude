const test = require('node:test');
const assert = require('node:assert');
const { setup } = require('./request-helpers.js');

const COLS = [
  { name: '참가', type: '선택', options: ['참가', '불참'], required: true },
  { name: '인원', type: '숫자' },
  { name: '비고', type: '글자' },
];
const ONE = { kind: '표', title: '방과후 지도 희망 조사', notice: '', due: '2026-12-24', cond: { jobTypes: ['교원'] }, table: { mode: '한줄', share: false, cols: COLS } };
const PRE = {
  kind: '표', title: '현장체험학습 참가 조사', notice: '', due: '2026-12-24', cond: {},
  table: {
    mode: '미리', share: false,
    cols: [{ name: '학년', type: '글자', preset: true }, { name: '이름', type: '글자', preset: true }, { name: '참가', type: '선택', options: ['참가', '불참'], required: true }, { name: '비고', type: '글자' }],
    rows: [{ owner: '김하늘', values: ['3', '가상학생1'] }, { owner: '김하늘', values: ['3', '가상학생2'] }, { owner: '정다은', values: ['1', '가상학생3'] }],
  },
};

function ready(base, over) {
  const t = setup();
  const payload = Object.assign({}, base, over || {});
  const made = t.call('request.create', t.as('박서연'), payload);
  assert.strictEqual(made.ok, true, JSON.stringify(made));
  t.id = made.data.request.id;
  t.request = made.data.request;
  t.get = (who) => t.call('request.table.get', t.as(who), { id: t.id });
  t.save = (who, rows) => t.call('request.table.save', t.as(who), { id: t.id, rows });
  t.submit = (who) => t.call('request.table.submit', t.as(who), { id: t.id });
  t.result = (who) => t.call('request.result', t.as(who || '박서연'), { id: t.id });
  return t;
}
const tableOf = (t) => Object.values(t.files.tables)[0];

test('request.create: 한 사람이 한 줄인 표 요청을 만들고 시트에 대상자 줄을 넣는다', () => {
  const t = ready(ONE);
  assert.strictEqual(t.request.kind, '표');
  assert.strictEqual(t.request.targetCount, 4);
  assert.deepStrictEqual(t.request.table, { mode: '한줄', share: false, cols: [
    { name: '참가', type: '선택', options: ['참가', '불참'], required: true, preset: false },
    { name: '인원', type: '숫자', options: [], required: false, preset: false },
    { name: '비고', type: '글자', options: [], required: false, preset: false },
  ] });
  const sheet = tableOf(t);
  assert.strictEqual(sheet.folder, '취합함/요청/' + t.id + '_방과후 지도 희망 조사');
  assert.deepStrictEqual(sheet.rows[0], ['담당', '상태', '고친때', '참가', '인원', '비고']);
  assert.strictEqual(sheet.rows.length, 5);
  assert.deepStrictEqual(sheet.rows[1].slice(1), ['', '', '', '', '']);
  assert.strictEqual(JSON.stringify(t.request).includes('"t1"'), false);
});
test('request.create: 표 요청의 잘못된 값', () => {
  const t = setup();
  const msg = (table, base) => t.call('request.create', t.as('박서연'), Object.assign({}, base || ONE, { table })).error.message;
  const one = (over) => Object.assign({}, ONE.table, over);
  assert.strictEqual(msg(one({ cols: [] })), '칸을 하나 이상 만들어 주세요.');
  assert.strictEqual(msg(one({ cols: new Array(16).fill(0).map((x, i) => ({ name: '칸' + i, type: '글자' })) })), '칸은 15개까지 만들 수 있습니다.');
  assert.strictEqual(msg(one({ cols: [{ name: ' ', type: '글자' }] })), '칸 이름을 20자 안으로 적어 주세요.');
  assert.strictEqual(msg(one({ cols: [{ name: '가', type: '글자' }, { name: '가', type: '숫자' }] })), '같은 이름의 칸이 있습니다: 가');
  assert.strictEqual(msg(one({ cols: [{ name: '가', type: '날짜' }] })), '칸 종류를 다시 골라 주세요.');
  assert.strictEqual(msg(one({ cols: [{ name: '가', type: '선택', options: ['하나'] }] })), "'가' 칸의 선택 목록을 2개 이상 20개 이하로 적어 주세요.");
  assert.strictEqual(msg(one({ mode: '아무' })), '입력 방식을 다시 골라 주세요.');
  const pre = (over) => Object.assign({}, PRE.table, over);
  assert.strictEqual(msg(pre({ rows: [] }), PRE), '미리 넣을 줄을 한 줄 이상 넣어 주세요.');
  assert.strictEqual(msg(pre({ rows: [{ owner: '없는사람', values: ['3', '가'] }] }), PRE), '1번째 줄의 담당자를 다시 골라 주세요.');
  assert.strictEqual(msg(pre({ cols: [{ name: '이름', type: '글자', preset: true }] }), PRE), '대상자가 채울 칸을 하나 이상 만들어 주세요.');
  assert.strictEqual(msg(pre({ cols: [{ name: '참가', type: '글자' }] }), PRE), '미리 넣는 칸을 하나 이상 만들어 주세요.');
  assert.strictEqual(msg(pre({ rows: new Array(501).fill({ owner: '김하늘', values: ['3', '가'] }) }), PRE), '한 요청에는 500줄까지 넣을 수 있습니다.');
  assert.strictEqual(t.store.tabs.요청.length, 0);
  assert.strictEqual(Object.keys(t.files.tables).length, 0);
});
test('request.create: 미리 넣은 줄 요청은 줄의 담당자가 대상이 된다', () => {
  const t = ready(PRE);
  assert.strictEqual(t.request.targetCount, 2);
  assert.deepStrictEqual(t.call('request.get', t.as('박서연'), { id: t.id }).data.targets, ['김하늘', '정다은']);
  assert.deepStrictEqual(tableOf(t).rows[1], ['김하늘', '', '', '3', '가상학생1', '', '']);
});
test('request.table.get: 대상자는 자기 줄만 본다', () => {
  const t = ready(PRE);
  const mine = t.get('김하늘').data;
  assert.strictEqual(mine.request.title, '현장체험학습 참가 조사');
  assert.strictEqual(mine.state, '안 적음');
  assert.deepStrictEqual(mine.rows, [
    { row: 1, owner: '김하늘', mine: true, values: ['3', '가상학생1', '', ''] },
    { row: 2, owner: '김하늘', mine: true, values: ['3', '가상학생2', '', ''] },
  ]);
  assert.strictEqual(t.get('이준호').error.code, 'NOT_FOUND');
  assert.strictEqual(t.get('박서연').error.code, 'NOT_FOUND');
});
test('request.table.get: 서로 보기를 켜면 남의 줄도 보이지만 내 줄만 mine이다', () => {
  const t = ready(PRE, { table: Object.assign({}, PRE.table, { share: true }) });
  const rows = t.get('정다은').data.rows;
  assert.deepStrictEqual(rows.map((r) => [r.owner, r.mine]), [['김하늘', false], ['김하늘', false], ['정다은', true]]);
});
test('request.table.save: 내 줄의 채울 칸만 저장하고 미리 넣은 칸은 그대로 둔다', () => {
  const t = ready(PRE);
  const saved = t.save('김하늘', [{ row: 1, values: ['9', '바꾼이름', '참가', ' 도시락 '] }]);
  assert.strictEqual(saved.ok, true, JSON.stringify(saved));
  assert.strictEqual(saved.data.state, '적는 중');
  assert.deepStrictEqual(t.get('김하늘').data.rows[0].values, ['3', '가상학생1', '참가', '도시락']);
  assert.strictEqual(tableOf(t).rows[1][2] !== '', true);
});
test('request.table.save: 남의 줄, 잘못된 값, 마감한 요청은 저장하지 않는다', () => {
  const t = ready(ONE);
  const row = t.get('김하늘').data.rows[0].row;
  const other = t.get('정다은').data.rows[0].row;
  assert.strictEqual(t.save('김하늘', [{ row: other, values: ['참가', '', ''] }]).error.code, 'NOT_FOUND');
  assert.strictEqual(t.save('김하늘', [{ row, values: ['모름', '', ''] }]).error.message, "'참가' 칸은 목록에서 골라 주세요.");
  assert.strictEqual(t.save('김하늘', [{ row, values: ['참가', '열명', ''] }]).error.message, "'인원' 칸에는 숫자만 적을 수 있습니다.");
  assert.strictEqual(t.save('김하늘', [{ row, values: ['참가', '1,200.5', 'x'.repeat(201)] }]).error.message, "'비고' 칸은 200자까지 적을 수 있습니다.");
  assert.strictEqual(t.save('김하늘', [{ row, values: ['참가', '1,200.5', '=1+1'] }]).ok, true);
  assert.deepStrictEqual(t.get('김하늘').data.rows[0].values, ['참가', '1200.5', '=1+1']);
  assert.strictEqual(t.save('오세훈', [{ row, values: ['참가', '', ''] }]).error.code, 'NOT_FOUND');
  t.call('request.close', t.as('박서연'), { id: t.id });
  assert.strictEqual(t.save('김하늘', [{ row, values: ['불참', '', ''] }]).error.message, '마감한 요청은 고칠 수 없습니다.');
});
test('request.table.submit: 꼭 적을 칸이 비면 막고, 다 적으면 제출함이 된다', () => {
  const t = ready(PRE);
  assert.strictEqual(t.submit('김하늘').error.message, "꼭 적어야 하는 '참가' 칸이 비어 있습니다.");
  t.save('김하늘', [{ row: 1, values: ['', '', '참가', ''] }]);
  assert.strictEqual(t.submit('김하늘').error.message, "꼭 적어야 하는 '참가' 칸이 비어 있습니다.");
  t.save('김하늘', [{ row: 2, values: ['', '', '불참', ''] }]);
  assert.strictEqual(t.submit('김하늘').data.state, '제출함');
  assert.strictEqual(t.get('김하늘').data.state, '제출함');
  // 제출한 뒤에도 고칠 수 있고 제출 표시는 남는다.
  assert.strictEqual(t.save('김하늘', [{ row: 2, values: ['', '', '참가', '고침'] }]).data.state, '제출함');
  assert.strictEqual(t.submit('이준호').error.code, 'NOT_FOUND');
});
test('request.result: 표 요청은 사람별 상태와 모인 표를 준다', () => {
  const t = ready(PRE);
  t.save('김하늘', [{ row: 1, values: ['', '', '참가', ''] }, { row: 2, values: ['', '', '불참', ''] }]);
  t.submit('김하늘');
  const r = t.result().data;
  assert.deepStrictEqual(r.summary, { done: 1, total: 2 });
  assert.deepStrictEqual(r.rows.map((x) => [x.id, x.state, x.count]), [['김하늘', '제출함', 2], ['정다은', '안 적음', 1]]);
  assert.deepStrictEqual(r.table.rows.map((x) => [x.owner].concat(x.values)), [
    ['김하늘', '3', '가상학생1', '참가', ''], ['김하늘', '3', '가상학생2', '불참', ''], ['정다은', '1', '가상학생3', '', ''],
  ]);
  assert.strictEqual(t.result('정다은').error.code, 'NOT_FOUND');
});
test('request.table.excel: 만든 사람이 모인 표를 엑셀로 받는다', () => {
  const t = ready(ONE);
  const x = t.call('request.table.excel', t.as('박서연'), { id: t.id });
  assert.strictEqual(x.data.fileName, '방과후 지도 희망 조사_표.xlsx');
  assert.strictEqual(Buffer.from(x.data.base64, 'base64').subarray(0, 2).toString(), 'PK');
  assert.strictEqual(t.call('request.table.excel', t.as('정다은'), { id: t.id }).error.code, 'NOT_FOUND');
});
test('request.inbox: 표 요청은 내 줄이 있는 사람에게 상태와 함께 보인다', () => {
  const t = ready(PRE);
  const item = t.call('request.inbox', t.as('김하늘')).data.items.filter((i) => i.id === t.id)[0];
  assert.deepStrictEqual([item.kind, item.state, item.count], ['표', '안 적음', 2]);
  assert.strictEqual(t.call('request.inbox', t.as('이준호')).data.items.filter((i) => i.id === t.id).length, 0);
});
test('request.setTargets: 한 줄 요청은 새 대상자의 줄을 더하고, 뺀 사람의 줄은 결과에서 빠진다', () => {
  const t = ready(ONE);
  const row = t.get('김하늘').data.rows[0].row;
  t.save('김하늘', [{ row, values: ['참가', '2', ''] }]);
  assert.strictEqual(t.call('request.setTargets', t.as('박서연'), { id: t.id, ids: ['김하늘', '오세훈'] }).ok, true);
  assert.deepStrictEqual(t.result().data.table.rows.map((x) => x.owner), ['김하늘', '오세훈']);
  assert.strictEqual(t.get('오세훈').data.rows.length, 1);
  assert.strictEqual(t.get('정다은').error.code, 'NOT_FOUND');
  assert.deepStrictEqual(t.get('김하늘').data.rows[0].values, ['참가', '2', '']);
});
test('request.setTargets: 미리 넣은 줄 요청은 대상을 고칠 수 없다', () => {
  const t = ready(PRE);
  assert.strictEqual(t.call('request.setTargets', t.as('박서연'), { id: t.id, ids: ['김하늘'] }).error.message, '미리 넣은 줄을 채우는 요청은 대상을 고칠 수 없습니다. 삭제하고 다시 만들어 주세요.');
});
test('request.delete: 표 요청을 지우면 시트도 지운다', () => {
  const t = ready(ONE);
  assert.strictEqual(t.call('request.delete', t.as('박서연'), { id: t.id }).ok, true);
  assert.strictEqual(Object.keys(t.files.tables).length, 0);
});
test('표 시트가 드라이브에서 지워졌으면 알기 쉬운 말로 알린다', () => {
  const t = ready(ONE);
  Object.keys(t.files.tables).forEach((k) => delete t.files.tables[k]);
  assert.strictEqual(t.get('김하늘').error.message, '표를 찾을 수 없습니다. 드라이브에서 지워졌을 수 있습니다.');
  assert.strictEqual(t.result().error.message, '표를 찾을 수 없습니다. 드라이브에서 지워졌을 수 있습니다.');
});

// ── 학생 취합: 자료 시트의 학생 명렬에서 고른 학년·반의 학생을 줄로 넣는다 ──
const pupil = (g, c, n, name) => ({ 학년: g, 반: c, 번호: n, 이름: name });
const ROSTER = [pupil('3', '', '2', '가상학생2'), pupil('3', '', '1', '가상학생1'), pupil('1', '', '1', '가상학생3'), pupil('5', '', '1', '가상학생4')];
const STU = { kind: '표', title: '현장체험학습 참가 조사', notice: '', due: '2026-12-24', cond: {}, table: { mode: '학생', share: false, classes: [{ grade: '3', klass: '' }, { grade: '1', klass: '' }], cols: [{ name: '참가', type: '선택', options: ['참가', '불참'], required: true }] } };
function withRoster(roster) {
  const t = setup();
  t.store.tabs.학생 = roster || ROSTER.map((r) => Object.assign({}, r));
  t.make = (table) => t.call('request.create', t.as('박서연'), Object.assign({}, STU, table ? { table: Object.assign({}, STU.table, table) } : {}));
  return t;
}
test('request.options: 학생 명렬의 학년·반과 학생 수, 담임을 알려 준다(이름은 주지 않는다)', () => {
  const t = withRoster();
  const o = t.call('request.options', t.as('박서연')).data;
  assert.deepStrictEqual(o.classes, [{ grade: '1', klass: '', count: 1, owner: '정다은' }, { grade: '3', klass: '', count: 2, owner: '김하늘' }, { grade: '5', klass: '', count: 1, owner: '' }]);
  assert.strictEqual(JSON.stringify(o).includes('가상학생'), false);
});
test('request.options: 학생 탭이 없어도 다른 값은 그대로 준다', () => {
  const t = setup();
  assert.deepStrictEqual(t.call('request.options', t.as('박서연')).data.classes, []);
});
test('request.create: 학생 취합은 고른 학년의 학생을 번호 순서로 넣고 담임에게 맡긴다', () => {
  const t = withRoster();
  const made = t.make();
  assert.strictEqual(made.ok, true, JSON.stringify(made));
  assert.strictEqual(made.data.request.table.mode, '학생');
  assert.deepStrictEqual(made.data.request.table.cols.map((c) => [c.name, c.preset]), [['학년', true], ['번호', true], ['이름', true], ['참가', false]]);
  assert.deepStrictEqual(t.call('request.get', t.as('박서연'), { id: made.data.request.id }).data.targets, ['김하늘', '정다은']);
  assert.deepStrictEqual(tableOf(t).rows.slice(1), [
    ['정다은', '', '', '1', '1', '가상학생3', ''], ['김하늘', '', '', '3', '1', '가상학생1', ''], ['김하늘', '', '', '3', '2', '가상학생2', ''],
  ]);
  assert.strictEqual(t.call('request.setTargets', t.as('박서연'), { id: made.data.request.id, ids: ['김하늘'] }).error.message, '학생 취합 요청은 대상을 고칠 수 없습니다. 삭제하고 다시 만들어 주세요.');
});
test('request.create: 반이 적힌 명렬은 반 칸을 넣고 그 반 담임에게 맡긴다', () => {
  const t = withRoster([pupil('3', '2', '1', '가상학생1'), pupil('3', '1', '1', '가상학생2')]);
  t.store.tabs.교직원.filter((r) => r.아이디 === '김하늘')[0].반 = '2';
  t.store.tabs.교직원.filter((r) => r.아이디 === '이준호').forEach((r) => { r.학년 = '3'; r.반 = '1'; r.교원구분 = '담임'; });
  const made = t.make({ classes: [{ grade: '3', klass: '1' }, { grade: '3', klass: '2' }] });
  assert.strictEqual(made.ok, true, JSON.stringify(made));
  assert.deepStrictEqual(tableOf(t).rows.slice(1).map((r) => r.slice(0, 1).concat(r.slice(3))), [['이준호', '3', '1', '1', '가상학생2', ''], ['김하늘', '3', '2', '1', '가상학생1', '']]);
});
test('request.create: 학생 취합의 잘못된 값', () => {
  const t = withRoster();
  const msg = (table) => t.make(table).error.message;
  assert.strictEqual(msg({ classes: [] }), '대상 학년·반을 하나 이상 골라 주세요.');
  assert.strictEqual(msg({ classes: [{ grade: '6', klass: '' }] }), '6학년 학생이 학생 명렬에 없습니다. 화면을 새로 고쳐 주세요.');
  assert.strictEqual(msg({ classes: [{ grade: '5', klass: '' }] }), '5학년 담임을 교직원 명단에서 찾지 못했습니다. 명단의 학년과 교원 구분(담임)을 확인해 주세요.');
  assert.strictEqual(msg({ cols: [{ name: '이름', type: '글자' }] }), '같은 이름의 칸이 있습니다: 이름');
  assert.strictEqual(msg({ cols: [] }), '칸을 하나 이상 만들어 주세요.');
  assert.strictEqual(t.store.tabs.요청.length, 0);
});

// ── 합계: 선택 칸은 항목마다 세고, 숫자 칸은 더한다 ──
test('request.result: 학생 취합은 선택 칸을 학년별·전체로 세고 숫자 칸을 더한다', () => {
  const t = withRoster();
  const made = t.make({ cols: [{ name: '사이즈', type: '선택', options: ['S', 'M', 'L'] }, { name: '수량', type: '숫자' }, { name: '비고', type: '글자' }] });
  const id = made.data.request.id;
  const save = (who, rows) => assert.strictEqual(t.call('request.table.save', t.as(who), { id, rows }).ok, true);
  const mine = (who) => t.call('request.table.get', t.as(who), { id }).data.rows;
  const k = mine('김하늘');
  save('김하늘', [{ row: k[0].row, values: ['', '', '', 'M', '2', 'x'] }, { row: k[1].row, values: ['', '', '', 'M', '0.5', ''] }]);
  const d = mine('정다은');
  save('정다은', [{ row: d[0].row, values: ['', '', '', 'S', '', ''] }]);
  const totals = t.call('request.result', t.as('박서연'), { id }).data.totals;
  assert.deepStrictEqual(totals, [
    { col: '사이즈', type: '선택', heads: ['S', 'M', 'L', '총수량', '안 고름'], groups: [
      { label: '1학년', values: ['1', '0', '0', '1', '0'] }, { label: '3학년', values: ['0', '2', '0', '2', '0'] }, { label: '전체', values: ['1', '2', '0', '3', '0'] },
    ] },
    { col: '수량', type: '숫자', heads: ['합계', '적은 줄', '빈 줄'], groups: [
      { label: '1학년', values: ['0', '0', '1'] }, { label: '3학년', values: ['2.5', '2', '0'] }, { label: '전체', values: ['2.5', '2', '1'] },
    ] },
  ]);
});
test('request.result: 한 사람이 한 줄 요청은 전체 합계만 준다', () => {
  const t = ready(ONE);
  const row = t.get('김하늘').data.rows[0].row;
  t.save('김하늘', [{ row, values: ['참가', '3', ''] }]);
  assert.deepStrictEqual(t.result().data.totals, [
    { col: '참가', type: '선택', heads: ['참가', '불참', '총수량', '안 고름'], groups: [{ label: '전체', values: ['1', '0', '1', '3'] }] },
    { col: '인원', type: '숫자', heads: ['합계', '적은 줄', '빈 줄'], groups: [{ label: '전체', values: ['3', '1', '3'] }] },
  ]);
});
test('request.table.excel: 합계 시트가 함께 들어간다', () => {
  const t = ready(ONE);
  const x = t.call('request.table.excel', t.as('박서연'), { id: t.id });
  const raw = Buffer.from(x.data.base64, 'base64').toString('utf8');
  assert.ok(raw.includes('xl/worksheets/sheet2.xml'));
  assert.ok(raw.includes('총수량'));
});
