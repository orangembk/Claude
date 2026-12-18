const test = require('node:test');
const assert = require('node:assert');
const { core, plain, setup, T2026 } = require('./request-helpers.js');
const NONE = { name: null, date: null, jobType: null, dept: null, minutes: null, certNo: null, course: null, state: null };
const cols = (o) => Object.assign({}, NONE, o);
const b64 = (text) => Buffer.from(text, 'utf8').toString('base64');
const un64 = (b) => Buffer.from(b, 'base64').toString('utf8');
const R = (id, state, o) => Object.assign({ id, jobType: '교원', dept: '교무부', grade: '', state, date: '', minutes: null, certNo: '', via: '', hasFile: false, certId: '' }, o || {});
const results = [
  R('김하늘', '이수', { date: '2026-03-22', minutes: 1500, certNo: '가상교연-2026-000001' }),
  R('이준호', '미이수'), R('오세훈', '해당 없음', { jobType: '일반직', dept: '행정실' }), R('박서연', '이수', { date: '2026-04-10', minutes: 120 }),
];
const cellMap = (cells) => Object.fromEntries(cells.map((c) => [c.row + ',' + c.col, c.value]));

test('guessTemplate: 머리글 줄과 칸을 찾는다', () => {
  const g = plain(core.guessTemplate([['2026 연수 이수 현황'], [], ['연번', '소속', '성 명', '이수일자', '연수시간', '비고']]));
  assert.deepStrictEqual(g, { headerRow: 2, columns: cols({ name: 2, date: 3, dept: 1, minutes: 4 }) });
});
test('guessTemplate: 이름과 꼭 같은 칸을 먼저 고른다', () => {
  const g = plain(core.guessTemplate([['연수기관 이름', '이름', '이수 여부', '이수번호', '과정명', '직종']]));
  assert.deepStrictEqual(g.columns, cols({ name: 1, state: 2, certNo: 3, course: 4, jobType: 5 }));
});
test('guessTemplate: 머리글이 없으면 -1', () => {
  assert.deepStrictEqual(plain(core.guessTemplate([['가', '나'], ['1', '2']])), { headerRow: -1, columns: NONE });
  assert.deepStrictEqual(plain(core.guessTemplate([])), { headerRow: -1, columns: NONE });
});
test('planFill: 빈 서식에는 대상 순서대로 이름까지 쓴다', () => {
  const rows = [['연번', '성명', '이수일', '시간', '이수번호', '이수여부', '연수명']];
  const p = plain(core.planFill(rows, 0, cols({ name: 1, date: 2, minutes: 3, certNo: 4, state: 5, course: 6 }), results, '아동학대'));
  const m = cellMap(p.cells);
  assert.strictEqual(m['1,1'], '김하늘');
  assert.strictEqual(m['1,2'], '2026-03-22');
  assert.strictEqual(m['1,3'], '25시간');
  assert.strictEqual(m['1,4'], '가상교연-2026-000001');
  assert.strictEqual(m['1,5'], '이수');
  assert.strictEqual(m['1,6'], '아동학대');
  assert.strictEqual(m['2,1'], '이준호');
  assert.strictEqual(m['2,2'], '');
  assert.strictEqual(m['2,5'], '미이수');
  assert.strictEqual(m['3,1'], '박서연');
  assert.strictEqual(m['1,0'], undefined);
  assert.strictEqual(p.filled, 3);
  assert.deepStrictEqual(p.notInTemplate, []);
  assert.deepStrictEqual(p.duplicates, []);
});
test('planFill: 이름이 적힌 서식은 이름이 같은 줄에만 채운다', () => {
  const rows = [['제목'], ['성명', '이수일', '시간'], ['이준호', '', ''], ['김 하늘', '', ''], ['외부강사', '', ''], ['', '', '']];
  const p = plain(core.planFill(rows, 1, cols({ name: 0, date: 1, minutes: 2 }), results, '아동학대'));
  assert.deepStrictEqual(cellMap(p.cells), { '2,1': '', '2,2': '', '3,1': '2026-03-22', '3,2': '25시간' });
  assert.strictEqual(p.filled, 2);
  assert.deepStrictEqual(p.notInTemplate, ['박서연']);
});
test('planFill: 서식에 같은 이름이 두 번이면 채우지 않는다', () => {
  const rows = [['성명', '이수일'], ['김하늘', ''], ['김 하늘', ''], ['이준호', '']];
  const p = plain(core.planFill(rows, 0, cols({ name: 0, date: 1 }), results, 'x'));
  assert.deepStrictEqual(p.duplicates, ['김하늘']);
  assert.deepStrictEqual(p.cells, []);
});

function ready() {
  const t = setup();
  t.addCert({ 아이디: '김하늘', 꾸러미: 'TRUE', 주제: T2026, 시간: '1500', 이수번호: '가상교연-2026-000001' });
  const id = t.make().data.request.id;
  return Object.assign(t, { id, me: t.as('박서연') });
}
test('request.template.read: 서식의 머리글을 읽어 추측한다', () => {
  const { call, me, id } = ready();
  const d = call('request.template.read', me, { id, fileName: '서식.xlsx', base64: b64('연번\t성명\t이수일\n1\t\t') }).data;
  assert.deepStrictEqual(d, { headerRow: 0, columns: cols({ name: 1, date: 2 }), header: ['연번', '성명', '이수일'], named: 0 });
  const named = call('request.template.read', me, { id, fileName: '서식.XLSX', base64: b64('성명\t이수일\n김하늘\t\n외부강사\t') }).data;
  assert.strictEqual(named.named, 2);
  const none = call('request.template.read', me, { id, fileName: '서식.xlsx', base64: b64('가\t나') }).data;
  assert.strictEqual(none.headerRow, -1);
  assert.deepStrictEqual(none.header, []);
});
test('request.template.fill: 채운 파일을 돌려준다', () => {
  const { call, me, id } = ready();
  const d = call('request.template.fill', me, { id, fileName: '제출 서식.xlsx', base64: b64('연번\t성명\t이수일'), headerRow: 0, columns: cols({ name: 1, date: 2 }) }).data;
  assert.strictEqual(d.fileName, '2026 아동학대 예방교육 이수 조사_서식.xlsx');
  assert.strictEqual(d.filled, 4);
  assert.deepStrictEqual(d.notInTemplate, []);
  assert.strictEqual(un64(d.base64).split('\n')[1], '\t김하늘\t2026-03-22');
});
test('request.template.*: 잘못된 입력', () => {
  const { call, me, id, files, as } = ready();
  const ok = { id, fileName: '서식.xlsx', base64: b64('성명\t이수일'), headerRow: 0, columns: cols({ name: 0, date: 1 }) };
  const err = (action, over, token) => call(action, token || me, Object.assign({}, ok, over)).error;
  for (const action of ['request.template.read', 'request.template.fill']) {
    assert.deepStrictEqual(err(action, { fileName: 'a.hwp' }), { code: 'INVALID', message: '엑셀(.xlsx) 파일만 올릴 수 있습니다.' });
    assert.deepStrictEqual(err(action, { base64: 'A'.repeat(7000004) }), { code: 'INVALID', message: '서식 파일이 5MB보다 큽니다.' });
    assert.deepStrictEqual(err(action, { base64: '' }), { code: 'INVALID', message: '서식 파일을 읽지 못했습니다. 엑셀에서 다시 저장해 올려 주세요.' });
    assert.deepStrictEqual(err(action, { base64: b64('읽기실패') }), { code: 'INVALID', message: '서식 파일을 읽지 못했습니다. 엑셀에서 다시 저장해 올려 주세요.' });
    assert.strictEqual(err(action, {}, as('이준호')).code, 'NOT_FOUND');
  }
  assert.strictEqual(err('request.template.fill', { columns: cols({ date: 1 }) }).message, '이름을 적을 칸을 골라 주세요.');
  assert.strictEqual(err('request.template.fill', { columns: cols({ name: 1, date: 1 }) }).message, '한 칸은 한 가지에만 연결해 주세요.');
  assert.strictEqual(err('request.template.fill', { columns: cols({ name: 99 }) }).message, '이름을 적을 칸을 골라 주세요.');
  assert.strictEqual(err('request.template.fill', { headerRow: -1 }).message, '머리글 줄을 다시 확인해 주세요.');
  assert.strictEqual(err('request.template.fill', { base64: b64('성명\n김하늘\n김하늘'), columns: cols({ name: 0 }) }).message, '서식에 같은 이름이 두 번 있습니다: 김하늘. 한 줄만 남기고 다시 올려 주세요.');
  files.failFill = true;
  assert.deepStrictEqual(err('request.template.fill', {}), { code: 'SERVER', message: '서식에 채우지 못했습니다. 잠시 뒤 다시 시도해 주세요.' });
});

test('request.template.fill: 서식에 적힌 이름이 대상자와 하나도 맞지 않으면 채우지 않고 알려 준다', () => {
  const t = ready();
  let filled = 0;
  const fill = t.files.sheetFill.bind(t.files);
  t.files.sheetFill = (...a) => { filled++; return fill(...a); };
  const r = t.call('request.template.fill', t.me, { id: t.id, fileName: '서식.xlsx', base64: b64('성명\t이수일\n(예시) 홍길동\t\n합계\t'), headerRow: 0, columns: cols({ name: 0, date: 1 }) });
  assert.strictEqual(r.ok, false);
  assert.strictEqual(r.error.code, 'INVALID');
  assert.strictEqual(r.error.message, '서식의 이름 칸에 적힌 글자가 대상자 이름과 하나도 맞지 않습니다. 예시 줄이나 합계 줄을 지우고 다시 올리거나, 이름 칸과 머리글 줄을 다시 확인해 주세요.');
  assert.strictEqual(filled, 0);
});
