const { test, before, after } = require('node:test');
const assert = require('node:assert');
const { chromium } = require('playwright');
const { startServer } = require('./server.js');

let server, browser;
before(async () => { server = await startServer(); browser = await chromium.launch(); });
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
  await alertText(page).filter({ hasText: '비밀번호를 5번 틀려 잠겼습니다. 관리자에게 풀어 달라고 요청하세요.' }).waitFor();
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
  await page.getByText('이수증 올리기는 다음 단계에서 열립니다.').waitFor();
  const soon = page.getByRole('link', { name: /내 이수증/ });
  assert.strictEqual(await soon.getAttribute('aria-disabled'), 'true');
  await soon.click({ force: true }); // aria-disabled라 그냥은 누를 수 없다. 눌러도 이동하지 않는지 본다
  await heading(page, '내 할 일').waitFor();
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
  await page.getByRole('button', { name: '저장' }).click();
  await page.getByRole('alert').filter({ hasText: '기준 연도 시작일은 03-01처럼 월-일로 적어 주세요.' }).waitFor();
  await page.getByLabel('기준 연도 시작일').fill('03-01');
  await page.getByLabel('학교 이름').fill('시험초등학교');
  await page.getByRole('button', { name: '저장' }).click();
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
