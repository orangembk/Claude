const test = require('node:test');
const assert = require('node:assert');
const { loadCore, makePlatform, makeFakeSpreadsheet } = require('./helpers.js');
const core = loadCore(['sheets.js']);
const platform = makePlatform({});
const plain = (x) => JSON.parse(JSON.stringify(x));
const STAFF = ['아이디','직종','부서','학년','반','교원구분','관리자','전화뒷자리','비밀번호','상태','첫로그인','실패횟수','잠긴때'];

test('readAll: 칸 순서가 섞여도 머리글 이름으로 읽는다', () => {
  const header = ['상태', '메모', '아이디', ...STAFF.filter((h) => h !== '상태' && h !== '아이디')];
  const ss = makeFakeSpreadsheet({ 교직원: [header, ['사용', '전입', '김하늘', '교원']] });
  const rows = core.makeSheetStore(ss).readAll('교직원');
  assert.strictEqual(rows.length, 1);
  assert.strictEqual(rows[0].아이디, '김하늘');
  assert.strictEqual(rows[0].상태, '사용');
  assert.strictEqual(rows[0].직종, '교원');
});
test('readAll: 값은 모두 문자열이다', () => {
  const ss = makeFakeSpreadsheet({ 교직원: [STAFF, ['김하늘', '교원', '교무부', 3, '', '담임', true, 123, '', '', false, 0]] });
  const r = core.makeSheetStore(ss).readAll('교직원')[0];
  assert.strictEqual(r.관리자, 'TRUE');
  assert.strictEqual(r.첫로그인, 'FALSE');
  assert.strictEqual(r.전화뒷자리, '123');
  assert.strictEqual(r.학년, '3');
  assert.strictEqual(r.반, '');
});
test('readAll: 완전히 빈 줄은 건너뛴다', () => {
  const ss = makeFakeSpreadsheet({ 직종: [['이름'], ['교원'], [''], ['공무직']] });
  assert.deepStrictEqual(plain(core.makeSheetStore(ss).readAll('직종')), [{ 이름: '교원' }, { 이름: '공무직' }]);
});
test('update: 맞는 줄의 해당 칸만 바꾼다', () => {
  const ss = makeFakeSpreadsheet({ 설정: [['항목', '값', '메모'], ['학교이름', '가초', '손대지 마'], ['AI사용', 'FALSE', '']] });
  const store = core.makeSheetStore(ss);
  assert.strictEqual(store.update('설정', '항목', '학교이름', { 값: '나초' }), true);
  assert.deepStrictEqual(ss.sheets.설정.data[1], ['학교이름', '나초', '손대지 마']);
  assert.deepStrictEqual(ss.sheets.설정.data[2], ['AI사용', 'FALSE', '']);
  assert.strictEqual(store.update('설정', '항목', '없는항목', { 값: 'x' }), false);
});
test('append: 머리글 순서에 맞춰 넣고 없는 키는 빈칸', () => {
  const ss = makeFakeSpreadsheet({ 세션: [['만료', '토큰해시', '아이디']] });
  core.makeSheetStore(ss).append('세션', { 토큰해시: 'abc', 아이디: '김하늘' });
  assert.deepStrictEqual(ss.sheets.세션.data[1], ['', 'abc', '김하늘']);
});
test('append: =로 시작하는 값이 수식으로 실행되지 않게 한다', () => {
  const ss = makeFakeSpreadsheet({ 설정: [['항목', '값']] });
  const store = core.makeSheetStore(ss);
  store.append('설정', { 항목: '학교이름', 값: '=IMPORTXML("http://x")' });
  assert.strictEqual(ss.sheets.설정.rawWrites.includes(`'=IMPORTXML("http://x")`), true);
  assert.strictEqual(ss.sheets.설정.rawWrites.some((v) => typeof v === 'string' && v.charAt(0) === '='), false);
  assert.strictEqual(store.readAll('설정')[0].값, '=IMPORTXML("http://x")');
});
test('remove: 맞는 줄을 모두 지우고 개수를 돌려준다', () => {
  const ss = makeFakeSpreadsheet({ 세션: [['토큰해시', '아이디', '만료'], ['a', '김하늘', ''], ['b', '박서연', ''], ['c', '김하늘', '']] });
  assert.strictEqual(core.makeSheetStore(ss).remove('세션', '아이디', '김하늘'), 2);
  assert.deepStrictEqual(ss.sheets.세션.data, [['토큰해시', '아이디', '만료'], ['b', '박서연', '']]);
});
test('필수 머리글이 없으면 탭과 칸 이름을 알려 준다', () => {
  const ss = makeFakeSpreadsheet({ 교직원: [STAFF.filter((h) => h !== '상태'), ['김하늘']] });
  assert.throws(() => core.makeSheetStore(ss).readAll('교직원'), (e) => /"교직원" 탭에 "상태" 칸이 없습니다/.test(e.message) && e.userMessage === e.message);
  assert.throws(() => core.makeSheetStore(makeFakeSpreadsheet({})).readAll('세션'), (e) => /"세션" 탭이 없습니다/.test(e.userMessage));
});
test('ensureTabs: 빈 스프레드시트에 탭과 기본 줄을 만든다', () => {
  const ss = makeFakeSpreadsheet({});
  core.ensureTabs(ss);
  assert.deepStrictEqual(Object.keys(ss.sheets).sort(), ['교직원', '설정', '세션', '직종', '필수연수', '이수증', '요청', '요청대상', '제출파일', '학생', '열람기록'].sort());
  assert.strictEqual(ss.sheets.필수연수.data.length, 17);
  assert.deepStrictEqual(plain(ss.sheets.필수연수.data[0]), ['이름', '대상직종', '주기', '필요시간', '찾는낱말', '꾸러미']);
  assert.deepStrictEqual(plain(ss.sheets.필수연수.data[1]), ['긴급복지', '교원', '1', '', '긴급복지', 'TRUE']);
  assert.strictEqual(ss.sheets.이수증.data.length, 1);
  assert.strictEqual(ss.sheets.이수증.data[0].length, 17);
  assert.deepStrictEqual(plain(ss.sheets.열람기록.data[0]), ['받은사람', '주인', '이수증', '연수명', '요청', '요청제목', '사유', '때']);
  assert.deepStrictEqual(ss.sheets.교직원.data[0], STAFF);
  assert.strictEqual(ss.sheets.설정.data.length, 6);
  assert.strictEqual(ss.sheets.직종.data.length, 4);
  core.ensureTabs(ss);
  assert.strictEqual(ss.sheets.설정.data.length, 6);
  assert.strictEqual(ss.sheets.직종.data.length, 4);
  assert.strictEqual(ss.sheets.필수연수.data.length, 17);
});
test('ensureTabs: 관리자가 고친 필수연수 탭에는 기본 줄을 더하지 않는다', () => {
  const ss = makeFakeSpreadsheet({ 필수연수: [['이름', '대상직종'], ['우리학교연수', '전체']] });
  core.ensureTabs(ss);
  assert.strictEqual(ss.sheets.필수연수.data.length, 2);
  assert.ok(ss.sheets.필수연수.data[0].includes('꾸러미'));
});
test('ensureTabs: 있는 탭은 두고 빠진 머리글만 오른쪽에 더한다', () => {
  const ss = makeFakeSpreadsheet({ 교직원: [['아이디', '직종', '메모'], ['김하늘', '교원', '그대로']] });
  core.ensureTabs(ss);
  assert.deepStrictEqual(ss.sheets.교직원.data[0].slice(0, 3), ['아이디', '직종', '메모']);
  assert.strictEqual(ss.sheets.교직원.data[0].includes('실패횟수'), true);
  assert.strictEqual(ss.sheets.교직원.data[1][2], '그대로');
});
test('시트 저장소 위에서 발급과 로그인이 된다', () => {
  const ss = makeFakeSpreadsheet({});
  core.ensureTabs(ss);
  ss.sheets.교직원.data.push(['김하늘', '교원', '교무부', 3, '', '담임', true, 123, '', '', '', '']);
  const store = core.makeSheetStore(ss);
  assert.deepStrictEqual(plain(core.issueAccounts(store, platform)), { issued: ['김하늘'], skipped: [] });
  const r = core.handle({ action: 'login', payload: { name: '김하늘', password: '0123' } }, store, platform);
  assert.strictEqual(r.ok, true);
  assert.strictEqual(core.handle({ action: 'me', token: r.data.token }, store, platform).data.user.isAdmin, true);
  assert.strictEqual(ss.sheets.교직원.data[1][7], '');
});
test('머리글 오류는 handle을 거쳐 화면에 보일 문구가 된다', () => {
  const ss = makeFakeSpreadsheet({ 교직원: [['아이디']], 세션: [['토큰해시', '아이디', '만료']] });
  const r = core.handle({ action: 'login', payload: { name: '김하늘', password: 'x' } }, core.makeSheetStore(ss), platform);
  assert.strictEqual(r.error.code, 'SERVER');
  assert.match(r.error.message, /"교직원" 탭에 "직종" 칸이 없습니다/);
});

test('appendMany: 여러 줄을 한 번에 적고 =로 시작하는 값은 글자로 둔다', () => {
  const ss = makeFakeSpreadsheet({ 요청대상: [['요청', '아이디', '상태', '제출때'], ['r0', '김하늘', '', '']] });
  const store = core.makeSheetStore(ss);
  store.appendMany('요청대상', [{ 요청: 'r1', 아이디: '박서연' }, { 요청: 'r1', 아이디: '=1+1' }]);
  store.appendMany('요청대상', []);
  assert.strictEqual(ss.sheets.요청대상.setCalls, 1);
  assert.deepStrictEqual(plain(store.readAll('요청대상')).map((r) => r.아이디), ['김하늘', '박서연', '=1+1']);
  assert.strictEqual(ss.sheets.요청대상.rawWrites.some((v) => typeof v === 'string' && v.charAt(0) === '='), false);
});
test('remove: 붙어 있는 줄은 한 번에 지운다', () => {
  const H = ['요청', '아이디', '상태', '제출때'];
  const line = (k, id) => [k, id, '', ''];
  const ss = makeFakeSpreadsheet({ 요청대상: [H, line('a', '1'), line('b', '2'), line('b', '3'), line('b', '4'), line('a', '5'), line('b', '6')] });
  assert.strictEqual(core.makeSheetStore(ss).remove('요청대상', '요청', 'b'), 4);
  assert.deepStrictEqual(ss.sheets.요청대상.data, [H, line('a', '1'), line('a', '5')]);
  assert.strictEqual(ss.sheets.요청대상.deleteCalls, 2);
});
test('새로 설치하면 학교 이름은 비어 있고, 이미 적힌 이름은 그대로 둔다', () => {
  const fresh = makeFakeSpreadsheet({});
  core.ensureTabs(fresh);
  const row = (ss) => plain(core.makeSheetStore(ss).readAll('설정')).filter((r) => r.항목 === '학교이름');
  assert.deepStrictEqual(row(fresh), [{ 항목: '학교이름', 값: '' }]);
  assert.strictEqual(core.getSettings(core.makeSheetStore(fresh)).schoolName, '');
  const used = makeFakeSpreadsheet({ 설정: [['항목', '값'], ['학교이름', '가상초등학교']] });
  core.ensureTabs(used);
  assert.deepStrictEqual(row(used), [{ 항목: '학교이름', 값: '가상초등학교' }]);
});
