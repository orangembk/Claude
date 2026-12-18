// 비밀번호 해시. 저장 형식: v1$<반복횟수>$<소금 hex>$<해시 hex>

var PASSWORD_ITERATIONS = 1000;

function computePasswordHash_(platform, plain, salt, iterations) {
  var h = platform.sha256Hex(salt + ':' + plain);
  for (var i = 1; i < iterations; i++) {
    h = platform.sha256Hex(h + ':' + salt + ':' + plain);
  }
  return h;
}

function hashPassword(platform, plain, iterations) {
  var n = iterations || PASSWORD_ITERATIONS;
  var salt = platform.randomHex(16);
  return 'v1$' + n + '$' + salt + '$' + computePasswordHash_(platform, String(plain), salt, n);
}

function verifyPassword(platform, plain, stored) {
  var parts = String(stored || '').split('$');
  if (parts.length !== 4 || parts[0] !== 'v1') return false;
  var n = parseInt(parts[1], 10);
  if (!(n > 0) || !parts[2] || !parts[3]) return false;
  var actual = computePasswordHash_(platform, String(plain), parts[2], n);
  // 길이가 같은 두 hex 문자열을 끝까지 비교한다(먼저 다른 글자에서 멈추지 않음).
  if (actual.length !== parts[3].length) return false;
  var diff = 0;
  for (var i = 0; i < actual.length; i++) diff |= actual.charCodeAt(i) ^ parts[3].charCodeAt(i);
  return diff === 0;
}
