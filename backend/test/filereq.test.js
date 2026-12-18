const test = require('node:test');
const assert = require('node:assert');
const { setup } = require('./request-helpers.js');

const B = (text) => Buffer.from(text).toString('base64');
const FILE = { kind: '파일', title: '현장체험학습 계획서 제출', notice: '양식에 맞춰 내 주세요.', due: '2026-12-24', cond: { jobTypes: ['교원'] }, file: { max: 1 } };
const HWP = { fileName: '계획서.hwpx', mimeType: 'application/octet-stream', base64: B('계획서 내용') };

function ready(over) {
  const t = setup();
  t.store.tabs.제출파일 = [];
  const made = t.call('request.create', t.as('박서연'), Object.assign({}, FILE, over || {}));
  assert.strictEqual(made.ok, true, JSON.stringify(made));
  t.id = made.data.request.id;
  t.request = made.data.request;
  t.submit = (who, file) => t.call('request.file.submit', t.as(who), Object.assign({ id: t.id }, file || HWP));
  return t;
}

test('request.create: 파일 취합을 만든다', () => {
  const t = ready();
  assert.strictEqual(t.request.kind, '파일');
  assert.deepStrictEqual(t.request.file, { max: 1, formName: '' });
  assert.strictEqual(t.request.targetCount, 4);
  assert.strictEqual(t.store.tabs.요청[0].종류, '파일');
});
test('request.create: 양식 파일을 붙이면 보관하고 이름을 알려 준다', () => {
  const t = ready({ file: { max: 3, form: { fileName: '계획서 양식.hwpx', mimeType: '', base64: B('양식') } } });
  assert.deepStrictEqual(t.request.file, { max: 3, formName: '계획서 양식.hwpx' });
  assert.strictEqual(Object.keys(t.files.items).length, 1);
  assert.strictEqual(JSON.stringify(t.request).includes('"f1"'), false);
});
test('request.create: 파일 취합의 잘못된 값', () => {
  const t = setup();
  const msg = (file) => t.call('request.create', t.as('박서연'), Object.assign({}, FILE, { file })).error.message;
  assert.strictEqual(msg({ max: 0 }), '낼 파일 수는 1개부터 5개까지 정할 수 있습니다.');
  assert.strictEqual(msg({ max: 6 }), '낼 파일 수는 1개부터 5개까지 정할 수 있습니다.');
  assert.strictEqual(msg({ max: 1, form: { fileName: '양식.exe', base64: B('x') } }), '한글, PDF, 엑셀, 워드, 파워포인트, 사진(JPG, PNG), ZIP 파일만 올릴 수 있습니다.');
  assert.strictEqual(msg({ max: 1, form: { fileName: '양식.hwp', base64: '' } }), '파일 내용이 비어 있습니다. 다시 골라 주세요.');
  assert.strictEqual(t.store.tabs.요청.length, 0);
  assert.strictEqual(Object.keys(t.files.items).length, 0);
});

test('request.inbox: 파일 취합이 내야 할 것으로 보인다', () => {
  const t = ready({ file: { max: 2, form: { fileName: '양식.hwpx', base64: B('양식') } } });
  const items = t.call('request.inbox', t.as('이준호')).data.items;
  assert.deepStrictEqual(items, [{ id: t.id, title: FILE.title, notice: FILE.notice, maker: '박서연', due: '2026-12-24', late: false, kind: '파일', state: '안 냄', max: 2, formName: '양식.hwpx', files: [] }]);
  assert.deepStrictEqual(t.call('request.inbox', t.as('오세훈')).data.items, []);
});
test('request.file.submit: 대상자가 파일을 낸다', () => {
  const t = ready();
  const r = t.submit('이준호');
  assert.strictEqual(r.ok, true, JSON.stringify(r));
  assert.strictEqual(r.data.files.length, 1);
  assert.strictEqual(r.data.files[0].name, '계획서.hwpx');
  assert.strictEqual(r.data.files[0].at, '2026-12-18T03:00:00.000Z');
  const item = t.call('request.inbox', t.as('이준호')).data.items[0];
  assert.strictEqual(item.state, '냄');
  assert.deepStrictEqual(item.files, r.data.files);
  const row = t.store.tabs.제출파일[0];
  assert.strictEqual(row.요청, t.id);
  assert.strictEqual(row.아이디, '이준호');
  assert.strictEqual(row.크기, String(Buffer.from('계획서 내용').length));
});
test('request.file.submit: 한 개만 내는 요청은 다시 내면 앞의 것을 바꾼다', () => {
  const t = ready();
  t.submit('이준호');
  const r = t.submit('이준호', { fileName: '고친 계획서.pdf', mimeType: 'application/pdf', base64: B('새 내용') });
  assert.deepStrictEqual(r.data.files.map((f) => f.name), ['고친 계획서.pdf']);
  assert.strictEqual(t.store.tabs.제출파일.length, 1);
  assert.strictEqual(Object.keys(t.files.items).length, 1);
});
test('request.file.submit: 여러 개 내는 요청은 정한 수까지', () => {
  const t = ready({ file: { max: 2 } });
  t.submit('이준호');
  assert.strictEqual(t.submit('이준호', { fileName: '둘.pdf', base64: B('2') }).data.files.length, 2);
  const third = t.submit('이준호', { fileName: '셋.pdf', base64: B('3') });
  assert.deepStrictEqual(third.error, { code: 'INVALID', message: '파일은 2개까지 낼 수 있습니다. 낸 파일을 지우고 다시 올려 주세요.' });
});
test('request.file.submit: 낼 수 없는 경우', () => {
  const t = ready();
  assert.strictEqual(t.submit('오세훈').error.code, 'NOT_FOUND');
  assert.strictEqual(t.call('request.file.submit', t.as('이준호'), Object.assign({}, HWP, { id: '없는번호' })).error.code, 'NOT_FOUND');
  assert.strictEqual(t.submit('이준호', { fileName: '바이러스.exe', base64: B('x') }).error.message, '한글, PDF, 엑셀, 워드, 파워포인트, 사진(JPG, PNG), ZIP 파일만 올릴 수 있습니다.');
  assert.strictEqual(t.submit('이준호', { fileName: '빈.pdf', base64: '' }).error.message, '파일 내용이 비어 있습니다. 다시 골라 주세요.');
  const big = 'A'.repeat(Math.ceil((10 * 1024 * 1024 + 3) / 3) * 4);
  assert.strictEqual(t.submit('이준호', { fileName: '큰.pdf', base64: big }).error.message, '파일이 10MB보다 큽니다. 더 작은 파일로 올려 주세요.');
  t.call('request.close', t.as('박서연'), { id: t.id });
  assert.deepStrictEqual(t.submit('이준호').error, { code: 'INVALID', message: '마감한 요청에는 파일을 낼 수 없습니다.' });
  assert.strictEqual(t.store.tabs.제출파일.length, 0);
  // 연수 조사에는 파일을 낼 수 없다
  const survey = t.make().data.request.id;
  assert.strictEqual(t.call('request.file.submit', t.as('이준호'), Object.assign({}, HWP, { id: survey })).error.code, 'NOT_FOUND');
});
test('request.file.remove: 낸 사람이 마감 전에 지운다', () => {
  const t = ready();
  const file = t.submit('이준호').data.files[0].id;
  assert.strictEqual(t.call('request.file.remove', t.as('정다은'), { id: t.id, file }).error.code, 'NOT_FOUND');
  assert.strictEqual(t.call('request.file.remove', t.as('박서연'), { id: t.id, file }).error.code, 'NOT_FOUND');
  const r = t.call('request.file.remove', t.as('이준호'), { id: t.id, file });
  assert.deepStrictEqual(r.data.files, []);
  assert.strictEqual(Object.keys(t.files.items).length, 0);
  const again = t.submit('이준호').data.files[0].id;
  t.call('request.close', t.as('박서연'), { id: t.id });
  assert.strictEqual(t.call('request.file.remove', t.as('이준호'), { id: t.id, file: again }).error.message, '마감한 요청에서는 파일을 지울 수 없습니다.');
});
test('request.file.get: 낸 사람, 만든 사람, 관리자만 받는다', () => {
  const t = ready();
  const file = t.submit('이준호').data.files[0].id;
  for (const who of ['이준호', '박서연', '김하늘']) {
    assert.deepStrictEqual(t.call('request.file.get', t.as(who), { file }).data, { fileName: '계획서.hwpx', mimeType: 'application/octet-stream', base64: HWP.base64 }, who);
  }
  assert.strictEqual(t.call('request.file.get', t.as('정다은'), { file }).error.code, 'NOT_FOUND');
  assert.strictEqual(t.call('request.file.get', t.as('오세훈'), { file }).error.code, 'NOT_FOUND');
  assert.strictEqual(t.call('request.file.get', t.as('이준호'), { file: '없음' }).error.code, 'NOT_FOUND');
});
test('request.file.form: 대상자와 만든 사람, 관리자가 양식을 받는다', () => {
  const t = ready({ file: { max: 1, form: { fileName: '양식.hwpx', base64: B('양식') } } });
  for (const who of ['이준호', '박서연', '김하늘']) {
    assert.strictEqual(t.call('request.file.form', t.as(who), { id: t.id }).data.fileName, '양식.hwpx', who);
  }
  assert.strictEqual(t.call('request.file.form', t.as('오세훈'), { id: t.id }).error.code, 'NOT_FOUND');
  const none = ready();
  assert.strictEqual(none.call('request.file.form', none.as('이준호'), { id: none.id }).error.code, 'NOT_FOUND');
});

test('request.result: 파일 취합은 낸 사람과 안 낸 사람을 보여 준다', () => {
  const t = ready();
  const file = t.submit('이준호').data.files[0];
  assert.strictEqual(t.call('request.result', t.as('이준호'), { id: t.id }).error.code, 'NOT_FOUND');
  const d = t.call('request.result', t.as('박서연'), { id: t.id }).data;
  assert.strictEqual(d.request.kind, '파일');
  assert.deepStrictEqual(d.summary, { done: 1, total: 4 });
  assert.deepStrictEqual(d.rows.map((r) => [r.id, r.state]), [['김하늘', '안 냄'], ['박서연', '안 냄'], ['이준호', '냄'], ['정다은', '안 냄']]);
  assert.deepStrictEqual(d.rows[2], { id: '이준호', jobType: '교원', dept: '교무부', grade: '', state: '냄', at: file.at, files: [file] });
});
test('request.file.bundle: 낸 파일을 묶어 받는다(이름은 학년 또는 부서_이름_제목)', () => {
  const t = ready({ file: { max: 2 } });
  t.submit('이준호');
  t.submit('이준호', { fileName: '붙임.pdf', base64: B('붙임') });
  t.submit('김하늘', { fileName: '계획.HWP', base64: B('3학년') });
  assert.strictEqual(t.call('request.file.bundle.list', t.as('이준호'), { id: t.id }).error.code, 'NOT_FOUND');
  const list = t.call('request.file.bundle.list', t.as('박서연'), { id: t.id }).data;
  assert.deepStrictEqual(list.items.map((x) => x.name), ['3학년_김하늘_현장체험학습 계획서 제출.hwp', '교무부_이준호_현장체험학습 계획서 제출.hwpx', '교무부_이준호_현장체험학습 계획서 제출.pdf']);
  assert.strictEqual(list.parts.length, 1);
  assert.strictEqual(list.parts[0].count, 3);
  const got = t.call('request.file.bundle.get', t.as('박서연'), { id: t.id, part: 0 }).data;
  assert.strictEqual(got.fileName, '현장체험학습 계획서 제출_제출파일.zip');
  assert.deepStrictEqual(JSON.parse(Buffer.from(got.base64, 'base64').toString('utf8')), list.items.map((x) => x.name));
  assert.strictEqual(t.call('request.file.bundle.get', t.as('박서연'), { id: t.id, part: 1 }).error.code, 'INVALID');
  assert.strictEqual(t.store.tabs.열람기록.length, 0);
});
test('request.delete: 파일 취합을 지우면 낸 파일과 양식도 지운다', () => {
  const t = ready({ file: { max: 1, form: { fileName: '양식.hwpx', base64: B('양식') } } });
  t.submit('이준호');
  assert.strictEqual(Object.keys(t.files.items).length, 2);
  assert.strictEqual(t.call('request.delete', t.as('박서연'), { id: t.id }).ok, true);
  assert.strictEqual(Object.keys(t.files.items).length, 0);
  assert.strictEqual(t.store.tabs.제출파일.length, 0);
});
test('파일 취합에는 연수 조사용 내려받기를 쓸 수 없다', () => {
  const t = ready();
  for (const action of ['request.excel', 'request.bundle.list']) {
    assert.strictEqual(t.call(action, t.as('박서연'), { id: t.id }).error.code, 'NOT_FOUND', action);
  }
});
