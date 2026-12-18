// 설치 안내와 배포 설정이 실제 코드와 어긋나지 않는지 확인한다.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { spawn, execFileSync } = require('node:child_process');

const root = path.join(__dirname, '..', '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');

test('설치 안내에 필요한 이름과 값이 모두 있다', () => {
  const guide = read('docs/install.md');
  ['설치_1_시트준비', '설치_2_관리자만들기', '모든 사용자', 'schools.json', '?s=macheon', 'v1$', '관리자 본인이 잠기면', '목록에 없으면', '5분'].forEach((word) => {
    assert.ok(guide.includes(word), word + ' 이(가) 설치 안내에 없습니다');
  });
});
test('설치 안내에 2단계로 올리는 절차가 있다', () => {
  const guide = read('docs/install.md');
  ['2단계로 올릴 때', '설치_3_드라이브권한', '필수연수', '이수증', '임시-글자뽑기', '새 버전'].forEach((word) => {
    assert.ok(guide.includes(word), word + ' 이(가) 설치 안내에 없습니다');
  });
});
test('설치 안내의 함수 이름이 빌드된 코드에 있다', () => {
  execFileSync('node', [path.join(root, 'backend/build.mjs')]);
  const code = read('backend/dist/Code.gs');
  assert.match(code, /^function 설치_1_시트준비\(/m);
  assert.match(code, /^function 설치_2_관리자만들기\(/m);
  assert.match(code, /^function 설치_3_드라이브권한\(/m);
});
test('설치 안내의 학교 코드가 schools.json에 있다', () => {
  assert.ok(Object.prototype.hasOwnProperty.call(JSON.parse(read('web/schools.json')), 'macheon'));
});
test('페이지 배포 설정은 시험 파일을 빼고 web 폴더를 올린다', () => {
  const yml = read('.github/workflows/pages.yml');
  assert.match(yml, /path: web\b/);
  assert.match(yml, /actions\/deploy-pages@/);
  assert.match(yml, /rm -rf web\/test/);
  assert.match(yml, /pages: write/);
  assert.match(yml, /id-token: write/);
});
test('README는 시험·빌드·데모 여는 법을 알려 준다', () => {
  const readme = read('README.md');
  ['npm test', 'npm run test:e2e', 'npm run build', 'node web/test/server.js', '?s=demo', 'docs/install.md'].forEach((word) => {
    assert.ok(readme.includes(word), word + ' 이(가) README에 없습니다');
  });
});
test('server.js를 직접 실행하면 데모 주소를 한 줄 출력한다', async () => {
  const child = spawn('node', [path.join(root, 'web/test/server.js')], { env: Object.assign({}, process.env, { PORT: '18473' }) });
  try {
    const line = await new Promise((resolve, reject) => {
      child.stdout.once('data', (d) => resolve(String(d).trim()));
      child.once('error', reject);
      child.once('exit', (code) => reject(new Error('exit ' + code)));
    });
    assert.strictEqual(line, 'http://127.0.0.1:18473/web/index.html?s=demo');
  } finally {
    child.kill();
  }
});
test('설치 안내에 2단계-나로 올리는 순서와 확인표가 있다', () => {
  const guide = read('docs/install.md');
  const start = guide.indexOf('## 9. 2단계-나로 올릴 때 (취합 요청과 연수 이수 조사)');
  assert.ok(start !== -1, '2단계-나 절이 없습니다');
  const section = guide.slice(start, guide.indexOf('\n## 10. ', start));
  const order = ['붙여 넣고', '설치_1_시트준비', '설치_4_엑셀권한', '새 버전'].map((word) => section.indexOf(word));
  assert.ok(order.every((at) => at !== -1), '순서의 낱말이 빠졌습니다: ' + order);
  assert.deepStrictEqual(order, order.slice().sort((a, b) => a - b));
  ['새 취합 요청', '현황 엑셀', '서식에 채워', '이수증 묶음', '받아 간 기록', '요청', '요청대상', '열람기록'].forEach((word) => {
    assert.ok(section.includes(word), word + ' 이(가) 2단계-나 절에 없습니다');
  });
  ['## 10. 파일 취합으로 올릴 때', '## 11. 확인표', '## 12. 문제가 생기면', '## 13. 주의'].forEach((h) => assert.ok(guide.includes(h), h));
  execFileSync('node', [path.join(root, 'backend/build.mjs')]);
  assert.match(read('backend/dist/Code.gs'), /^function 설치_4_엑셀권한\(/m);
  assert.ok(read('README.md').includes('2단계-나로 올릴 때'));
});
