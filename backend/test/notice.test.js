// 공문 자동 읽기: 키 보관, 공문 보내기, 초안 다듬기.
const test = require('node:test');
const assert = require('node:assert');
const { setup } = require('./request-helpers.js');

const KEY = 'sk-ant-' + 'x'.repeat(40);
const b64 = (s) => Buffer.from(s, 'utf8').toString('base64');
const PDF = { fileName: '공문.pdf', mimeType: 'application/pdf', base64: b64('%PDF-1.4 가짜') };
const DRAFT = {
  kind: '연수', title: '2026 아동학대 예방교육 이수 현황 제출', notice: '12월 24일까지 이수 현황을 내 주세요.', due: '2026-12-24',
  courseName: '아동학대 예방교육', courseFrom: '2026-01-01', courseTo: '2026-12-31', courseHours: '2',
  cols: [], jobTypes: ['교원'],
};
const says = (obj) => ({ code: 200, data: { stop_reason: 'end_turn', content: [{ type: 'thinking', thinking: '' }, { type: 'text', text: JSON.stringify(obj) }] } });
function on() {
  const t = setup();
  assert.strictEqual(t.call('admin.ai.save', t.as('김하늘'), { key: KEY }).ok, true);
  t.ai.reply = says(DRAFT);
  return t;
}

test('처음에는 꺼져 있고 관리자만 상태를 본다', () => {
  const t = setup();
  assert.deepStrictEqual(t.call('admin.ai.status', t.as('김하늘')).data, { on: false, model: 'claude-haiku-5-5', models: ['claude-haiku-5-5', 'claude-sonnet-5-5', 'claude-opus-5-5'] });
  assert.strictEqual(t.call('admin.ai.status', t.as('정다은')).error.code, 'FORBIDDEN');
  assert.strictEqual(t.call('admin.ai.save', t.as('정다은'), { key: KEY }).error.code, 'FORBIDDEN');
  assert.strictEqual(t.call('request.options', t.as('정다은')).data.noticeRead, false);
});

test('키를 저장하면 켜지고, 키는 응답에도 시트에도 남지 않는다', () => {
  const t = setup();
  const r = t.call('admin.ai.save', t.as('김하늘'), { key: '  ' + KEY + ' ' });
  assert.strictEqual(r.data.on, true);
  assert.strictEqual(t.ai.key, KEY);
  assert.strictEqual(JSON.stringify(r).includes(KEY), false);
  assert.strictEqual(JSON.stringify(t.store.tabs).includes(KEY), false);
  assert.strictEqual(JSON.stringify(t.call('admin.ai.status', t.as('김하늘'))).includes(KEY), false);
  assert.strictEqual(t.call('request.options', t.as('정다은')).data.noticeRead, true);
});

test('키 모양이 아니면 저장하지 않는다', () => {
  const t = setup();
  for (const key of ['', 'abc', 'sk-ant-짧음', 'sk-ant-' + 'x'.repeat(20) + ' ' + 'y'.repeat(20)]) {
    const r = t.call('admin.ai.save', t.as('김하늘'), { key });
    assert.strictEqual(r.error.code, 'INVALID', key);
  }
  assert.strictEqual(t.ai.key, '');
});

test('모델만 바꿀 수 있고, 목록에 없는 모델은 거절한다', () => {
  const t = on();
  const r = t.call('admin.ai.save', t.as('김하늘'), { model: 'claude-sonnet-5-5' });
  assert.strictEqual(r.data.model, 'claude-sonnet-5-5');
  assert.strictEqual(t.ai.key, KEY);
  assert.strictEqual(t.call('admin.ai.save', t.as('김하늘'), { model: 'gpt' }).error.code, 'INVALID');
});

test('키를 지우면 꺼진다', () => {
  const t = on();
  assert.strictEqual(t.call('admin.ai.clear', t.as('김하늘')).data.on, false);
  assert.strictEqual(t.ai.key, '');
  const r = t.call('notice.read', t.as('박서연'), PDF);
  assert.strictEqual(r.error.code, 'INVALID');
  assert.match(r.error.message, /꺼져/);
  assert.strictEqual(t.ai.sent.length, 0);
});

test('PDF 공문을 보내고 초안을 돌려준다', () => {
  const t = on();
  const r = t.call('notice.read', t.as('박서연'), PDF);
  assert.deepStrictEqual(r.data, {
    kind: '연수', title: DRAFT.title, notice: DRAFT.notice, due: '2026-12-24',
    course: { name: '아동학대 예방교육', from: '2026-01-01', to: '2026-12-31', hours: '2' }, cols: [], jobTypes: ['교원'],
  });
  const body = t.ai.sent[0];
  assert.strictEqual(body.model, 'claude-haiku-5-5');
  assert.ok(body.max_tokens >= 4000);
  assert.strictEqual(body.output_config.format.type, 'json_schema');
  assert.strictEqual(body.output_config.format.schema.additionalProperties, false);
  assert.strictEqual(body.messages.length, 1);
  assert.strictEqual(body.messages[0].role, 'user');
  assert.deepStrictEqual(body.messages[0].content[0], { type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: PDF.base64 } });
  for (const k of ['temperature', 'top_p', 'top_k', 'thinking']) assert.strictEqual(k in body, false, k);
});

test('AI에는 공문과 오늘 날짜, 직종 이름만 간다', () => {
  const t = on();
  t.store.tabs['학생'] = [{ 학년: '3', 반: '1', 번호: '1', 이름: '가상학생1' }];
  t.call('notice.read', t.as('박서연'), PDF);
  const sent = JSON.stringify(t.ai.sent[0]);
  for (const word of ['김하늘', '박서연', '이준호', '정다은', '오세훈', '한지우', '가상학생1', '0123', '마천초등학교', KEY]) assert.strictEqual(sent.includes(word), false, word);
  assert.ok(sent.includes('2026-12-18'));
  assert.ok(sent.includes('공무직'));
});

test('올린 공문은 보관하지 않는다', () => {
  const t = on();
  t.call('notice.read', t.as('박서연'), PDF);
  assert.strictEqual(Object.keys(t.files.items).length, 0);
  assert.strictEqual(JSON.stringify(t.store.tabs).includes('공문.pdf'), false);
});

test('hwpx 공문은 글자만 뽑아 보낸다', () => {
  const t = on();
  const xml = '<hs:sec><hp:p><hp:run><hp:t>제목: 수영복 치수 조사</hp:t></hp:run></hp:p><hp:p><hp:run><hp:t>1. 기한 &lt;12. 24.&gt;</hp:t><hp:tab/><hp:t>끝</hp:t></hp:run></hp:p></hs:sec>';
  const r = t.call('notice.read', t.as('박서연'), { fileName: '공문.HWPX', mimeType: '', base64: b64('HWPX:' + xml) });
  assert.strictEqual(r.ok, true);
  const content = t.ai.sent[0].messages[0].content;
  assert.strictEqual(content[0].type, 'text');
  assert.ok(content[0].text.includes('제목: 수영복 치수 조사\n1. 기한 <12. 24.> 끝'));
  assert.strictEqual(JSON.stringify(content).includes('hp:'), false);
});

test('hwp 공문은 글자만 뽑아 보낸다', () => {
  const t = on();
  const base64 = require('node:fs').readFileSync(require('node:path').join(__dirname, 'fixtures', 'gongmun.hwp')).toString('base64');
  const r = t.call('notice.read', t.as('박서연'), { fileName: '공문.hwp', mimeType: '', base64 });
  assert.strictEqual(r.ok, true);
  const content = t.ai.sent[0].messages[0].content;
  assert.strictEqual(content[0].type, 'text');
  assert.ok(content[0].text.includes('제목: 체육복 치수 조사 안내\n'));
  assert.strictEqual(Object.keys(t.files.items).length, 0);
});

test('암호가 걸린 hwp는 보내지 않고 알린다', () => {
  const t = on();
  const buf = require('node:fs').readFileSync(require('node:path').join(__dirname, 'fixtures', 'gongmun.hwp'));
  buf[buf.indexOf('HWP Document File') + 36] |= 2;
  const r = t.call('notice.read', t.as('박서연'), { fileName: '공문.hwp', mimeType: '', base64: buf.toString('base64') });
  assert.match(r.error.message, /암호가 걸렸거나 배포용/);
  assert.strictEqual(t.ai.sent.length, 0);
});

test('odt 공문은 글자만 뽑아 보낸다', () => {
  const t = on();
  const r = t.call('notice.read', t.as('박서연'), { fileName: '공문.odt', mimeType: '', base64: b64('ODT:<text:p>제목: 급식 메뉴 조사</text:p><text:p>끝.</text:p>') });
  assert.strictEqual(r.ok, true);
  assert.ok(t.ai.sent[0].messages[0].content[0].text.includes('제목: 급식 메뉴 조사\n끝.'));
  const bad = t.call('notice.read', t.as('박서연'), { fileName: '공문.odt', mimeType: '', base64: b64('zip 아님') });
  assert.match(bad.error.message, /글자를 찾지 못했습니다/);
});

test('PDF·hwpx가 아니거나 너무 크거나 글자가 없으면 보내지 않는다', () => {
  const t = on();
  const docx = t.call('notice.read', t.as('박서연'), { fileName: '공문.docx', mimeType: '', base64: b64('x') });
  assert.match(docx.error.message, /PDF, 한글\(hwp·hwpx\), odt 파일만/);
  const text = t.call('notice.read', t.as('박서연'), { fileName: '공문.hwp', mimeType: '', base64: b64('한글 파일 아님') });
  assert.match(text.error.message, /글자를 찾지 못했습니다/);
  const big = t.call('notice.read', t.as('박서연'), { fileName: '공문.pdf', mimeType: '', base64: 'A'.repeat(14000004) });
  assert.match(big.error.message, /10MB/);
  const empty = t.call('notice.read', t.as('박서연'), { fileName: '공문.pdf', mimeType: '', base64: '' });
  assert.strictEqual(empty.error.code, 'INVALID');
  const broken = t.call('notice.read', t.as('박서연'), { fileName: '공문.hwpx', mimeType: '', base64: b64('zip 아님') });
  assert.match(broken.error.message, /글자를 찾지 못했습니다/);
  const blank = t.call('notice.read', t.as('박서연'), { fileName: '공문.hwpx', mimeType: '', base64: b64('HWPX:<hp:p></hp:p>') });
  assert.match(blank.error.message, /글자를 찾지 못했습니다/);
  assert.strictEqual(t.ai.sent.length, 0);
});

test('AI가 준 값은 다듬어서 돌려준다', () => {
  const t = on();
  t.ai.reply = says({
    kind: '설문', title: '가'.repeat(150), notice: '나'.repeat(2500), due: '2026-02-30',
    courseName: '다'.repeat(80), courseFrom: '올해', courseTo: '2026-12-31', courseHours: '두 시간',
    cols: [
      { name: '치수', type: '선택', options: ['S', 'M', 'M', ' L '] }, { name: '메뉴', type: '선택', options: ['하나'] },
      { name: '수량', type: '숫자', options: ['1'] }, { name: '', type: '글자', options: [] }, { name: '치수', type: '글자', options: [] }, { name: '비고', type: '그림', options: [] },
    ],
    jobTypes: ['교원', '없는직종', '교원', 7],
  });
  const d = t.call('notice.read', t.as('박서연'), PDF).data;
  assert.strictEqual(d.kind, '');
  assert.strictEqual(d.title.length, 100);
  assert.strictEqual(d.notice.length, 2000);
  assert.strictEqual(d.due, '');
  assert.deepStrictEqual(d.course, { name: '다'.repeat(30), from: '', to: '2026-12-31', hours: '' });
  assert.deepStrictEqual(d.cols, [
    { name: '치수', type: '선택', options: ['S', 'M', 'L'] }, { name: '메뉴', type: '글자', options: [] },
    { name: '수량', type: '숫자', options: [] }, { name: '비고', type: '글자', options: [] },
  ]);
  assert.deepStrictEqual(d.jobTypes, ['교원']);
});

test('칸은 열한 개까지만 받는다', () => {
  const t = on();
  t.ai.reply = says(Object.assign({}, DRAFT, { kind: '표', cols: Array.from({ length: 20 }, (_, i) => ({ name: '칸' + i, type: '글자', options: [] })) }));
  assert.strictEqual(t.call('notice.read', t.as('박서연'), PDF).data.cols.length, 11);
});

test('AI 쪽 문제는 알기 쉬운 말로 알린다', () => {
  const t = on();
  const read = () => t.call('notice.read', t.as('박서연'), PDF).error;
  t.ai.reply = { code: 401, data: { type: 'error', error: { type: 'authentication_error', message: 'invalid x-api-key' } } };
  assert.match(read().message, /API 키가 맞지 않습니다/);
  t.ai.reply = { code: 429, data: null };
  assert.match(read().message, /잠시 뒤/);
  t.ai.reply = { code: 529, data: null };
  assert.match(read().message, /잠시 뒤/);
  t.ai.reply = { code: 400, data: { error: { message: 'credit balance is too low' } } };
  assert.match(read().message, /읽지 못했습니다/);
  assert.strictEqual(JSON.stringify(read()).includes('credit'), false);
  t.ai.reply = { code: 0, data: null };
  assert.match(read().message, /연결하지 못했습니다/);
  t.ai.reply = { code: 200, data: { stop_reason: 'refusal', content: [] } };
  assert.match(read().message, /읽지 못했습니다/);
  t.ai.reply = { code: 200, data: { stop_reason: 'max_tokens', content: [{ type: 'text', text: '{"kind":' }] } };
  assert.match(read().message, /읽지 못했습니다/);
  t.ai.reply = { code: 200, data: { stop_reason: 'end_turn', content: [{ type: 'text', text: '죄송합니다' }] } };
  assert.match(read().message, /읽지 못했습니다/);
  t.ai.reply = says(DRAFT);
  assert.strictEqual(t.call('notice.read', t.as('박서연'), PDF).ok, true);
});

test('고른 모델로 보낸다', () => {
  const t = on();
  t.call('admin.ai.save', t.as('김하늘'), { model: 'claude-sonnet-5-5' });
  t.call('notice.read', t.as('박서연'), PDF);
  assert.strictEqual(t.ai.sent[0].model, 'claude-sonnet-5-5');
});

test('로그인하지 않으면 읽을 수 없다', () => {
  const t = on();
  assert.strictEqual(t.call('notice.read', undefined, PDF).error.code, 'AUTH');
});
