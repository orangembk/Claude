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
  const { page, context } = await open('?s=macheon');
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
