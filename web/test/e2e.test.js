const { test, before, after } = require('node:test');
const assert = require('node:assert');
const { chromium } = require('playwright');
const { startServer } = require('./server.js');

let server, browser;
// 글자 설정이 없는 시험 기계(LANG 없음)에서는 브라우저가 한글 파일 이름을 'download'로 바꿔 버리므로 UTF-8로 띄운다.
before(async () => {
  server = await startServer();
  browser = await chromium.launch({ env: Object.assign({}, process.env, { LC_ALL: 'C.UTF-8' }) });
});
after(async () => { await browser.close(); await server.close(); });

async function open(query, viewport) {
  const context = await browser.newContext({ viewport: viewport || { width: 1280, height: 800 } });
  const page = await context.newPage();
  page.setDefaultTimeout(5000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(server.url + '/web/index.html' + (query === undefined ? '?s=demo' : query));
  return { page, context, errors };
}
async function login(page, name, password) {
  await page.getByLabel('이름').fill(name);
  await page.getByLabel('비밀번호', { exact: true }).fill(password);
  await page.getByRole('button', { name: '로그인' }).click();
}
async function changePassword(page, current, next, confirm) {
  await page.getByLabel('지금 비밀번호').fill(current);
  await page.getByLabel('새 비밀번호', { exact: true }).fill(next);
  await page.getByLabel('새 비밀번호 확인').fill(confirm === undefined ? next : confirm);
  await page.getByRole('button', { name: '바꾸고 시작하기' }).click();
}
const heading = (page, name) => page.getByRole('heading', { name, level: 1 });
const alertText = (page) => page.getByRole('alert').first();
module.exports = { open, login, changePassword, heading };

test('첫 로그인은 비밀번호를 바꿔야 넘어간다', async () => {
  const { page, context, errors } = await open();
  await login(page, '정다은', '0007');
  await heading(page, '비밀번호 바꾸기').waitFor();
  await changePassword(page, '0007', 'short');
  await assert.doesNotReject(alertText(page).filter({ hasText: '새 비밀번호는 8자 이상이어야 합니다.' }).waitFor());
  await changePassword(page, '0007', 'sae-bimil-99', 'sae-bimil-98');
  await alertText(page).filter({ hasText: '새 비밀번호 두 칸이 서로 다릅니다.' }).waitFor();
  await changePassword(page, '0007', 'sae-bimil-99');
  await heading(page, '내 할 일').waitFor();
  assert.deepStrictEqual(errors, []);
  await context.close();
});
test('틀린 비밀번호는 안내가 보인다', async () => {
  const { page, context } = await open();
  await login(page, '정다은', '9999');
  await alertText(page).filter({ hasText: '이름 또는 비밀번호가 맞지 않습니다.' }).waitFor();
  await context.close();
});
test('공백이 섞인 이름으로도 로그인된다', async () => {
  const { page, context } = await open();
  await login(page, ' 정 다은 ', '0007');
  await heading(page, '비밀번호 바꾸기').waitFor();
  await context.close();
});
test('5번 틀리면 잠긴다', async () => {
  const { page, context } = await open();
  for (let i = 0; i < 5; i++) {
    await login(page, '한지우', 'x' + i);
    await alertText(page).waitFor();
  }
  await alertText(page).filter({ hasText: '비밀번호를 5번 틀려 잠겼습니다. 5분 뒤에 다시 시도하거나 관리자에게 풀어 달라고 요청하세요.' }).waitFor();
  await context.close();
});
test('새로고침해도 로그인이 유지된다', async () => {
  const { page, context } = await open();
  await login(page, '정다은', '0007');
  await heading(page, '비밀번호 바꾸기').waitFor();
  await changePassword(page, '0007', 'sae-bimil-99');
  await heading(page, '내 할 일').waitFor();
  await page.reload();
  await heading(page, '내 할 일').waitFor();
  await context.close();
});
test('토큰이 망가지면 로그인 화면으로 돌아간다', async () => {
  const { page, context } = await open();
  await login(page, '정다은', '0007');
  await heading(page, '비밀번호 바꾸기').waitFor();
  await page.evaluate(() => sessionStorage.setItem('chwihap.token', 'garbage'));
  await page.reload();
  await page.getByRole('button', { name: '로그인' }).waitFor();
  assert.strictEqual(await page.evaluate(() => sessionStorage.getItem('chwihap.token')), null);
  await context.close();
});
test('학교 주소가 없으면 안내가 보인다', async () => {
  // 저장소의 schools.json에는 실제 주소가 들어 있으므로, 주소가 빈 목록을 흉내 낸다.
  const context = await browser.newContext();
  const page = await context.newPage();
  page.setDefaultTimeout(5000);
  await page.route('**/schools.json', (route) => route.fulfill({ json: { macheon: { name: '시험초등학교', endpoint: '' } } }));
  await page.goto(server.url + '/web/index.html?s=macheon');
  await page.getByText('아직 뒷단 주소가 등록되지 않았습니다.').waitFor();
  assert.strictEqual(await page.getByRole('button', { name: '로그인' }).count(), 0);
  await context.close();
});
test('모르는 학교 코드는 안내가 보인다', async () => {
  const { page, context } = await open('?s=nowhere');
  await page.getByText('주소의 학교 코드를 찾을 수 없습니다.').waitFor();
  await context.close();
});
test('실제 서버 주소에서는 데모가 열리지 않는다', async () => {
  const { page, context } = await open();
  await page.getByRole('button', { name: '로그인' }).waitFor();
  assert.strictEqual(await page.evaluate(() => App.isDemoAllowed('example.github.io')), false);
  assert.strictEqual(await page.evaluate(() => App.isDemoAllowed('localhost')), true);
  assert.strictEqual(await page.evaluate(() => App.isDemoAllowed('127.0.0.1')), true);
  await context.close();
});

// ── 홈 틀과 관리 화면 ──
const NEW_PW = 'sae-bimil-99';
async function enter(page, name, last4) {
  await login(page, name, last4);
  await heading(page, '비밀번호 바꾸기').waitFor();
  await changePassword(page, last4, NEW_PW);
  await heading(page, '내 할 일').waitFor();
}
async function openAdmin(page) {
  await page.getByRole('link', { name: '관리 · 명단과 설정' }).click();
  await heading(page, '명단과 설정').waitFor();
  await page.locator('tr[data-id]').first().waitFor();
}
const staffRow = (page, name) => page.locator('tr[data-id="' + name + '"]');
const logout = async (page) => {
  await page.getByRole('button', { name: '로그아웃' }).click();
  await page.getByRole('button', { name: '로그인' }).waitFor();
};

test('일반 교직원에게는 관리 메뉴가 없다', async () => {
  const { page, context, errors } = await open();
  await enter(page, '박서연', '4821');
  assert.strictEqual(await page.getByRole('link', { name: /관리/ }).count(), 0);
  await page.evaluate(() => { location.hash = '#admin'; });
  await page.getByRole('alert').filter({ hasText: '관리자만 할 수 있는 일입니다.' }).waitFor();
  assert.strictEqual(await page.locator('table').count(), 0);
  assert.deepStrictEqual(errors, []);
  await context.close();
});
test('관리자는 명단을 본다', async () => {
  const { page, context, errors } = await open();
  await enter(page, '김하늘', '0123');
  await openAdmin(page);
  assert.strictEqual(await page.locator('tr[data-id]').count(), 6);
  assert.strictEqual((await staffRow(page, '정다은').locator('.pill').textContent()).trim(), '첫 로그인 전');
  assert.strictEqual((await staffRow(page, '김하늘').locator('.pill').textContent()).trim(), '사용 중');
  assert.deepStrictEqual(errors, []);
  await context.close();
});
test('홈에는 빈 상태 안내가 보인다', async () => {
  const { page, context } = await open();
  await enter(page, '박서연', '4821');
  await page.getByText('아직 받은 요청이 없습니다.').waitFor();
  assert.strictEqual(await page.getByRole('link', { name: '내가 만든 요청' }).getAttribute('href'), '#requests');
  assert.strictEqual(await page.getByText('준비 중').count(), 0);
  await context.close();
});
test('잠긴 계정을 푼다', async () => {
  const { page, context } = await open();
  for (let i = 0; i < 5; i++) {
    await login(page, '한지우', 'x' + i);
    await alertText(page).waitFor();
  }
  await enter(page, '김하늘', '0123');
  await openAdmin(page);
  const row = staffRow(page, '한지우');
  assert.strictEqual((await row.locator('.pill').textContent()).trim(), '잠김');
  await row.getByRole('button', { name: '잠금 풀기' }).click();
  await staffRow(page, '한지우').locator('.pill').filter({ hasText: '첫 로그인 전' }).waitFor();
  await context.close();
});
test('비밀번호 초기화', async () => {
  const { page, context } = await open();
  await enter(page, '김하늘', '0123');
  await openAdmin(page);
  await staffRow(page, '박서연').getByRole('button', { name: '비밀번호 초기화' }).click();
  await page.getByLabel('전화 뒷자리 4자리').fill('abcd');
  await page.getByRole('button', { name: '초기화', exact: true }).click();
  await page.getByRole('alert').filter({ hasText: '전화 뒷자리는 숫자 4자리여야 합니다.' }).waitFor();
  await page.getByLabel('전화 뒷자리 4자리').fill('12');
  await page.getByRole('button', { name: '초기화', exact: true }).click();
  await page.getByRole('status').filter({ hasText: '박서연 님의 비밀번호를 초기화했습니다.' }).waitFor();
  await logout(page);
  await login(page, '박서연', '0012');
  await heading(page, '비밀번호 바꾸기').waitFor();
  await context.close();
});
test('사용 중지', async () => {
  const { page, context } = await open();
  await enter(page, '김하늘', '0123');
  await openAdmin(page);
  assert.strictEqual(await staffRow(page, '김하늘').getByRole('button', { name: '사용 중지' }).count(), 0);
  await staffRow(page, '이준호').getByRole('button', { name: '사용 중지' }).click();
  await page.getByText('이준호 님을 정말 사용 중지할까요?').waitFor();
  await page.getByRole('button', { name: '취소' }).click();
  assert.strictEqual((await staffRow(page, '이준호').locator('.pill').textContent()).trim(), '첫 로그인 전');
  await staffRow(page, '이준호').getByRole('button', { name: '사용 중지' }).click();
  await page.locator('.expand').getByRole('button', { name: '사용 중지' }).click();
  await staffRow(page, '이준호').locator('.pill').filter({ hasText: '사용 중지' }).waitFor();
  assert.strictEqual(await staffRow(page, '이준호').getByRole('button').count(), 0);
  await logout(page);
  await login(page, '이준호', '5550');
  await alertText(page).filter({ hasText: '이름 또는 비밀번호가 맞지 않습니다.' }).waitFor();
  await context.close();
});
test('계정 일괄 발급은 결과를 알려 준다', async () => {
  const { page, context } = await open();
  await enter(page, '김하늘', '0123');
  await openAdmin(page);
  await page.getByRole('button', { name: '계정 일괄 발급' }).click();
  await page.getByRole('status').filter({ hasText: '새로 발급할 사람이 없습니다. 명단 시트에 이름과 전화뒷자리를 먼저 적어 주세요.' }).waitFor();
  await context.close();
});
test('설정 저장', async () => {
  const { page, context } = await open();
  await enter(page, '김하늘', '0123');
  await openAdmin(page);
  await page.getByLabel('기준 연도 시작일').fill('3월');
  await page.getByRole('region', { name: '설정', exact: true }).getByRole('button', { name: '저장' }).click();
  await page.getByRole('alert').filter({ hasText: '기준 연도 시작일은 03-01처럼 월-일로 적어 주세요.' }).waitFor();
  await page.getByLabel('기준 연도 시작일').fill('03-01');
  await page.getByLabel('학교 이름').fill('시험초등학교');
  await page.getByRole('region', { name: '설정', exact: true }).getByRole('button', { name: '저장' }).click();
  await page.getByRole('status').filter({ hasText: '저장했습니다.' }).waitFor();
  await page.reload();
  await page.locator('.side-school').filter({ hasText: '시험초등학교' }).waitFor();
  await context.close();
});
test('로그아웃하면 새로고침해도 로그인 화면이다', async () => {
  const { page, context } = await open();
  await enter(page, '박서연', '4821');
  await logout(page);
  await page.reload();
  await page.getByRole('button', { name: '로그인' }).waitFor();
  await context.close();
});
test('좁은 화면에서 가로로 넘치지 않는다', async () => {
  const { page, context } = await open(undefined, { width: 390, height: 844 });
  await enter(page, '김하늘', '0123');
  await openAdmin(page);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth) <= 390);
  await context.close();
});

// ── 실제 뒷단 경로(데모 아님). 뒷단 주소는 가로채서 흉내 낸다. ──
const ENDPOINT = 'https://backend.test/exec';
async function openReal(reply) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await context.newPage();
  page.setDefaultTimeout(5000);
  const seen = [];
  await page.route('**/schools.json', (route) => route.fulfill({ json: { macheon: { name: '시험초등학교', endpoint: ENDPOINT } } }));
  await page.route(ENDPOINT, (route) => {
    const request = route.request();
    seen.push({ method: request.method(), type: request.headers()['content-type'], body: JSON.parse(request.postData()) });
    return reply(route, seen[seen.length - 1].body);
  });
  await page.goto(server.url + '/web/index.html?s=macheon');
  return { page, context, seen };
}
test('실제 뒷단에는 사전 요청이 없는 text/plain POST로 보낸다', async () => {
  const { page, context, seen } = await openReal((route) => route.fulfill({
    headers: { 'Access-Control-Allow-Origin': '*' },
    json: { ok: false, error: { code: 'BAD_LOGIN', message: '이름 또는 비밀번호가 맞지 않습니다.' } },
  }));
  await page.getByText('시험초등학교').waitFor();
  await login(page, '김하늘', '0000');
  await alertText(page).filter({ hasText: '이름 또는 비밀번호가 맞지 않습니다.' }).waitFor();
  assert.strictEqual(seen.length, 1);
  assert.strictEqual(seen[0].method, 'POST');
  assert.match(seen[0].type, /^text\/plain/);
  assert.deepStrictEqual(seen[0].body, { action: 'login', token: '', payload: { name: '김하늘', password: '0000' } });
  await context.close();
});
test('뒷단이 JSON이 아닌 답(구글 로그인 화면 등)을 주면 배포 설정을 확인하라고 알린다', async () => {
  const { page, context } = await openReal((route) => route.fulfill({
    headers: { 'Access-Control-Allow-Origin': '*' }, contentType: 'text/html', body: '<html>Sign in</html>',
  }));
  await login(page, '김하늘', '0123');
  await alertText(page).filter({ hasText: '뒷단이 올바른 답을 주지 않았습니다. 관리자에게 배포 설정(액세스: 모든 사용자)을 확인해 달라고 알려 주세요.' }).waitFor();
  await context.close();
});
test('뒷단에 닿지 못하면 연결 안내가 보인다', async () => {
  const { page, context } = await openReal((route) => route.abort());
  await login(page, '김하늘', '0123');
  await alertText(page).filter({ hasText: '서버에 연결하지 못했습니다.' }).waitFor();
  await context.close();
});
test('내 컴퓨터가 아닌 주소에서는 ?s=demo로도 연습용 화면이 열리지 않는다', async () => {
  const context = await browser.newContext();
  const page = await context.newPage();
  page.setDefaultTimeout(5000);
  await context.route('http://chwihap.test/**', async (route) => {
    const u = new URL(route.request().url());
    route.fulfill({ response: await route.fetch({ url: server.url + u.pathname + u.search }) });
  });
  await page.goto('http://chwihap.test/web/index.html?s=demo');
  await page.getByText('주소의 학교 코드를 찾을 수 없습니다.').waitFor();
  assert.strictEqual(await page.evaluate(() => typeof App.demo), 'undefined');
  await context.close();
});

// ── 내 이수증 ──
const fs = require('node:fs');
const CERT = require('../../backend/test/fixtures/cert-texts.js');
const FILE_LABEL = '이수증 파일 (PDF, JPG, PNG · 10MB까지)';
const pdf = (text, name) => ({ name: name || '이수증.pdf', mimeType: 'application/pdf', buffer: Buffer.from(text) });
async function openCerts(page) {
  await page.getByRole('link', { name: '내 이수증' }).click();
  await heading(page, '내 이수증').waitFor();
}
async function uploadCert(page, file) {
  await page.getByLabel(FILE_LABEL).setInputFiles(file);
  await page.getByRole('button', { name: '올리기' }).click();
}
const confirmForm = (page) => page.getByRole('form', { name: '이수증 내용 확인' });
const certItems = (page) => page.locator('.cert-item');
async function saveForm(page) {
  await page.getByRole('button', { name: '확인하고 저장' }).click();
}

test('이수증을 올리면 읽은 값이 확인 양식에 채워진다', async () => {
  const { page, context, errors } = await open();
  await enter(page, '김하늘', '0123');
  await openCerts(page);
  await page.getByText('아직 올린 이수증이 없습니다.').waitFor();
  await uploadCert(page, pdf(CERT.SCRAMBLED_2026));
  await confirmForm(page).waitFor();
  await page.getByText('이수증에서 읽은 내용입니다. 맞는지 확인하고 저장해 주세요.').waitFor();
  assert.strictEqual(await page.getByLabel('연수명').inputValue(), '(교원)2026년 법정의무연수 꾸러미 과정 I, II (통합)');
  assert.strictEqual(await page.getByLabel('시작일').inputValue(), '2026-03-21');
  assert.strictEqual(await page.getByLabel('이수일').inputValue(), '2026-03-22');
  assert.strictEqual(await page.getByLabel('시간(분)').inputValue(), '1500');
  assert.strictEqual(await page.getByLabel('이수번호').inputValue(), '가상교연-2026-000001');
  assert.strictEqual(await page.getByLabel('법정의무연수 꾸러미 이수증입니다').isChecked(), true);
  assert.strictEqual(await page.getByLabel('꾸러미 연도').inputValue(), '2026');
  const topics = page.getByRole('group', { name: '포함된 연수' }).getByRole('checkbox');
  assert.strictEqual(await topics.count(), 16);
  assert.strictEqual(await page.getByRole('group', { name: '포함된 연수' }).getByRole('checkbox', { checked: true }).count(), 16);
  assert.strictEqual(await page.getByLabel('해당하는 필수연수').count(), 0);
  // 아직 확인 전: 목록에는 확인 필요로 보인다
  assert.strictEqual((await certItems(page).first().locator('.pill').textContent()).trim(), '확인 필요');
  await saveForm(page);
  await confirmForm(page).waitFor({ state: 'detached' });
  const item = certItems(page).first();
  await item.locator('.pill', { hasText: '확인함' }).waitFor();
  await item.getByText('꾸러미 2026').waitFor();
  await item.getByText('2026-03-22 · 25시간 · 가상교연-2026-000001').waitFor();
  assert.strictEqual(await certItems(page).count(), 1);
  assert.deepStrictEqual(errors, []);
  await context.close();
});
test('꾸러미 체크를 풀면 해당하는 필수연수를 고른다', async () => {
  const { page, context } = await open();
  await enter(page, '김하늘', '0123');
  await openCerts(page);
  await uploadCert(page, pdf(CERT.PLAIN_COURSE));
  await confirmForm(page).waitFor();
  assert.strictEqual(await page.getByLabel('법정의무연수 꾸러미 이수증입니다').isChecked(), false);
  assert.strictEqual(await page.getByLabel('해당하는 필수연수').inputValue(), '학교폭력');
  assert.strictEqual(await page.getByRole('group', { name: '포함된 연수' }).count(), 0);
  await page.getByLabel('법정의무연수 꾸러미 이수증입니다').check();
  assert.strictEqual(await page.getByLabel('꾸러미 연도').inputValue(), '2026');
  assert.strictEqual(await page.getByLabel('해당하는 필수연수').count(), 0);
  await page.getByLabel('법정의무연수 꾸러미 이수증입니다').uncheck();
  await saveForm(page);
  await certItems(page).first().getByText('2026-05-10 · 15시간 · 가상교연-2026-000003').waitFor();
  assert.strictEqual(await certItems(page).first().getByText(/꾸러미/).count(), 0);
  await context.close();
});
test('기준표에 없는 주제는 따로 보여 주고 그대로 둔다', async () => {
  const { page, context } = await open();
  await enter(page, '김하늘', '0123');
  await openCerts(page);
  await uploadCert(page, pdf(CERT.VISUAL_2024));
  await confirmForm(page).waitFor();
  await page.getByText('기준표에 없는 주제: 통일의식').waitFor();
  const group = page.getByRole('group', { name: '포함된 연수' });
  assert.strictEqual(await group.getByRole('checkbox', { checked: true }).count(), 15);
  assert.strictEqual(await group.getByLabel('감염병예방').isChecked(), false);
  assert.strictEqual(await group.getByLabel('4대폭력').isChecked(), true);
  await saveForm(page);
  await certItems(page).first().locator('.pill', { hasText: '확인함' }).waitFor();
  await certItems(page).first().getByRole('button', { name: '고치기' }).click();
  await page.getByText('기준표에 없는 주제: 통일의식').waitFor();
  assert.strictEqual(await page.getByRole('group', { name: '포함된 연수' }).getByRole('checkbox', { checked: true }).count(), 15);
  await context.close();
});
test('글자를 못 읽은 파일은 직접 채워 저장한다', async () => {
  const { page, context, errors } = await open();
  await enter(page, '박서연', '4821');
  await openCerts(page);
  await uploadCert(page, { name: '사진.png', mimeType: 'image/png', buffer: Buffer.from(CERT.GARBAGE) });
  await page.getByRole('alert').filter({ hasText: '이수증 글자를 읽지 못했습니다. 아래 칸을 직접 채워 주세요.' }).waitFor();
  assert.strictEqual(await page.getByLabel('연수명').inputValue(), '');
  await page.getByLabel('연수명').fill('수업 나눔 직무연수');
  await page.getByLabel('이수일').fill('2026-06-30');
  await saveForm(page);
  const item = certItems(page).first();
  await item.getByText('수업 나눔 직무연수').waitFor();
  await item.getByText('2026-06-30 · - · -').waitFor();
  await item.locator('.pill', { hasText: '확인함' }).waitFor();
  assert.deepStrictEqual(errors, []);
  await context.close();
});
test('확인 양식의 잘못된 값은 안내가 보인다', async () => {
  const { page, context } = await open();
  await enter(page, '김하늘', '0123');
  await openCerts(page);
  await uploadCert(page, pdf(CERT.PLAIN_COURSE));
  await confirmForm(page).waitFor();
  await page.getByLabel('연수명').fill('');
  await saveForm(page);
  await confirmForm(page).getByRole('alert').filter({ hasText: '연수명을 적어 주세요.' }).waitFor();
  await page.getByLabel('연수명').fill('학교폭력 예방');
  await page.getByLabel('시간(분)').fill('열다섯');
  await saveForm(page);
  await confirmForm(page).getByRole('alert').filter({ hasText: '시간은 분 단위 숫자로 적어 주세요. 예: 25시간이면 1500' }).waitFor();
  assert.strictEqual((await certItems(page).first().locator('.pill').textContent()).trim(), '확인 필요');
  await context.close();
});
test('올릴 수 없는 파일은 안내가 보인다', async () => {
  const { page, context } = await open();
  await enter(page, '김하늘', '0123');
  await openCerts(page);
  await page.getByRole('button', { name: '올리기' }).click();
  await page.getByRole('alert').filter({ hasText: '올릴 파일을 먼저 골라 주세요.' }).waitFor();
  await uploadCert(page, { name: '메모.txt', mimeType: 'text/plain', buffer: Buffer.from('메모') });
  await page.getByRole('alert').filter({ hasText: 'PDF, JPG, PNG 파일만 올릴 수 있습니다.' }).waitFor();
  await uploadCert(page, { name: '큰파일.pdf', mimeType: 'application/pdf', buffer: Buffer.alloc(10 * 1024 * 1024 + 1) });
  await page.getByRole('alert').filter({ hasText: '파일이 10MB보다 큽니다. 더 작은 파일로 올려 주세요.' }).waitFor();
  await uploadCert(page, { name: '빈파일.pdf', mimeType: 'application/pdf', buffer: Buffer.alloc(0) });
  await page.getByRole('alert').filter({ hasText: '파일 내용이 비어 있습니다. 다시 골라 주세요.' }).waitFor();
  assert.strictEqual(await certItems(page).count(), 0);
  await context.close();
});
// 끌어다 놓기: 브라우저 안에서 파일을 만들어 올리기 칸에 떨어뜨린다.
async function dropCerts(page, files) {
  const data = await page.evaluateHandle((list) => {
    const dt = new DataTransfer();
    list.forEach((f) => dt.items.add(new File([f.text], f.name, { type: f.type })));
    return dt;
  }, files);
  const zone = page.locator('form.drop-zone');
  await zone.dispatchEvent('dragover', { dataTransfer: data });
  const dragging = await zone.evaluate((el) => el.classList.contains('dragging'));
  await zone.dispatchEvent('drop', { dataTransfer: data });
  return dragging;
}
test('파일을 끌어다 놓으면 바로 올라가 확인 양식이 열린다', async () => {
  const { page, context, errors } = await open();
  await enter(page, '김하늘', '0123');
  await openCerts(page);
  await page.getByText('파일을 이 칸에 끌어다 놓아도 됩니다.').waitFor();
  const dragging = await dropCerts(page, [{ text: CERT.PLAIN_COURSE, name: '끌어온 이수증.pdf', type: 'application/pdf' }]);
  assert.strictEqual(dragging, true);
  await confirmForm(page).waitFor();
  assert.strictEqual(await page.locator('form.drop-zone').evaluate((el) => el.classList.contains('dragging')), false);
  await certItems(page).first().waitFor();
  assert.strictEqual(await certItems(page).count(), 1);
  assert.deepStrictEqual(errors, []);
  await context.close();
});
test('끌어다 놓은 파일도 올릴 수 없으면 안내가 보인다', async () => {
  const { page, context } = await open();
  await enter(page, '김하늘', '0123');
  await openCerts(page);
  await dropCerts(page, [{ text: '메모', name: '메모.txt', type: 'text/plain' }]);
  await page.getByRole('alert').filter({ hasText: 'PDF, JPG, PNG 파일만 올릴 수 있습니다.' }).waitFor();
  await dropCerts(page, [
    { text: CERT.PLAIN_COURSE, name: '하나.pdf', type: 'application/pdf' },
    { text: CERT.PLAIN_COURSE, name: '둘.pdf', type: 'application/pdf' },
  ]);
  await page.getByRole('alert').filter({ hasText: '이수증은 한 번에 한 개씩 올려 주세요.' }).waitFor();
  assert.strictEqual(await certItems(page).count(), 0);
  await context.close();
});
test('다른 사람 이름의 이수증은 알려 준다', async () => {
  const { page, context } = await open();
  await enter(page, '박서연', '4821');
  await openCerts(page);
  await uploadCert(page, pdf(CERT.PLAIN_COURSE));
  await page.getByRole('alert').filter({ hasText: '이수증의 이름이 로그인한 이름과 다릅니다. 본인 이수증이 맞는지 확인해 주세요.' }).waitFor();
  await context.close();
});
test('삭제하면 목록에서 사라지고 새로고침해도 없다', async () => {
  const { page, context } = await open();
  await enter(page, '김하늘', '0123');
  await openCerts(page);
  await uploadCert(page, pdf(CERT.PLAIN_COURSE));
  await confirmForm(page).waitFor();
  await saveForm(page);
  const item = certItems(page).first();
  await item.getByRole('button', { name: '삭제' }).click();
  await item.getByText('이 이수증을 지울까요? 파일도 함께 지워집니다.').waitFor();
  await item.getByRole('button', { name: '취소' }).click();
  assert.strictEqual(await certItems(page).count(), 1);
  await item.getByRole('button', { name: '삭제' }).click();
  await item.getByRole('button', { name: '삭제' }).last().click();
  await page.getByText('아직 올린 이수증이 없습니다.').waitFor();
  await page.reload();
  await heading(page, '내 이수증').waitFor();
  await page.getByText('아직 올린 이수증이 없습니다.').waitFor();
  await context.close();
});
test('파일 받기는 올린 파일을 그대로 내려준다', async () => {
  const { page, context } = await open();
  await enter(page, '김하늘', '0123');
  await openCerts(page);
  const file = pdf(CERT.PLAIN_COURSE, '학교폭력 이수증.pdf');
  await uploadCert(page, file);
  await confirmForm(page).waitFor();
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    certItems(page).first().getByRole('button', { name: '파일 받기' }).click(),
  ]);
  assert.strictEqual(download.suggestedFilename(), '학교폭력 이수증.pdf');
  assert.deepStrictEqual(fs.readFileSync(await download.path()), file.buffer);
  await context.close();
});
test('확인 전인 이수증은 새로고침 뒤에도 확인 필요로 남고 고치기로 다시 열린다', async () => {
  const { page, context } = await open();
  await enter(page, '김하늘', '0123');
  await openCerts(page);
  await uploadCert(page, pdf(CERT.SCRAMBLED_2026));
  await confirmForm(page).waitFor();
  await page.getByRole('button', { name: '취소' }).click();
  await confirmForm(page).waitFor({ state: 'detached' });
  await page.reload();
  await heading(page, '내 이수증').waitFor();
  const item = certItems(page).first();
  assert.strictEqual((await item.locator('.pill').textContent()).trim(), '확인 필요');
  await item.getByRole('button', { name: '고치기' }).click();
  await confirmForm(page).waitFor();
  assert.strictEqual(await page.getByLabel('이수일').inputValue(), '2026-03-22');
  await saveForm(page);
  await item.locator('.pill', { hasText: '확인함' }).waitFor();
  await context.close();
});
test('남의 이수증은 목록에 보이지 않는다', async () => {
  const { page, context } = await open();
  await enter(page, '김하늘', '0123');
  await openCerts(page);
  await uploadCert(page, pdf(CERT.PLAIN_COURSE));
  await confirmForm(page).waitFor();
  await saveForm(page);
  await certItems(page).first().waitFor();
  await logout(page);
  await enter(page, '박서연', '4821');
  await openCerts(page);
  await page.getByText('아직 올린 이수증이 없습니다.').waitFor();
  await context.close();
});
test('좁은 화면(390px)에서 내 이수증이 가로로 넘치지 않는다', async () => {
  const { page, context } = await open(undefined, { width: 390, height: 844 });
  await enter(page, '김하늘', '0123');
  await openCerts(page);
  await uploadCert(page, pdf(CERT.SCRAMBLED_2026, '아주 긴 이름의 이수증 파일입니다 2026년 법정의무연수 꾸러미 과정 통합.pdf'));
  await confirmForm(page).waitFor();
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth) <= 390);
  await saveForm(page);
  await certItems(page).first().locator('.pill', { hasText: '확인함' }).waitFor();
  await certItems(page).first().getByRole('button', { name: '삭제' }).click();
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth) <= 390);
  await context.close();
});

// ── 내 연수 현황과 법정꾸러미 현황 ──
// 연습용 뒷단은 지금 시각을 쓰므로 표본의 연도를 올해로 바꿔 올린다.
const YEAR = new Date(Date.now() + 9 * 3600 * 1000).getUTCFullYear();
const thisYear = (text, from) => text.split(String(from)).join(String(YEAR));
async function uploadAndSave(page, text) {
  await openCerts(page);
  await uploadCert(page, pdf(text));
  await confirmForm(page).waitFor();
  await saveForm(page);
  await confirmForm(page).waitFor({ state: 'detached' });
}
async function goHome(page) {
  await page.getByRole('link', { name: '내 할 일' }).click();
  await heading(page, '내 할 일').waitFor();
}
async function openPackage(page) {
  await page.getByRole('link', { name: '법정꾸러미 현황' }).click();
  await heading(page, '법정꾸러미 현황').waitFor();
}
const statusCard = (page) => page.getByRole('region', { name: /내 연수 현황/ });
const packageRow = (page, name) => page.locator('tr[data-id="' + name + '"]');

test('이수증을 확인하면 내 연수 현황이 이수로 바뀐다', async () => {
  const { page, context, errors } = await open();
  await enter(page, '김하늘', '0123');
  const card = statusCard(page);
  await card.getByText(YEAR + '년').waitFor();
  assert.strictEqual((await card.locator('.status-top .pill').textContent()).trim(), '미이수');
  assert.strictEqual(await card.locator('tbody tr').count(), 16);
  assert.strictEqual((await card.locator('tr[data-course="학교폭력"] .pill').textContent()).trim(), '미이수');
  await uploadAndSave(page, thisYear(CERT.SCRAMBLED_2026, 2026));
  await goHome(page);
  await card.locator('.status-top .pill', { hasText: /^이수$/ }).waitFor();
  const row = card.locator('tr[data-course="학교폭력"]');
  assert.strictEqual((await row.locator('.pill').textContent()).trim(), '이수');
  assert.deepStrictEqual((await row.locator('td').allTextContents()).map((t) => t.trim()), ['이수', YEAR + '-03-22', '꾸러미']);
  assert.strictEqual(await card.getByText(/빠진 연수/).count(), 0);
  await card.getByRole('link', { name: '이수증 올리기' }).click();
  await heading(page, '내 이수증').waitFor();
  assert.deepStrictEqual(errors, []);
  await context.close();
});
test('빠진 연수가 보인다', async () => {
  const { page, context } = await open();
  await enter(page, '김하늘', '0123');
  await uploadAndSave(page, thisYear(CERT.SCRAMBLED_2025, 2025));
  await goHome(page);
  const card = statusCard(page);
  await card.locator('.status-top .pill', { hasText: '이수 · 빠진 연수 1개' }).waitFor();
  await card.getByText('빠진 연수: 4대폭력').waitFor();
  assert.strictEqual((await card.locator('tr[data-course="4대폭력"] .pill').textContent()).trim(), '미이수');
  await context.close();
});
test('개별 이수증으로 채운 연수는 근거가 개별로 보인다', async () => {
  const { page, context } = await open();
  await enter(page, '김하늘', '0123');
  await uploadAndSave(page, thisYear(CERT.PLAIN_COURSE, 2026));
  await goHome(page);
  const card = statusCard(page);
  await card.locator('.status-top .pill', { hasText: '일부 이수 (1/16)' }).waitFor();
  assert.deepStrictEqual((await card.locator('tr[data-course="학교폭력"] td').allTextContents()).map((t) => t.trim()), ['이수', YEAR + '-05-10', '개별']);
  await context.close();
});
test('공무직에게는 해당 연수가 없다고 보인다', async () => {
  const { page, context, errors } = await open();
  await enter(page, '한지우', '2718');
  const card = statusCard(page);
  await card.getByText('내 직종에 해당하는 필수연수가 없습니다.').waitFor();
  assert.strictEqual((await card.locator('.status-top .pill').textContent()).trim(), '해당 없음');
  assert.strictEqual(await card.locator('table').count(), 0);
  assert.deepStrictEqual(errors, []);
  await context.close();
});
test('법정꾸러미 현황에는 모두의 이수 여부만 보인다', async () => {
  const { page, context, errors } = await open();
  await enter(page, '김하늘', '0123');
  await uploadAndSave(page, thisYear(CERT.SCRAMBLED_2026, 2026));
  await logout(page);
  await enter(page, '박서연', '4821');
  await openPackage(page);
  await page.getByText('전 교직원의 법정꾸러미 이수 여부입니다. 이수증 파일과 자세한 내용은 본인만 볼 수 있습니다.').waitFor();
  await packageRow(page, '김하늘').waitFor();
  assert.strictEqual(await page.locator('tr[data-id]').count(), 6);
  assert.deepStrictEqual((await packageRow(page, '김하늘').locator('td').allTextContents()).map((t) => t.trim()), ['교원', '이수', YEAR + '-03-22']);
  assert.deepStrictEqual((await packageRow(page, '박서연').locator('td').allTextContents()).map((t) => t.trim()), ['교원', '미이수', '-']);
  assert.deepStrictEqual((await packageRow(page, '한지우').locator('td').allTextContents()).map((t) => t.trim()), ['공무직', '해당 없음', '-']);
  assert.strictEqual(await packageRow(page, '박서연').locator('.tag', { hasText: '나' }).count(), 1);
  assert.strictEqual(await packageRow(page, '김하늘').locator('.tag').count(), 0);
  await page.getByText('대상 4명 가운데 1명 이수').waitFor();
  const text = await page.locator('body').innerText();
  assert.ok(!text.includes('가상교연'));
  assert.ok(!text.includes('이수증.pdf'));
  assert.deepStrictEqual(errors, []);
  await context.close();
});
test('비공개로 바꾸면 일반 교직원에게는 안내만 보인다', async () => {
  const { page, context } = await open();
  await enter(page, '김하늘', '0123');
  await openAdmin(page);
  await page.getByLabel('법정꾸러미 현황 공개').uncheck();
  await page.getByRole('region', { name: '설정', exact: true }).getByRole('button', { name: '저장' }).click();
  await page.getByText('저장했습니다.').waitFor();
  await openPackage(page);
  await packageRow(page, '김하늘').waitFor();
  await page.getByText('지금은 관리자에게만 보입니다.').waitFor();
  await logout(page);
  await enter(page, '박서연', '4821');
  await openPackage(page);
  await page.getByRole('alert').filter({ hasText: '법정꾸러미 현황은 관리자만 볼 수 있게 설정되어 있습니다.' }).waitFor();
  assert.strictEqual(await page.locator('table').count(), 0);
  await context.close();
});
test('연도를 바꾸면 그해 기준으로 다시 보인다', async () => {
  const { page, context } = await open();
  await enter(page, '김하늘', '0123');
  await uploadAndSave(page, thisYear(CERT.SCRAMBLED_2026, 2026));
  await openPackage(page);
  await packageRow(page, '김하늘').locator('.pill', { hasText: /^이수$/ }).waitFor();
  assert.deepStrictEqual(await page.getByLabel('연도').locator('option').allTextContents(), [YEAR + '년', (YEAR - 1) + '년', (YEAR - 2) + '년']);
  await page.getByLabel('연도').selectOption(String(YEAR - 1));
  await packageRow(page, '김하늘').locator('.pill', { hasText: '미이수' }).waitFor();
  await page.getByText('대상 4명 가운데 0명 이수').waitFor();
  await page.getByLabel('연도').selectOption(String(YEAR));
  await packageRow(page, '김하늘').locator('.pill', { hasText: /^이수$/ }).waitFor();
  await context.close();
});
test('확인이 필요한 이수증 알림', async () => {
  const { page, context } = await open();
  await enter(page, '김하늘', '0123');
  assert.strictEqual(await page.getByText(/확인이 필요한 이수증/).count(), 0);
  await openCerts(page);
  await uploadCert(page, pdf(thisYear(CERT.SCRAMBLED_2026, 2026)));
  await confirmForm(page).waitFor();
  await goHome(page);
  await page.getByText('확인이 필요한 이수증이 1장 있습니다.').waitFor();
  assert.strictEqual((await statusCard(page).locator('.status-top .pill').textContent()).trim(), '미이수');
  await page.getByRole('link', { name: '확인하러 가기' }).click();
  await heading(page, '내 이수증').waitFor();
  await context.close();
});
test('좁은 화면(390px)에서 두 화면이 가로로 넘치지 않는다', async () => {
  const { page, context } = await open(undefined, { width: 390, height: 844 });
  await enter(page, '김하늘', '0123');
  await uploadAndSave(page, thisYear(CERT.SCRAMBLED_2025, 2025));
  await goHome(page);
  await statusCard(page).getByText('빠진 연수: 4대폭력').waitFor();
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth) <= 390);
  await openPackage(page);
  await packageRow(page, '김하늘').waitFor();
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth) <= 390);
  await context.close();
});

test('느린 뒷단에서 화면을 옮기면 늦게 온 답이 지금 화면을 덮지 않는다', async () => {
  const { page, context } = await open();
  await enter(page, '김하늘', '0123');
  await page.evaluate(() => {
    const call = App.api.call;
    App.api.call = (...args) => new Promise((resolve) => setTimeout(resolve, 300)).then(() => call(...args));
  });
  await page.getByRole('link', { name: '내 이수증' }).click();
  await page.getByRole('link', { name: '관리 · 명단과 설정' }).click();
  await page.getByRole('link', { name: '법정꾸러미 현황' }).click();
  await page.getByRole('link', { name: '내 할 일' }).click();
  await statusCard(page).locator('tr[data-course]').first().waitFor();
  await page.waitForTimeout(500);
  assert.strictEqual(await heading(page, '내 할 일').count(), 1);
  assert.strictEqual(await heading(page, '내 이수증').count(), 0);
  assert.strictEqual(await heading(page, '명단과 설정').count(), 0);
  await context.close();
});
test('올리기 칸에 사진은 직접 적을 수 있다는 안내가 있다', async () => {
  const { page, context } = await open();
  await enter(page, '김하늘', '0123');
  await openCerts(page);
  await page.getByText('사진이나 스캔한 파일은 글자를 읽지 못할 수 있습니다. 그럴 때는 내용을 직접 적으면 됩니다.').waitFor();
  await context.close();
});

// ── 2단계-나: 취합 요청 ──
const targetCount = (page, n) => page.getByRole('status').filter({ hasText: '대상 ' + n + '명' });
const group = (page, name) => page.getByRole('group', { name, exact: true });
const daysLater = (n) => new Date(Date.now() + 9 * 3600 * 1000 + n * 86400000).toISOString().slice(0, 10);
async function openNew(page) {
  await page.getByRole('link', { name: '새 취합 요청' }).click();
  await heading(page, '새 취합 요청').waitFor();
  await targetCount(page, 6).waitFor();
}
test('새 취합 요청을 만들면 결과 화면으로 간다', async () => {
  const { page, context, errors } = await open();
  await enter(page, '박서연', '4821');
  await openNew(page);
  await page.getByLabel('제목').fill('아동학대 예방교육 이수 확인');
  await page.getByLabel('기한').fill(daysLater(3));
  await group(page, '직종').getByLabel('교원').check();
  await targetCount(page, 4).waitFor();
  await page.getByRole('button', { name: '정다은 빼기' }).click();
  await targetCount(page, 3).waitFor();
  await page.getByLabel('사람 더하기').selectOption('오세훈');
  await targetCount(page, 4).waitFor();
  await page.getByRole('button', { name: '오세훈 빼기' }).waitFor();
  await page.getByLabel('연수 이름').fill('아동학대');
  await page.getByRole('button', { name: '요청 만들기' }).click();
  await page.waitForURL(/#request\/[0-9a-f]{12}$/);
  await heading(page, '아동학대 예방교육 이수 확인').waitFor();
  assert.deepStrictEqual(errors, []);
  await context.close();
});
test('요청의 잘못된 값은 안내가 보인다', async () => {
  const { page, context } = await open();
  await enter(page, '박서연', '4821');
  await openNew(page);
  await page.getByRole('button', { name: '요청 만들기' }).click();
  await alertText(page).filter({ hasText: '제목을 100자 안으로 적어 주세요.' }).waitFor();
  await page.getByLabel('제목').fill('연수 확인');
  await page.getByRole('button', { name: '요청 만들기' }).click();
  await alertText(page).filter({ hasText: '확인할 연수 이름을 적어 주세요.' }).waitFor();
  await page.getByLabel('연수 이름').fill('심');
  await page.getByRole('button', { name: '요청 만들기' }).click();
  await alertText(page).filter({ hasText: '연수 이름은 2자 이상 30자 이하로 적어 주세요.' }).waitFor();
  await page.getByLabel('연수 이름').fill('심폐소생술');
  assert.strictEqual(await page.getByLabel('확인할 연수').count(), 0);
  assert.strictEqual(await page.getByRole('combobox', { name: /연수/ }).count(), 0);
  await page.getByLabel('이수증 사본도 받기').check();
  await page.getByText('받을 때마다 기록이 남고, 이수증 주인이 그 기록을 봅니다.').waitFor();
  await page.getByRole('button', { name: '요청 만들기' }).click();
  await alertText(page).filter({ hasText: '이수증 사본을 받으려면 사유를 5자 이상 200자 이하로 적어 주세요.' }).waitFor();
  await page.getByLabel('사유').fill('교육청 제출 공문 첨부');
  await page.getByRole('button', { name: '요청 만들기' }).click();
  await page.waitForURL(/#request\/[0-9a-f]{12}$/);
  await context.close();
});
test('종류는 연수 이수 조사가 기본이고 세 가지를 모두 고를 수 있다', async () => {
  const { page, context } = await open();
  await enter(page, '박서연', '4821');
  await openNew(page);
  assert.strictEqual(await page.getByLabel(/파일 취합/).isDisabled(), false);
  assert.strictEqual(await page.getByLabel(/표 입력 취합/).isDisabled(), false);
  assert.strictEqual(await page.getByLabel('연수 이수 조사').isChecked(), true);
  await context.close();
});
test('좁은 화면(390px)에서 새 요청이 가로로 넘치지 않는다', async () => {
  const { page, context } = await open(undefined, { width: 390, height: 844 });
  await enter(page, '박서연', '4821');
  await page.goto(page.url().split('#')[0] + '#new');
  await heading(page, '새 취합 요청').waitFor();
  await targetCount(page, 6).waitFor();
  await page.getByLabel('이수증 사본도 받기').check();
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth) <= 390);
  await context.close();
});

// 박서연 등으로 들어가 있는 화면에서 교원 대상 연수 조사 하나를 만들고 결과 화면까지 간다.
async function makeSurvey(page, opts) {
  const o = Object.assign({ title: '아동학대 예방교육 이수 확인', course: '아동학대', jobType: '교원' }, opts || {});
  await openNew(page);
  await page.getByLabel('제목').fill(o.title);
  if (o.notice) await page.getByLabel('안내문').fill(o.notice);
  if (o.jobType) {
    await group(page, '직종').getByLabel(o.jobType).check();
    await targetCount(page, 4).waitFor();
  }
  await page.getByLabel('연수 이름').fill(o.course);
  if (o.hours !== undefined) await page.getByLabel('필요 시간').fill(String(o.hours));
  if (o.reason) {
    await page.getByLabel('이수증 사본도 받기').check();
    await page.getByLabel('사유').fill(o.reason);
  }
  await page.getByRole('button', { name: '요청 만들기' }).click();
  await heading(page, o.title).waitFor();
  await page.locator('tr[data-id]').first().waitFor();
}
const resultRow = (page, name) => page.locator('tr[data-id="' + name + '"]');
const summary = (page, text) => page.getByRole('status').filter({ hasText: text });
async function openRequests(page) {
  await page.getByRole('link', { name: '내가 만든 요청' }).click();
  await heading(page, '내가 만든 요청').waitFor();
}
test('조사 결과에 이수 여부가 보인다', async () => {
  const { page, context, errors } = await open();
  await enter(page, '김하늘', '0123');
  await uploadAndSave(page, thisYear(CERT.SCRAMBLED_2025, 2025));
  await logout(page);
  await enter(page, '박서연', '4821');
  await makeSurvey(page, { notice: '12월 안에 이수해 주세요.' });
  assert.strictEqual((await resultRow(page, '김하늘').locator('.pill').textContent()).trim(), '이수');
  await resultRow(page, '김하늘').getByText('꾸러미').waitFor();
  assert.strictEqual((await resultRow(page, '이준호').locator('.pill').textContent()).trim(), '미이수');
  await summary(page, '이수 1명 / 대상 4명').waitFor();
  await page.getByText('12월 안에 이수해 주세요.').waitFor();
  await page.getByText('연수 이수 조사 · 아동학대').waitFor();
  assert.strictEqual(await page.locator('tr[data-id]').count(), 4);
  assert.deepStrictEqual(errors, []);
  await context.close();
});
test('현황 엑셀을 받는다', async () => {
  const { page, context } = await open();
  await enter(page, '박서연', '4821');
  await makeSurvey(page);
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: '현황 엑셀 받기' }).click(),
  ]);
  assert.strictEqual(download.suggestedFilename(), '아동학대 예방교육 이수 확인_현황.xlsx');
  assert.strictEqual(fs.readFileSync(await download.path()).subarray(0, 2).toString(), 'PK');
  await context.close();
});
test('대상을 고치면 표가 바뀐다', async () => {
  const { page, context } = await open();
  await enter(page, '박서연', '4821');
  await makeSurvey(page);
  await page.getByRole('button', { name: '대상 고치기' }).click();
  const editor = page.getByRole('group', { name: '대상자 고르기' });
  assert.strictEqual(await editor.getByLabel('이준호').isChecked(), true);
  await editor.getByLabel('이준호').uncheck();
  await editor.getByLabel('오세훈').check();
  await page.getByRole('button', { name: '대상 저장' }).click();
  await resultRow(page, '오세훈').waitFor();
  assert.strictEqual(await resultRow(page, '이준호').count(), 0);
  assert.strictEqual(await page.locator('tr[data-id]').count(), 4);
  await page.reload();
  await resultRow(page, '오세훈').waitFor();
  await context.close();
});
test('마감하면 대상을 고칠 수 없다', async () => {
  const { page, context } = await open();
  await enter(page, '박서연', '4821');
  await makeSurvey(page);
  await page.getByRole('button', { name: '마감하기' }).click();
  await page.getByText('정말 마감할까요? 마감하면 대상을 고칠 수 없습니다.').waitFor();
  await page.getByRole('button', { name: '아니요' }).click();
  assert.strictEqual(await page.getByText('정말 마감할까요?').count(), 0);
  await page.getByRole('button', { name: '마감하기' }).click();
  await page.getByRole('button', { name: '예' }).click();
  await page.locator('.page-header .pill').filter({ hasText: '마감' }).waitFor();
  assert.strictEqual(await page.getByRole('button', { name: '대상 고치기' }).count(), 0);
  assert.strictEqual(await page.getByRole('button', { name: '마감하기' }).count(), 0);
  await resultRow(page, '김하늘').waitFor();
  await context.close();
});
test('삭제하면 목록에서 사라진다', async () => {
  const { page, context } = await open();
  await enter(page, '박서연', '4821');
  await makeSurvey(page);
  await openRequests(page);
  await page.getByRole('link', { name: '아동학대 예방교육 이수 확인' }).click();
  await resultRow(page, '김하늘').waitFor();
  await page.getByRole('button', { name: '삭제' }).click();
  await page.getByText('정말 삭제할까요? 되돌릴 수 없습니다.').waitFor();
  await page.getByRole('button', { name: '예' }).click();
  await heading(page, '내가 만든 요청').waitFor();
  await page.getByText('아직 만든 요청이 없습니다.').waitFor();
  await page.reload();
  await page.getByText('아직 만든 요청이 없습니다.').waitFor();
  await context.close();
});
test('남이 만든 요청 주소로 가면 찾을 수 없다고 나온다', async () => {
  const { page, context } = await open();
  await enter(page, '박서연', '4821');
  await makeSurvey(page);
  const hash = new URL(page.url()).hash;
  await logout(page);
  await enter(page, '이준호', '5550');
  await page.goto(page.url().split('#')[0] + hash);
  await alertText(page).filter({ hasText: '요청을 찾을 수 없습니다.' }).waitFor();
  assert.strictEqual(await page.locator('tr[data-id]').count(), 0);
  await page.getByRole('link', { name: '내가 만든 요청으로' }).click();
  await heading(page, '내가 만든 요청').waitFor();
  await context.close();
});
test('관리자는 전체 요청을 본다', async () => {
  const { page, context } = await open();
  await enter(page, '박서연', '4821');
  await makeSurvey(page);
  await openRequests(page);
  const item = page.locator('.request-item');
  await item.getByText('연수 이수 조사 · 아동학대').waitFor();
  await item.getByText('대상 4명').waitFor();
  await item.getByText('진행 중').waitFor();
  assert.strictEqual(await page.getByLabel('전체 요청 보기').count(), 0);
  await logout(page);
  await enter(page, '김하늘', '0123');
  await openRequests(page);
  await page.getByText('아직 만든 요청이 없습니다.').waitFor();
  await page.getByLabel('전체 요청 보기').check();
  await item.getByText('박서연').waitFor();
  await item.getByRole('link', { name: '아동학대 예방교육 이수 확인' }).click();
  await resultRow(page, '김하늘').waitFor();
  await context.close();
});
test('좁은 화면(390px)에서 요청 결과가 가로로 넘치지 않는다', async () => {
  const { page, context } = await open(undefined, { width: 390, height: 844 });
  await enter(page, '박서연', '4821');
  await makeSurvey(page);
  await page.getByRole('button', { name: '대상 고치기' }).click();
  await page.getByRole('group', { name: '대상자 고르기' }).waitFor();
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth) <= 390);
  await openRequests(page);
  await page.locator('.request-item').waitFor();
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth) <= 390);
  await context.close();
});

// ── 서식에 채워 받기, 이수증 묶음 ──
const XLSX_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const sheetFile = (text, name) => ({ name: name || '서식.xlsx', mimeType: XLSX_TYPE, buffer: Buffer.from(text) });
const templateCard = (page) => page.getByRole('region', { name: '서식에 채워 받기' });
const bundleCard = (page) => page.getByRole('region', { name: '이수증 묶음 받기' });
async function readTemplate(page, file) {
  await templateCard(page).getByLabel('엑셀 서식 파일').setInputFiles(file);
  await templateCard(page).getByRole('button', { name: '서식 읽기' }).click();
}
const chosenText = (select) => select.locator('option:checked').textContent();
async function surveyWithCert(page, opts) {
  await enter(page, '김하늘', '0123');
  await uploadAndSave(page, thisYear(CERT.SCRAMBLED_2025, 2025));
  await logout(page);
  await enter(page, '박서연', '4821');
  await makeSurvey(page, opts);
}
test('서식을 올리면 칸을 추측하고 채워서 돌려준다', async () => {
  const { page, context, errors } = await open();
  await surveyWithCert(page);
  const date = (await resultRow(page, '김하늘').locator('td').nth(3).textContent()).trim();
  assert.match(date, /^\d{4}-\d{2}-\d{2}$/);
  await readTemplate(page, sheetFile('연번\t성명\t이수일자'));
  const card = templateCard(page);
  await card.getByText('머리글은 1번째 줄입니다.').waitFor();
  assert.strictEqual(await chosenText(card.getByLabel('이름', { exact: true })), '성명');
  assert.strictEqual(await chosenText(card.getByLabel('이수일', { exact: true })), '이수일자');
  assert.strictEqual(await chosenText(card.getByLabel('직종', { exact: true })), '연결 안 함');
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    card.getByRole('button', { name: '채워서 받기' }).click(),
  ]);
  assert.strictEqual(download.suggestedFilename(), '아동학대 예방교육 이수 확인_서식.xlsx');
  assert.ok(fs.readFileSync(await download.path(), 'utf8').includes('김하늘\t' + date));
  await card.getByRole('status').filter({ hasText: /\d+명을 채웠습니다\./ }).waitFor();
  assert.deepStrictEqual(errors, []);
  await context.close();
});
test('이름이 적힌 서식은 같은 이름 줄에만 채우고 없는 사람을 알려 준다', async () => {
  const { page, context } = await open();
  await surveyWithCert(page);
  await readTemplate(page, sheetFile('성명\t이수일자\n김하늘\t\n이준호\t'));
  const card = templateCard(page);
  await card.getByText('서식에 이름이 2명 적혀 있습니다. 이름이 같은 줄에만 채웁니다.').waitFor();
  await Promise.all([page.waitForEvent('download'), card.getByRole('button', { name: '채워서 받기' }).click()]);
  await card.getByRole('status').filter({ hasText: '서식에 없는 사람: 박서연, 정다은' }).waitFor();
  await context.close();
});
test('이름 칸을 고르지 않으면 안내가 보인다', async () => {
  const { page, context } = await open();
  await enter(page, '박서연', '4821');
  await makeSurvey(page);
  await readTemplate(page, sheetFile('성명\t이수일자'));
  const card = templateCard(page);
  await card.getByLabel('이름', { exact: true }).selectOption('');
  await card.getByRole('button', { name: '채워서 받기' }).click();
  await card.getByRole('alert').filter({ hasText: '이름을 적을 칸을 골라 주세요.' }).waitFor();
  await context.close();
});
test('엑셀이 아닌 서식은 올릴 수 없다', async () => {
  const { page, context } = await open();
  await enter(page, '박서연', '4821');
  await makeSurvey(page);
  await readTemplate(page, sheetFile('성명\t이수일자', '서식.hwp'));
  await templateCard(page).getByRole('alert').filter({ hasText: '엑셀(.xlsx) 파일만 올릴 수 있습니다.' }).waitFor();
  assert.strictEqual(await templateCard(page).getByRole('button', { name: '채워서 받기' }).count(), 0);
  await context.close();
});
test('사본을 켠 요청에서 이수증 묶음을 받는다', async () => {
  const { page, context, errors } = await open();
  await surveyWithCert(page, { reason: '교육청 제출 공문 첨부' });
  const card = bundleCard(page);
  await card.getByText('교육청 제출 공문 첨부').waitFor();
  await card.getByText('받을 때마다 기록이 남고, 이수증 주인이 그 기록을 봅니다.').waitFor();
  await card.getByRole('button', { name: '받을 파일 보기' }).click();
  await card.getByRole('listitem').filter({ hasText: '김하늘' }).waitFor();
  assert.strictEqual(await card.getByRole('listitem').count(), 1);
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    card.getByRole('button', { name: '묶음 1 받기 (1개)' }).click(),
  ]);
  assert.strictEqual(download.suggestedFilename(), '아동학대 예방교육 이수 확인_이수증.zip');
  assert.strictEqual(fs.readFileSync(await download.path()).subarray(0, 2).toString(), 'PK');
  assert.deepStrictEqual(errors, []);
  await context.close();
});
test('사본을 켜지 않은 요청에는 묶음 카드가 없다', async () => {
  const { page, context } = await open();
  await enter(page, '박서연', '4821');
  await makeSurvey(page);
  await templateCard(page).waitFor();
  assert.strictEqual(await bundleCard(page).count(), 0);
  await context.close();
});

// ── 받은 요청, 이수증 받아 간 기록 ──
const inbox = (page) => page.getByRole('region', { name: '내가 내야 할 것' });
const accessLog = (page) => page.getByRole('region', { name: '내 이수증을 받아 간 기록' });
async function reenter(page, name) {
  await login(page, name, NEW_PW);
  await heading(page, '내 할 일').waitFor();
}
test('받은 요청이 내 할 일에 보인다', async () => {
  const { page, context, errors } = await open();
  await surveyWithCert(page, { notice: '12월 안에 이수해 주세요.' });
  await logout(page);
  await enter(page, '이준호', '5550');
  const item = inbox(page).locator('.inbox-item');
  await item.getByText('아동학대 예방교육 이수 확인').waitFor();
  await item.getByText(/박서연 · 기한 \d+월 \d+일/).waitFor();
  await item.getByText('12월 안에 이수해 주세요.').waitFor();
  assert.strictEqual(await item.getByRole('link', { name: '이수증 올리기' }).getAttribute('href'), '#certs');
  assert.strictEqual(await item.getByText('기한 지남').count(), 0);
  await logout(page);
  await reenter(page, '김하늘');
  await inbox(page).getByText(/이수 확인됨 \(\d{4}-\d{2}-\d{2}\)/).waitFor();
  assert.strictEqual(await inbox(page).getByRole('link', { name: '이수증 올리기' }).count(), 0);
  await logout(page);
  await enter(page, '한지우', '2718');
  await inbox(page).getByText('아직 받은 요청이 없습니다.').waitFor();
  assert.deepStrictEqual(errors, []);
  await context.close();
});
test('이수증을 올려 확인하면 받은 요청이 이수 확인됨으로 바뀐다', async () => {
  const { page, context } = await open();
  await enter(page, '박서연', '4821');
  await makeSurvey(page, { title: '학교폭력 예방교육 이수 확인', course: '학교폭력' });
  await logout(page);
  await enter(page, '이준호', '5550');
  await inbox(page).getByRole('link', { name: '이수증 올리기' }).click();
  await heading(page, '내 이수증').waitFor();
  await uploadCert(page, pdf(thisYear(CERT.PLAIN_COURSE, 2026).replace('김하늘', '이준호')));
  await confirmForm(page).waitFor();
  await saveForm(page);
  await confirmForm(page).waitFor({ state: 'detached' });
  await goHome(page);
  await inbox(page).getByText('이수 확인됨 (' + YEAR + '-05-10)').waitFor();
  await context.close();
});
test('이름을 적어 만든 조사는 직종과 상관없이 대상자 모두에게 묻는다', async () => {
  const { page, context } = await open();
  await enter(page, '박서연', '4821');
  await makeSurvey(page, { title: '심폐소생술 교육 이수 확인', course: '응급처치 및 심폐소생술', jobType: '' });
  await page.getByText('연수 이수 조사 · 응급처치 및 심폐소생술').waitFor();
  await summary(page, '이수 0명 / 대상 6명').waitFor();
  await logout(page);
  await enter(page, '오세훈', '3141');
  await inbox(page).getByRole('link', { name: '이수증 올리기' }).waitFor();
  assert.strictEqual(await inbox(page).getByText('내 직종은 해당 없음').count(), 0);
  await context.close();
});
test('묶음을 받으면 주인의 첫 화면과 관리 화면에 기록이 보인다', async () => {
  const { page, context, errors } = await open();
  await surveyWithCert(page, { reason: '교육청 제출 공문 첨부' });
  await bundleCard(page).getByRole('button', { name: '받을 파일 보기' }).click();
  await Promise.all([
    page.waitForEvent('download'),
    bundleCard(page).getByRole('button', { name: '묶음 1 받기 (1개)' }).click(),
  ]);
  await logout(page);
  await reenter(page, '김하늘');
  const row = accessLog(page).locator('tbody tr');
  await row.getByText('박서연').waitFor();
  await row.getByText('교육청 제출 공문 첨부').waitFor();
  await row.getByText('아동학대 예방교육 이수 확인').waitFor();
  assert.strictEqual(await row.count(), 1);
  await openAdmin(page);
  const adminRow = page.getByRole('region', { name: '이수증 받은 기록' }).locator('tbody tr');
  await adminRow.getByText('박서연').waitFor();
  await adminRow.getByText('김하늘').waitFor();
  await logout(page);
  await enter(page, '이준호', '5550');
  await accessLog(page).getByText('아직 없습니다.').waitFor();
  assert.strictEqual(await accessLog(page).locator('tbody tr').count(), 0);
  assert.deepStrictEqual(errors, []);
  await context.close();
});
test('좁은 화면(390px)에서 받은 요청과 기록이 가로로 넘치지 않는다', async () => {
  const { page, context } = await open(undefined, { width: 390, height: 844 });
  await surveyWithCert(page, { reason: '교육청 제출 공문 첨부', notice: '12월 안에 이수해 주세요.' });
  await bundleCard(page).getByRole('button', { name: '받을 파일 보기' }).click();
  await Promise.all([page.waitForEvent('download'), bundleCard(page).getByRole('button', { name: '묶음 1 받기 (1개)' }).click()]);
  await logout(page);
  await reenter(page, '김하늘');
  await accessLog(page).locator('tbody tr').waitFor();
  await inbox(page).locator('.inbox-item').waitFor();
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth) <= 390);
  await context.close();
});

// ── 연수 목록(관리자) ──
async function openCourseAdmin(page) {
  await page.getByRole('link', { name: '관리 · 연수 목록' }).click();
  await heading(page, '연수 목록').waitFor();
  await courseAdminRow(page, '긴급복지').waitFor();
}
const courseAdminRow = (page, name) => page.locator('tr[data-course="' + name + '"]');

test('연수 현황 메뉴는 없고, 연수 목록에는 새로 더하는 칸이 없다', async () => {
  const { page, context, errors } = await open();
  await enter(page, '김하늘', '0123');
  assert.strictEqual(await page.getByRole('link', { name: '연수 현황', exact: true }).count(), 0);
  await page.evaluate(() => { location.hash = '#courses'; });
  await heading(page, '내 할 일').waitFor();
  await openCourseAdmin(page);
  await page.getByText('법정꾸러미 밖의 연수는 새 취합 요청에서 연수 이름을 적어 조사합니다.').waitFor();
  assert.strictEqual(await page.locator('tr[data-course]').count(), 16);
  assert.strictEqual(await page.getByLabel('연수 이름').count(), 0);
  assert.strictEqual(await page.getByRole('button', { name: '연수 넣기' }).count(), 0);
  assert.deepStrictEqual(errors, []);
  await context.close();
});
test('관리자가 연수 목록의 연수를 고치고 지운다', async () => {
  const { page, context, errors } = await open();
  await enter(page, '김하늘', '0123');
  await openCourseAdmin(page);
  await courseAdminRow(page, '긴급복지').getByRole('button', { name: '고치기' }).click();
  await page.getByRole('heading', { name: '연수 고치기' }).waitFor();
  assert.strictEqual(await page.getByLabel('연수 이름').inputValue(), '긴급복지');
  await page.getByLabel('연수 이름').fill('');
  await page.getByRole('button', { name: '고친 내용 반영' }).click();
  await alertText(page).filter({ hasText: '연수 이름을 적어 주세요.' }).waitFor();
  await page.getByLabel('연수 이름').fill('긴급복지');
  await page.getByLabel('공무직', { exact: true }).check();
  await page.getByLabel('필요 시간').fill('2');
  await page.getByRole('button', { name: '고친 내용 반영' }).click();
  await courseAdminRow(page, '긴급복지').locator('td', { hasText: '2시간' }).waitFor();
  assert.strictEqual((await courseAdminRow(page, '긴급복지').locator('td').first().textContent()).trim(), '교원, 공무직');
  assert.strictEqual(await page.getByLabel('연수 이름').count(), 0);
  await page.reload();
  await openCourseAdmin(page);
  assert.strictEqual((await courseAdminRow(page, '긴급복지').locator('td').first().textContent()).trim(), '교원, 공무직');

  await courseAdminRow(page, '긴급복지').getByRole('button', { name: '고치기' }).click();
  await page.getByRole('button', { name: '그만두기' }).click();
  assert.strictEqual(await page.getByLabel('연수 이름').count(), 0);

  await courseAdminRow(page, '4대폭력').getByRole('button', { name: '지우기' }).click();
  await page.getByText('4대폭력 연수를 목록에서 지울까요?').waitFor();
  await page.getByRole('button', { name: '아니요' }).click();
  assert.strictEqual(await courseAdminRow(page, '4대폭력').count(), 1);
  await courseAdminRow(page, '4대폭력').getByRole('button', { name: '지우기' }).click();
  await page.getByRole('button', { name: '예, 지웁니다' }).click();
  await courseAdminRow(page, '4대폭력').waitFor({ state: 'detached' });
  assert.deepStrictEqual(errors, []);
  await context.close();
});
test('일반 교직원에게는 연수 목록 메뉴가 없다', async () => {
  const { page, context } = await open();
  await enter(page, '박서연', '4821');
  assert.strictEqual(await page.getByRole('link', { name: '관리 · 연수 목록' }).count(), 0);
  await page.evaluate(() => { location.hash = '#admin-courses'; });
  await alertText(page).filter({ hasText: '관리자만' }).waitFor();
  await context.close();
});
test('좁은 화면(390px)에서 연수 목록이 가로로 넘치지 않는다', async () => {
  const { page, context } = await open(undefined, { width: 390, height: 844 });
  await enter(page, '김하늘', '0123');
  await openCourseAdmin(page);
  await courseAdminRow(page, '긴급복지').getByRole('button', { name: '고치기' }).click();
  await page.getByRole('heading', { name: '연수 고치기' }).waitFor();
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth) <= 390);
  await context.close();
});

// ── 필요 시간이 있는 조사 ──
const SAFETY_CERT = thisYear(CERT.PLAIN_COURSE, 2026).replace('학교폭력 예방 및 대처 역량 강화', '학교안전교육 직무연수').replace('15시간', '10시간');
test('필요 시간을 적은 조사는 이수증 시간을 더해서 모자라면 시간 부족으로 보인다', async () => {
  const { page, context, errors } = await open();
  await enter(page, '김하늘', '0123');
  await uploadAndSave(page, SAFETY_CERT);
  await makeSurvey(page, { title: '학교안전교육 15시간 확인', course: '학교안전', hours: 15 });
  await page.locator('.facts').getByText('15시간', { exact: true }).waitFor();
  const cells = (await resultRow(page, '김하늘').locator('td').allTextContents()).map((t) => t.trim());
  assert.deepStrictEqual(cells.slice(2, 5), ['시간 부족', YEAR + '-05-10', '10/15시간']);
  await summary(page, '이수 0명 / 대상 4명').waitFor();
  await goHome(page);
  const item = inbox(page).locator('.inbox-item', { hasText: '학교안전교육 15시간 확인' });
  await item.getByText('지금까지 10시간 / 필요 15시간').waitFor();
  await item.getByRole('link', { name: '이수증 올리기' }).waitFor();
  assert.deepStrictEqual(errors, []);
  await context.close();
});
test('필요 시간에 잘못된 값을 적으면 안내가 보인다', async () => {
  const { page, context } = await open();
  await enter(page, '김하늘', '0123');
  await openNew(page);
  await page.getByLabel('제목').fill('학교안전교육 확인');
  await page.getByLabel('연수 이름').fill('학교안전');
  await page.getByLabel('필요 시간').fill('-3');
  await page.getByRole('button', { name: '요청 만들기' }).click();
  await alertText(page).filter({ hasText: '필요 시간은 비워 두거나 0보다 큰 숫자로 적어 주세요.' }).waitFor();
  await context.close();
});

// ── 파일 취합 ──
const anyFile = (name, text) => ({ name, mimeType: 'application/octet-stream', buffer: Buffer.from(text) });
async function makeFileRequest(page, opts) {
  const o = Object.assign({ title: '현장체험학습 계획서 제출', max: 1 }, opts || {});
  await openNew(page);
  await page.getByLabel('파일 취합').check();
  assert.strictEqual(await page.getByLabel('연수 이름').isVisible(), false);
  await page.getByLabel('제목').fill(o.title);
  await group(page, '직종').getByLabel('교원').check();
  await targetCount(page, 4).waitFor();
  if (o.max !== 1) await page.getByLabel('한 사람이 낼 파일 수').selectOption(String(o.max));
  if (o.form) await page.getByLabel('양식 파일 (선택)').setInputFiles(o.form);
  await page.getByRole('button', { name: '요청 만들기' }).click();
  await heading(page, o.title).waitFor();
  await page.locator('tr[data-id]').first().waitFor();
}
const fileCard = (page, title) => inbox(page).locator('.inbox-item', { hasText: title });
async function handIn(card, file) {
  await card.getByLabel('낼 파일').setInputFiles(file);
  await card.getByRole('button', { name: /파일 내기|다시 내기/ }).click();
}

test('파일 취합을 만들고 대상자가 내면 결과에서 받는다', async () => {
  const { page, context, errors } = await open();
  await enter(page, '박서연', '4821');
  await makeFileRequest(page, { form: anyFile('계획서 양식.hwpx', '양식 내용') });
  await page.getByText('파일 취합', { exact: true }).waitFor();
  await summary(page, '낸 사람 0명 / 대상 4명').waitFor();
  assert.strictEqual(await page.locator('tr[data-id]').count(), 4);
  assert.strictEqual(await page.getByRole('button', { name: '현황 엑셀 받기' }).count(), 0);
  await logout(page);

  await enter(page, '이준호', '5550');
  const card = fileCard(page, '현장체험학습 계획서 제출');
  await card.getByText('파일 취합 · 한 개').waitFor();
  const [form] = await Promise.all([page.waitForEvent('download'), card.getByRole('button', { name: '양식 받기' }).click()]);
  assert.strictEqual(form.suggestedFilename(), '계획서 양식.hwpx');
  assert.strictEqual(fs.readFileSync(await form.path()).toString(), '양식 내용');
  await handIn(card, anyFile('3학년 계획서.hwpx', '계획서 내용'));
  await card.getByText('3학년 계획서.hwpx').waitFor();
  await card.locator('.inbox-done', { hasText: '냄' }).waitFor();
  await page.reload();
  await fileCard(page, '현장체험학습 계획서 제출').getByText('3학년 계획서.hwpx').waitFor();
  await logout(page);

  await reenter(page, '박서연');
  await openRequests(page);
  await page.getByRole('link', { name: '현장체험학습 계획서 제출' }).click();
  await summary(page, '낸 사람 1명 / 대상 4명').waitFor();
  const row = resultRow(page, '이준호');
  assert.strictEqual((await row.locator('.pill').textContent()).trim(), '냄');
  const [one] = await Promise.all([page.waitForEvent('download'), row.getByRole('button', { name: '받기' }).click()]);
  assert.strictEqual(one.suggestedFilename(), '3학년 계획서.hwpx');
  assert.strictEqual(fs.readFileSync(await one.path()).toString(), '계획서 내용');
  const [zip] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: '전체 묶음 받기' }).click()]);
  assert.strictEqual(zip.suggestedFilename(), '현장체험학습 계획서 제출_제출파일.zip');
  assert.strictEqual(fs.readFileSync(await zip.path()).subarray(0, 2).toString(), 'PK');
  assert.deepStrictEqual(errors, []);
  await context.close();
});
test('낸 파일은 다시 내면 바뀌고, 지울 수 있다', async () => {
  const { page, context } = await open();
  await enter(page, '김하늘', '0123');
  await makeFileRequest(page);
  await page.getByRole('button', { name: '전체 묶음 받기' }).click();
  await page.getByText('아직 낸 파일이 없습니다.').waitFor();
  await goHome(page);
  const card = fileCard(page, '현장체험학습 계획서 제출');
  await handIn(card, anyFile('바이러스.exe', 'x'));
  await card.getByRole('alert').filter({ hasText: '한글, PDF, 엑셀, 워드, 파워포인트, 사진(JPG, PNG), ZIP 파일만 올릴 수 있습니다.' }).waitFor();
  await handIn(card, anyFile('처음.pdf', '1'));
  await card.getByText('처음.pdf').waitFor();
  await handIn(card, anyFile('고친 것.pdf', '2'));
  await card.getByText('고친 것.pdf').waitFor();
  assert.strictEqual(await card.getByText('처음.pdf').count(), 0);
  await card.getByRole('button', { name: '지우기' }).click();
  await card.getByText('고친 것.pdf').waitFor({ state: 'detached' });
  assert.strictEqual(await card.locator('.inbox-done').count(), 0);
  await context.close();
});
test('여러 개 내는 요청은 정한 수까지 낸다', async () => {
  const { page, context } = await open();
  await enter(page, '김하늘', '0123');
  await makeFileRequest(page, { max: 2 });
  await goHome(page);
  const card = fileCard(page, '현장체험학습 계획서 제출');
  await card.getByText('파일 취합 · 2개까지').waitFor();
  await handIn(card, anyFile('하나.pdf', '1'));
  await card.getByText('하나.pdf').waitFor();
  await handIn(card, anyFile('둘.pdf', '2'));
  await card.getByText('둘.pdf').waitFor();
  await card.getByText('하나.pdf').waitFor();
  await handIn(card, anyFile('셋.pdf', '3'));
  await card.getByRole('alert').filter({ hasText: '파일은 2개까지 낼 수 있습니다.' }).waitFor();
  await context.close();
});
test('좁은 화면(390px)에서 파일 취합 화면이 가로로 넘치지 않는다', async () => {
  const { page, context } = await open(undefined, { width: 390, height: 844 });
  await enter(page, '김하늘', '0123');
  await makeFileRequest(page, { form: anyFile('아주 긴 이름의 현장체험학습 계획서 양식 파일입니다.hwpx', '양식') });
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth) <= 390);
  await goHome(page);
  const card = fileCard(page, '현장체험학습 계획서 제출');
  await handIn(card, anyFile('아주 긴 이름의 현장체험학습 계획서 제출 파일입니다 최종 진짜 최종.hwpx', '1'));
  await card.locator('.inbox-done').waitFor();
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth) <= 390);
  await context.close();
});

// ── 표 입력 취합 ──
const col = (page, n) => group(page, n + '번째 칸');
async function setCol(page, n, o) {
  if (n > 1) await page.getByRole('button', { name: '칸 더하기' }).click();
  await col(page, n).getByLabel('칸 이름').fill(o.name);
  if (o.type) await col(page, n).getByLabel('종류').selectOption(o.type);
  if (o.options) await col(page, n).getByLabel('선택 목록').fill(o.options);
  if (o.required) await col(page, n).getByLabel('꼭 적기').check();
}
async function makeTableRequest(page, title) {
  await openNew(page);
  await page.getByLabel('표 입력 취합').check();
  assert.strictEqual(await page.getByLabel('연수 이름').isVisible(), false);
  await page.getByLabel('제목').fill(title);
  await group(page, '직종').getByLabel('교원').check();
  await targetCount(page, 4).waitFor();
  await setCol(page, 1, { name: '참가', type: '선택', options: '참가, 불참', required: true });
  await setCol(page, 2, { name: '비고' });
  await page.getByRole('button', { name: '요청 만들기' }).click();
  await heading(page, title).waitFor();
  await page.locator('tr[data-id]').first().waitFor();
}
const tableCard = (page, title) => inbox(page).locator('.inbox-item', { hasText: title });
const cell = (page, row, name) => page.getByLabel(row + '번째 줄 ' + name, { exact: true });
const saved = (page) => page.getByRole('status').filter({ hasText: '저장됨' });

test('표 입력 취합을 만들고 대상자가 적어 제출하면 결과에 모인다', async () => {
  const { page, context, errors } = await open();
  await enter(page, '박서연', '4821');
  await makeTableRequest(page, '방과후 지도 희망 조사');
  await page.getByText('표 입력 취합', { exact: true }).waitFor();
  await summary(page, '제출한 사람 0명 / 대상 4명').waitFor();
  await logout(page);

  await enter(page, '이준호', '5550');
  const card = tableCard(page, '방과후 지도 희망 조사');
  await card.getByText('표 입력 취합 · 1줄').waitFor();
  await card.getByRole('link', { name: '입력하기' }).click();
  await heading(page, '방과후 지도 희망 조사').waitFor();
  await page.getByRole('button', { name: '제출하기' }).click();
  await page.getByRole('alert').filter({ hasText: "꼭 적어야 하는 '참가' 칸이 비어 있습니다." }).waitFor();
  await cell(page, 1, '참가').selectOption('참가');
  await cell(page, 1, '비고').fill('도시락 준비');
  await cell(page, 1, '비고').blur();
  await saved(page).waitFor();
  await page.reload();
  assert.strictEqual(await cell(page, 1, '비고').inputValue(), '도시락 준비');
  assert.strictEqual(await cell(page, 1, '참가').inputValue(), '참가');
  await page.getByRole('button', { name: '제출하기' }).click();
  await page.getByRole('status').filter({ hasText: '제출했습니다' }).waitFor();
  await goHome(page);
  await tableCard(page, '방과후 지도 희망 조사').locator('.inbox-done', { hasText: '제출함' }).waitFor();
  await logout(page);

  await reenter(page, '박서연');
  await openRequests(page);
  await page.getByRole('link', { name: '방과후 지도 희망 조사' }).click();
  await summary(page, '제출한 사람 1명 / 대상 4명').waitFor();
  assert.strictEqual((await resultRow(page, '이준호').locator('.pill').textContent()).trim(), '제출함');
  await page.getByRole('table', { name: '모인 표' }).getByText('도시락 준비').waitFor();
  const sum = page.getByRole('table', { name: '합계 · 참가' });
  await sum.waitFor();
  assert.deepStrictEqual(await sum.locator('thead th').allTextContents(), ['', '참가', '불참', '총수량', '안 고름']);
  assert.deepStrictEqual(await sum.locator('tr[data-group="전체"] td').allTextContents(), ['1', '0', '1', '3']);
  assert.strictEqual(await page.getByRole('table', { name: '합계 · 비고' }).count(), 0);
  const [x] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: '엑셀 받기' }).click()]);
  assert.strictEqual(x.suggestedFilename(), '방과후 지도 희망 조사_표.xlsx');
  assert.deepStrictEqual(errors, []);
  await context.close();
});
test('학생 취합은 학년·반만 고르면 학생 줄이 들어가고, 담임은 자기 반만 채운다', async () => {
  const { page, context, errors } = await open();
  await enter(page, '김하늘', '0123');
  await openNew(page);
  await page.getByLabel('표 입력 취합').check();
  await page.getByLabel('제목').fill('현장체험학습 참가 조사');
  await page.getByLabel('학생 취합').check();
  assert.strictEqual(await group(page, '직종').isVisible(), false);
  const classes = group(page, '대상 학년·반');
  await classes.getByText('2명 · 담임 김하늘').waitFor();
  assert.strictEqual(await classes.getByLabel(/^5학년/).isDisabled(), true);
  await setCol(page, 1, { name: '비고' });
  await page.getByRole('button', { name: '요청 만들기' }).click();
  await page.getByRole('alert').filter({ hasText: '대상 학년·반을 하나 이상 골라 주세요.' }).waitFor();
  await classes.getByLabel(/^3학년/).check();
  await classes.getByLabel(/^1학년/).check();
  await page.getByRole('button', { name: '요청 만들기' }).click();
  await heading(page, '현장체험학습 참가 조사').waitFor();
  await summary(page, '제출한 사람 0명 / 대상 2명').waitFor();
  await page.getByText('학생 취합', { exact: true }).waitFor();
  await page.getByRole('table', { name: '모인 표' }).getByText('가상학생3').waitFor();
  assert.strictEqual(await page.getByRole('button', { name: '대상 고치기' }).count(), 0);

  await goHome(page);
  const card = tableCard(page, '현장체험학습 참가 조사');
  await card.getByText('표 입력 취합 · 2줄').waitFor();
  await card.getByRole('link', { name: '입력하기' }).click();
  await page.getByRole('table').getByText('가상학생2').waitFor();
  assert.strictEqual(await page.getByText('가상학생3').count(), 0);
  // 엑셀에서 복사한 두 줄을 붙여 넣는다.
  await cell(page, 1, '비고').focus();
  await page.evaluate(() => {
    const data = new DataTransfer();
    data.setData('text/plain', '첫째 줄\r\n둘째 줄\r\n');
    document.activeElement.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
  });
  await saved(page).waitFor();
  assert.strictEqual(await cell(page, 2, '비고').inputValue(), '둘째 줄');
  await page.reload();
  assert.strictEqual(await cell(page, 1, '비고').inputValue(), '첫째 줄');
  assert.strictEqual(await cell(page, 2, '비고').inputValue(), '둘째 줄');
  assert.deepStrictEqual(errors, []);
  await context.close();
});
test('서로 보기를 켜면 남의 줄이 보이지만 고칠 수는 없다', async () => {
  const { page, context } = await open();
  await enter(page, '김하늘', '0123');
  await openNew(page);
  await page.getByLabel('표 입력 취합').check();
  await page.getByLabel('제목').fill('동아리 희망 조사');
  await group(page, '직종').getByLabel('교원').check();
  await targetCount(page, 4).waitFor();
  await setCol(page, 1, { name: '동아리' });
  await page.getByLabel('서로 보기').check();
  await page.getByRole('button', { name: '요청 만들기' }).click();
  await heading(page, '동아리 희망 조사').waitFor();
  await goHome(page);
  await tableCard(page, '동아리 희망 조사').getByRole('link', { name: '입력하기' }).click();
  await page.getByRole('table').getByText('박서연').waitFor();
  assert.strictEqual(await page.getByRole('table').getByRole('textbox').count(), 1);
  await context.close();
});
test('좁은 화면(390px)에서 표 입력 취합 화면이 가로로 넘치지 않는다', async () => {
  const { page, context } = await open(undefined, { width: 390, height: 844 });
  await enter(page, '김하늘', '0123');
  await makeTableRequest(page, '아주 긴 제목의 방과후 지도 희망 조사입니다 최종');
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth) <= 390);
  await goHome(page);
  await tableCard(page, '아주 긴 제목').getByRole('link', { name: '입력하기' }).click();
  await cell(page, 1, '비고').waitFor();
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth) <= 390);
  await context.close();
});

// ── 공문 자동 읽기 ──
const FAKE_KEY = 'sk-ant-' + 'e'.repeat(40);
const aiBox = (page) => page.getByRole('region', { name: '공문 자동 읽기' });
const noticeBox = (page) => page.getByRole('region', { name: '공문에서 읽어 오기 (선택)' });
const noticeFile = (name, text) => ({ name, mimeType: 'application/octet-stream', buffer: Buffer.from(text, 'utf8') });
async function turnOnAi(page) {
  await openAdmin(page);
  await aiBox(page).getByText('꺼져 있음').waitFor();
  await aiBox(page).getByLabel('Claude API 키').fill(FAKE_KEY);
  await aiBox(page).getByRole('button', { name: '저장', exact: true }).click();
  await aiBox(page).getByText('키 저장됨').waitFor();
}
async function readNotice(page, file) {
  await noticeBox(page).getByLabel('공문 파일').setInputFiles(file);
  await noticeBox(page).getByRole('button', { name: '읽어 오기' }).click();
}
const readDone = (page) => noticeBox(page).getByRole('status').filter({ hasText: '공문에서 읽었습니다. 확인하고 고쳐 주세요.' });

test('공문 자동 읽기가 꺼져 있으면 새 취합 요청에 읽어 오기 칸이 없다', async () => {
  const { page, context, errors } = await open();
  await enter(page, '박서연', '4821');
  await openNew(page);
  await page.getByLabel('제목').waitFor();
  assert.strictEqual(await page.getByText('공문에서 읽어 오기').count(), 0);
  assert.deepStrictEqual(errors, []);
  await context.close();
});
test('관리자가 API 키를 저장하면 켜지고, 키는 다시 보이지 않으며, 지우면 꺼진다', async () => {
  const { page, context, errors } = await open();
  await enter(page, '김하늘', '0123');
  await openAdmin(page);
  await aiBox(page).getByLabel('Claude API 키').fill('틀린 키');
  await aiBox(page).getByRole('button', { name: '저장', exact: true }).click();
  await aiBox(page).getByRole('alert').filter({ hasText: 'Claude API 키 모양이 아닙니다.' }).waitFor();
  await turnOnAi(page);
  assert.strictEqual(await aiBox(page).getByLabel('Claude API 키').inputValue(), '');
  assert.strictEqual(await aiBox(page).getByLabel('Claude API 키').getAttribute('type'), 'password');
  assert.strictEqual((await page.content()).includes(FAKE_KEY), false);
  assert.strictEqual(await page.evaluate((k) => JSON.stringify(Object.assign({}, sessionStorage, localStorage)).includes(k), FAKE_KEY), false);
  await aiBox(page).getByLabel('모델').selectOption('claude-sonnet-5-5');
  await aiBox(page).getByRole('button', { name: '저장', exact: true }).click();
  await aiBox(page).getByRole('status').filter({ hasText: '저장했습니다.' }).waitFor();
  await page.reload();
  await aiBox(page).getByText('키 저장됨').waitFor();
  assert.strictEqual(await aiBox(page).getByLabel('모델').inputValue(), 'claude-sonnet-5-5');
  await aiBox(page).getByRole('button', { name: '키 지우기' }).click();
  await aiBox(page).getByText('꺼져 있음').waitFor();
  assert.strictEqual(await aiBox(page).getByRole('button', { name: '키 지우기' }).count(), 0);
  assert.deepStrictEqual(errors, []);
  await context.close();
});
test('공문에서 읽어 오면 표 입력 취합 초안이 채워지고, 고쳐서 요청을 만든다', async () => {
  const { page, context, errors } = await open();
  await enter(page, '김하늘', '0123');
  await turnOnAi(page);
  await openNew(page);
  await noticeBox(page).getByText('개인 정보가 든 공문은 올리지 마세요').waitFor();
  await readNotice(page, noticeFile('체육복 공문.hwpx', '체육복 치수를 조사합니다'));
  await readDone(page).waitFor();
  assert.strictEqual(await page.getByLabel('표 입력 취합').isChecked(), true);
  assert.strictEqual(await page.getByLabel('제목').inputValue(), '체육복 치수 조사');
  assert.match(await page.getByLabel('안내문').inputValue(), /치수/);
  assert.strictEqual(await col(page, 1).getByLabel('칸 이름').inputValue(), '치수');
  assert.strictEqual(await col(page, 1).getByLabel('종류').inputValue(), '선택');
  assert.strictEqual(await col(page, 1).getByLabel('선택 목록').inputValue(), 'S, M, L');
  assert.strictEqual(await col(page, 2).getByLabel('칸 이름').inputValue(), '수량');
  assert.strictEqual(await col(page, 2).getByLabel('종류').inputValue(), '숫자');
  assert.strictEqual(await group(page, '직종').getByLabel('교원').isChecked(), true);
  await targetCount(page, 4).waitFor();
  // 자동으로 만들지 않는다: 사람이 고치고 눌러야 한다.
  assert.strictEqual(await heading(page, '새 취합 요청').count(), 1);
  await page.getByLabel('제목').fill('체육복 치수 조사 (3학년)');
  await page.getByRole('button', { name: '요청 만들기' }).click();
  await heading(page, '체육복 치수 조사 (3학년)').waitFor();
  await summary(page, '제출한 사람 0명 / 대상 4명').waitFor();
  assert.deepStrictEqual(errors, []);
  await context.close();
});
test('공문에서 읽어 오면 연수 이수 조사 초안이 채워진다', async () => {
  const { page, context, errors } = await open();
  await enter(page, '김하늘', '0123');
  await turnOnAi(page);
  await openNew(page);
  await page.getByLabel('파일 취합').check();
  await readNotice(page, noticeFile('연수 공문.pdf', '심폐소생술 연수 이수 현황 제출'));
  await readDone(page).waitFor();
  assert.strictEqual(await page.getByLabel('연수 이수 조사').isChecked(), true);
  assert.strictEqual(await page.getByLabel('제목').inputValue(), '심폐소생술 연수 이수 현황 제출');
  assert.strictEqual(await page.getByLabel('연수 이름').inputValue(), '심폐소생술');
  assert.strictEqual(await page.getByLabel('필요 시간').inputValue(), '4');
  assert.match(await page.getByLabel('이수 기간 시작').inputValue(), /^\d{4}-01-01$/);
  assert.match(await page.getByLabel('기한').inputValue(), /^\d{4}-\d{2}-\d{2}$/);
  assert.deepStrictEqual(errors, []);
  await context.close();
});
test('읽지 못한 공문은 안내가 보이고 직접 적어 만들 수 있다', async () => {
  const { page, context, errors } = await open();
  await enter(page, '김하늘', '0123');
  await turnOnAi(page);
  await openNew(page);
  await noticeBox(page).getByRole('button', { name: '읽어 오기' }).click();
  await noticeBox(page).getByRole('alert').filter({ hasText: '공문 파일을 먼저 골라 주세요.' }).waitFor();
  await readNotice(page, noticeFile('공문.docx', '워드'));
  await noticeBox(page).getByRole('alert').filter({ hasText: '공문은 PDF, 한글(hwp·hwpx), odt 파일만 읽을 수 있습니다.' }).waitFor();
  await readNotice(page, noticeFile('공문.hwp', '한글 파일이 아닌 글자'));
  await noticeBox(page).getByRole('alert').filter({ hasText: '공문에서 글자를 찾지 못했습니다.' }).waitFor();
  await page.getByLabel('제목').fill('직접 적은 제목');
  await readNotice(page, noticeFile('공문.pdf', '오류'));
  await noticeBox(page).getByRole('alert').filter({ hasText: 'AI가 지금 바쁩니다.' }).waitFor();
  assert.strictEqual(await page.getByLabel('제목').inputValue(), '직접 적은 제목');
  assert.strictEqual(await noticeBox(page).getByRole('button', { name: '읽어 오기' }).isEnabled(), true);
  assert.deepStrictEqual(errors, []);
  await context.close();
});
test('좁은 화면(390px)에서 공문 자동 읽기 화면이 가로로 넘치지 않는다', async () => {
  const { page, context } = await open(undefined, { width: 390, height: 844 });
  await enter(page, '김하늘', '0123');
  await turnOnAi(page);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth) <= 390);
  await openNew(page);
  await readNotice(page, noticeFile('체육복 공문.hwpx', '체육복 치수를 조사합니다'));
  await readDone(page).waitFor();
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth) <= 390);
  await context.close();
});
test('hwp와 odt 공문도 읽어 온다', async () => {
  const { page, context, errors } = await open();
  await enter(page, '김하늘', '0123');
  await turnOnAi(page);
  await openNew(page);
  const hwp = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', '..', 'backend', 'test', 'fixtures', 'gongmun.hwp'));
  await readNotice(page, { name: '체육복 공문.hwp', mimeType: 'application/x-hwp', buffer: hwp });
  await readDone(page).waitFor();
  assert.strictEqual(await page.getByLabel('제목').inputValue(), '체육복 치수 조사');
  await readNotice(page, noticeFile('연수 공문.odt', '심폐소생술 연수 이수 현황 제출'));
  await page.getByLabel('연수 이름').waitFor();
  await readDone(page).waitFor();
  assert.strictEqual(await page.getByLabel('연수 이름').inputValue(), '심폐소생술');
  assert.deepStrictEqual(errors, []);
  await context.close();
});
test('뒷단에 학교 이름이 비어 있으면 등록한 학교 이름을 보여 주고 설정 칸에도 채워 둔다', async () => {
  const data = {
    me: { user: { id: '김하늘', jobType: '교원', dept: '교무부', grade: '3', role: '담임', isAdmin: true, mustChangePassword: false }, settings: { schoolName: '' } },
    'request.inbox': { items: [] },
    'admin.staff.list': { staff: [] },
    'settings.get': { schoolName: '', yearStart: '01-01', packagePublic: true, aiEnabled: false, aiModel: 'claude-haiku-5-5' },
    'admin.ai.status': { on: false, model: 'claude-haiku-5-5', models: ['claude-haiku-5-5'] },
    'admin.access.list': { rows: [] },
  };
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await context.newPage();
  page.setDefaultTimeout(5000);
  await page.addInitScript(() => { try { sessionStorage.setItem('chwihap.token', 't'); localStorage.setItem('chwihap.token', 't'); } catch (e) { /* 넘어감 */ } });
  await page.route('**/schools.json', (route) => route.fulfill({ json: { sihom: { name: '시험초등학교', endpoint: ENDPOINT } } }));
  await page.route(ENDPOINT, (route) => {
    const body = JSON.parse(route.request().postData());
    const found = data[body.action];
    return route.fulfill({ headers: { 'Access-Control-Allow-Origin': '*' }, json: found ? { ok: true, data: found } : { ok: true, data: {} } });
  });
  await page.goto(server.url + '/web/index.html?s=sihom#admin');
  await heading(page, '명단과 설정').waitFor();
  assert.strictEqual(await page.locator('.side-school').textContent(), '시험초등학교');
  assert.strictEqual(await page.getByLabel('학교 이름').inputValue(), '시험초등학교');
  await context.close();
});
