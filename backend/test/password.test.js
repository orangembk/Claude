const test = require('node:test');
const assert = require('node:assert');
const { loadCore, makePlatform } = require('./helpers.js');
const core = loadCore();
const platform = makePlatform({});

test('normalizeId: NFD·공백을 정리한다', () => {
  assert.strictEqual(core.normalizeId(' 김 하늘 '), '김하늘');
  assert.strictEqual(core.normalizeId('김하늘'.normalize('NFD')), '김하늘');
  assert.strictEqual(core.normalizeId(null), '');
});
test('toBool', () => {
  for (const v of [true, 'TRUE', 'true', '예', 'Y', '1']) assert.strictEqual(core.toBool(v), true);
  for (const v of [false, '', 'FALSE', '아니오', undefined]) assert.strictEqual(core.toBool(v), false);
});
test('hashPassword: 형식과 검증', () => {
  const h = core.hashPassword(platform, '0123');
  const parts = h.split('$');
  assert.strictEqual(parts[0], 'v1');
  assert.strictEqual(parts[1], '1000');
  assert.strictEqual(parts[2].length, 32);
  assert.strictEqual(parts[3].length, 64);
  assert.strictEqual(core.verifyPassword(platform, '0123', h), true);
  assert.strictEqual(core.verifyPassword(platform, '0124', h), false);
});
test('hashPassword: 같은 비밀번호도 소금이 달라 결과가 다르다', () => {
  assert.notStrictEqual(core.hashPassword(platform, 'abcd1234'), core.hashPassword(platform, 'abcd1234'));
});
test('verifyPassword: 망가진 저장값은 false', () => {
  assert.strictEqual(core.verifyPassword(platform, 'x', ''), false);
  assert.strictEqual(core.verifyPassword(platform, 'x', 'v1$abc'), false);
});
