// 로그인, 세션, 비밀번호 변경.

var SESSION_HOURS = 12;
var MIN_PASSWORD_LENGTH = 8;

function publicUser_(user) {
  var out = {};
  for (var k in user) {
    if (k !== 'tokenHash') out[k] = user[k];
  }
  return out;
}

function login(store, platform, name, password) {
  var row = findStaff(store, name);
  // 없는 이름·미발급·중지 계정은 틀린 비밀번호와 구별되지 않게 같은 오류를 낸다.
  if (!row || row['상태'] !== '사용') return fail('BAD_LOGIN');
  if (failCount_(row) >= MAX_FAILS) return fail('LOCKED');

  if (!verifyPassword(platform, String(password === null || password === undefined ? '' : password), row['비밀번호'])) {
    var fails = failCount_(row) + 1;
    store.update(TAB_STAFF, '아이디', row['아이디'], { '실패횟수': String(fails) });
    return fail(fails >= MAX_FAILS ? 'LOCKED' : 'BAD_LOGIN');
  }

  if (failCount_(row) !== 0) {
    store.update(TAB_STAFF, '아이디', row['아이디'], { '실패횟수': '0' });
  }
  // 탭을 닫고 떠난 사람의 만료된 줄이 쌓이지 않게 로그인할 때마다 치운다.
  var nowMs = platform.now().getTime();
  store.readAll(TAB_SESSION).forEach(function (s) {
    var until = new Date(s['만료']).getTime();
    if (isNaN(until) || until <= nowMs) store.remove(TAB_SESSION, '토큰해시', s['토큰해시']);
  });
  var token = platform.randomHex(32);
  var expires = new Date(platform.now().getTime() + SESSION_HOURS * 3600 * 1000);
  store.append(TAB_SESSION, {
    '토큰해시': platform.sha256Hex(token),
    '아이디': normalizeId(row['아이디']),
    '만료': expires.toISOString(),
  });
  return ok({ token: token, user: toUser(row) });
}

// 토큰으로 사용자를 찾는다. 돌려주는 객체에는 tokenHash가 붙어 있으니 응답에 실을 때는 떼어 낸다.
function resolveSession(store, platform, token) {
  if (typeof token !== 'string' || token === '') return null;
  var hash = platform.sha256Hex(token);
  var sessions = store.readAll(TAB_SESSION);
  var session = null;
  for (var i = 0; i < sessions.length; i++) {
    if (sessions[i]['토큰해시'] === hash) { session = sessions[i]; break; }
  }
  if (!session) return null;
  var expires = new Date(session['만료']);
  if (isNaN(expires.getTime()) || expires.getTime() <= platform.now().getTime()) {
    store.remove(TAB_SESSION, '토큰해시', hash);
    return null;
  }
  var row = findStaff(store, session['아이디']);
  if (!row || row['상태'] !== '사용') {
    store.remove(TAB_SESSION, '토큰해시', hash);
    return null;
  }
  var user = toUser(row);
  user.tokenHash = hash;
  return user;
}

function logout(store, platform, token) {
  if (typeof token === 'string' && token !== '') {
    store.remove(TAB_SESSION, '토큰해시', platform.sha256Hex(token));
  }
  return ok({});
}

function changePassword(store, platform, user, currentPassword, newPassword) {
  var row = findStaff(store, user.id);
  if (!row) return fail('AUTH');
  var current = String(currentPassword === null || currentPassword === undefined ? '' : currentPassword);
  var next = String(newPassword === null || newPassword === undefined ? '' : newPassword);
  if (!verifyPassword(platform, current, row['비밀번호'])) return fail('BAD_LOGIN', '지금 비밀번호가 맞지 않습니다.');
  if (next.length < MIN_PASSWORD_LENGTH) return fail('INVALID', '새 비밀번호는 8자 이상이어야 합니다.');
  if (next === current) return fail('INVALID', '새 비밀번호가 지금 비밀번호와 같습니다. 다른 비밀번호를 넣어 주세요.');

  store.update(TAB_STAFF, '아이디', row['아이디'], {
    '비밀번호': hashPassword(platform, next),
    '첫로그인': 'FALSE',
    '실패횟수': '0',
  });
  // 이 기기의 세션만 남기고 나머지는 로그아웃시킨다.
  store.readAll(TAB_SESSION).forEach(function (s) {
    if (normalizeId(s['아이디']) === user.id && s['토큰해시'] !== user.tokenHash) {
      store.remove(TAB_SESSION, '토큰해시', s['토큰해시']);
    }
  });
  var updated = toUser(findStaff(store, user.id));
  return ok({ user: publicUser_(updated) });
}
