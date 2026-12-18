// 취합함 뒷단 — 이 파일은 자동으로 만들어집니다. 직접 고치지 마세요.

// ===== core/util.js =====
// 공통 도우미. 모든 core 파일은 전역 함수만 선언한다(앱스 스크립트와 같은 모양).

var ERR = {
  AUTH: '로그인이 필요합니다. 다시 로그인해 주세요.',
  BAD_LOGIN: '이름 또는 비밀번호가 맞지 않습니다.',
  LOCKED: '비밀번호를 5번 틀려 잠겼습니다. 5분 뒤에 다시 시도하거나 관리자에게 풀어 달라고 요청하세요.',
  MUST_CHANGE_PASSWORD: '처음 로그인했습니다. 비밀번호를 먼저 바꿔 주세요.',
  FORBIDDEN: '관리자만 할 수 있는 일입니다.',
  NOT_FOUND: '명단에서 찾을 수 없습니다.',
  UNKNOWN_ACTION: '알 수 없는 요청입니다.',
  SERVER: '처리 중 문제가 생겼습니다. 잠시 뒤 다시 시도해 주세요.',
};

// 아이디(이름) 비교용 정규화: 맥에서 입력한 풀린 자모(NFD)를 합치고 모든 공백을 없앤다.
function normalizeId(value) {
  if (value === null || value === undefined) return '';
  return String(value).normalize('NFC').replace(/\s+/g, '');
}

function toBool(value) {
  if (value === true) return true;
  var s = String(value === null || value === undefined ? '' : value).trim();
  return s === 'TRUE' || s === 'true' || s === '예' || s === 'Y' || s === '1';
}

function ok(data) {
  return { ok: true, data: data };
}

function fail(code, message) {
  return { ok: false, error: { code: code, message: message || ERR[code] || ERR.SERVER } };
}

// 여러 줄을 적는다. 저장소가 한 번에 적는 법(appendMany)을 알면 그것을 쓴다.
function appendRows_(store, tabName, rows) {
  if (rows.length === 0) return;
  if (typeof store.appendMany === 'function') store.appendMany(tabName, rows);
  else rows.forEach(function (row) { store.append(tabName, row); });
}

// ===== core/password.js =====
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

// ===== core/accounts.js =====
// 교직원 명단과 계정 관리. 저장은 Store 인터페이스로만 한다.

var MAX_FAILS = 5;
var LOCK_MINUTES = 5;
var TAB_STAFF = '교직원';
var TAB_SESSION = '세션';

function staffRows_(store) {
  return store.readAll(TAB_STAFF).filter(function (r) { return normalizeId(r['아이디']) !== ''; });
}

function findStaff(store, id) {
  var key = normalizeId(id);
  if (!key) return null;
  var rows = staffRows_(store);
  for (var i = 0; i < rows.length; i++) {
    if (normalizeId(rows[i]['아이디']) === key) return rows[i];
  }
  return null;
}

function failCount_(row) {
  var n = parseInt(row['실패횟수'], 10);
  return n > 0 ? n : 0;
}

// 5번 틀려 잠긴 계정은 LOCK_MINUTES분 뒤 저절로 풀린다.
// 'locked': 지금 잠겨 있음, 'stale': 잠겼지만 잠긴 때가 적혀 있지 않음(옛 자료), 'expired': 시간이 지나 풀림, 'open': 잠기지 않음.
function lockState_(row, now) {
  if (failCount_(row) < MAX_FAILS) return 'open';
  var at = new Date(row['잠긴때'] || '').getTime();
  if (isNaN(at)) return 'stale';
  return now.getTime() - at < LOCK_MINUTES * 60 * 1000 ? 'locked' : 'expired';
}

function isIssued_(row) {
  return row['상태'] === '사용' || row['상태'] === '중지';
}

function toUser(row) {
  return {
    id: normalizeId(row['아이디']),
    jobType: row['직종'] || '',
    dept: row['부서'] || '',
    grade: row['학년'] || '',
    klass: row['반'] || '',
    role: row['교원구분'] || '',
    isAdmin: toBool(row['관리자']),
    mustChangePassword: toBool(row['첫로그인']),
  };
}

function staffStatus_(row, now) {
  if (row['상태'] === '중지') return '사용 중지';
  if (row['상태'] !== '사용') return '미발급';
  if (failCount_(row) >= MAX_FAILS && (!now || lockState_(row, now) !== 'expired')) return '잠김';
  return toBool(row['첫로그인']) ? '첫 로그인 전' : '사용 중';
}

// now를 주면 5분이 지난 잠금은 잠김으로 보이지 않는다.
function listStaff(store, now) {
  return staffRows_(store).map(function (row) {
    var u = toUser(row);
    return {
      id: u.id, jobType: u.jobType, dept: u.dept, grade: u.grade, klass: u.klass,
      role: u.role, isAdmin: u.isAdmin, status: staffStatus_(row, now),
    };
  });
}

// 시트가 앞자리 0을 지운 경우(123 → 0123)를 되살린다. 숫자 1~4자리가 아니면 null.
function normalizeLast4(value) {
  var s = String(value === null || value === undefined ? '' : value).trim();
  if (!/^\d{1,4}$/.test(s)) return null;
  return ('0000' + s).slice(-4);
}

function removeSessionsOf_(store, id) {
  var key = normalizeId(id);
  var seen = {};
  store.readAll(TAB_SESSION).forEach(function (s) {
    if (normalizeId(s['아이디']) === key && !seen[s['아이디']]) {
      seen[s['아이디']] = true;
      store.remove(TAB_SESSION, '아이디', s['아이디']);
    }
  });
}

function issueAccounts(store, platform) {
  var rows = staffRows_(store);
  var counts = {};
  rows.forEach(function (r) {
    var k = normalizeId(r['아이디']);
    counts[k] = (counts[k] || 0) + 1;
  });
  var issued = [];
  var skipped = [];
  rows.forEach(function (r) {
    if (isIssued_(r)) return;
    var id = normalizeId(r['아이디']);
    if (counts[id] > 1) {
      skipped.push({ id: id, reason: '같은 이름이 둘 이상 있습니다. 이름 뒤에 숫자를 붙여 구분해 주세요.' });
      return;
    }
    var last4 = normalizeLast4(r['전화뒷자리']);
    if (!last4) {
      skipped.push({ id: id, reason: '전화 뒷자리가 비어 있거나 숫자 4자리가 아닙니다.' });
      return;
    }
    store.update(TAB_STAFF, '아이디', r['아이디'], {
      '비밀번호': hashPassword(platform, last4),
      '상태': '사용',
      '첫로그인': 'TRUE',
      '실패횟수': '0',
      '전화뒷자리': '',
    });
    issued.push(id);
  });
  return { issued: issued, skipped: skipped };
}

function unlockAccount(store, id) {
  var row = findStaff(store, id);
  if (!row) return false;
  return store.update(TAB_STAFF, '아이디', row['아이디'], { '실패횟수': '0' });
}

function resetPassword(store, platform, id, last4) {
  var row = findStaff(store, id);
  if (!row || !isIssued_(row)) return { ok: false, reason: ERR.NOT_FOUND };
  var digits = normalizeLast4(last4);
  if (!digits) return { ok: false, reason: '전화 뒷자리는 숫자 4자리여야 합니다.' };
  store.update(TAB_STAFF, '아이디', row['아이디'], {
    '비밀번호': hashPassword(platform, digits),
    '첫로그인': 'TRUE',
    '실패횟수': '0',
  });
  removeSessionsOf_(store, id);
  return { ok: true };
}

function deactivateAccount(store, id) {
  var row = findStaff(store, id);
  if (!row) return false;
  store.update(TAB_STAFF, '아이디', row['아이디'], { '상태': '중지' });
  removeSessionsOf_(store, id);
  return true;
}

// ===== core/auth.js =====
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
  var now = platform.now();
  var lock = lockState_(row, now);
  if (lock === 'locked') return fail('LOCKED');
  if (lock === 'stale') {
    // 잠긴 때가 없는 옛 잠금: 지금부터 5분으로 센다.
    store.update(TAB_STAFF, '아이디', row['아이디'], { '잠긴때': now.toISOString() });
    return fail('LOCKED');
  }
  var before = lock === 'expired' ? 0 : failCount_(row); // 시간이 지나 풀렸으면 처음부터 다시 센다

  if (!verifyPassword(platform, String(password === null || password === undefined ? '' : password), row['비밀번호'])) {
    var fails = before + 1;
    var patch = { '실패횟수': String(fails) };
    if (fails >= MAX_FAILS) patch['잠긴때'] = now.toISOString();
    store.update(TAB_STAFF, '아이디', row['아이디'], patch);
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

// ===== core/settings.js =====
// 학교 설정. "설정" 탭의 항목/값 줄로 저장한다.

var TAB_SETTINGS = '설정';
var SETTING_DEFS = {
  // 학교 이름이 비어 있으면 화면은 앱에 등록한 학교 이름(web/schools.json)을 보여 준다.
  schoolName: { label: '학교이름', type: 'text', fallback: '' },
  yearStart: { label: '기준연도시작', type: 'text', fallback: '01-01' },
  packagePublic: { label: '꾸러미공개', type: 'bool', fallback: true },
  aiEnabled: { label: 'AI사용', type: 'bool', fallback: false },
  aiModel: { label: 'AI모델', type: 'text', fallback: 'claude-haiku-5-5' },
};
var SETTING_KEYS = ['schoolName', 'yearStart', 'packagePublic', 'aiEnabled', 'aiModel'];

function getSettings(store) {
  var stored = {};
  store.readAll(TAB_SETTINGS).forEach(function (r) { stored[String(r['항목']).trim()] = r['값']; });
  var out = {};
  SETTING_KEYS.forEach(function (key) {
    var def = SETTING_DEFS[key];
    var has = Object.prototype.hasOwnProperty.call(stored, def.label) && String(stored[def.label]).trim() !== '';
    if (!has) out[key] = def.fallback;
    else out[key] = def.type === 'bool' ? toBool(stored[def.label]) : String(stored[def.label]).trim();
  });
  return out;
}

function isValidMonthDay_(value) {
  var m = /^(\d{2})-(\d{2})$/.exec(value);
  if (!m) return false;
  var month = parseInt(m[1], 10);
  var day = parseInt(m[2], 10);
  var days = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  return month >= 1 && month <= 12 && day >= 1 && day <= days[month - 1];
}

function setSettings(store, patch) {
  var changes = [];
  for (var i = 0; i < SETTING_KEYS.length; i++) {
    var key = SETTING_KEYS[i];
    if (!patch || !Object.prototype.hasOwnProperty.call(patch, key)) continue;
    var def = SETTING_DEFS[key];
    var value;
    if (def.type === 'bool') {
      value = toBool(patch[key]) ? 'TRUE' : 'FALSE';
    } else {
      value = String(patch[key] === null || patch[key] === undefined ? '' : patch[key]).trim();
      if (key === 'schoolName' && value === '') return { ok: false, reason: '학교 이름을 적어 주세요.' };
      if (key === 'yearStart' && !isValidMonthDay_(value)) return { ok: false, reason: '기준 연도 시작일은 03-01처럼 월-일로 적어 주세요.' };
      if (key === 'aiModel' && value === '') return { ok: false, reason: 'AI 모델 이름을 적어 주세요.' };
    }
    changes.push({ label: def.label, value: value });
  }
  // 검증을 모두 통과한 뒤에만 쓴다(일부만 저장되는 일을 막음).
  changes.forEach(function (c) {
    if (!store.update(TAB_SETTINGS, '항목', c.label, { '값': c.value })) {
      store.append(TAB_SETTINGS, { '항목': c.label, '값': c.value });
    }
  });
  return { ok: true };
}

// ===== core/certparse.js =====
// 이수증에서 뽑은 글자를 해석한다. 뽑힌 글자의 줄 순서는 믿을 수 없으므로(항목 이름이 먼저 몰려 나오기도 함)
// 값의 모양으로 찾는다. 생년월일은 읽지 않는다.

var CERT_LABELS_ = '성\\s*명\\s*[:：]|생\\s*년|직\\s*급\\s*[:：]|근\\s*무\\s*기\\s*관|연\\s*수\\s*기\\s*간|연\\s*수\\s*종\\s*류|이\\s*수\\s*시\\s*간|법정의무연수\\s*차|위와\\s*같이';

// 꾸러미 주제 이름 다듬기: 공백을 없애고 뒤에 붙은 시간 표시(숫자, 숫자+시간)를 뗀다.
function normalizeTopic(raw) {
  return String(raw === null || raw === undefined ? '' : raw)
    .normalize('NFC')
    .replace(/\s+/g, '')
    .replace(/\d+(시간)?$/, '');
}

function pad2_(n) {
  return (String(n).length < 2 ? '0' : '') + n;
}

// 과정명: 같은 줄의 값과, 이어지는 줄 하나까지만. 다른 항목(낱말 뒤에 쌍점)이 나오면 멈추고,
// 날짜·주민번호처럼 생긴 것은 버린다. 낯선 양식에서도 연수명 칸에 다른 개인정보가 딸려 가지 않게 하려는 것이다.
function courseNameFrom_(t) {
  var m = /과\s*정\s*명\s*[:：][ \t]*([^\n]*)((?:\n[^\n]*){0,1})/.exec(t);
  if (!m) return '';
  var personal = /\d{6}\s*-\s*\d{7}|\d{2,4}\s*[.\-\/]\s*\d{1,2}\s*[.\-\/]\s*\d{1,2}\s*\.?/g;
  var label = new RegExp('^\\s*(?:' + CERT_LABELS_ + '|[가-힣](?:[ \\t]*[가-힣]){0,7}[ \\t]*[:：])');
  var cutAtLabel = function (line) {
    var at = line.search(new RegExp('\\s(?:' + CERT_LABELS_ + ')'));
    return at === -1 ? line : line.slice(0, at);
  };
  var name = cutAtLabel(m[1]).replace(personal, ' ');
  var next = m[2].replace(/^\n/, '');
  var nextIsValue = next.trim() !== '' && !label.test(next) && !/\d{6}\s*-\s*\d{7}|\d{2,4}\s*[.\-\/]\s*\d{1,2}\s*[.\-\/]\s*\d{1,2}/.test(next) && !/^\s*[가-힣]{2,4}\s*$/.test(next);
  if (nextIsValue) name += ' ' + cutAtLabel(next);
  return name.replace(/\s+/g, ' ').trim().slice(0, 200);
}

function parseCertificateText(text) {
  var out = {
    courseName: '', startDate: '', endDate: '', minutes: null, certNo: '', issuer: '', personName: '',
    isPackage: false, packageYear: null, packageJob: '', topics: [],
  };
  if (typeof text !== 'string' || text === '') return out;
  var t = text.normalize('NFC').replace(/\r/g, '');
  var m;

  m = /제\s*([^\s-]+)\s*-\s*(\d{4})\s*-\s*(\d+)\s*호/.exec(t);
  if (m) out.certNo = m[1] + '-' + m[2] + '-' + m[3];

  // 연수 기간: 띄어쓰기, 한 자리 월·일, 구분 글자(. - /), 물결표 변형을 모두 받는다.
  var D = '(\\d{4})\\s*[.\\-\\/]\\s*(\\d{1,2})\\s*[.\\-\\/]\\s*(\\d{1,2})';
  m = new RegExp(D + '\\s*\\.?\\s*[~∼～\\-–]\\s*' + D).exec(t);
  if (m) {
    out.startDate = m[1] + '-' + pad2_(m[2]) + '-' + pad2_(m[3]);
    out.endDate = m[4] + '-' + pad2_(m[5]) + '-' + pad2_(m[6]);
  }

  m = /이\s*수\s*시\s*간\s*[:：]\s*([^\n]*)/.exec(t);
  if (m) {
    var inParens = /\((\d+)\s*분\)/.exec(m[1]);
    var hours = /(\d+)\s*시간(?:\s*(\d+)\s*분)?/.exec(m[1]);
    if (inParens) out.minutes = parseInt(inParens[1], 10);
    else if (hours) out.minutes = parseInt(hours[1], 10) * 60 + (hours[2] ? parseInt(hours[2], 10) : 0);
  }

  out.courseName = courseNameFrom_(t);

  m = /법정의무연수\s*차([\s\S]*?)(?=위와\s*같이|$)/.exec(t);
  if (m) {
    out.topics = m[1].replace(/\s+/g, '').split(',').map(normalizeTopic).filter(function (x, i, all) {
      return x !== '' && all.indexOf(x) === i;
    });
  }

  var compact = out.courseName.replace(/\s+/g, '');
  if (compact.indexOf('법정의무연수') !== -1 && compact.indexOf('꾸러미') !== -1) {
    out.isPackage = true;
    var year = /(\d{4})년/.exec(compact);
    if (year) out.packageYear = parseInt(year[1], 10);
    else if (out.endDate) out.packageYear = parseInt(out.endDate.slice(0, 4), 10);
    var job = /^\(([^)]+)\)/.exec(compact);
    if (job) out.packageJob = job[1];
  } else {
    out.topics = [];
  }

  m = /성\s*명\s*[:：]\s*([가-힣]{2,5})/.exec(t);
  if (m) out.personName = m[1];

  var issuers = t.match(/[가-힣]+(?: [가-힣]+)*연수원/g);
  if (issuers) out.issuer = issuers[issuers.length - 1];

  return out;
}

// ===== core/courses.js =====
// 필수연수 기준표. "필수연수" 탭을 관리자가 직접 고치므로 너그럽게 읽는다.

var TAB_COURSES = '필수연수';

// 2026년 교원 법정꾸러미 이수증에 적힌 16개 주제. 다른 직종의 대상 여부는 관리자가 시트에서 정한다.
var DEFAULT_COURSES = [
  ['긴급복지', '긴급복지'], ['장애인식', '장애인식,장애인인식'], ['장애인학대', '장애인학대'], ['부정청탁', '부정청탁,청탁금지'],
  ['부패방지', '부패방지,청렴'], ['정보공개', '정보공개'], ['감염병예방', '감염병'], ['공직자안보', '공직자안보,안보'],
  ['인성', '인성'], ['교육활동침해', '교육활동침해,교권'], ['아동학대', '아동학대'], ['학교폭력', '학교폭력'],
  ['다문화교육', '다문화'], ['적극행정', '적극행정'], ['이해충돌방지', '이해충돌'],
  ['4대폭력', '4대폭력,성희롱,성폭력,성매매,가정폭력'],
].map(function (pair) {
  return { '이름': pair[0], '대상직종': '교원', '주기': '1', '필요시간': '', '찾는낱말': pair[1], '꾸러미': 'TRUE' };
});

function splitList_(value) {
  return String(value === null || value === undefined ? '' : value).split(',')
    .map(function (x) { return x.normalize('NFC').trim(); })
    .filter(function (x) { return x !== ''; });
}

function listCourses(store) {
  var out = [];
  store.readAll(TAB_COURSES).forEach(function (r) {
    var name = String(r['이름'] || '').normalize('NFC').trim();
    if (name === '') return;
    var jobs = splitList_(r['대상직종']);
    var cycle = parseInt(r['주기'], 10);
    var minutes = parseInt(r['필요시간'], 10);
    var keywords = splitList_(r['찾는낱말']);
    out.push({
      name: name,
      jobs: jobs.indexOf('전체') !== -1 ? '전체' : jobs,
      cycleYears: cycle >= 1 ? cycle : 1,
      minutes: minutes > 0 ? minutes : null,
      keywords: keywords.length ? keywords : [name],
      inPackage: toBool(r['꾸러미']),
    });
  });
  return out;
}

function courseAppliesTo(course, jobType) {
  if (course.jobs === '전체') return true;
  return course.jobs.indexOf(String(jobType || '').trim()) !== -1;
}

// 주제(또는 연수명)에 어떤 연수의 낱말이 들어 있으면 그 연수. 여럿이면 가장 긴 낱말이 맞은 연수.
function matchTopic(courses, topic) {
  var text = normalizeTopic(topic);
  var best = '';
  var bestLength = 1; // 한 글자 낱말은 쓰지 않는다
  // 연수 이름과 똑같으면 낱말을 볼 것 없이 그 연수다(화면에서 연수 이름으로 저장한 주제).
  for (var i = 0; i < courses.length; i++) {
    if (text !== '' && normalizeTopic(courses[i].name) === text) return courses[i].name;
  }
  courses.forEach(function (course) {
    course.keywords.forEach(function (raw) {
      var keyword = raw.replace(/\s+/g, '');
      if (keyword.length > bestLength && text.indexOf(keyword) !== -1) {
        best = course.name;
        bestLength = keyword.length;
      }
    });
  });
  return best;
}

// 연수명으로 필수연수 찾기. 꾸러미 주제와 달리 문장이므로, 세 글자 이하 낱말은 띄어 쓴 한 덩어리 안에서만 찾는다
// ("개인 성장"을 "인성"으로, "방안 보고서"를 "안보"로 잘못 잇지 않게). 네 글자 이상은 띄어쓰기를 무시하고 찾는다.
function matchCourseName(courses, courseName) {
  var raw = String(courseName === null || courseName === undefined ? '' : courseName).normalize('NFC');
  var words = raw.split(/\s+/);
  var joined = raw.replace(/\s+/g, '');
  var best = '';
  var bestLength = 1;
  courses.forEach(function (course) {
    course.keywords.forEach(function (rawKeyword) {
      var keyword = rawKeyword.replace(/\s+/g, '');
      if (keyword.length <= bestLength) return;
      var hit = keyword.length >= 4
        ? joined.indexOf(keyword) !== -1
        : words.some(function (w) { return w.indexOf(keyword) !== -1; });
      if (hit) { best = course.name; bestLength = keyword.length; }
    });
  });
  return best;
}

// ---- 관리 화면에서 연수 목록 고치기 ----

function courseAdminList(store) {
  var jobTypes = [];
  store.readAll('교직원').forEach(function (r) {
    var job = String(r['직종'] || '').normalize('NFC').trim();
    if (job !== '' && jobTypes.indexOf(job) === -1) jobTypes.push(job);
  });
  return ok({ courses: listCourses(store), jobTypes: jobTypes });
}

// 시트에 적힌 이름 그대로(앞뒤 빈칸 포함)를 찾는다. 고치고 지울 때 열쇠로 쓴다.
function rawCourseName_(store, name) {
  var found = null;
  store.readAll(TAB_COURSES).forEach(function (r) {
    if (found === null && String(r['이름'] || '').normalize('NFC').trim() === name) found = r['이름'];
  });
  return found;
}

function saveCourse(store, payload) {
  var p = payload || {};
  var text = function (v) { return String(v === null || v === undefined ? '' : v).normalize('NFC').trim(); };
  var name = text(p.name);
  var original = text(p.original);
  if (name === '') return fail('INVALID', '연수 이름을 적어 주세요.');
  if (name.length > 30) return fail('INVALID', '연수 이름은 30자 이하로 적어 주세요.');
  if (name.indexOf(',') !== -1) return fail('INVALID', '연수 이름에는 쉼표를 쓸 수 없습니다.');
  var existing = listCourses(store);
  if (name !== original && existing.some(function (c) { return c.name === name; })) return fail('INVALID', '같은 이름의 연수가 이미 있습니다.');

  var jobs = Array.isArray(p.jobs) ? p.jobs.map(text).filter(function (x) { return x !== ''; }) : splitList_(p.jobs);
  if (jobs.indexOf('전체') !== -1) jobs = ['전체'];
  if (jobs.length === 0 || jobs.length > 20 || jobs.some(function (j) { return j.indexOf(',') !== -1 || j.length > 20; })) {
    return fail('INVALID', '대상 직종을 하나 이상 골라 주세요.');
  }
  var cycle = Number(p.cycleYears);
  if (!(cycle >= 1 && cycle <= 10) || Math.floor(cycle) !== cycle) return fail('INVALID', '주기는 1년부터 10년까지 정할 수 있습니다.');
  var minutes = '';
  if (text(p.hours) !== '') {
    var hours = Number(p.hours);
    if (!(hours > 0 && hours <= 1000)) return fail('INVALID', '필요 시간은 비워 두거나 0보다 큰 숫자로 적어 주세요.');
    minutes = String(Math.round(hours * 60));
  }
  var keywords = Array.isArray(p.keywords) ? p.keywords.map(text).filter(function (x) { return x !== ''; }) : splitList_(p.keywords);
  if (keywords.length > 10 || keywords.some(function (k) { return k.replace(/\s+/g, '').length < 2 || k.length > 30; })) {
    return fail('INVALID', '찾는 낱말은 두 글자 이상으로 적어 주세요.');
  }
  var inPackage = toBool(p.inPackage);
  var row = { '이름': name, '대상직종': jobs.join(','), '주기': String(cycle), '필요시간': minutes, '찾는낱말': keywords.join(','), '꾸러미': inPackage ? 'TRUE' : '' };

  if (original === '') {
    store.append(TAB_COURSES, row);
  } else {
    var key = rawCourseName_(store, original);
    if (key === null) return fail('INVALID', '고치려는 연수를 찾지 못했습니다. 화면을 새로 고쳐 주세요.');
    store.update(TAB_COURSES, '이름', key, row);
  }

  // 이름이 바뀌면 이어 둔 이수증도 따라가고, 꾸러미 밖 연수는 이미 올라온 이수증을 연수명으로 찾아 잇는다.
  var courses = listCourses(store);
  store.readAll('이수증').forEach(function (cert) {
    var linked = String(cert['연결연수'] || '').trim();
    if (original !== '' && original !== name && linked === original) {
      store.update('이수증', '번호', cert['번호'], { '연결연수': name });
    } else if (!inPackage && linked === '' && !toBool(cert['꾸러미']) && String(cert['연수명'] || '') !== ''
      && matchCourseName(courses, cert['연수명']) === name) {
      store.update('이수증', '번호', cert['번호'], { '연결연수': name });
    }
  });
  return ok({ courses: courses });
}

function deleteCourse(store, rawName) {
  var name = String(rawName === null || rawName === undefined ? '' : rawName).normalize('NFC').trim();
  var key = name === '' ? null : rawCourseName_(store, name);
  if (key === null) return fail('NOT_FOUND');
  store.remove(TAB_COURSES, '이름', key);
  store.readAll('이수증').forEach(function (cert) {
    if (String(cert['연결연수'] || '').trim() === name) store.update('이수증', '번호', cert['번호'], { '연결연수': '' });
  });
  return ok({ courses: listCourses(store) });
}

// ===== core/status.js =====
// 기준 기간과 이수 판정. 이수증은 시트 줄 모양 그대로 받는다. 날짜는 YYYY-MM-DD 글자라 글자 비교로 앞뒤를 가린다.

function ymd_(ms) {
  var d = new Date(ms);
  var p = function (n) { return (n < 10 ? '0' : '') + n; };
  return d.getUTCFullYear() + '-' + p(d.getUTCMonth() + 1) + '-' + p(d.getUTCDate());
}

function startParts_(yearStart) {
  var m = /^(\d{2})-(\d{2})$/.exec(String(yearStart || ''));
  return m ? { month: parseInt(m[1], 10), day: parseInt(m[2], 10) } : { month: 1, day: 1 };
}

// 기준 연도 year의 기간. 시작일이 01-01이 아니면 학년도로 부른다.
function periodOf(yearStart, year) {
  var s = startParts_(yearStart);
  var from = Date.UTC(year, s.month - 1, s.day);
  var next = Date.UTC(year + 1, s.month - 1, s.day);
  return {
    year: year,
    from: ymd_(from),
    to: ymd_(next - 86400000),
    label: year + (s.month === 1 && s.day === 1 ? '년' : '학년도'),
  };
}

// 지금(한국 시각)이 속한 기준 연도.
function currentYear(yearStart, now) {
  var today = ymd_(now.getTime() + 9 * 3600 * 1000);
  var year = parseInt(today.slice(0, 4), 10);
  return today >= periodOf(yearStart, year).from ? year : year - 1;
}

function shiftYears_(ymd, years) {
  return (parseInt(ymd.slice(0, 4), 10) + years) + ymd.slice(4);
}

function certIsUsable_(row, person, from, to) {
  if (normalizeId(row['아이디']) !== person.id || !toBool(row['확인'])) return false;
  var date = String(row['이수일'] || '');
  return /^\d{4}-\d{2}-\d{2}$/.test(date) && date >= from && date <= to;
}

function certCovers_(row, course) {
  if (toBool(row['꾸러미'])) {
    return String(row['주제'] || '').split(',').some(function (topic) {
      return matchTopic([course], topic) === course.name;
    });
  }
  return String(row['연결연수'] || '').trim() === course.name;
}

// 필요시간이 있는 연수는 주기 안에 받은 개별 이수증의 시간을 더해서 본다(여러 해에 나눠 듣는 연수).
// 꾸러미 이수증이 덮는 연수와, 시간을 알 수 없는 이수증이 낀 경우는 시간을 따지지 않고 이수로 본다.
function judgeCourse(course, certRows, person, period) {
  var result = { state: '미이수', date: '', minutes: null, certNo: '', via: '', certId: '', total: null, need: null };
  if (!courseAppliesTo(course, person.jobType)) {
    result.state = '해당 없음';
    return result;
  }
  result.need = course.minutes;
  var from = shiftYears_(period.from, -(course.cycleYears - 1));
  var best = null;
  var byPackage = false;
  var unknown = false;
  var sum = 0;
  certRows.forEach(function (row) {
    if (!certIsUsable_(row, person, from, period.to) || !certCovers_(row, course)) return;
    if (!best || row['이수일'] > best['이수일']) best = row;
    if (toBool(row['꾸러미'])) { byPackage = true; return; }
    var m = parseInt(row['시간'], 10);
    if (m >= 0) sum += m;
    else unknown = true;
  });
  if (!best) return result;
  var minutes = parseInt(best['시간'], 10);
  result.state = '이수';
  result.date = best['이수일'];
  result.minutes = minutes >= 0 ? minutes : null;
  result.certNo = String(best['이수번호'] || '');
  result.via = toBool(best['꾸러미']) ? '꾸러미' : '개별';
  result.certId = String(best['번호'] || '');
  if (course.minutes !== null && !byPackage && !unknown) {
    result.total = sum;
    if (sum < course.minutes) result.state = '시간 부족';
  }
  return result;
}

// 꾸러미 밖 연수의 전 교직원 현황. 남에게 보이는 것은 이수 여부·이수일·더한 시간뿐이다.
function coursesStatus(courses, certRows, staff, period) {
  var extra = courses.filter(function (c) { return !c.inPackage; });
  var rows = [];
  if (extra.length) {
    staff.forEach(function (person) {
      if (person.status === '사용 중지' || person.status === '미발급') return;
      rows.push({
        id: person.id,
        jobType: person.jobType,
        cells: extra.map(function (course) {
          var j = judgeCourse(course, certRows, person, period);
          return { state: j.state, date: j.date, total: j.total };
        }),
      });
    });
  }
  return {
    courses: extra.map(function (c) { return { name: c.name, cycleYears: c.cycleYears, minutes: c.minutes }; }),
    rows: rows,
  };
}

// 본인 직종에 해당하는 연수만, 기준표 순서로.
function myStatus(courses, certRows, person, period) {
  var out = [];
  courses.forEach(function (course) {
    if (!courseAppliesTo(course, person.jobType)) return;
    var j = judgeCourse(course, certRows, person, period);
    j.course = course.name;
    out.push(j);
  });
  return out;
}

function packageStatus(courses, certRows, person, period) {
  var mine = courses.filter(function (c) { return c.inPackage && courseAppliesTo(c, person.jobType); });
  var out = { state: '해당 없음', done: 0, total: mine.length, missing: [], date: '' };
  if (mine.length === 0) return out;
  mine.forEach(function (course) {
    if (judgeCourse(course, certRows, person, period).state === '이수') out.done++;
    else out.missing.push(course.name);
  });
  certRows.forEach(function (row) {
    if (toBool(row['꾸러미']) && certIsUsable_(row, person, period.from, period.to) && row['이수일'] > out.date) out.date = row['이수일'];
  });
  if (out.done === out.total) out.state = '이수';
  else if (out.date !== '') out.state = '이수 · 빠진 연수 ' + out.missing.length + '개';
  else if (out.done > 0) out.state = '일부 이수 (' + out.done + '/' + out.total + ')';
  else out.state = '미이수';
  return out;
}

// ===== core/certs.js =====
// 이수증 올리기·확인·목록·삭제·파일 받기. 이수증은 올린 본인만 다룬다(관리자도 남의 것은 못 본다).

var TAB_CERTS = '이수증';
var MAX_FILE_BYTES = 10485760;
var ALLOWED_TYPES = ['application/pdf', 'image/jpeg', 'image/png'];
var CERT_NOT_FOUND_ = '이수증을 찾을 수 없습니다.';

function text_(value, max) {
  var s = String(value === null || value === undefined ? '' : value).normalize('NFC').replace(/\s+/g, ' ').trim();
  return s.slice(0, max);
}

function isRealDate_(ymd) {
  var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd);
  if (!m) return false;
  var d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  return d.getUTCFullYear() === +m[1] && d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3];
}

function topicList_(value) {
  var parts = Array.isArray(value) ? value : String(value === null || value === undefined ? '' : value).split(',');
  var out = [];
  parts.forEach(function (raw) {
    var topic = normalizeTopic(raw).replace(/,/g, '').slice(0, 40);
    if (topic !== '' && out.indexOf(topic) === -1) out.push(topic);
  });
  return out.slice(0, 60);
}

function toCert(row) {
  var minutes = parseInt(row['시간'], 10);
  var year = parseInt(row['꾸러미연도'], 10);
  return {
    id: String(row['번호'] || ''),
    courseName: row['연수명'] || '',
    startDate: row['시작일'] || '',
    endDate: row['이수일'] || '',
    minutes: minutes >= 0 ? minutes : null,
    certNo: row['이수번호'] || '',
    issuer: row['발급기관'] || '',
    isPackage: toBool(row['꾸러미']),
    packageYear: year > 0 ? year : null,
    topics: topicList_(row['주제']),
    course: row['연결연수'] || '',
    fileName: row['파일이름'] || '',
    uploadedAt: row['올린때'] || '',
    confirmed: toBool(row['확인']),
  };
}

function findOwnCert_(store, user, id) {
  var key = String(id === null || id === undefined ? '' : id);
  if (key === '') return null;
  var rows = store.readAll(TAB_CERTS);
  for (var i = 0; i < rows.length; i++) {
    if (String(rows[i]['번호']) === key && normalizeId(rows[i]['아이디']) === user.id) return rows[i];
  }
  return null;
}

// base64 글자 길이로 원래 파일 크기를 센다. base64가 아니면 -1.
function base64Bytes_(base64) {
  if (typeof base64 !== 'string' || base64 === '') return 0;
  if (base64.length % 4 !== 0 || !/^[A-Za-z0-9+/]*={0,2}$/.test(base64)) return -1;
  var padding = base64.charAt(base64.length - 2) === '=' ? 2 : base64.charAt(base64.length - 1) === '=' ? 1 : 0;
  return Math.floor(base64.length * 3 / 4) - padding;
}

function uploadCertificate(store, platform, files, user, payload) {
  var p = payload || {};
  var mimeType = String(p.mimeType || '');
  if (ALLOWED_TYPES.indexOf(mimeType) === -1) return fail('INVALID', 'PDF, JPG, PNG 파일만 올릴 수 있습니다.');
  var bytes = base64Bytes_(p.base64);
  if (bytes <= 0) return fail('INVALID', '파일 내용이 비어 있습니다. 다시 골라 주세요.');
  if (bytes > MAX_FILE_BYTES) return fail('INVALID', '파일이 10MB보다 큽니다. 더 작은 파일로 올려 주세요.');
  var fileName = text_(p.fileName, 100).replace(/[\/\\]/g, '_') || '이수증';

  var fileId = files.save(user.id, fileName, mimeType, p.base64);
  var text = '';
  try {
    text = files.extractText(fileId);
  } catch (e) {
    // 사용자에게 알려야 하는 오류(예: 지금 붐빔)는 파일을 치우고 그대로 올린다. 그 밖의 실패는 "못 읽음"으로 넘긴다.
    if (e && e.userMessage) {
      files.remove(fileId);
      throw e;
    }
    text = '';
  }
  var parsed = parseCertificateText(typeof text === 'string' ? text : '');
  var row = {
    '번호': platform.randomHex(8),
    '아이디': user.id,
    '연수명': parsed.courseName,
    '시작일': parsed.startDate,
    '이수일': parsed.endDate,
    '시간': parsed.minutes === null ? '' : String(parsed.minutes),
    '이수번호': parsed.certNo,
    '발급기관': parsed.issuer,
    '꾸러미': parsed.isPackage,
    '꾸러미연도': parsed.isPackage && parsed.packageYear !== null ? String(parsed.packageYear) : '',
    '주제': parsed.isPackage ? parsed.topics.join(',') : '',
    '연결연수': parsed.isPackage || parsed.courseName === '' ? '' : matchCourseName(listCourses(store), parsed.courseName),
    '파일': fileId,
    '파일이름': fileName,
    '파일종류': mimeType,
    '올린때': platform.now().toISOString(),
    '확인': false,
  };
  try {
    store.append(TAB_CERTS, row);
  } catch (e) {
    files.remove(fileId); // 줄을 못 썼으면 주인 없는 파일을 남기지 않는다
    throw e;
  }
  var saved = findOwnCert_(store, user, row['번호']);
  return ok({
    cert: toCert(saved || row),
    read: parsed.courseName !== '',
    nameMismatch: parsed.personName !== '' && normalizeId(parsed.personName) !== user.id,
  });
}

function confirmCertificate(store, user, payload) {
  var p = payload || {};
  var row = findOwnCert_(store, user, p.id);
  if (!row) return fail('NOT_FOUND', CERT_NOT_FOUND_);

  var courseName = text_(p.courseName, 200);
  if (courseName === '') return fail('INVALID', '연수명을 적어 주세요.');
  var endDate = text_(p.endDate, 20);
  if (!isRealDate_(endDate)) return fail('INVALID', '이수일은 2026-03-22처럼 적어 주세요.');
  var startDate = text_(p.startDate, 20);
  if (startDate !== '' && !isRealDate_(startDate)) return fail('INVALID', '시작일은 2026-03-21처럼 적어 주세요.');
  if (startDate !== '' && startDate > endDate) return fail('INVALID', '시작일이 이수일보다 뒤입니다.');
  var minutes = text_(p.minutes, 20);
  if (minutes !== '' && !/^\d{1,6}$/.test(minutes)) return fail('INVALID', '시간은 분 단위 숫자로 적어 주세요. 예: 25시간이면 1500');

  var isPackage = toBool(p.isPackage);
  var course = '';
  var packageYear = '';
  var topics = [];
  if (isPackage) {
    packageYear = text_(p.packageYear, 20) || endDate.slice(0, 4);
    if (!/^\d{4}$/.test(packageYear)) return fail('INVALID', '꾸러미 연도는 2026처럼 숫자 4자리로 적어 주세요.');
    topics = topicList_(p.topics);
  } else {
    course = text_(p.course, 100);
    var known = listCourses(store).some(function (c) { return c.name === course; });
    if (course !== '' && !known) return fail('INVALID', '고른 연수가 기준표에 없습니다. 다시 골라 주세요.');
  }

  store.update(TAB_CERTS, '번호', row['번호'], {
    '연수명': courseName,
    '시작일': startDate,
    '이수일': endDate,
    '시간': minutes === '' ? '' : String(parseInt(minutes, 10)),
    '이수번호': text_(p.certNo, 100),
    '발급기관': text_(p.issuer, 100),
    '꾸러미': isPackage,
    '꾸러미연도': packageYear,
    '주제': topics.join(','),
    '연결연수': course,
    '확인': true,
  });
  return ok({ cert: toCert(findOwnCert_(store, user, row['번호'])) });
}

function listCertificates(store, user) {
  var mine = store.readAll(TAB_CERTS).filter(function (r) { return normalizeId(r['아이디']) === user.id; });
  var order = mine.map(function (r, i) { return { row: r, index: i }; });
  order.sort(function (a, b) {
    var x = String(a.row['올린때'] || '');
    var y = String(b.row['올린때'] || '');
    if (x !== y) return x < y ? 1 : -1;
    return b.index - a.index;
  });
  return ok({ certs: order.map(function (o) { return toCert(o.row); }) });
}

function deleteCertificate(store, files, user, id) {
  var row = findOwnCert_(store, user, id);
  if (!row) return fail('NOT_FOUND', CERT_NOT_FOUND_);
  store.remove(TAB_CERTS, '번호', row['번호']);
  if (row['파일']) files.remove(row['파일']);
  return ok({});
}

function certificateFile(store, files, user, id) {
  var row = findOwnCert_(store, user, id);
  if (!row || !row['파일']) return fail('NOT_FOUND', CERT_NOT_FOUND_);
  var file = files.read(row['파일']);
  if (!file) return fail('NOT_FOUND', CERT_NOT_FOUND_);
  return ok({ fileName: row['파일이름'] || file.fileName, mimeType: file.mimeType, base64: file.base64 });
}

// ===== core/targets.js =====
// 취합 대상 계산. 구분(직종·부서·학년·교원 구분) 안에서는 "고른 것 중 하나라도", 구분끼리는 "모두 만족".

var COND_KEYS_ = ['jobTypes', 'depts', 'grades', 'roles'];
var COND_MAX_ = 50;
// 더하기·빼기에 적는 사람 수. 큰 학교에서도 잘리지 않게 넉넉히 둔다.
var COND_IDS_MAX_ = 2000;

function condList_(value, asId) {
  var out = [];
  if (Object.prototype.toString.call(value) !== '[object Array]') return out;
  value.forEach(function (item) {
    if (item === null || item === undefined || out.length >= (asId ? COND_IDS_MAX_ : COND_MAX_)) return;
    var text = asId ? normalizeId(item) : String(item).normalize('NFC').trim();
    if (text !== '' && out.indexOf(text) === -1) out.push(text);
  });
  return out;
}

function cleanCond(raw) {
  var src = raw !== null && typeof raw === 'object' ? raw : {};
  return {
    jobTypes: condList_(src.jobTypes), depts: condList_(src.depts), grades: condList_(src.grades), roles: condList_(src.roles),
    add: condList_(src.add, true), remove: condList_(src.remove, true),
  };
}

function isActiveStaff_(person) {
  return person.status !== '사용 중지' && person.status !== '미발급';
}

function condField_(key) {
  return { jobTypes: 'jobType', depts: 'dept', grades: 'grade', roles: 'role' }[key];
}

function resolveTargets(staff, cond) {
  var out = [];
  staff.forEach(function (person) {
    if (!isActiveStaff_(person) || cond.remove.indexOf(person.id) !== -1) return;
    var matches = COND_KEYS_.every(function (key) {
      return cond[key].length === 0 || cond[key].indexOf(String(person[condField_(key)] || '').trim()) !== -1;
    });
    if (matches || cond.add.indexOf(person.id) !== -1) out.push(person.id);
  });
  return out;
}

function targetOptions(staff) {
  var out = { jobTypes: [], depts: [], grades: [], roles: [], staff: [] };
  staff.forEach(function (person) {
    if (!isActiveStaff_(person)) return;
    COND_KEYS_.forEach(function (key) {
      var value = String(person[condField_(key)] || '').trim();
      if (value !== '' && out[key].indexOf(value) === -1) out[key].push(value);
    });
    out.staff.push({ id: person.id, jobType: person.jobType, dept: person.dept, grade: person.grade, role: person.role });
  });
  out.grades.sort(function (a, b) { return (parseInt(a, 10) || 0) - (parseInt(b, 10) || 0) || (a < b ? -1 : 1); });
  return out;
}

// ===== core/requests.js =====
// 취합 요청: 만들기, 목록, 대상 고치기, 마감, 삭제. 결과는 만든 사람과 관리자만 본다.

var TAB_REQUESTS = '요청';
var TAB_TARGETS = '요청대상';
var TAB_ACCESS = '열람기록';
var REQUEST_NOT_FOUND_ = '요청을 찾을 수 없습니다.';
var NO_TARGETS_ = '대상자가 한 명도 없습니다. 대상 조건을 확인해 주세요.';

function todayKst_(now) {
  return ymd_(now.getTime() + 9 * 3600 * 1000);
}

function parseJson_(text) {
  try {
    var value = JSON.parse(String(text || ''));
    return value !== null && typeof value === 'object' ? value : {};
  } catch (e) {
    return {};
  }
}

function surveyOf_(row) {
  var s = parseJson_(row['설정']);
  var course = text_(s.course, 100);
  var keyword = text_(s.keyword, 30);
  var minutes = parseInt(s.minutes, 10);
  // minutes: 낱말 조사의 필요 시간(분). 없으면 null.
  return { course: course, keyword: keyword, from: text_(s.from, 10), to: text_(s.to, 10), label: course || keyword, minutes: course === '' && minutes > 0 ? minutes : null };
}

function toRequest(row, targetCount) {
  var out = {
    id: String(row['번호'] || ''),
    kind: String(row['종류'] || ''),
    title: String(row['제목'] || ''),
    notice: String(row['안내'] || ''),
    maker: normalizeId(row['만든이']),
    createdAt: String(row['만든때'] || ''),
    due: String(row['기한'] || ''),
    cond: cleanCond(parseJson_(row['대상조건'])),
    survey: surveyOf_(row),
    copies: toBool(row['사본']),
    reason: String(row['사유'] || ''),
    status: row['상태'] === '마감' ? '마감' : '진행',
    targetCount: targetCount,
  };
  if (out.kind === '파일') {
    var setup = fileSetupOf_(row);
    out.file = { max: setup.max, formName: setup.form ? setup.form.fileName : '' };
  }
  if (out.kind === '표') out.table = publicTableSetup_(tableSetupOf_(row));
  return out;
}

// 만든 사람이나 관리자가 보는 연수 조사 줄. 다른 종류의 요청이면 없는 것처럼 답한다.
function findSurvey_(store, user, id) {
  var row = findRequest_(store, user, id);
  return row && row['종류'] === '연수' ? row : null;
}

// 만든 사람이나 관리자에게만 줄을 돌려준다. 그 밖에는 없는 것처럼 답한다.
function findRequest_(store, user, id) {
  var key = String(id === null || id === undefined ? '' : id);
  if (key === '') return null;
  var row = store.readAll(TAB_REQUESTS).filter(function (r) { return String(r['번호']) === key; })[0];
  if (!row) return null;
  return user.isAdmin || normalizeId(row['만든이']) === user.id ? row : null;
}

function targetIdsOf_(store, requestId) {
  var out = [];
  store.readAll(TAB_TARGETS).forEach(function (r) {
    if (String(r['요청']) === String(requestId)) out.push(normalizeId(r['아이디']));
  });
  return out;
}

function targetCounts_(store) {
  var counts = {};
  store.readAll(TAB_TARGETS).forEach(function (r) { counts[r['요청']] = (counts[r['요청']] || 0) + 1; });
  return counts;
}

function requestOptions(store, platform) {
  var staff = listStaff(store, platform.now());
  var options = targetOptions(staff);
  options.classes = studentClasses_(store, staff);
  var yearStart = getSettings(store).yearStart;
  var period = periodOf(yearStart, currentYear(yearStart, platform.now()));
  options.courses = listCourses(store).map(function (c) { return c.name; });
  options.period = { from: period.from, to: period.to };
  return ok(options);
}

function previewTargets(store, platform, payload) {
  return ok({ ids: resolveTargets(listStaff(store, platform.now()), cleanCond(payload.cond)) });
}

// 연수 조사 설정을 다듬는다. 잘못되면 {error: 문구}.
function cleanSurvey_(store, raw) {
  var s = raw !== null && typeof raw === 'object' ? raw : {};
  var course = text_(s.course, 100);
  var keyword = text_(s.keyword, 100);
  if ((course === '') === (keyword === '')) return { error: '확인할 연수를 고르거나 낱말을 적어 주세요.' };
  if (course !== '' && !listCourses(store).some(function (c) { return c.name === course; })) {
    return { error: '고른 연수가 기준표에 없습니다. 다시 골라 주세요.' };
  }
  if (keyword !== '' && (keyword.replace(/\s+/g, '').length < 2 || keyword.length > 30)) return { error: '낱말은 2자 이상 30자 이하로 적어 주세요.' };
  var from = text_(s.from, 10);
  var to = text_(s.to, 10);
  if (!isRealDate_(from) || !isRealDate_(to) || from > to) {
    return { error: '이수 기간을 2026-01-01처럼 적고, 시작이 끝보다 뒤가 되지 않게 해 주세요.' };
  }
  var value = { course: course, keyword: keyword, from: from, to: to };
  var hoursText = text_(s.hours, 20);
  if (keyword !== '' && hoursText !== '') {
    var hours = Number(hoursText);
    if (!(hours > 0 && hours <= 1000)) return { error: '필요 시간은 비워 두거나 0보다 큰 숫자로 적어 주세요.' };
    value.minutes = Math.round(hours * 60);
  }
  return { value: value };
}

function createRequest(store, platform, user, payload, files) {
  var kind = payload.kind;
  if (kind !== '연수' && kind !== '파일' && kind !== '표') return fail('INVALID', '아직 준비 중인 종류입니다.');
  var title = text_(payload.title, 101);
  if (title === '' || title.length > 100) return fail('INVALID', '제목을 100자 안으로 적어 주세요.');
  var notice = String(payload.notice === null || payload.notice === undefined ? '' : payload.notice).normalize('NFC').trim();
  if (notice.length > 2000) return fail('INVALID', '안내문은 2000자까지 적을 수 있습니다.');
  var due = text_(payload.due, 10);
  if (!isRealDate_(due) || due < todayKst_(platform.now())) return fail('INVALID', '기한은 오늘 이후 날짜로 골라 주세요.');
  var survey = kind === '연수' ? cleanSurvey_(store, payload.survey) : { value: {} };
  if (survey.error) return fail('INVALID', survey.error);
  var copies = kind === '연수' && payload.copies === true;
  var reason = copies ? text_(payload.reason, 201) : '';
  if (copies && (reason.length < 5 || reason.length > 200)) return fail('INVALID', '이수증 사본을 받으려면 사유를 5자 이상 200자 이하로 적어 주세요.');
  var staff = listStaff(store, platform.now());
  var table = kind === '표' ? cleanTable_(payload.table, staff, store) : null;
  if (table && table.error) return fail('INVALID', table.error);
  // 미리 넣은 줄을 채우는 표는 줄의 담당자가 곧 대상이다.
  var cond = table && table.rows ? cleanCond({ jobTypes: ['\u0000'], add: tableOwners_(table.rows) }) : cleanCond(payload.cond);
  var ids = resolveTargets(staff, cond);
  if (ids.length === 0) return fail('INVALID', NO_TARGETS_);

  var requestId = platform.randomHex(6);
  var setup = survey;
  if (kind === '파일') {
    // 다른 값이 모두 맞은 뒤에 양식 파일을 보관한다.
    setup = prepareFileRequest_(files, requestId, title, payload.file);
    if (setup.error) return fail('INVALID', setup.error);
  }
  if (kind === '표') setup = prepareTableRequest_(files, requestId, title, table, ids);
  var row = {
    '번호': requestId, '종류': kind, '제목': title, '안내': notice, '만든이': user.id,
    '만든때': platform.now().toISOString(), '기한': due, '대상조건': JSON.stringify(cond), '설정': JSON.stringify(setup.value),
    '사본': copies ? 'TRUE' : 'FALSE', '사유': reason, '상태': '진행',
  };
  store.append(TAB_REQUESTS, row);
  appendRows_(store, TAB_TARGETS, ids.map(function (id) { return { '요청': row['번호'], '아이디': id, '상태': '', '제출때': '' }; }));
  return ok({ request: toRequest(row, ids.length) });
}

function listRequests(store, user, all) {
  var counts = targetCounts_(store);
  var out = [];
  store.readAll(TAB_REQUESTS).forEach(function (row) {
    if (!(all === true && user.isAdmin) && normalizeId(row['만든이']) !== user.id) return;
    out.push(toRequest(row, counts[row['번호']] || 0));
  });
  out.sort(function (a, b) { return a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : 0; });
  return ok({ requests: out });
}

function getRequest(store, user, id) {
  var row = findRequest_(store, user, id);
  if (!row) return fail('NOT_FOUND', REQUEST_NOT_FOUND_);
  var ids = targetIdsOf_(store, row['번호']);
  return ok({ request: toRequest(row, ids.length), targets: ids });
}

function setRequestTargets(store, platform, user, payload, files) {
  var row = findRequest_(store, user, payload.id);
  if (!row) return fail('NOT_FOUND', REQUEST_NOT_FOUND_);
  if (row['상태'] === '마감') return fail('INVALID', '마감한 요청은 고칠 수 없습니다.');
  var tableMode = row['종류'] === '표' ? tableSetupOf_(row).mode : '';
  if (tableMode === '학생') return fail('INVALID', '학생 취합 요청은 대상을 고칠 수 없습니다. 삭제하고 다시 만들어 주세요.');
  if (tableMode === '미리') return fail('INVALID', '미리 넣은 줄을 채우는 요청은 대상을 고칠 수 없습니다. 삭제하고 다시 만들어 주세요.');
  // 지금 쓸 수 있는 사람만, 명단 순서로.
  var ids = resolveTargets(listStaff(store, platform.now()), cleanCond({ jobTypes: ['\u0000'], add: payload.ids }));
  if (ids.length === 0) return fail('INVALID', NO_TARGETS_);
  store.remove(TAB_TARGETS, '요청', row['번호']);
  appendRows_(store, TAB_TARGETS, ids.map(function (id) { return { '요청': row['번호'], '아이디': id, '상태': '', '제출때': '' }; }));
  if (row['종류'] === '표') addTableTargets_(files, row, ids);
  return ok({ request: toRequest(row, ids.length) });
}

function closeRequest(store, user, id) {
  var row = findRequest_(store, user, id);
  if (!row) return fail('NOT_FOUND', REQUEST_NOT_FOUND_);
  store.update(TAB_REQUESTS, '번호', row['번호'], { '상태': '마감' });
  return ok({});
}

// 받은 기록(열람기록)은 요청을 지워도 남긴다.
function deleteRequest(store, user, id, files) {
  var row = findRequest_(store, user, id);
  if (!row) return fail('NOT_FOUND', REQUEST_NOT_FOUND_);
  if (row['종류'] === '파일') removeFileRequestData_(store, files, row);
  if (row['종류'] === '표') removeTableRequestData_(files, row);
  store.remove(TAB_TARGETS, '요청', row['번호']);
  store.remove(TAB_REQUESTS, '번호', row['번호']);
  return ok({});
}

// ===== core/survey.js =====
// 연수 이수 조사: 요청의 대상자마다 쌓인 이수증에서 이수 여부를 찾는다. 볼 때마다 새로 계산한다.

function squash_(text) {
  return String(text === null || text === undefined ? '' : text).normalize('NFC').replace(/\s+/g, '').toLowerCase();
}

// 낱말로 찾는 조사. 연수명이나 꾸러미 주제에 낱말이 들어 있는 이수증 가운데 가장 늦은 것.
// need(분)가 있으면 기간 안 개별 이수증의 시간을 더해서 모자라면 '시간 부족'. 꾸러미 이수증이 맞거나
// 시간을 모르는 이수증이 끼면 시간을 따지지 않는다. certIds는 판정에 쓰인 이수증들(묶음에 넣을 것).
function judgeKeyword(keyword, certRows, person, period, need) {
  var result = { state: '미이수', date: '', minutes: null, certNo: '', via: '', certId: '', total: null, certIds: [] };
  var needle = squash_(keyword);
  if (needle.length < 2) return result;
  var best = null;
  var hits = [];
  var byPackage = false;
  var unknown = false;
  var sum = 0;
  certRows.forEach(function (row) {
    if (!certIsUsable_(row, person, period.from, period.to)) return;
    var inName = squash_(row['연수명']).indexOf(needle) !== -1;
    var inTopics = toBool(row['꾸러미']) && squash_(row['주제']).indexOf(needle) !== -1;
    if (!inName && !inTopics) return;
    if (!best || row['이수일'] > best['이수일']) best = row;
    hits.push(row);
    if (toBool(row['꾸러미'])) { byPackage = true; return; }
    var m = parseInt(row['시간'], 10);
    if (m >= 0) sum += m;
    else unknown = true;
  });
  if (!best) return result;
  var minutes = parseInt(best['시간'], 10);
  result.state = '이수';
  result.date = best['이수일'];
  result.minutes = minutes >= 0 ? minutes : null;
  result.certNo = String(best['이수번호'] || '');
  result.via = toBool(best['꾸러미']) ? '꾸러미' : '개별';
  result.certId = String(best['번호'] || '');
  result.certIds = [result.certId];
  if (need > 0 && !byPackage && !unknown) {
    result.total = sum;
    if (sum < need) result.state = '시간 부족';
    hits.sort(function (x, y) { return x['이수일'] < y['이수일'] ? -1 : x['이수일'] > y['이수일'] ? 1 : 0; });
    result.certIds = hits.map(function (row) { return String(row['번호'] || ''); });
  }
  return result;
}

// 한 사람의 판정. survey는 {course, keyword, from, to}.
function judgeSurvey_(survey, course, certRows, person) {
  var period = { from: survey.from, to: survey.to };
  if (survey.course !== '') {
    // 기준표에서 지워진 연수는 이름을 낱말 삼아 찾는다.
    return course ? judgeCourse(course, certRows, person, period) : judgeKeyword(survey.course, certRows, person, period);
  }
  return judgeKeyword(survey.keyword, certRows, person, period, survey.minutes);
}

// 대상 순서대로 한 줄씩. certId는 묶음을 만들 때만 쓰고 화면으로는 보내지 않는다.
function surveyRows(store, platform, requestRow) {
  var survey = surveyOf_(requestRow);
  var course = listCourses(store).filter(function (c) { return c.name === survey.course; })[0] || null;
  var certRows = store.readAll(TAB_CERTS);
  var fileOf = {};
  certRows.forEach(function (r) { fileOf[String(r['번호'])] = String(r['파일'] || ''); });
  var staff = {};
  listStaff(store, platform.now()).forEach(function (p) { staff[p.id] = p; });

  return targetIdsOf_(store, requestRow['번호']).map(function (id) {
    var person = staff[id];
    var row = { id: id, jobType: '', dept: '', grade: '', state: '명단에 없음', date: '', minutes: null, total: null, certNo: '', via: '', hasFile: false, certId: '', certIds: [] };
    if (!person) return row;
    row.jobType = person.jobType;
    row.dept = person.dept;
    row.grade = person.grade;
    if (person.status === '사용 중지' || person.status === '미발급') {
      row.state = '사용 중지';
      return row;
    }
    var j = judgeSurvey_(survey, course, certRows, person);
    row.state = j.state;
    row.date = j.date;
    // 시간을 더한 판정이면 시간 칸에는 더한 시간을 싣는다(엑셀·서식에도 그대로 나간다).
    row.total = j.total === undefined ? null : j.total;
    row.minutes = row.total !== null ? row.total : j.minutes;
    row.certNo = j.certNo;
    row.via = j.via;
    row.certId = j.certId;
    row.certIds = j.certIds || (j.certId !== '' ? [j.certId] : []);
    row.hasFile = j.certId !== '' && !!fileOf[j.certId];
    return row;
  });
}

function countsInSurvey_(row) {
  return row.state === '이수' || row.state === '미이수' || row.state === '시간 부족';
}

function publicSurveyRow_(row) {
  return { id: row.id, jobType: row.jobType, dept: row.dept, grade: row.grade, state: row.state, date: row.date, minutes: row.minutes, total: row.total, certNo: row.certNo, via: row.via, hasFile: row.hasFile };
}

function requestResult(store, platform, user, id, files) {
  var requestRow = findRequest_(store, user, id);
  if (!requestRow) return fail('NOT_FOUND', REQUEST_NOT_FOUND_);
  if (requestRow['종류'] === '파일') return fileResult(store, platform, requestRow);
  if (requestRow['종류'] === '표') return tableResult(store, platform, files, requestRow);
  var rows = surveyRows(store, platform, requestRow);
  return ok({
    request: toRequest(requestRow, rows.length),
    rows: rows.map(publicSurveyRow_),
    summary: {
      done: rows.filter(function (r) { return r.state === '이수'; }).length,
      total: rows.filter(countsInSurvey_).length,
    },
  });
}

// 내가 대상인 진행 중 요청. 기한 빠른 순.
function requestInbox(store, platform, user, files) {
  var mine = {};
  store.readAll(TAB_TARGETS).forEach(function (r) { if (normalizeId(r['아이디']) === user.id) mine[r['요청']] = true; });
  var today = todayKst_(platform.now());
  var courses = listCourses(store);
  var certRows = null;
  var items = [];
  store.readAll(TAB_REQUESTS).forEach(function (row) {
    if (!mine[row['번호']] || row['상태'] === '마감') return;
    if (row['종류'] === '파일') { items.push(fileInboxItem_(store, row, user, today)); return; }
    if (row['종류'] === '표') { var tableItem = tableInboxItem_(files, row, user, today); if (tableItem) items.push(tableItem); return; }
    if (row['종류'] !== '연수') return;
    if (certRows === null) certRows = store.readAll(TAB_CERTS);
    var survey = surveyOf_(row);
    var course = courses.filter(function (c) { return c.name === survey.course; })[0] || null;
    var j = judgeSurvey_(survey, course, certRows, user);
    items.push({
      id: String(row['번호']), title: String(row['제목'] || ''), notice: String(row['안내'] || ''), maker: normalizeId(row['만든이']),
      due: String(row['기한'] || ''), late: String(row['기한'] || '') < today, kind: '연수', label: survey.label, state: j.state, date: j.date,
      total: j.total === undefined ? null : j.total, need: survey.minutes,
    });
  });
  items.sort(function (a, b) { return a.due < b.due ? -1 : a.due > b.due ? 1 : 0; });
  return ok({ items: items });
}

// ===== core/xlsx.js =====
// 한 시트짜리 엑셀(xlsx) 만들기. xlsx는 XML 몇 개를 zip으로 묶은 것이라, 압축 없는 zip을 직접 쓴다.
// 구글 서비스 없이 돌아가므로 Node에서도 그대로 시험한다.

var CRC_TABLE_ = null;

function crc32_(bytes) {
  if (!CRC_TABLE_) {
    CRC_TABLE_ = [];
    for (var n = 0; n < 256; n++) {
      var c = n;
      for (var k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1;
      CRC_TABLE_[n] = c >>> 0;
    }
  }
  var crc = 0xFFFFFFFF;
  for (var i = 0; i < bytes.length; i++) crc = CRC_TABLE_[(crc ^ bytes[i]) & 255] ^ (crc >>> 8);
  return (crc ^ 0xFFFFFFFF) >>> 0;
}

function utf8Bytes_(text) {
  var s = String(text);
  var out = [];
  for (var i = 0; i < s.length; i++) {
    var code = s.charCodeAt(i);
    if (code >= 0xD800 && code <= 0xDBFF && i + 1 < s.length) {
      var low = s.charCodeAt(i + 1);
      if (low >= 0xDC00 && low <= 0xDFFF) {
        code = 0x10000 + ((code - 0xD800) << 10) + (low - 0xDC00);
        i++;
      }
    }
    if (code < 0x80) out.push(code);
    else if (code < 0x800) out.push(0xC0 | (code >> 6), 0x80 | (code & 63));
    else if (code < 0x10000) out.push(0xE0 | (code >> 12), 0x80 | ((code >> 6) & 63), 0x80 | (code & 63));
    else out.push(0xF0 | (code >> 18), 0x80 | ((code >> 12) & 63), 0x80 | ((code >> 6) & 63), 0x80 | (code & 63));
  }
  return out;
}

function bytesToBase64_(bytes) {
  var A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  var parts = [];
  var chunk = '';
  for (var i = 0; i < bytes.length; i += 3) {
    var b0 = bytes[i];
    var b1 = i + 1 < bytes.length ? bytes[i + 1] : 0;
    var b2 = i + 2 < bytes.length ? bytes[i + 2] : 0;
    chunk += A.charAt(b0 >> 2) + A.charAt(((b0 & 3) << 4) | (b1 >> 4)) +
      (i + 1 < bytes.length ? A.charAt(((b1 & 15) << 2) | (b2 >> 6)) : '=') +
      (i + 2 < bytes.length ? A.charAt(b2 & 63) : '=');
    if (chunk.length >= 8192) { parts.push(chunk); chunk = ''; }
  }
  parts.push(chunk);
  return parts.join('');
}

function le_(out, value, size) {
  for (var i = 0; i < size; i++) out.push((value >>> (8 * i)) & 255);
}

// entries: [{name, bytes}]. 압축하지 않고 담는다. 날짜는 고정값(1980-01-01)이다.
function zipStore_(entries) {
  var out = [];
  var central = [];
  entries.forEach(function (entry) {
    var name = utf8Bytes_(entry.name);
    var crc = crc32_(entry.bytes);
    var offset = out.length;
    var head = function (target) {
      le_(target, 20, 2); le_(target, 0x0800, 2); le_(target, 0, 2); le_(target, 0, 2); le_(target, 0x0021, 2);
      le_(target, crc, 4); le_(target, entry.bytes.length, 4); le_(target, entry.bytes.length, 4);
      le_(target, name.length, 2); le_(target, 0, 2);
    };
    le_(out, 0x04034b50, 4);
    head(out);
    for (var i = 0; i < name.length; i++) out.push(name[i]);
    for (var j = 0; j < entry.bytes.length; j++) out.push(entry.bytes[j]);
    le_(central, 0x02014b50, 4); le_(central, 20, 2);
    head(central);
    le_(central, 0, 2); le_(central, 0, 2); le_(central, 0, 2); le_(central, 0, 4); le_(central, offset, 4);
    for (var k = 0; k < name.length; k++) central.push(name[k]);
  });
  var centralAt = out.length;
  for (var i = 0; i < central.length; i++) out.push(central[i]);
  le_(out, 0x06054b50, 4); le_(out, 0, 2); le_(out, 0, 2); le_(out, entries.length, 2); le_(out, entries.length, 2);
  le_(out, central.length, 4); le_(out, centralAt, 4); le_(out, 0, 2);
  return out;
}

// XML에 넣을 글자: 쓸 수 없는 제어 글자를 빼고 특수 글자를 바꾼다.
function xmlText_(value) {
  return String(value === null || value === undefined ? '' : value)
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function columnName_(index) {
  var name = '';
  for (var n = index + 1; n > 0; n = Math.floor((n - 1) / 26)) name = String.fromCharCode(65 + ((n - 1) % 26)) + name;
  return name;
}

function sheetName_(text) {
  return xmlText_(String(text || '').replace(/[\\\/?*\[\]:]/g, ' ').slice(0, 31).trim() || 'Sheet1').replace(/"/g, '&quot;');
}

function sheetXml_(rows) {
  var widest = 1;
  var body = rows.map(function (row, r) {
    if (row.length > widest) widest = row.length;
    return '<row r="' + (r + 1) + '">' + row.map(function (value, c) {
      return '<c r="' + columnName_(c) + (r + 1) + '" t="inlineStr"' + (r === 0 ? ' s="1"' : '') + '><is><t xml:space="preserve">' + xmlText_(value) + '</t></is></c>';
    }).join('') + '</row>';
  }).join('');
  var cols = '';
  for (var c = 0; c < widest; c++) cols += '<col min="' + (c + 1) + '" max="' + (c + 1) + '" width="18" customWidth="1"/>';
  return '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><cols>' + cols + '</cols><sheetData>' + body + '</sheetData></worksheet>';
}

// rows: 글자의 2차원 배열. 모든 칸을 글자로 쓴다(=로 시작해도 수식이 되지 않는다). 첫 줄은 굵게.
// more: 더 넣을 시트 [{name, rows}] (없어도 된다).
function buildXlsx(sheetName, rows, more) {
  var sheets = [{ name: sheetName, rows: rows }].concat(more || []);
  var X = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
  var MAIN = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
  var REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  var PKG = 'http://schemas.openxmlformats.org/package/2006/';
  var files = [
    ['[Content_Types].xml', X + '<Types xmlns="' + PKG + 'content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>' +
      '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
      sheets.map(function (sheet, i) { return '<Override PartName="/xl/worksheets/sheet' + (i + 1) + '.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>'; }).join('') +
      '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>'],
    ['_rels/.rels', X + '<Relationships xmlns="' + PKG + 'relationships"><Relationship Id="rId1" Type="' + REL + '/officeDocument" Target="xl/workbook.xml"/></Relationships>'],
    ['xl/workbook.xml', X + '<workbook xmlns="' + MAIN + '" xmlns:r="' + REL + '"><sheets>' + sheets.map(function (sheet, i) {
      return '<sheet name="' + sheetName_(sheet.name) + '" sheetId="' + (i + 1) + '" r:id="rId' + (i === 0 ? 1 : i + 2) + '"/>';
    }).join('') + '</sheets></workbook>'],
    ['xl/_rels/workbook.xml.rels', X + '<Relationships xmlns="' + PKG + 'relationships"><Relationship Id="rId1" Type="' + REL + '/worksheet" Target="worksheets/sheet1.xml"/>' +
      '<Relationship Id="rId2" Type="' + REL + '/styles" Target="styles.xml"/>' + sheets.slice(1).map(function (sheet, i) {
        return '<Relationship Id="rId' + (i + 3) + '" Type="' + REL + '/worksheet" Target="worksheets/sheet' + (i + 2) + '.xml"/>';
      }).join('') + '</Relationships>'],
    ['xl/styles.xml', X + '<styleSheet xmlns="' + MAIN + '"><fonts count="2"><font><sz val="11"/><name val="맑은 고딕"/></font><font><b/><sz val="11"/><name val="맑은 고딕"/></font></fonts>' +
      '<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>' +
      '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
      '<cellXfs count="2"><xf numFmtId="49" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="49" fontId="1" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyFont="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>'],
  ].concat(sheets.map(function (sheet, i) { return ['xl/worksheets/sheet' + (i + 1) + '.xml', X + sheetXml_(sheet.rows)]; }));
  return bytesToBase64_(zipStore_(files.map(function (f) { return { name: f[0], bytes: utf8Bytes_(f[1]) }; })));
}

// 윈도우에서 파일 이름에 쓸 수 없는 글자를 바꾼다.
function safeFileName_(text) {
  var s = String(text === null || text === undefined ? '' : text).normalize('NFC')
    .replace(/[\\\/:*?"<>|\u0000-\u001F]/g, '_').replace(/^[\s.]+|[\s.]+$/g, '').slice(0, 80);
  return s === '' ? '취합함' : s;
}

function minutesText_(minutes) {
  if (minutes === null || minutes === undefined || minutes === '' || !(minutes >= 0)) return '';
  var hours = Math.floor(minutes / 60);
  var rest = minutes % 60;
  if (hours === 0) return rest + '분';
  return hours + '시간' + (rest ? ' ' + rest + '분' : '');
}

function requestExcel(store, platform, user, id) {
  var requestRow = findSurvey_(store, user, id);
  if (!requestRow) return fail('NOT_FOUND', REQUEST_NOT_FOUND_);
  var label = surveyOf_(requestRow).label;
  var rows = [['이름', '직종', '부서', '연수명', '이수일', '시간', '이수번호', '이수 여부']];
  surveyRows(store, platform, requestRow).forEach(function (r) {
    rows.push([r.id, r.jobType, r.dept, label, r.date, minutesText_(r.minutes), r.certNo, r.state]);
  });
  return ok({ fileName: safeFileName_(requestRow['제목']) + '_현황.xlsx', base64: buildXlsx('현황', rows) });
}

// ===== core/template.js =====
// 담당자가 올린 엑셀 서식에 조사 결과를 채운다. 여기서는 어느 칸에 무엇을 쓸지만 정하고,
// 엑셀을 읽고 쓰는 일은 files(구글 드라이브)가 한다.

var TEMPLATE_FIELDS = {
  name: ['이름', '성명'],
  date: ['이수일', '이수일자', '수료일', '이수날짜'],
  jobType: ['직종'],
  dept: ['부서', '소속'],
  minutes: ['이수시간', '연수시간', '시간'],
  certNo: ['이수번호', '수료번호', '이수증번호'],
  course: ['연수명', '과정명', '연수과정'],
  state: ['이수여부', '이수확인'],
};
var TEMPLATE_KEYS_ = ['name', 'date', 'jobType', 'dept', 'minutes', 'certNo', 'course', 'state'];
var TEMPLATE_MAX_BYTES = 5242880;
var TEMPLATE_MAX_ROWS = 300;
var TEMPLATE_MAX_COLS = 40;
var TEMPLATE_UNREADABLE_ = '서식 파일을 읽지 못했습니다. 엑셀에서 다시 저장해 올려 주세요.';

function emptyColumns_() {
  var out = {};
  TEMPLATE_KEYS_.forEach(function (key) { out[key] = null; });
  return out;
}

// 위에서 30줄 안에서 "이름"·"성명" 칸이 있는 첫 줄을 머리글로 본다.
function guessTemplate(rows) {
  var result = { headerRow: -1, columns: emptyColumns_() };
  for (var r = 0; r < rows.length && r < 30 && result.headerRow === -1; r++) {
    var hit = (rows[r] || []).some(function (cell) {
      var text = squash_(cell);
      return TEMPLATE_FIELDS.name.some(function (word) { return text !== '' && text.length <= 12 && text.indexOf(word) !== -1; });
    });
    if (hit) result.headerRow = r;
  }
  if (result.headerRow === -1) return result;
  var header = rows[result.headerRow].map(squash_);
  var used = {};
  // 먼저 글자가 꼭 같은 칸, 그다음 낱말을 담은 칸(긴 낱말부터).
  [true, false].forEach(function (exact) {
    TEMPLATE_KEYS_.forEach(function (key) {
      if (result.columns[key] !== null) return;
      var words = TEMPLATE_FIELDS[key].slice().sort(function (a, b) { return b.length - a.length; });
      for (var w = 0; w < words.length && result.columns[key] === null; w++) {
        for (var c = 0; c < header.length && c < TEMPLATE_MAX_COLS; c++) {
          if (used[c] || header[c] === '') continue;
          if (exact ? header[c] === words[w] : header[c].indexOf(words[w]) !== -1) {
            result.columns[key] = c;
            used[c] = true;
            break;
          }
        }
      }
    });
  });
  return result;
}

function templateValue_(key, row, label) {
  if (key === 'name') return row.id;
  if (key === 'minutes') return minutesText_(row.minutes);
  if (key === 'course') return label;
  return String(row[key] === null || row[key] === undefined ? '' : row[key]);
}

// 채울 칸을 정한다. 서식에 이름이 적혀 있으면 이름이 같은 줄에만, 없으면 머리글 아래부터 차례로.
function planFill(rows, headerRow, columns, resultRows, label) {
  var plan = { cells: [], filled: 0, notInTemplate: [], duplicates: [], noMatch: false };
  var people = resultRows.filter(countsInSurvey_);
  var rowsByName = {};
  var named = 0;
  for (var r = headerRow + 1; r < rows.length; r++) {
    var name = normalizeId((rows[r] || [])[columns.name]);
    if (name === '') continue;
    named++;
    (rowsByName[name] = rowsByName[name] || []).push(r);
  }
  var write = function (rowIndex, person, withName) {
    TEMPLATE_KEYS_.forEach(function (key) {
      if (columns[key] === null || (key === 'name' && !withName)) return;
      plan.cells.push({ row: rowIndex, col: columns[key], value: templateValue_(key, person, label) });
    });
    plan.filled++;
  };
  if (named === 0) {
    people.forEach(function (person, i) { write(headerRow + 1 + i, person, true); });
    return plan;
  }
  people.forEach(function (person) {
    var at = rowsByName[person.id];
    if (!at) plan.notInTemplate.push(person.id);
    else if (at.length > 1) plan.duplicates.push(person.id);
  });
  if (plan.duplicates.length) return plan;
  plan.noMatch = people.length > 0 && plan.notInTemplate.length === people.length;
  people.forEach(function (person) {
    if (rowsByName[person.id]) write(rowsByName[person.id][0], person, false);
  });
  return plan;
}

// 서식 파일을 확인하고 읽는다. {error: 응답} 또는 {rows}.
function loadTemplate_(files, payload) {
  var fileName = String(payload.fileName === null || payload.fileName === undefined ? '' : payload.fileName);
  if (!/\.xlsx$/i.test(fileName.trim())) return { error: fail('INVALID', '엑셀(.xlsx) 파일만 올릴 수 있습니다.') };
  var base64 = typeof payload.base64 === 'string' ? payload.base64 : '';
  if (base64.length * 3 / 4 > TEMPLATE_MAX_BYTES) return { error: fail('INVALID', '서식 파일이 5MB보다 큽니다.') };
  if (base64 === '') return { error: fail('INVALID', TEMPLATE_UNREADABLE_) };
  var rows = files.sheetRows(fileName, base64);
  if (!rows) return { error: fail('INVALID', TEMPLATE_UNREADABLE_) };
  return { fileName: fileName, base64: base64, rows: rows.slice(0, TEMPLATE_MAX_ROWS) };
}

function readTemplate(store, platform, files, user, payload) {
  if (!findSurvey_(store, user, payload.id)) return fail('NOT_FOUND', REQUEST_NOT_FOUND_);
  var loaded = loadTemplate_(files, payload);
  if (loaded.error) return loaded.error;
  var guess = guessTemplate(loaded.rows);
  var named = 0;
  if (guess.columns.name !== null) {
    for (var r = guess.headerRow + 1; r < loaded.rows.length; r++) {
      if (normalizeId((loaded.rows[r] || [])[guess.columns.name]) !== '') named++;
    }
  }
  var header = guess.headerRow === -1 ? [] : loaded.rows[guess.headerRow].slice(0, TEMPLATE_MAX_COLS).map(function (cell) { return text_(cell, 40); });
  return ok({ headerRow: guess.headerRow, columns: guess.columns, header: header, named: named });
}

function wholeNumber_(value, max) {
  return typeof value === 'number' && Math.floor(value) === value && value >= 0 && value <= max ? value : null;
}

function fillTemplate(store, platform, files, user, payload) {
  var requestRow = findSurvey_(store, user, payload.id);
  if (!requestRow) return fail('NOT_FOUND', REQUEST_NOT_FOUND_);
  var loaded = loadTemplate_(files, payload);
  if (loaded.error) return loaded.error;
  var headerRow = wholeNumber_(payload.headerRow, TEMPLATE_MAX_ROWS - 1);
  if (headerRow === null || headerRow >= loaded.rows.length) return fail('INVALID', '머리글 줄을 다시 확인해 주세요.');
  var asked = payload.columns !== null && typeof payload.columns === 'object' ? payload.columns : {};
  var columns = emptyColumns_();
  var used = {};
  var clash = false;
  TEMPLATE_KEYS_.forEach(function (key) {
    var col = wholeNumber_(asked[key], TEMPLATE_MAX_COLS - 1);
    if (col === null) return;
    if (used[col]) clash = true;
    used[col] = true;
    columns[key] = col;
  });
  if (columns.name === null) return fail('INVALID', '이름을 적을 칸을 골라 주세요.');
  if (clash) return fail('INVALID', '한 칸은 한 가지에만 연결해 주세요.');

  var plan = planFill(loaded.rows, headerRow, columns, surveyRows(store, platform, requestRow), surveyOf_(requestRow).label);
  if (plan.duplicates.length) {
    return fail('INVALID', '서식에 같은 이름이 두 번 있습니다: ' + plan.duplicates.join(', ') + '. 한 줄만 남기고 다시 올려 주세요.');
  }
  if (plan.noMatch) {
    return fail('INVALID', '서식의 이름 칸에 적힌 글자가 대상자 이름과 하나도 맞지 않습니다. 예시 줄이나 합계 줄을 지우고 다시 올리거나, 이름 칸과 머리글 줄을 다시 확인해 주세요.');
  }
  var filled = files.sheetFill(loaded.fileName, loaded.base64, plan.cells);
  if (!filled) return fail('SERVER', '서식에 채우지 못했습니다. 잠시 뒤 다시 시도해 주세요.');
  return ok({ fileName: safeFileName_(requestRow['제목']) + '_서식.xlsx', base64: filled, filled: plan.filled, notInTemplate: plan.notInTemplate });
}

// ===== core/bundle.js =====
// 이수증 묶음과 받은 기록. 이수증 파일은 "사본도 받기"를 켜고 사유를 적은 요청에서만 나가고,
// 나갈 때마다 이수증 한 장에 기록 한 줄을 남긴다. 무엇이 들어갈지는 매번 서버가 다시 계산한다.

var BUNDLE_BYTES = 31457280;
var UNKNOWN_FILE_BYTES = 10485760;
var NO_COPIES_ = '이 요청은 이수증 사본을 받지 않기로 만든 요청입니다.';
var NO_PART_ = '받을 묶음이 없습니다. 목록을 다시 불러와 주세요.';

function bundleExt_(fileName, mimeType) {
  var m = /\.([A-Za-z0-9]{1,5})$/.exec(String(fileName || ''));
  var ext = m ? m[1].toLowerCase() : '';
  if (ext === 'pdf' || ext === 'jpg' || ext === 'jpeg' || ext === 'png') return ext;
  if (mimeType === 'image/png') return 'png';
  if (mimeType === 'image/jpeg') return 'jpg';
  return 'pdf';
}

// entries: [{jobType, id, fileName, mimeType}] -> 묶음 안의 파일 이름들. 같은 이름에는 (2), (3)을 붙인다.
function bundleNames_(entries, label) {
  var seen = {};
  return entries.map(function (e) {
    var base = safeFileName_(e.jobType + '_' + e.id + '_' + label);
    var ext = bundleExt_(e.fileName, e.mimeType);
    var key = base + '.' + ext;
    seen[key] = (seen[key] || 0) + 1;
    return base + (seen[key] > 1 ? ' (' + seen[key] + ')' : '') + '.' + ext;
  });
}

function bundlePlan(store, platform, files, requestRow) {
  var certs = {};
  store.readAll(TAB_CERTS).forEach(function (r) { certs[String(r['번호'])] = r; });
  var plan = { items: [], parts: [], none: [] };
  surveyRows(store, platform, requestRow).forEach(function (row) {
    if (row.state !== '이수' || row.certId === '') return;
    // 시간을 더해 이수가 된 사람은 더한 이수증이 모두 들어간다.
    var added = 0;
    row.certIds.forEach(function (certId) {
      var cert = certs[certId];
      if (!cert || String(cert['파일'] || '') === '') return;
      added++;
      plan.items.push({
        id: row.id, jobType: row.jobType, certId: certId, fileId: String(cert['파일']),
        fileName: String(cert['파일이름'] || ''), mimeType: String(cert['파일종류'] || ''), courseName: String(cert['연수명'] || ''),
      });
    });
    if (added === 0) plan.none.push(row.id);
  });
  var names = bundleNames_(plan.items, surveyOf_(requestRow).label);
  var part = [];
  var total = 0;
  plan.items.forEach(function (item, i) {
    var size = files.size(item.fileId);
    item.name = names[i];
    item.bytes = size >= 0 ? size : UNKNOWN_FILE_BYTES;
    if (part.length > 0 && total + item.bytes > BUNDLE_BYTES) {
      plan.parts.push(part);
      part = [];
      total = 0;
    }
    part.push(item);
    total += item.bytes;
  });
  if (part.length > 0) plan.parts.push(part);
  return plan;
}

// 사본을 받을 수 있는 요청인지. {error: 응답} 또는 {row}.
function bundleRequest_(store, user, id) {
  var requestRow = findSurvey_(store, user, id);
  if (!requestRow) return { error: fail('NOT_FOUND', REQUEST_NOT_FOUND_) };
  if (!toBool(requestRow['사본'])) return { error: fail('FORBIDDEN', NO_COPIES_) };
  return { row: requestRow };
}

function bundleList(store, platform, files, user, id) {
  var found = bundleRequest_(store, user, id);
  if (found.error) return found.error;
  var plan = bundlePlan(store, platform, files, found.row);
  return ok({
    parts: plan.parts.map(function (part) {
      return { count: part.length, bytes: part.reduce(function (sum, item) { return sum + item.bytes; }, 0) };
    }),
    items: plan.items.map(function (item) { return { id: item.id, name: item.name }; }),
    none: plan.none,
  });
}

function bundleGet(store, platform, files, user, payload) {
  var found = bundleRequest_(store, user, payload.id);
  if (found.error) return found.error;
  var plan = bundlePlan(store, platform, files, found.row);
  var index = payload.part;
  if (typeof index !== 'number' || Math.floor(index) !== index || index < 0 || index >= plan.parts.length) return fail('INVALID', NO_PART_);
  var part = plan.parts[index];
  var zipped = files.zip(part.map(function (item) { return { fileId: item.fileId, name: item.name }; }));
  if (!zipped || typeof zipped.base64 !== 'string') return fail('SERVER', '묶음을 만들지 못했습니다. 잠시 뒤 다시 시도해 주세요.');
  var missing = zipped.missing || [];
  var when = platform.now().toISOString();
  appendRows_(store, TAB_ACCESS, part.filter(function (item) { return missing.indexOf(item.name) === -1; }).map(function (item) {
    return {
      '받은사람': user.id, '주인': item.id, '이수증': item.certId, '연수명': item.courseName,
      '요청': found.row['번호'], '요청제목': found.row['제목'], '사유': found.row['사유'], '때': when,
    };
  }));
  return ok({
    fileName: safeFileName_(found.row['제목']) + '_이수증' + (plan.parts.length > 1 ? '_' + (index + 1) : '') + '.zip',
    base64: zipped.base64,
    missing: missing,
  });
}

function accessRows_(store, ownerId) {
  var out = [];
  store.readAll(TAB_ACCESS).forEach(function (r) {
    var owner = normalizeId(r['주인']);
    if (ownerId !== null && owner !== ownerId) return;
    var row = { who: normalizeId(r['받은사람']), course: String(r['연수명'] || ''), title: String(r['요청제목'] || ''), reason: String(r['사유'] || ''), at: String(r['때'] || '') };
    if (ownerId === null) row.owner = owner;
    out.push(row);
  });
  out.reverse(); // 시트에는 오래된 것부터 쌓인다
  out.sort(function (a, b) { return a.at < b.at ? 1 : a.at > b.at ? -1 : 0; });
  return out;
}

function myAccessLog(store, user) {
  return ok({ rows: accessRows_(store, user.id) });
}

function allAccessLog(store) {
  return ok({ rows: accessRows_(store, null) });
}

// ===== core/filereq.js =====
// 파일 취합: 대상자가 요청에 파일을 내고, 만든 사람이 누가 냈는지 보며 한꺼번에 받는다.
// 낸 파일은 낸 사람, 요청을 만든 사람, 관리자만 받는다. 그 밖에는 없는 것처럼 답한다.

var TAB_SUBMITS = '제출파일';
var FILE_EXTS_ = ['hwp', 'hwpx', 'pdf', 'xlsx', 'xls', 'docx', 'doc', 'pptx', 'ppt', 'jpg', 'jpeg', 'png', 'zip'];
var FILE_TYPES_ = '한글, PDF, 엑셀, 워드, 파워포인트, 사진(JPG, PNG), ZIP 파일만 올릴 수 있습니다.';
var FILE_MAX_COUNT_ = 5;

function fileExt_(fileName) {
  var m = /\.([A-Za-z0-9]{1,5})$/.exec(String(fileName || ''));
  return m ? m[1].toLowerCase() : '';
}

// 올린 파일을 검사한다. {error: 문구} 또는 {fileName, mimeType, base64, bytes}.
function cleanUpload_(raw) {
  var p = raw !== null && typeof raw === 'object' ? raw : {};
  var fileName = text_(p.fileName, 100).replace(/[\/\\]/g, '_');
  if (FILE_EXTS_.indexOf(fileExt_(fileName)) === -1) return { error: FILE_TYPES_ };
  var bytes = base64Bytes_(p.base64);
  if (bytes <= 0) return { error: '파일 내용이 비어 있습니다. 다시 골라 주세요.' };
  if (bytes > MAX_FILE_BYTES) return { error: '파일이 10MB보다 큽니다. 더 작은 파일로 올려 주세요.' };
  var mimeType = text_(p.mimeType, 100);
  return { fileName: fileName, mimeType: /^[\w.+-]+\/[\w.+-]+$/.test(mimeType) ? mimeType : 'application/octet-stream', base64: p.base64, bytes: bytes };
}

// 요청 줄의 파일 취합 설정. form은 양식 파일({fileId, fileName, mimeType}) 또는 null.
function fileSetupOf_(row) {
  var s = parseJson_(row['설정']);
  var max = parseInt(s.max, 10);
  var form = s.form !== null && typeof s.form === 'object' && s.form.fileId ? { fileId: String(s.form.fileId), fileName: String(s.form.fileName || ''), mimeType: String(s.form.mimeType || '') } : null;
  return { max: max >= 1 && max <= FILE_MAX_COUNT_ ? max : 1, form: form };
}

function fileFolder_(requestId, title) {
  return ['취합함', '요청', requestId + '_' + safeFileName_(title).slice(0, 40)];
}

// createRequest가 부른다. 값을 검사하고, 양식이 있으면 보관한 뒤 설정을 돌려준다. {error} 또는 {value}.
function prepareFileRequest_(files, requestId, title, raw) {
  var s = raw !== null && typeof raw === 'object' ? raw : {};
  var max = Number(s.max);
  if (!(max >= 1 && max <= FILE_MAX_COUNT_) || Math.floor(max) !== max) return { error: '낼 파일 수는 1개부터 5개까지 정할 수 있습니다.' };
  var value = { max: max, form: null };
  if (s.form !== null && s.form !== undefined) {
    var form = cleanUpload_(s.form);
    if (form.error) return { error: form.error };
    value.form = { fileId: files.saveIn(fileFolder_(requestId, title), form.fileName, form.mimeType, form.base64), fileName: form.fileName, mimeType: form.mimeType };
  }
  return { value: value };
}

function submitsOf_(store, requestId) {
  return store.readAll(TAB_SUBMITS).filter(function (r) { return String(r['요청']) === String(requestId); });
}

function publicSubmit_(row) {
  return { id: String(row['번호']), name: String(row['파일이름'] || ''), at: String(row['올린때'] || '') };
}

function mySubmits_(store, requestId, userId) {
  return submitsOf_(store, requestId).filter(function (r) { return normalizeId(r['아이디']) === userId; }).map(publicSubmit_);
}

function anyRequest_(store, id) {
  var key = String(id === null || id === undefined ? '' : id);
  if (key === '') return null;
  return store.readAll(TAB_REQUESTS).filter(function (r) { return String(r['번호']) === key; })[0] || null;
}

// 내가 대상인 파일 취합 요청 줄. 아니면 null.
function fileRequestForTarget_(store, user, id) {
  var row = anyRequest_(store, id);
  if (!row || row['종류'] !== '파일') return null;
  return targetIdsOf_(store, row['번호']).indexOf(user.id) !== -1 ? row : null;
}

function submitFile(store, platform, files, user, payload) {
  var row = fileRequestForTarget_(store, user, payload.id);
  if (!row) return fail('NOT_FOUND', REQUEST_NOT_FOUND_);
  if (row['상태'] === '마감') return fail('INVALID', '마감한 요청에는 파일을 낼 수 없습니다.');
  var upload = cleanUpload_(payload);
  if (upload.error) return fail('INVALID', upload.error);
  var setup = fileSetupOf_(row);
  var mine = submitsOf_(store, row['번호']).filter(function (r) { return normalizeId(r['아이디']) === user.id; });
  if (setup.max > 1 && mine.length >= setup.max) {
    return fail('INVALID', '파일은 ' + setup.max + '개까지 낼 수 있습니다. 낸 파일을 지우고 다시 올려 주세요.');
  }
  var fileId = files.saveIn(fileFolder_(row['번호'], row['제목']), upload.fileName, upload.mimeType, upload.base64);
  try {
    store.append(TAB_SUBMITS, {
      '번호': platform.randomHex(8), '요청': row['번호'], '아이디': user.id, '파일': fileId, '파일이름': upload.fileName,
      '파일종류': upload.mimeType, '크기': String(upload.bytes), '올린때': platform.now().toISOString(),
    });
  } catch (e) {
    files.remove(fileId);
    throw e;
  }
  // 한 개만 내는 요청은 새 파일이 들어온 뒤에 앞의 것을 지운다.
  if (setup.max === 1) {
    mine.forEach(function (old) {
      store.remove(TAB_SUBMITS, '번호', old['번호']);
      files.remove(old['파일']);
    });
  }
  return ok({ files: mySubmits_(store, row['번호'], user.id) });
}

function removeSubmittedFile(store, files, user, payload) {
  var row = fileRequestForTarget_(store, user, payload.id);
  if (!row) return fail('NOT_FOUND', REQUEST_NOT_FOUND_);
  var key = String(payload.file === null || payload.file === undefined ? '' : payload.file);
  var found = submitsOf_(store, row['번호']).filter(function (r) { return String(r['번호']) === key && normalizeId(r['아이디']) === user.id; })[0];
  if (!found) return fail('NOT_FOUND', '낸 파일을 찾을 수 없습니다.');
  if (row['상태'] === '마감') return fail('INVALID', '마감한 요청에서는 파일을 지울 수 없습니다.');
  store.remove(TAB_SUBMITS, '번호', found['번호']);
  files.remove(found['파일']);
  return ok({ files: mySubmits_(store, row['번호'], user.id) });
}

function sendFile_(files, fileId, fileName, mimeType) {
  var file = files.read(fileId);
  if (!file) return fail('NOT_FOUND', '파일을 찾을 수 없습니다. 드라이브에서 지워졌을 수 있습니다.');
  return ok({ fileName: fileName || file.fileName, mimeType: mimeType || file.mimeType, base64: file.base64 });
}

function getSubmittedFile(store, files, user, payload) {
  var key = String(payload.file === null || payload.file === undefined ? '' : payload.file);
  var found = key === '' ? null : store.readAll(TAB_SUBMITS).filter(function (r) { return String(r['번호']) === key; })[0];
  if (!found) return fail('NOT_FOUND', '낸 파일을 찾을 수 없습니다.');
  if (normalizeId(found['아이디']) !== user.id && !findRequest_(store, user, found['요청'])) return fail('NOT_FOUND', '낸 파일을 찾을 수 없습니다.');
  return sendFile_(files, found['파일'], String(found['파일이름'] || ''), String(found['파일종류'] || ''));
}

function getFormFile(store, files, user, id) {
  var row = fileRequestForTarget_(store, user, id) || findRequest_(store, user, id);
  var form = row && row['종류'] === '파일' ? fileSetupOf_(row).form : null;
  if (!form) return fail('NOT_FOUND', '양식 파일을 찾을 수 없습니다.');
  return sendFile_(files, form.fileId, form.fileName, form.mimeType);
}

// 대상 순서대로 한 줄씩. 낸 파일은 올린 순서.
function fileRows_(store, platform, requestRow) {
  var staff = {};
  listStaff(store, platform.now()).forEach(function (p) { staff[p.id] = p; });
  var byOwner = {};
  submitsOf_(store, requestRow['번호']).forEach(function (r) {
    var owner = normalizeId(r['아이디']);
    (byOwner[owner] = byOwner[owner] || []).push(r);
  });
  return targetIdsOf_(store, requestRow['번호']).map(function (id) {
    var person = staff[id];
    var mine = byOwner[id] || [];
    var row = { id: id, jobType: '', dept: '', grade: '', state: '명단에 없음', at: '', submits: mine };
    if (!person) return row;
    row.jobType = person.jobType;
    row.dept = person.dept;
    row.grade = person.grade;
    if (person.status === '사용 중지' || person.status === '미발급') { row.state = '사용 중지'; return row; }
    row.state = mine.length ? '냄' : '안 냄';
    mine.forEach(function (r) { if (String(r['올린때'] || '') > row.at) row.at = String(r['올린때']); });
    return row;
  });
}

function fileResult(store, platform, requestRow) {
  var rows = fileRows_(store, platform, requestRow);
  return ok({
    request: toRequest(requestRow, rows.length),
    rows: rows.map(function (r) {
      return { id: r.id, jobType: r.jobType, dept: r.dept, grade: r.grade, state: r.state, at: r.at, files: r.submits.map(publicSubmit_) };
    }),
    summary: {
      done: rows.filter(function (r) { return r.state === '냄'; }).length,
      total: rows.filter(function (r) { return r.state === '냄' || r.state === '안 냄'; }).length,
    },
  });
}

// 내 할 일에 보일 한 줄.
function fileInboxItem_(store, row, user, today) {
  var setup = fileSetupOf_(row);
  var mine = mySubmits_(store, row['번호'], user.id);
  return {
    id: String(row['번호']), title: String(row['제목'] || ''), notice: String(row['안내'] || ''), maker: normalizeId(row['만든이']),
    due: String(row['기한'] || ''), late: String(row['기한'] || '') < today, kind: '파일', state: mine.length ? '냄' : '안 냄',
    max: setup.max, formName: setup.form ? setup.form.fileName : '', files: mine,
  };
}

function fileBundlePlan_(store, platform, files, requestRow) {
  var items = [];
  fileRows_(store, platform, requestRow).forEach(function (row) {
    var place = row.grade ? row.grade + '학년' : row.dept;
    row.submits.forEach(function (r) {
      items.push({ id: row.id, base: safeFileName_((place ? place + '_' : '') + row.id + '_' + requestRow['제목']), ext: fileExt_(r['파일이름']) || 'bin', fileId: String(r['파일'] || ''), bytes: parseInt(r['크기'], 10) });
    });
  });
  var seen = {};
  var parts = [];
  var part = [];
  var total = 0;
  items.forEach(function (item) {
    var key = item.base + '.' + item.ext;
    seen[key] = (seen[key] || 0) + 1;
    item.name = item.base + (seen[key] > 1 ? ' (' + seen[key] + ')' : '') + '.' + item.ext;
    if (!(item.bytes >= 0)) item.bytes = UNKNOWN_FILE_BYTES;
    if (part.length > 0 && total + item.bytes > BUNDLE_BYTES) { parts.push(part); part = []; total = 0; }
    part.push(item);
    total += item.bytes;
  });
  if (part.length > 0) parts.push(part);
  return { items: items, parts: parts };
}

function fileRequestForMaker_(store, user, id) {
  var row = findRequest_(store, user, id);
  return row && row['종류'] === '파일' ? row : null;
}

function fileBundleList(store, platform, files, user, id) {
  var row = fileRequestForMaker_(store, user, id);
  if (!row) return fail('NOT_FOUND', REQUEST_NOT_FOUND_);
  var plan = fileBundlePlan_(store, platform, files, row);
  return ok({
    parts: plan.parts.map(function (part) { return { count: part.length, bytes: part.reduce(function (sum, item) { return sum + item.bytes; }, 0) }; }),
    items: plan.items.map(function (item) { return { id: item.id, name: item.name }; }),
  });
}

function fileBundleGet(store, platform, files, user, payload) {
  var row = fileRequestForMaker_(store, user, payload.id);
  if (!row) return fail('NOT_FOUND', REQUEST_NOT_FOUND_);
  var plan = fileBundlePlan_(store, platform, files, row);
  var index = payload.part;
  if (typeof index !== 'number' || Math.floor(index) !== index || index < 0 || index >= plan.parts.length) return fail('INVALID', NO_PART_);
  var zipped = files.zip(plan.parts[index].map(function (item) { return { fileId: item.fileId, name: item.name }; }));
  if (!zipped || typeof zipped.base64 !== 'string') return fail('SERVER', '묶음을 만들지 못했습니다. 잠시 뒤 다시 시도해 주세요.');
  return ok({
    fileName: safeFileName_(row['제목']) + '_제출파일' + (plan.parts.length > 1 ? '_' + (index + 1) : '') + '.zip',
    base64: zipped.base64,
    missing: zipped.missing || [],
  });
}

// 요청을 지울 때: 낸 파일과 양식을 모두 휴지통으로 보낸다.
function removeFileRequestData_(store, files, requestRow) {
  submitsOf_(store, requestRow['번호']).forEach(function (r) { files.remove(r['파일']); });
  store.remove(TAB_SUBMITS, '요청', requestRow['번호']);
  var form = fileSetupOf_(requestRow).form;
  if (form) files.remove(form.fileId);
}

// ===== core/tablereq.js =====
// 표 입력 취합: 요청마다 스프레드시트 하나를 만들고, 대상자가 자기 줄의 칸을 채운다.
// 시트의 줄: [담당, 상태, 고친때, 칸1, 칸2, ...]. 첫 줄은 머리글이다.
// 적은 내용은 본인, 요청을 만든 사람, 관리자만 본다. '서로 보기'를 켠 요청만 대상자끼리 본다.

var TABLE_MAX_COLS_ = 15;
var TABLE_MAX_ROWS_ = 500;
var TABLE_CELL_MAX_ = 200;
var TABLE_TYPES_ = ['글자', '숫자', '선택'];
var TABLE_HEAD_ = ['담당', '상태', '고친때'];
var TABLE_GONE_ = '표를 찾을 수 없습니다. 드라이브에서 지워졌을 수 있습니다.';

function cleanCols_(raw, preMode) {
  var list = Array.isArray(raw) ? raw : [];
  if (list.length === 0) return { error: '칸을 하나 이상 만들어 주세요.' };
  if (list.length > TABLE_MAX_COLS_) return { error: '칸은 15개까지 만들 수 있습니다.' };
  var cols = [];
  var seen = {};
  for (var i = 0; i < list.length; i++) {
    var c = list[i] !== null && typeof list[i] === 'object' ? list[i] : {};
    var name = text_(c.name, 21);
    if (name === '' || name.length > 20) return { error: '칸 이름을 20자 안으로 적어 주세요.' };
    if (seen[name] || TABLE_HEAD_.indexOf(name) !== -1) return { error: '같은 이름의 칸이 있습니다: ' + name };
    seen[name] = true;
    if (TABLE_TYPES_.indexOf(c.type) === -1) return { error: '칸 종류를 다시 골라 주세요.' };
    var options = [];
    if (c.type === '선택') {
      (Array.isArray(c.options) ? c.options : []).forEach(function (o) {
        var value = text_(o, 30);
        if (value !== '' && options.indexOf(value) === -1) options.push(value);
      });
      if (options.length < 2 || options.length > 20) return { error: "'" + name + "' 칸의 선택 목록을 2개 이상 20개 이하로 적어 주세요." };
    }
    var preset = preMode && c.preset === true;
    cols.push({ name: name, type: c.type, options: options, required: !preset && c.required === true, preset: preset });
  }
  return { value: cols };
}

// ── 학생 취합: 자료 시트 '학생' 탭(학년, 반, 번호, 이름)의 명렬을 줄로 넣는다 ──
var TAB_STUDENTS = '학생';

function numberOrder_(a, b) {
  return (parseInt(a, 10) || 0) - (parseInt(b, 10) || 0) || (a < b ? -1 : a > b ? 1 : 0);
}

function studentRoster_(store) {
  var rows;
  try { rows = store.readAll(TAB_STUDENTS); } catch (e) { rows = []; } // 탭을 아직 만들지 않은 학교
  var out = [];
  rows.forEach(function (r) {
    var grade = text_(r['학년'], 10).replace(/\s*학년$/, '');
    if (grade === '') return;
    out.push({ grade: grade, klass: text_(r['반'], 10).replace(/\s*반$/, ''), no: text_(r['번호'], 10), name: text_(r['이름'], 50) });
  });
  out.sort(function (a, b) { return numberOrder_(a.grade, b.grade) || numberOrder_(a.klass, b.klass) || numberOrder_(a.no, b.no); });
  return out;
}

// 그 학년(과 반)의 담임이 한 사람일 때만 그 사람. 아니면 ''.
function homeroomOf_(staff, grade, klass) {
  var found = staff.filter(function (p) {
    return isActiveStaff_(p) && p.role === '담임' && String(p.grade) === grade && (String(p.klass || '') === '' || klass === '' || String(p.klass) === klass);
  });
  return found.length === 1 ? found[0].id : '';
}

function classLabel_(grade, klass) {
  return grade + '학년' + (klass !== '' ? ' ' + klass + '반' : '');
}

// 새 요청 화면에 줄 학년·반 목록. 학생 이름은 싣지 않는다.
function studentClasses_(store, staff) {
  var out = [];
  var at = {};
  studentRoster_(store).forEach(function (p) {
    var key = p.grade + '\u0000' + p.klass;
    if (at[key] === undefined) { at[key] = out.length; out.push({ grade: p.grade, klass: p.klass, count: 0, owner: homeroomOf_(staff, p.grade, p.klass) }); }
    out[at[key]].count++;
  });
  return out;
}

// 고른 학년·반의 학생으로 칸과 줄을 만든다. {error} 또는 {cols(다듬기 전), rows}.
function studentRows_(store, staff, s) {
  var userCols = Array.isArray(s.cols) ? s.cols : [];
  if (userCols.length === 0) return { error: '칸을 하나 이상 만들어 주세요.' };
  var chosen = Array.isArray(s.classes) ? s.classes : [];
  if (chosen.length === 0) return { error: '대상 학년·반을 하나 이상 골라 주세요.' };
  var roster = studentRoster_(store);
  var ownerOf = {};
  for (var i = 0; i < chosen.length; i++) {
    var c = chosen[i] !== null && typeof chosen[i] === 'object' ? chosen[i] : {};
    var grade = text_(c.grade, 10);
    var klass = text_(c.klass, 10);
    var label = classLabel_(grade, klass);
    if (!roster.some(function (p) { return p.grade === grade && p.klass === klass; })) return { error: label + ' 학생이 학생 명렬에 없습니다. 화면을 새로 고쳐 주세요.' };
    var owner = homeroomOf_(staff, grade, klass);
    if (owner === '') return { error: label + ' 담임을 교직원 명단에서 찾지 못했습니다. 명단의 학년과 교원 구분(담임)을 확인해 주세요.' };
    ownerOf[grade + '\u0000' + klass] = owner;
  }
  var picked = roster.filter(function (p) { return ownerOf[p.grade + '\u0000' + p.klass] !== undefined; });
  var hasKlass = picked.some(function (p) { return p.klass !== ''; });
  var hasName = picked.some(function (p) { return p.name !== ''; });
  var preset = ['학년'].concat(hasKlass ? ['반'] : [], ['번호'], hasName ? ['이름'] : []);
  return {
    cols: preset.map(function (name) { return { name: name, type: '글자', preset: true }; }).concat(userCols.map(function (col) {
      var o = col !== null && typeof col === 'object' ? col : {};
      return { name: o.name, type: o.type, options: o.options, required: o.required, preset: false };
    })),
    rows: picked.map(function (p) {
      return { owner: ownerOf[p.grade + '\u0000' + p.klass], values: [p.grade].concat(hasKlass ? [p.klass] : [], [p.no], hasName ? [p.name] : []) };
    }),
  };
}

// 요청을 만들 때 표 설정을 검사한다. {error} 또는 {value: {cols, mode, share}, rows: [[담당, 미리 넣은 값...]]}.
// 입력 방식: 한줄(대상자마다 한 줄), 학생(학생 명렬), 미리(줄을 직접 넣음. 화면에서는 쓰지 않는다).
function cleanTable_(raw, staff, store) {
  var s = raw !== null && typeof raw === 'object' ? raw : {};
  if (s.mode !== '한줄' && s.mode !== '미리' && s.mode !== '학생') return { error: '입력 방식을 다시 골라 주세요.' };
  if (s.mode === '학생') {
    var built = studentRows_(store, staff, s);
    if (built.error) return built;
    s = { mode: '학생', share: s.share, cols: built.cols, rows: built.rows };
  }
  var cols = cleanCols_(s.cols, s.mode !== '한줄');
  if (cols.error) return cols;
  var value = { cols: cols.value, mode: s.mode, share: s.share === true };
  if (s.mode === '한줄') return { value: value, rows: null };
  var presetCount = value.cols.filter(function (c) { return c.preset; }).length;
  if (presetCount === 0) return { error: '미리 넣는 칸을 하나 이상 만들어 주세요.' };
  if (presetCount === value.cols.length) return { error: '대상자가 채울 칸을 하나 이상 만들어 주세요.' };
  var list = Array.isArray(s.rows) ? s.rows : [];
  if (list.length === 0) return { error: '미리 넣을 줄을 한 줄 이상 넣어 주세요.' };
  if (list.length > TABLE_MAX_ROWS_) return { error: '한 요청에는 500줄까지 넣을 수 있습니다.' };
  var active = {};
  targetOptions(staff).staff.forEach(function (p) { active[p.id] = true; });
  var rows = [];
  for (var i = 0; i < list.length; i++) {
    var r = list[i] !== null && typeof list[i] === 'object' ? list[i] : {};
    var owner = normalizeId(r.owner);
    if (!active[owner]) return { error: (i + 1) + '번째 줄의 담당자를 다시 골라 주세요.' };
    var given = Array.isArray(r.values) ? r.values : [];
    var at = 0;
    rows.push([owner].concat(value.cols.map(function (c) { return c.preset ? text_(given[at++], TABLE_CELL_MAX_) : ''; })));
  }
  return { value: value, rows: rows };
}

function tableOwners_(rows) {
  return rows.map(function (r) { return r[0]; });
}

function sheetLine_(owner, values) {
  return [owner, '', ''].concat(values);
}

// createRequest가 부른다. 시트를 만들고 설정에 시트 번호를 적는다.
function prepareTableRequest_(files, requestId, title, clean, ids) {
  var blank = clean.value.cols.map(function () { return ''; });
  var lines = [TABLE_HEAD_.concat(clean.value.cols.map(function (c) { return c.name; }))];
  if (clean.rows) clean.rows.forEach(function (r) { lines.push(sheetLine_(r[0], r.slice(1))); });
  else ids.forEach(function (id) { lines.push(sheetLine_(id, blank)); });
  var value = { cols: clean.value.cols, mode: clean.value.mode, share: clean.value.share, sheet: files.tableCreate(fileFolder_(requestId, title), safeFileName_(title), lines) };
  return { value: value };
}

function tableSetupOf_(row) {
  var s = parseJson_(row['설정']);
  var cols = (Array.isArray(s.cols) ? s.cols : []).map(function (c) {
    return { name: String(c.name || ''), type: TABLE_TYPES_.indexOf(c.type) === -1 ? '글자' : c.type, options: Array.isArray(c.options) ? c.options.map(String) : [], required: c.required === true, preset: c.preset === true };
  });
  return { cols: cols, mode: s.mode === '미리' || s.mode === '학생' ? s.mode : '한줄', share: s.share === true, sheet: String(s.sheet || '') };
}

function publicTableSetup_(setup) {
  return { mode: setup.mode, share: setup.share, cols: setup.cols };
}

// 시트의 줄을 읽는다. 시트가 없으면 null. [{row, owner, state, at, values}]
function tableLines_(files, setup) {
  var raw = setup.sheet ? files.tableRows(setup.sheet) : null;
  if (!raw) return null;
  var out = [];
  for (var i = 1; i < raw.length; i++) {
    var line = raw[i];
    var owner = normalizeId(line[0]);
    if (owner === '') continue;
    out.push({
      row: i, owner: owner, state: String(line[1] || ''), at: String(line[2] || ''),
      values: setup.cols.map(function (c, k) { var v = line[TABLE_HEAD_.length + k]; return v === undefined || v === null ? '' : String(v); }),
    });
  }
  return out;
}

function personTableState_(mine) {
  if (mine.length > 0 && mine.every(function (l) { return l.state === '제출함'; })) return '제출함';
  return mine.some(function (l) { return l.at !== ''; }) ? '적는 중' : '안 적음';
}

function linesOf_(lines, userId) {
  return lines.filter(function (l) { return l.owner === userId; });
}

function tableRequestForTarget_(store, user, id) {
  var row = anyRequest_(store, id);
  if (!row || row['종류'] !== '표') return null;
  return targetIdsOf_(store, row['번호']).indexOf(user.id) !== -1 ? row : null;
}

function tableGet(store, platform, files, user, id) {
  var row = tableRequestForTarget_(store, user, id);
  if (!row) return fail('NOT_FOUND', REQUEST_NOT_FOUND_);
  var setup = tableSetupOf_(row);
  var lines = tableLines_(files, setup);
  if (!lines) return fail('NOT_FOUND', TABLE_GONE_);
  var targets = targetIdsOf_(store, row['번호']);
  var mine = linesOf_(lines, user.id);
  var at = '';
  mine.forEach(function (l) { if (l.at > at) at = l.at; });
  return ok({
    request: {
      id: String(row['번호']), title: String(row['제목'] || ''), notice: String(row['안내'] || ''), maker: normalizeId(row['만든이']),
      due: String(row['기한'] || ''), late: String(row['기한'] || '') < todayKst_(platform.now()), status: row['상태'] === '마감' ? '마감' : '진행',
    },
    cols: setup.cols, mode: setup.mode, share: setup.share, state: personTableState_(mine), at: at,
    rows: lines.filter(function (l) { return l.owner === user.id || (setup.share && targets.indexOf(l.owner) !== -1); }).map(function (l) {
      return { row: l.row, owner: l.owner, mine: l.owner === user.id, values: l.values };
    }),
  });
}

// 한 칸의 값을 다듬는다. {error} 또는 {value}.
function cleanCell_(col, raw) {
  var value = String(raw === null || raw === undefined ? '' : raw).normalize('NFC').replace(/[\r\n\t]+/g, ' ').trim();
  if (value === '') return { value: '' };
  if (col.type === '숫자') {
    value = value.replace(/,/g, '');
    if (!/^-?\d+(\.\d+)?$/.test(value) || value.length > 20) return { error: "'" + col.name + "' 칸에는 숫자만 적을 수 있습니다." };
  } else if (col.type === '선택') {
    if (col.options.indexOf(value) === -1) return { error: "'" + col.name + "' 칸은 목록에서 골라 주세요." };
  } else if (value.length > TABLE_CELL_MAX_) {
    return { error: "'" + col.name + "' 칸은 200자까지 적을 수 있습니다." };
  }
  return { value: value };
}

function tableSave(store, platform, files, user, payload) {
  var row = tableRequestForTarget_(store, user, payload.id);
  if (!row) return fail('NOT_FOUND', REQUEST_NOT_FOUND_);
  var setup = tableSetupOf_(row);
  var lines = tableLines_(files, setup);
  if (!lines) return fail('NOT_FOUND', TABLE_GONE_);
  var byRow = {};
  linesOf_(lines, user.id).forEach(function (l) { byRow[l.row] = l; });
  var list = Array.isArray(payload.rows) ? payload.rows : [];
  if (list.length === 0 || list.length > TABLE_MAX_ROWS_) return fail('INVALID', '저장할 내용이 없습니다.');
  var now = platform.now().toISOString();
  var changes = [];
  for (var i = 0; i < list.length; i++) {
    var item = list[i] !== null && typeof list[i] === 'object' ? list[i] : {};
    var line = byRow[item.row];
    if (!line) return fail('NOT_FOUND', '내 줄을 찾을 수 없습니다. 화면을 새로 고쳐 주세요.');
    if (row['상태'] === '마감') return fail('INVALID', '마감한 요청은 고칠 수 없습니다.');
    var given = Array.isArray(item.values) ? item.values : [];
    var values = [];
    for (var k = 0; k < setup.cols.length; k++) {
      if (setup.cols[k].preset) { values.push(line.values[k]); continue; }
      var cell = cleanCell_(setup.cols[k], given[k]);
      if (cell.error) return fail('INVALID', cell.error);
      values.push(cell.value);
    }
    line.values = values;
    line.at = now;
    changes.push({ index: line.row, values: [line.owner, line.state, now].concat(values) });
  }
  files.tableSetRows(setup.sheet, changes);
  return ok({ at: now, state: personTableState_(linesOf_(lines, user.id)) });
}

function tableSubmit(store, platform, files, user, id) {
  var row = tableRequestForTarget_(store, user, id);
  if (!row) return fail('NOT_FOUND', REQUEST_NOT_FOUND_);
  if (row['상태'] === '마감') return fail('INVALID', '마감한 요청은 고칠 수 없습니다.');
  var setup = tableSetupOf_(row);
  var lines = tableLines_(files, setup);
  if (!lines) return fail('NOT_FOUND', TABLE_GONE_);
  var mine = linesOf_(lines, user.id);
  if (mine.length === 0) return fail('NOT_FOUND', '내 줄을 찾을 수 없습니다. 화면을 새로 고쳐 주세요.');
  for (var k = 0; k < setup.cols.length; k++) {
    if (!setup.cols[k].required) continue;
    for (var i = 0; i < mine.length; i++) {
      if (mine[i].values[k] === '') return fail('INVALID', "꼭 적어야 하는 '" + setup.cols[k].name + "' 칸이 비어 있습니다.");
    }
  }
  var now = platform.now().toISOString();
  files.tableSetRows(setup.sheet, mine.map(function (l) { return { index: l.row, values: [l.owner, '제출함', l.at || now].concat(l.values) }; }));
  return ok({ state: '제출함' });
}

// 대상 순서대로 사람별 상태와, 대상자의 줄만 모은 표.
function tablePeople_(store, platform, files, requestRow) {
  var setup = tableSetupOf_(requestRow);
  var lines = tableLines_(files, setup);
  if (!lines) return null;
  var staff = {};
  listStaff(store, platform.now()).forEach(function (p) { staff[p.id] = p; });
  var targets = targetIdsOf_(store, requestRow['번호']);
  var people = targets.map(function (id) {
    var person = staff[id];
    var mine = linesOf_(lines, id);
    var out = { id: id, jobType: '', dept: '', grade: '', state: '명단에 없음', at: '', count: mine.length };
    if (!person) return out;
    out.jobType = person.jobType;
    out.dept = person.dept;
    out.grade = person.grade;
    if (person.status === '사용 중지' || person.status === '미발급') { out.state = '사용 중지'; return out; }
    out.state = personTableState_(mine);
    mine.forEach(function (l) { if (l.at > out.at) out.at = l.at; });
    return out;
  });
  var stateOf = {};
  people.forEach(function (p) { stateOf[p.id] = p.state; });
  // 한 줄 요청은 대상 순서로, 미리 넣은 줄은 넣은 순서 그대로.
  var kept = lines.filter(function (l) { return targets.indexOf(l.owner) !== -1; });
  if (setup.mode === '한줄') kept.sort(function (a, b) { return targets.indexOf(a.owner) - targets.indexOf(b.owner) || a.row - b.row; });
  return { setup: setup, people: people, lines: kept, stateOf: stateOf };
}

// 합계: 선택 칸은 항목마다 몇 줄인지 세고, 숫자 칸은 더한다. 학년(과 반) 칸이 미리 들어 있으면 그 묶음별로도 낸다.
// [{col, type, heads, groups: [{label, values}]}]. 값은 모두 글자.
function tableTotals_(setup, lines) {
  var gradeAt = -1;
  var klassAt = -1;
  setup.cols.forEach(function (c, k) {
    if (c.preset && c.name === '학년' && gradeAt === -1) gradeAt = k;
    if (c.preset && c.name === '반' && klassAt === -1) klassAt = k;
  });
  var groups = [];
  if (gradeAt !== -1) {
    var at = {};
    lines.forEach(function (l) {
      var label = classLabel_(l.values[gradeAt], klassAt === -1 ? '' : l.values[klassAt]);
      if (at[label] === undefined) { at[label] = groups.length; groups.push({ label: label, lines: [] }); }
      groups[at[label]].lines.push(l);
    });
  }
  groups.push({ label: '전체', lines: lines });
  var out = [];
  setup.cols.forEach(function (c, k) {
    if (c.preset) return;
    if (c.type === '선택') {
      out.push({ col: c.name, type: '선택', heads: c.options.concat(['총수량', '안 고름']), groups: groups.map(function (g) {
        var counts = c.options.map(function () { return 0; });
        var blank = 0;
        g.lines.forEach(function (l) {
          var i = c.options.indexOf(l.values[k]);
          if (i === -1) blank++; else counts[i]++;
        });
        return { label: g.label, values: counts.concat([g.lines.length - blank, blank]).map(String) };
      }) });
    } else if (c.type === '숫자') {
      out.push({ col: c.name, type: '숫자', heads: ['합계', '적은 줄', '빈 줄'], groups: groups.map(function (g) {
        var sum = 0;
        var filled = 0;
        g.lines.forEach(function (l) {
          var n = Number(l.values[k]);
          if (l.values[k] === '' || isNaN(n)) return;
          sum += n;
          filled++;
        });
        return { label: g.label, values: [String(Math.round(sum * 1000000) / 1000000), String(filled), String(g.lines.length - filled)] };
      }) });
    }
  });
  return out;
}

function tableResult(store, platform, files, requestRow) {
  var t = tablePeople_(store, platform, files, requestRow);
  if (!t) return fail('NOT_FOUND', TABLE_GONE_);
  var counted = ['제출함', '적는 중', '안 적음'];
  return ok({
    request: toRequest(requestRow, t.people.length),
    rows: t.people,
    summary: {
      done: t.people.filter(function (p) { return p.state === '제출함'; }).length,
      total: t.people.filter(function (p) { return counted.indexOf(p.state) !== -1; }).length,
    },
    table: { cols: t.setup.cols, rows: t.lines.map(function (l) { return { owner: l.owner, values: l.values }; }) },
    totals: tableTotals_(t.setup, t.lines),
  });
}

function tableExcel(store, platform, files, user, id) {
  var row = findRequest_(store, user, id);
  if (!row || row['종류'] !== '표') return fail('NOT_FOUND', REQUEST_NOT_FOUND_);
  var t = tablePeople_(store, platform, files, row);
  if (!t) return fail('NOT_FOUND', TABLE_GONE_);
  var rows = [['담당'].concat(t.setup.cols.map(function (c) { return c.name; }), ['상태'])];
  t.lines.forEach(function (l) { rows.push([l.owner].concat(l.values, [t.stateOf[l.owner] || ''])); });
  // 합계 시트: 칸마다 머리글 한 줄, 묶음마다 한 줄, 사이에 빈 줄.
  var sums = [];
  tableTotals_(t.setup, t.lines).forEach(function (total) {
    if (sums.length > 0) sums.push([]);
    sums.push([total.col].concat(total.heads));
    total.groups.forEach(function (g) { sums.push([g.label].concat(g.values)); });
  });
  return ok({ fileName: safeFileName_(row['제목']) + '_표.xlsx', base64: buildXlsx('표', rows, sums.length > 0 ? [{ name: '합계', rows: sums }] : []) });
}

// 내 할 일에 보일 한 줄. 내 줄이 없으면 null.
function tableInboxItem_(files, row, user, today) {
  var lines = tableLines_(files, tableSetupOf_(row));
  var mine = lines ? linesOf_(lines, user.id) : [];
  if (mine.length === 0) return null;
  return {
    id: String(row['번호']), title: String(row['제목'] || ''), notice: String(row['안내'] || ''), maker: normalizeId(row['만든이']),
    due: String(row['기한'] || ''), late: String(row['기한'] || '') < today, kind: '표', state: personTableState_(mine), count: mine.length,
  };
}

// 대상을 고칠 때: 새로 들어온 사람의 빈 줄을 더한다. 뺀 사람의 줄은 시트에 남기되 결과에서는 뺀다.
function addTableTargets_(files, requestRow, ids) {
  var setup = tableSetupOf_(requestRow);
  var lines = tableLines_(files, setup);
  if (!lines) return;
  var blank = setup.cols.map(function () { return ''; });
  var fresh = ids.filter(function (id) { return linesOf_(lines, id).length === 0; }).map(function (id) { return sheetLine_(id, blank); });
  if (fresh.length > 0) files.tableAppend(setup.sheet, fresh);
}

function removeTableRequestData_(files, requestRow) {
  var sheet = tableSetupOf_(requestRow).sheet;
  if (sheet) files.remove(sheet);
}

// ===== core/hwp.js =====
// 한글(hwp, HWP 5.0) 파일에서 글자만 뽑는다. 구글 서비스 없이 순수 계산만 한다.
// hwp는 여러 조각을 담은 묶음 파일(OLE 복합 문서)이고, 본문(BodyText/Section0, 1, …)은 보통 압축(deflate)돼 있다.
// 본문은 꼬리표가 붙은 기록의 줄이며, 그 가운데 "문단 글자" 기록(꼬리표 67)에 UTF-16 글자가 들어 있다.

function base64ToBytes_(base64) {
  var s = String(base64 === null || base64 === undefined ? '' : base64).replace(/[^A-Za-z0-9+/]/g, '');
  var table = base64ToBytes_.table;
  if (!table) {
    table = base64ToBytes_.table = {};
    var chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
    for (var k = 0; k < 64; k++) table[chars.charCodeAt(k)] = k;
  }
  var out = new Uint8Array(Math.floor(s.length * 3 / 4));
  var n = 0;
  var buf = 0;
  var bits = 0;
  for (var i = 0; i < s.length; i++) {
    buf = ((buf << 6) | table[s.charCodeAt(i)]) & 0xffffff;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      out[n++] = (buf >> bits) & 0xff;
    }
  }
  return out.subarray(0, n);
}

var INFLATE_MAX_ = 64 * 1024 * 1024;
var INFLATE_LEN_BASE_ = [3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31, 35, 43, 51, 59, 67, 83, 99, 115, 131, 163, 195, 227, 258];
var INFLATE_LEN_EXTRA_ = [0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0];
var INFLATE_DIST_BASE_ = [1, 2, 3, 4, 5, 7, 9, 13, 17, 25, 33, 49, 65, 97, 129, 193, 257, 385, 513, 769, 1025, 1537, 2049, 3073, 4097, 6145, 8193, 12289, 16385, 24577];
var INFLATE_DIST_EXTRA_ = [0, 0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10, 10, 11, 11, 12, 12, 13, 13];
var INFLATE_ORDER_ = [16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15];

// 머리글 없는 deflate 자료를 푼다. 깨졌으면 null.
function inflateRaw_(src) {
  var pos = 0;
  var bitBuf = 0;
  var bitCnt = 0;
  var out = new Uint8Array(Math.max(1024, src.length * 4));
  var n = 0;

  function bad() { throw new Error('inflate'); }
  function room(k) {
    if (n + k <= out.length) return;
    if (n + k > INFLATE_MAX_) bad();
    var bigger = new Uint8Array(Math.min(INFLATE_MAX_, Math.max(out.length * 2, n + k)));
    bigger.set(out.subarray(0, n));
    out = bigger;
  }
  function bits(count) {
    while (bitCnt < count) {
      if (pos >= src.length) bad();
      bitBuf |= src[pos++] << bitCnt;
      bitCnt += 8;
    }
    var v = bitBuf & ((1 << count) - 1);
    bitBuf >>>= count;
    bitCnt -= count;
    return v;
  }
  function table(lengths) {
    var count = [];
    var i;
    for (i = 0; i <= 15; i++) count.push(0);
    for (i = 0; i < lengths.length; i++) count[lengths[i]]++;
    count[0] = 0;
    var offs = [0, 0];
    for (i = 1; i < 15; i++) offs.push(offs[i] + count[i]);
    var symbol = [];
    for (i = 0; i < lengths.length; i++) if (lengths[i] !== 0) symbol[offs[lengths[i]]++] = i;
    return { count: count, symbol: symbol };
  }
  function decode(h) {
    var code = 0;
    var first = 0;
    var index = 0;
    for (var len = 1; len <= 15; len++) {
      code |= bits(1);
      var count = h.count[len];
      if (code - count < first) return h.symbol[index + (code - first)];
      index += count;
      first += count;
      first <<= 1;
      code <<= 1;
    }
    return bad();
  }
  function codes(lencode, distcode) {
    for (;;) {
      var sym = decode(lencode);
      if (sym === undefined) bad();
      if (sym < 256) {
        room(1);
        out[n++] = sym;
      } else if (sym === 256) {
        return;
      } else {
        sym -= 257;
        if (sym >= 29) bad();
        var len = INFLATE_LEN_BASE_[sym] + bits(INFLATE_LEN_EXTRA_[sym]);
        var ds = decode(distcode);
        if (ds === undefined || ds >= 30) bad();
        var dist = INFLATE_DIST_BASE_[ds] + bits(INFLATE_DIST_EXTRA_[ds]);
        if (dist > n) bad();
        room(len);
        for (var k = 0; k < len; k++) { out[n] = out[n - dist]; n++; }
      }
    }
  }
  function fixedTables() {
    var l = [];
    var i;
    for (i = 0; i < 144; i++) l.push(8);
    for (; i < 256; i++) l.push(9);
    for (; i < 280; i++) l.push(7);
    for (; i < 288; i++) l.push(8);
    var d = [];
    for (i = 0; i < 30; i++) d.push(5);
    return [table(l), table(d)];
  }
  function dynamicTables() {
    var nlen = bits(5) + 257;
    var ndist = bits(5) + 1;
    var ncode = bits(4) + 4;
    if (nlen > 286 || ndist > 30) bad();
    var lengths = [];
    var i;
    for (i = 0; i < 19; i++) lengths.push(0);
    for (i = 0; i < ncode; i++) lengths[INFLATE_ORDER_[i]] = bits(3);
    var lencode = table(lengths);
    lengths = [];
    while (lengths.length < nlen + ndist) {
      var sym = decode(lencode);
      if (sym === undefined) bad();
      if (sym < 16) {
        lengths.push(sym);
      } else {
        var prev = 0;
        var repeat;
        if (sym === 16) {
          if (lengths.length === 0) bad();
          prev = lengths[lengths.length - 1];
          repeat = 3 + bits(2);
        } else if (sym === 17) {
          repeat = 3 + bits(3);
        } else {
          repeat = 11 + bits(7);
        }
        if (lengths.length + repeat > nlen + ndist) bad();
        while (repeat--) lengths.push(prev);
      }
    }
    if (lengths[256] === 0) bad();
    return [table(lengths.slice(0, nlen)), table(lengths.slice(nlen))];
  }

  try {
    var last;
    do {
      last = bits(1);
      var type = bits(2);
      if (type === 0) {
        bitBuf = 0;
        bitCnt = 0;
        if (pos + 4 > src.length) bad();
        var len = src[pos] | (src[pos + 1] << 8);
        var nlen = src[pos + 2] | (src[pos + 3] << 8);
        if (len !== (~nlen & 0xffff)) bad();
        pos += 4;
        if (pos + len > src.length) bad();
        room(len);
        out.set(src.subarray(pos, pos + len), n);
        n += len;
        pos += len;
      } else if (type === 1) {
        var fixed = fixedTables();
        codes(fixed[0], fixed[1]);
      } else if (type === 2) {
        var dyn = dynamicTables();
        codes(dyn[0], dyn[1]);
      } else {
        bad();
      }
    } while (!last);
    return out.subarray(0, n);
  } catch (e) {
    return null;
  }
}

// 묶음 파일(OLE 복합 문서)을 연다. 돌려주는 것: { find(부모 번호, 이름), children(번호), read(항목) }. 모양이 아니면 던진다.
function openCompound_(bytes) {
  function bad() { throw new Error('compound'); }
  function u16(at) { if (at + 2 > bytes.length) bad(); return bytes[at] | (bytes[at + 1] << 8); }
  function u32(at) { if (at + 4 > bytes.length) bad(); return (bytes[at] | (bytes[at + 1] << 8) | (bytes[at + 2] << 16) | (bytes[at + 3] << 24)) >>> 0; }
  var MAGIC = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1];
  for (var m = 0; m < 8; m++) if (bytes[m] !== MAGIC[m]) bad();
  var sectorShift = u16(30);
  var miniShift = u16(32);
  if ((sectorShift !== 9 && sectorShift !== 12) || miniShift !== 6) bad();
  var sectorSize = 1 << sectorShift;
  var perSector = sectorSize / 4;
  var maxSectors = Math.floor(bytes.length / sectorSize);
  var miniCutoff = u32(56);
  function sectorAt(sid) {
    var at = (sid + 1) * sectorSize;
    if (sid >= maxSectors || at + sectorSize > bytes.length) bad();
    return at;
  }

  // 조각 이음표(FAT)를 모은다.
  var fatSectors = [];
  var i;
  for (i = 0; i < 109; i++) {
    var sid = u32(76 + i * 4);
    if (sid < 0xfffffffa) fatSectors.push(sid);
  }
  var difat = u32(68);
  var guard = 0;
  while (difat < 0xfffffffa) {
    if (++guard > maxSectors) bad();
    var base = sectorAt(difat);
    for (i = 0; i < perSector - 1; i++) {
      var more = u32(base + i * 4);
      if (more < 0xfffffffa) fatSectors.push(more);
    }
    difat = u32(base + (perSector - 1) * 4);
  }
  function fatNext(sid) {
    var which = Math.floor(sid / perSector);
    if (which >= fatSectors.length) bad();
    return u32(sectorAt(fatSectors[which]) + (sid % perSector) * 4);
  }
  function chain(start) {
    var list = [];
    var sid = start;
    while (sid < 0xfffffffa) {
      if (list.length > maxSectors) bad();
      list.push(sid);
      sid = fatNext(sid);
    }
    return list;
  }
  function readBig(start, size) {
    var list = chain(start);
    var total = size === null ? list.length * sectorSize : size;
    if (total > list.length * sectorSize) bad();
    var out = new Uint8Array(total);
    for (var k = 0; k * sectorSize < total; k++) {
      var at = sectorAt(list[k]);
      out.set(bytes.subarray(at, at + Math.min(sectorSize, total - k * sectorSize)), k * sectorSize);
    }
    return out;
  }

  // 차례표(디렉터리)
  var dir = readBig(u32(48), null);
  function d16(at) { return dir[at] | (dir[at + 1] << 8); }
  function d32(at) { return (dir[at] | (dir[at + 1] << 8) | (dir[at + 2] << 16) | (dir[at + 3] << 24)) >>> 0; }
  var entries = [];
  for (i = 0; i + 128 <= dir.length; i += 128) {
    var nameLen = Math.min(64, d16(i + 64));
    var name = '';
    for (var c = 0; c + 2 < nameLen; c += 2) name += String.fromCharCode(d16(i + c));
    entries.push({ name: name, type: dir[i + 66], left: d32(i + 68), right: d32(i + 72), child: d32(i + 76), start: d32(i + 116), size: d32(i + 120) });
  }
  if (!entries.length || entries[0].type !== 5) bad();

  // 작은 조각 모음(4096바이트보다 작은 조각은 여기에 64바이트 단위로 들어 있다)
  var mini = null;
  var miniFat = null;
  function readSmall(start, size) {
    if (!mini) {
      mini = readBig(entries[0].start, null);
      miniFat = readBig(u32(60), null);
    }
    var out = new Uint8Array(size);
    var sid = start;
    var done = 0;
    var steps = 0;
    while (done < size) {
      if (sid >= 0xfffffffa || ++steps > mini.length / 64 + 1) bad();
      var at = sid * 64;
      if (at + 64 > mini.length) bad();
      out.set(mini.subarray(at, at + Math.min(64, size - done)), done);
      done += 64;
      if (sid * 4 + 4 > miniFat.length) bad();
      sid = (miniFat[sid * 4] | (miniFat[sid * 4 + 1] << 8) | (miniFat[sid * 4 + 2] << 16) | (miniFat[sid * 4 + 3] << 24)) >>> 0;
    }
    return out;
  }

  function children(parent) {
    var out = [];
    var seen = {};
    var stack = [entries[parent] ? entries[parent].child : 0xffffffff];
    while (stack.length) {
      var id = stack.pop();
      if (id >= entries.length || seen[id]) continue;
      seen[id] = true;
      out.push(id);
      stack.push(entries[id].left, entries[id].right);
    }
    return out;
  }
  return {
    entries: entries,
    children: children,
    find: function (parent, name) {
      var list = children(parent);
      for (var k = 0; k < list.length; k++) if (entries[list[k]].name === name) return list[k];
      return -1;
    },
    read: function (id) {
      var e = entries[id];
      if (!e || e.type !== 2) bad();
      if (e.size === 0) return new Uint8Array(0);
      return e.size < miniCutoff ? readSmall(e.start, e.size) : readBig(e.start, e.size);
    },
  };
}

// 본문 한 구역의 기록에서 문단 글자를 뽑아 lines에 더한다.
function hwpSectionLines_(data, lines) {
  var pos = 0;
  while (pos + 4 <= data.length) {
    var head = (data[pos] | (data[pos + 1] << 8) | (data[pos + 2] << 16) | (data[pos + 3] << 24)) >>> 0;
    var tag = head & 0x3ff;
    var size = head >>> 20;
    pos += 4;
    if (size === 0xfff) {
      if (pos + 4 > data.length) return;
      size = (data[pos] | (data[pos + 1] << 8) | (data[pos + 2] << 16) | (data[pos + 3] << 24)) >>> 0;
      pos += 4;
    }
    if (pos + size > data.length) return;
    if (tag === 67) {
      var parts = [];
      var count = Math.floor(size / 2);
      for (var i = 0; i < count; i++) {
        var ch = data[pos + i * 2] | (data[pos + i * 2 + 1] << 8);
        if (ch >= 32) parts.push(String.fromCharCode(ch));
        else if (ch === 10) parts.push('\n');
        else if (ch === 13) break;
        else if (ch === 24) parts.push('-');
        else if (ch === 30 || ch === 31) parts.push(' ');
        else if (ch === 0 || (ch >= 25 && ch <= 29)) continue;
        else {
          // 표·그림·탭 같은 조종 글자는 여덟 칸을 차지한다.
          if (ch === 9) parts.push(' ');
          i += 7;
        }
      }
      parts.join('').split('\n').forEach(function (line) { lines.push(line); });
    }
    pos += size;
  }
}

// hwp 파일의 글자. { text, locked }. locked는 암호가 걸렸거나 배포용 문서라 읽을 수 없음.
function hwpText_(bytes) {
  var none = { text: '', locked: false };
  try {
    var doc = openCompound_(bytes);
    var headId = doc.find(0, 'FileHeader');
    if (headId === -1) return none;
    var head = doc.read(headId);
    var SIGN = 'HWP Document File';
    if (head.length < 40) return none;
    for (var s = 0; s < SIGN.length; s++) if (head[s] !== SIGN.charCodeAt(s)) return none;
    var props = head[36];
    if (props & 6) return { text: '', locked: true };
    var bodyId = doc.find(0, 'BodyText');
    if (bodyId === -1) return none;
    var sections = [];
    doc.children(bodyId).forEach(function (id) {
      var m = /^Section(\d+)$/.exec(doc.entries[id].name);
      if (m) sections.push({ no: parseInt(m[1], 10), id: id });
    });
    sections.sort(function (a, b) { return a.no - b.no; });
    var lines = [];
    sections.forEach(function (sec) {
      var data = doc.read(sec.id);
      if (props & 1) data = inflateRaw_(data);
      if (data) hwpSectionLines_(data, lines);
    });
    var out = [];
    lines.forEach(function (line) {
      var t = line.replace(/\s+/g, ' ').trim();
      if (t !== '') out.push(t);
    });
    return { text: out.join('\n'), locked: false };
  } catch (e) {
    return none;
  }
}

// ===== core/notice.js =====
// 공문 자동 읽기. 올린 공문(PDF·hwp·hwpx·odt)을 Claude에 보내 새 취합 요청의 초안을 받는다.
// AI에는 공문 내용과 오늘 날짜, 직종 이름만 보낸다. 교직원 이름·명단, 학생 명렬, 이수 자료는 보내지 않는다.
// 올린 공문은 드라이브에 저장하지 않는다. API 키는 ai(비밀 보관함)만 알고, 여기서는 읽지 않는다.

var NOTICE_EXTS_ = ['pdf', 'hwp', 'hwpx', 'odt'];
var NOTICE_MODELS_ = ['claude-haiku-5-5', 'claude-sonnet-5-5', 'claude-opus-5-5'];
var NOTICE_OFF_ = '공문 자동 읽기가 꺼져 있습니다. 직접 적어 주세요.';
var NOTICE_FAILED_ = '공문을 읽지 못했습니다. 직접 적어 주세요.';
var NOTICE_NO_TEXT_ = '공문에서 글자를 찾지 못했습니다. PDF로 저장해 다시 올리거나 직접 적어 주세요.';
var NOTICE_MAX_CHARS_ = 60000;
var NOTICE_MAX_COLS_ = 11;
var NOTICE_COL_TYPES_ = ['글자', '숫자', '선택'];

function aiStatus_(store, ai) {
  var model = getSettings(store).aiModel;
  return { on: !!(ai && ai.hasKey()), model: NOTICE_MODELS_.indexOf(model) === -1 ? NOTICE_MODELS_[0] : model, models: NOTICE_MODELS_.slice() };
}

function aiStatus(store, ai) {
  return ok(aiStatus_(store, ai));
}

// payload: { key?, model? }. 키는 비밀 보관함에만 넣고 어디에도 되돌려 주지 않는다.
function aiSave(store, ai, payload) {
  var p = payload !== null && typeof payload === 'object' ? payload : {};
  if (!ai) return fail('SERVER');
  var hasKey = p.key !== undefined && p.key !== null && String(p.key).trim() !== '';
  var hasModel = p.model !== undefined && p.model !== null && String(p.model).trim() !== '';
  var key = hasKey ? String(p.key).trim() : '';
  var model = hasModel ? String(p.model).trim() : '';
  if (!hasKey && !(hasModel && ai.hasKey())) return fail('INVALID', 'Claude API 키를 넣어 주세요.');
  if (hasKey && !/^sk-ant-[A-Za-z0-9_-]{20,300}$/.test(key)) return fail('INVALID', 'Claude API 키 모양이 아닙니다. sk-ant- 로 시작하는 키를 빈칸 없이 붙여 넣어 주세요.');
  if (hasModel && NOTICE_MODELS_.indexOf(model) === -1) return fail('INVALID', '고를 수 없는 모델입니다.');
  if (hasModel) {
    var r = setSettings(store, { aiModel: model });
    if (!r.ok) return fail('INVALID', r.reason);
  }
  if (hasKey) ai.setKey(key);
  return ok(aiStatus_(store, ai));
}

function aiClear(store, ai) {
  if (ai) ai.clearKey();
  return ok(aiStatus_(store, ai));
}

// 꼬리표를 걷어 낸 글자를 줄 단위로 다듬는다(줄 안의 빈칸은 하나로, 빈 줄은 뺀다).
function xmlLines_(marked) {
  var out = [];
  String(marked).replace(/<[^>]*>/g, '')
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&')
    .split('\n').forEach(function (line) {
      var t = line.replace(/[ \t\r]+/g, ' ').trim();
      if (t !== '') out.push(t);
    });
  return out;
}

// hwpx 본문 XML에서 글자만 뽑는다. 문단마다 줄을 바꾼다.
function hwpxText_(sections) {
  var out = [];
  (sections || []).forEach(function (xml) {
    out = out.concat(xmlLines_(String(xml || '').replace(/<\/hp:p>/g, '\n').replace(/<hp:(tab|lineBreak)\b[^>]*\/?>/g, ' ')));
  });
  return out.join('\n');
}

// odt의 content.xml에서 글자만 뽑는다. 문단·제목마다 줄을 바꾼다.
function odtText_(xml) {
  if (xml === null || xml === undefined) return '';
  return xmlLines_(String(xml).replace(/<\/text:(p|h)>/g, '\n').replace(/<text:line-break\b[^>]*\/?>/g, '\n').replace(/<text:(tab|s)\b[^>]*\/?>/g, ' ')).join('\n');
}

function noticeSchema_() {
  var str = { type: 'string' };
  return {
    type: 'object',
    properties: {
      kind: { type: 'string', enum: ['연수', '파일', '표', '모름'] },
      title: str, notice: str, due: str,
      courseName: str, courseFrom: str, courseTo: str, courseHours: str,
      cols: {
        type: 'array',
        items: {
          type: 'object',
          properties: { name: str, type: { type: 'string', enum: NOTICE_COL_TYPES_ }, options: { type: 'array', items: str } },
          required: ['name', 'type', 'options'], additionalProperties: false,
        },
      },
      jobTypes: { type: 'array', items: str },
    },
    required: ['kind', 'title', 'notice', 'due', 'courseName', 'courseFrom', 'courseTo', 'courseHours', 'cols', 'jobTypes'],
    additionalProperties: false,
  };
}

function noticePrompt_(today, jobTypes) {
  return [
    '붙인 문서는 한국 학교에 온 공문입니다. 이 공문을 보고 교직원에게 보낼 "취합 요청"의 초안을 만들어 주세요.',
    '사람이 초안을 확인하고 고칠 것이므로, 공문에 없는 내용은 지어내지 말고 빈 글자("")나 빈 목록으로 두세요.',
    '오늘 날짜: ' + today,
    '',
    '채울 값:',
    '- kind: 공문이 요구하는 일의 종류. "연수"(연수·교육 이수 여부나 이수 현황 조사), "파일"(서식·계획서·이수증 같은 파일을 받아 모음), "표"(사람마다 값을 적어 표로 모음. 예: 치수, 메뉴, 희망 여부, 수량), 알 수 없으면 "모름".',
    '- title: 취합 요청 제목. 40자 안팎으로 짧게.',
    '- notice: 교직원에게 보여 줄 안내문. 무엇을 언제까지 어떻게 내는지 요지만 두세 문장으로.',
    '- due: 학교 안에서 모을 기한. YYYY-MM-DD. 공문에 제출 기한이 있으면 그 날짜를 쓰고, 연도가 없으면 오늘 날짜를 보고 가장 가까운 앞날로 정하세요. 없으면 "".',
    '- courseName, courseFrom, courseTo, courseHours: kind가 "연수"일 때만. 연수 이름(이수증에서 찾을 핵심 낱말만, 30자 안. 예: 심폐소생술), 이수로 인정하는 기간의 시작일과 끝일(YYYY-MM-DD), 필요한 시간(숫자만). 모르면 "".',
    '- cols: kind가 "표"일 때만. 사람마다 적을 칸. name은 칸 이름(20자 안), type은 "글자"·"숫자"·"선택" 가운데 하나, options는 type이 "선택"일 때 고를 수 있는 값들(그 밖에는 빈 목록). 이름·학년·반·번호처럼 누구인지 적는 칸은 넣지 마세요.',
    '- jobTypes: 공문에 대상 직종이 뚜렷이 적혀 있을 때만, 다음 가운데 해당하는 것: ' + (jobTypes.length ? jobTypes.join(', ') : '(없음)') + '. 뚜렷하지 않으면 빈 목록.',
    '',
    '공문에 사람 이름이나 연락처가 있어도 초안에 옮기지 마세요.',
  ].join('\n');
}

function noticeBody_(model, document, today, jobTypes) {
  return {
    model: model,
    max_tokens: 8000,
    output_config: { format: { type: 'json_schema', schema: noticeSchema_() } },
    messages: [{ role: 'user', content: [document, { type: 'text', text: noticePrompt_(today, jobTypes) }] }],
  };
}

function noticeDate_(value) {
  var s = text_(value, 10);
  return isRealDate_(s) ? s : '';
}

function noticeCols_(raw) {
  var out = [];
  var seen = {};
  (Array.isArray(raw) ? raw : []).forEach(function (c) {
    if (out.length >= NOTICE_MAX_COLS_ || c === null || typeof c !== 'object') return;
    var name = text_(c.name, 20);
    if (name === '' || seen[name]) return;
    seen[name] = true;
    var type = NOTICE_COL_TYPES_.indexOf(c.type) === -1 ? '글자' : c.type;
    var options = [];
    if (type === '선택') {
      (Array.isArray(c.options) ? c.options : []).forEach(function (o) {
        var v = text_(o, 20);
        if (v !== '' && options.indexOf(v) === -1 && options.length < 20) options.push(v);
      });
      if (options.length < 2) { type = '글자'; options = []; }
    }
    out.push({ name: name, type: type, options: options });
  });
  return out;
}

// AI가 준 값을 화면에 넣을 수 있는 초안으로 다듬는다.
function noticeDraft_(raw, jobTypes) {
  var d = raw !== null && typeof raw === 'object' ? raw : {};
  var hours = text_(d.courseHours, 10).replace(/,/g, '');
  var jobs = [];
  (Array.isArray(d.jobTypes) ? d.jobTypes : []).forEach(function (j) {
    if (typeof j === 'string' && jobTypes.indexOf(j.trim()) !== -1 && jobs.indexOf(j.trim()) === -1) jobs.push(j.trim());
  });
  return {
    kind: ['연수', '파일', '표'].indexOf(d.kind) === -1 ? '' : d.kind,
    title: text_(d.title, 100),
    notice: text_(d.notice, 2000),
    due: noticeDate_(d.due),
    course: { name: text_(d.courseName, 30), from: noticeDate_(d.courseFrom), to: noticeDate_(d.courseTo), hours: /^\d+(\.\d+)?$/.test(hours) ? hours : '' },
    cols: noticeCols_(d.cols),
    jobTypes: jobs,
  };
}

// AI 답에서 글자 블록을 찾아 JSON으로 읽는다. 읽지 못하면 null.
function noticeAnswer_(data) {
  if (data === null || typeof data !== 'object' || data.stop_reason !== 'end_turn' || !Array.isArray(data.content)) return null;
  for (var i = 0; i < data.content.length; i++) {
    var block = data.content[i];
    if (block && block.type === 'text' && typeof block.text === 'string') {
      try {
        var parsed = JSON.parse(block.text);
        return parsed !== null && typeof parsed === 'object' ? parsed : null;
      } catch (e) {
        return null;
      }
    }
  }
  return null;
}

// payload: { fileName, mimeType, base64 }
function noticeRead(store, platform, files, ai, payload) {
  if (!ai || !ai.hasKey()) return fail('INVALID', NOTICE_OFF_);
  var p = payload !== null && typeof payload === 'object' ? payload : {};
  var ext = fileExt_(text_(p.fileName, 100));
  if (NOTICE_EXTS_.indexOf(ext) === -1) return fail('INVALID', '공문은 PDF, 한글(hwp·hwpx), odt 파일만 읽을 수 있습니다.');
  var bytes = base64Bytes_(p.base64);
  if (bytes <= 0) return fail('INVALID', '파일 내용이 비어 있습니다. 다시 골라 주세요.');
  if (bytes > MAX_FILE_BYTES) return fail('INVALID', '파일이 10MB보다 큽니다. 더 작은 파일로 올려 주세요.');

  var document;
  if (ext === 'pdf') {
    document = { type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: p.base64 } };
  } else {
    var text;
    if (ext === 'hwp') {
      var hwp = hwpText_(base64ToBytes_(p.base64));
      if (hwp.locked) return fail('INVALID', '암호가 걸렸거나 배포용으로 만든 한글 파일은 읽지 못합니다. PDF로 저장해 올리거나 직접 적어 주세요.');
      text = hwp.text;
    } else {
      text = ext === 'hwpx' ? hwpxText_(files.hwpxSections(p.base64)) : odtText_(files.odtContent(p.base64));
    }
    if (text === '') return fail('INVALID', NOTICE_NO_TEXT_);
    document = { type: 'text', text: '<공문>\n' + text.slice(0, NOTICE_MAX_CHARS_) + '\n</공문>' };
  }

  var jobTypes = targetOptions(listStaff(store, platform.now())).jobTypes;
  var reply = ai.send(noticeBody_(aiStatus_(store, ai).model, document, todayKst_(platform.now()), jobTypes)) || {};
  var code = Number(reply.code) || 0;
  if (code === 0) return fail('SERVER', 'AI에 연결하지 못했습니다. 잠시 뒤 다시 하거나 직접 적어 주세요.');
  if (code === 401 || code === 403) return fail('SERVER', 'Claude API 키가 맞지 않습니다. 관리자에게 알려 주세요. 지금은 직접 적어 주세요.');
  if (code === 429 || code >= 500) return fail('SERVER', 'AI가 지금 바쁩니다. 잠시 뒤 다시 하거나 직접 적어 주세요.');
  if (code !== 200) return fail('SERVER', NOTICE_FAILED_);
  var answer = noticeAnswer_(reply.data);
  if (!answer) return fail('SERVER', NOTICE_FAILED_);
  return ok(noticeDraft_(answer, jobTypes));
}

// ===== core/router.js =====
// 요청 분배와 권한 검사. 새 기능은 ACTIONS 표에 줄을 더한다.
//   auth: 로그인 필요, beforeChange: 첫 비밀번호 변경 전에도 허용, admin: 관리자만
//   run(ctx) -> 응답.  ctx = {store, platform, files, user, token, payload}

var ACTIONS = {
  'login': {
    auth: false,
    run: function (c) { return login(c.store, c.platform, c.payload.name, c.payload.password); },
  },
  'logout': {
    auth: true, beforeChange: true,
    run: function (c) { return logout(c.store, c.platform, c.token); },
  },
  'me': {
    auth: true, beforeChange: true,
    run: function (c) {
      return ok({ user: publicUser_(c.user), settings: { schoolName: getSettings(c.store).schoolName } });
    },
  },
  'changePassword': {
    auth: true, beforeChange: true,
    run: function (c) {
      return changePassword(c.store, c.platform, c.user, c.payload.currentPassword, c.payload.newPassword);
    },
  },
  'settings.get': {
    auth: true,
    run: function (c) { return ok(getSettings(c.store)); },
  },
  'admin.staff.list': {
    auth: true, admin: true,
    run: function (c) { return ok({ staff: listStaff(c.store, c.platform.now()) }); },
  },
  'admin.staff.issue': {
    auth: true, admin: true,
    run: function (c) { return ok(issueAccounts(c.store, c.platform)); },
  },
  'admin.staff.unlock': {
    auth: true, admin: true,
    run: function (c) { return unlockAccount(c.store, c.payload.id) ? ok({}) : fail('NOT_FOUND'); },
  },
  'admin.staff.resetPassword': {
    auth: true, admin: true,
    run: function (c) {
      if (!findStaff(c.store, c.payload.id)) return fail('NOT_FOUND');
      var r = resetPassword(c.store, c.platform, c.payload.id, c.payload.last4);
      return r.ok ? ok({}) : fail(r.reason === ERR.NOT_FOUND ? 'NOT_FOUND' : 'INVALID', r.reason);
    },
  },
  'admin.staff.deactivate': {
    auth: true, admin: true,
    run: function (c) {
      if (normalizeId(c.payload.id) === c.user.id) return fail('INVALID', '자기 계정은 사용 중지할 수 없습니다.');
      return deactivateAccount(c.store, c.payload.id) ? ok({}) : fail('NOT_FOUND');
    },
  },
  'admin.settings.set': {
    auth: true, admin: true,
    run: function (c) {
      var r = setSettings(c.store, c.payload);
      return r.ok ? ok(getSettings(c.store)) : fail('INVALID', r.reason);
    },
  },
  'cert.upload': {
    auth: true,
    run: function (c) { return withTopicCourses_(c.store, uploadCertificate(c.store, c.platform, c.files, c.user, c.payload)); },
  },
  'cert.list': {
    auth: true,
    run: function (c) { return withTopicCourses_(c.store, listCertificates(c.store, c.user)); },
  },
  'cert.confirm': {
    auth: true,
    run: function (c) { return withTopicCourses_(c.store, confirmCertificate(c.store, c.user, c.payload)); },
  },
  'cert.delete': {
    auth: true,
    run: function (c) { return deleteCertificate(c.store, c.files, c.user, c.payload.id); },
  },
  'cert.file': {
    auth: true,
    run: function (c) { return certificateFile(c.store, c.files, c.user, c.payload.id); },
  },
  'courses.list': {
    auth: true,
    run: function (c) {
      return ok({ courses: listCourses(c.store).map(function (course) {
        return { name: course.name, inPackage: course.inPackage, applies: courseAppliesTo(course, c.user.jobType) };
      }) });
    },
  },
  'status.mine': {
    auth: true,
    run: function (c) {
      var view = statusView_(c);
      if (!view) return fail('INVALID', '볼 수 있는 연도가 아닙니다.');
      var courses = listCourses(c.store);
      var certRows = c.store.readAll(TAB_CERTS);
      return ok({
        period: view.period,
        years: view.years,
        // 이수번호와 이수증 번호는 싣지 않는다(이수증 목록에서 본다).
        rows: myStatus(courses, certRows, c.user, view.period).map(function (r) {
          return { course: r.course, state: r.state, date: r.date, minutes: r.minutes, via: r.via, total: r.total, need: r.need };
        }),
        package: packageStatus(courses, certRows, c.user, view.period),
        // 확인하지 않아 판정에 쓰이지 않는 내 이수증 수(연도와 상관없이).
        unconfirmed: certRows.filter(function (r) { return normalizeId(r['아이디']) === c.user.id && !toBool(r['확인']); }).length,
      });
    },
  },
  'status.package': {
    auth: true,
    run: function (c) {
      var isPublic = getSettings(c.store).packagePublic;
      if (!isPublic && !c.user.isAdmin) return fail('FORBIDDEN', '법정꾸러미 현황은 관리자만 볼 수 있게 설정되어 있습니다.');
      var view = statusView_(c);
      if (!view) return fail('INVALID', '볼 수 있는 연도가 아닙니다.');
      var courses = listCourses(c.store);
      var certRows = c.store.readAll(TAB_CERTS);
      var rows = [];
      listStaff(c.store).forEach(function (person) {
        if (person.status === '사용 중지' || person.status === '미발급') return;
        var s = packageStatus(courses, certRows, person, view.period);
        // 남에게 보이는 것은 이름·직종·이수 여부·이수일뿐이다.
        rows.push({ id: person.id, jobType: person.jobType, state: s.state, date: s.date });
      });
      return ok({ period: view.period, years: view.years, public: isPublic, rows: rows });
    },
  },
  'status.courses': {
    auth: true,
    run: function (c) {
      // 법정꾸러미 현황과 같은 공개 설정을 따른다.
      var isPublic = getSettings(c.store).packagePublic;
      if (!isPublic && !c.user.isAdmin) return fail('FORBIDDEN', '연수 현황은 관리자만 볼 수 있게 설정되어 있습니다.');
      var view = statusView_(c);
      if (!view) return fail('INVALID', '볼 수 있는 연도가 아닙니다.');
      var s = coursesStatus(listCourses(c.store), c.store.readAll(TAB_CERTS), listStaff(c.store), view.period);
      return ok({ period: view.period, years: view.years, public: isPublic, courses: s.courses, rows: s.rows });
    },
  },
  'admin.courses.list': {
    auth: true, admin: true,
    run: function (c) { return courseAdminList(c.store); },
  },
  'admin.courses.save': {
    auth: true, admin: true,
    run: function (c) { return saveCourse(c.store, c.payload); },
  },
  'admin.courses.delete': {
    auth: true, admin: true,
    run: function (c) { return deleteCourse(c.store, c.payload.name); },
  },
  'request.options': {
    auth: true,
    run: function (c) {
      var r = requestOptions(c.store, c.platform);
      if (r.ok) r.data.noticeRead = !!(c.ai && c.ai.hasKey());
      return r;
    },
  },
  'notice.read': {
    auth: true,
    run: function (c) { return noticeRead(c.store, c.platform, c.files, c.ai, c.payload); },
  },
  'admin.ai.status': {
    auth: true, admin: true,
    run: function (c) { return aiStatus(c.store, c.ai); },
  },
  'admin.ai.save': {
    auth: true, admin: true,
    run: function (c) { return aiSave(c.store, c.ai, c.payload); },
  },
  'admin.ai.clear': {
    auth: true, admin: true,
    run: function (c) { return aiClear(c.store, c.ai); },
  },
  'request.preview': {
    auth: true,
    run: function (c) { return previewTargets(c.store, c.platform, c.payload); },
  },
  'request.create': {
    auth: true,
    run: function (c) { return createRequest(c.store, c.platform, c.user, c.payload, c.files); },
  },
  'request.mine': {
    auth: true,
    run: function (c) { return listRequests(c.store, c.user, c.payload.all); },
  },
  'request.get': {
    auth: true,
    run: function (c) { return getRequest(c.store, c.user, c.payload.id); },
  },
  'request.setTargets': {
    auth: true,
    run: function (c) { return setRequestTargets(c.store, c.platform, c.user, c.payload, c.files); },
  },
  'request.close': {
    auth: true,
    run: function (c) { return closeRequest(c.store, c.user, c.payload.id); },
  },
  'request.delete': {
    auth: true,
    run: function (c) { return deleteRequest(c.store, c.user, c.payload.id, c.files); },
  },
  'request.result': {
    auth: true,
    run: function (c) { return requestResult(c.store, c.platform, c.user, c.payload.id, c.files); },
  },
  'request.inbox': {
    auth: true,
    run: function (c) { return requestInbox(c.store, c.platform, c.user, c.files); },
  },
  'request.excel': {
    auth: true,
    run: function (c) { return requestExcel(c.store, c.platform, c.user, c.payload.id); },
  },
  'request.template.read': {
    auth: true,
    run: function (c) { return readTemplate(c.store, c.platform, c.files, c.user, c.payload); },
  },
  'request.template.fill': {
    auth: true,
    run: function (c) { return fillTemplate(c.store, c.platform, c.files, c.user, c.payload); },
  },
  'request.bundle.list': {
    auth: true,
    run: function (c) { return bundleList(c.store, c.platform, c.files, c.user, c.payload.id); },
  },
  'request.bundle.get': {
    auth: true,
    run: function (c) { return bundleGet(c.store, c.platform, c.files, c.user, c.payload); },
  },
  'request.table.get': {
    auth: true,
    run: function (c) { return tableGet(c.store, c.platform, c.files, c.user, c.payload.id); },
  },
  'request.table.save': {
    auth: true,
    run: function (c) { return tableSave(c.store, c.platform, c.files, c.user, c.payload); },
  },
  'request.table.submit': {
    auth: true,
    run: function (c) { return tableSubmit(c.store, c.platform, c.files, c.user, c.payload.id); },
  },
  'request.table.excel': {
    auth: true,
    run: function (c) { return tableExcel(c.store, c.platform, c.files, c.user, c.payload.id); },
  },
  'request.file.submit': {
    auth: true,
    run: function (c) { return submitFile(c.store, c.platform, c.files, c.user, c.payload); },
  },
  'request.file.remove': {
    auth: true,
    run: function (c) { return removeSubmittedFile(c.store, c.files, c.user, c.payload); },
  },
  'request.file.get': {
    auth: true,
    run: function (c) { return getSubmittedFile(c.store, c.files, c.user, c.payload); },
  },
  'request.file.form': {
    auth: true,
    run: function (c) { return getFormFile(c.store, c.files, c.user, c.payload.id); },
  },
  'request.file.bundle.list': {
    auth: true,
    run: function (c) { return fileBundleList(c.store, c.platform, c.files, c.user, c.payload.id); },
  },
  'request.file.bundle.get': {
    auth: true,
    run: function (c) { return fileBundleGet(c.store, c.platform, c.files, c.user, c.payload); },
  },
  'access.mine': {
    auth: true,
    run: function (c) { return myAccessLog(c.store, c.user); },
  },
  'admin.access.list': {
    auth: true, admin: true,
    run: function (c) { return allAccessLog(c.store); },
  },
};

// 화면이 꾸러미 주제를 연수 체크 목록으로 보여 줄 수 있게, 주제마다 이어지는 연수 이름(없으면 '')을 붙인다.
function withTopicCourses_(store, response) {
  if (!response.ok) return response;
  var courses = listCourses(store);
  var certs = response.data.certs || (response.data.cert ? [response.data.cert] : []);
  certs.forEach(function (cert) {
    cert.topicCourses = cert.topics.map(function (topic) { return matchTopic(courses, topic); });
  });
  return response;
}

// 요청의 year(없으면 올해)에 맞는 기준 기간. 고를 수 있는 연도는 올해와 지난 두 해. 범위 밖이면 null.
function statusView_(c) {
  var yearStart = getSettings(c.store).yearStart;
  var thisYear = currentYear(yearStart, c.platform.now());
  var years = [thisYear, thisYear - 1, thisYear - 2];
  var asked = c.payload.year;
  var year = thisYear;
  if (typeof asked === 'number' && Math.floor(asked) === asked) year = asked;
  else if (typeof asked === 'string' && /^\d{4}$/.test(asked.trim())) year = parseInt(asked.trim(), 10);
  if (years.indexOf(year) === -1) return null;
  return { period: periodOf(yearStart, year), years: years };
}

function handle(request, store, platform, files, ai) {
  try {
    var req = request !== null && typeof request === 'object' ? request : {};
    var name = typeof req.action === 'string' ? req.action : '';
    if (!Object.prototype.hasOwnProperty.call(ACTIONS, name)) return fail('UNKNOWN_ACTION');
    var action = ACTIONS[name];
    var ctx = {
      store: store,
      platform: platform,
      files: files,
      ai: ai,
      token: req.token,
      payload: req.payload !== null && typeof req.payload === 'object' ? req.payload : {},
      user: null,
    };
    if (action.auth) {
      ctx.user = resolveSession(store, platform, req.token);
      if (!ctx.user) return fail('AUTH');
      if (ctx.user.mustChangePassword && !action.beforeChange) return fail('MUST_CHANGE_PASSWORD');
      if (action.admin && !ctx.user.isAdmin) return fail('FORBIDDEN');
    }
    return action.run(ctx);
  } catch (e) {
    // 시트 설정 문제처럼 관리자가 고칠 수 있는 오류는 userMessage로 전달된다. 그 밖의 내부 오류 내용은 밖으로 내보내지 않는다.
    if (e && e.userMessage) return fail('SERVER', e.userMessage);
    return fail('SERVER');
  }
}

// ===== gas/platform.js =====
// Platform 구현: 구글 앱스 스크립트의 Utilities를 쓴다.

function bytesToHex_(bytes) {
  var out = '';
  for (var i = 0; i < bytes.length; i++) {
    var b = bytes[i] < 0 ? bytes[i] + 256 : bytes[i];
    out += (b < 16 ? '0' : '') + b.toString(16);
  }
  return out;
}

function makeGasPlatform() {
  var sha256Hex = function (str) {
    return bytesToHex_(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(str), Utilities.Charset.UTF_8));
  };
  return {
    sha256Hex: sha256Hex,
    // 무작위 UUID 여러 개를 섞어 해시한 값에서 필요한 길이만큼 쓴다.
    randomHex: function (bytes) {
      var out = '';
      while (out.length < bytes * 2) {
        out += sha256Hex(Utilities.getUuid() + Utilities.getUuid() + Utilities.getUuid());
      }
      return out.slice(0, bytes * 2);
    },
    now: function () { return new Date(); },
  };
}

// ===== gas/sheets.js =====
// Store 구현: 구글 스프레드시트. 1행의 머리글 이름으로 읽고 쓴다(칸 순서에 의존하지 않음).

var SCHEMA = {
  '교직원': ['아이디', '직종', '부서', '학년', '반', '교원구분', '관리자', '전화뒷자리', '비밀번호', '상태', '첫로그인', '실패횟수', '잠긴때'],
  '세션': ['토큰해시', '아이디', '만료'],
  '설정': ['항목', '값'],
  '직종': ['이름'],
  '필수연수': ['이름', '대상직종', '주기', '필요시간', '찾는낱말', '꾸러미'],
  '이수증': ['번호', '아이디', '연수명', '시작일', '이수일', '시간', '이수번호', '발급기관', '꾸러미', '꾸러미연도', '주제', '연결연수', '파일', '파일이름', '파일종류', '올린때', '확인'],
  '요청': ['번호', '종류', '제목', '안내', '만든이', '만든때', '기한', '대상조건', '설정', '사본', '사유', '상태'],
  '요청대상': ['요청', '아이디', '상태', '제출때'],
  '제출파일': ['번호', '요청', '아이디', '파일', '파일이름', '파일종류', '크기', '올린때'],
  '학생': ['학년', '반', '번호', '이름'],
  '열람기록': ['받은사람', '주인', '이수증', '연수명', '요청', '요청제목', '사유', '때'],
};
var DEFAULT_ROWS = {
  '설정': [['학교이름', ''], ['기준연도시작', '01-01'], ['꾸러미공개', 'TRUE'], ['AI사용', 'FALSE'], ['AI모델', 'claude-haiku-5-5']],
  '직종': [['교원'], ['일반직'], ['공무직']],
  '필수연수': DEFAULT_COURSES.map(function (c) { return SCHEMA['필수연수'].map(function (h) { return c[h]; }); }),
};

// 관리자가 시트를 고쳐서 생긴 문제는 화면에 그대로 알려 준다(router의 handle이 userMessage를 전달).
function sheetError_(message) {
  var e = new Error(message);
  e.userMessage = message;
  return e;
}

// 시트에서 읽은 값을 문자열로. 불리언은 TRUE/FALSE, 날짜는 ISO 문자열.
function fromCell_(value) {
  if (value === null || value === undefined) return '';
  if (value === true) return 'TRUE';
  if (value === false) return 'FALSE';
  if (Object.prototype.toString.call(value) === '[object Date]') return value.toISOString();
  return String(value);
}

// 시트에 쓸 값. 작은따옴표를 앞에 붙여 항상 글자로 저장한다.
// (=로 시작하는 값이 수식으로 실행되거나, 숫자처럼 생긴 해시가 숫자로 바뀌는 일을 막는다.)
function toCell_(value) {
  if (value === null || value === undefined) return '';
  if (value === true) return "'TRUE";
  if (value === false) return "'FALSE";
  var s = String(value);
  return s === '' ? '' : "'" + s;
}

function readTable_(spreadsheet, tabName) {
  var sheet = spreadsheet.getSheetByName(tabName);
  if (!sheet) throw sheetError_('"' + tabName + '" 탭이 없습니다. 설치_1_시트준비를 다시 실행해 주세요.');
  var values = sheet.getLastRow() > 0 ? sheet.getDataRange().getValues() : [[]];
  var headers = values[0].map(function (h) { return fromCell_(h).trim(); });
  (SCHEMA[tabName] || []).forEach(function (required) {
    if (headers.indexOf(required) === -1) {
      throw sheetError_('"' + tabName + '" 탭에 "' + required + '" 칸이 없습니다. 설치_1_시트준비를 다시 실행하거나 머리글을 확인해 주세요.');
    }
  });
  return { sheet: sheet, headers: headers, rows: values.slice(1) };
}

function makeSheetStore(spreadsheet) {
  return {
    readAll: function (tabName) {
      var t = readTable_(spreadsheet, tabName);
      var out = [];
      t.rows.forEach(function (line) {
        var obj = {};
        var any = false;
        t.headers.forEach(function (h, i) {
          if (h === '') return;
          obj[h] = fromCell_(line[i]);
          if (obj[h] !== '') any = true;
        });
        if (any) out.push(obj);
      });
      return out;
    },

    append: function (tabName, obj) {
      var t = readTable_(spreadsheet, tabName);
      t.sheet.appendRow(t.headers.map(function (h) {
        return h !== '' && Object.prototype.hasOwnProperty.call(obj, h) ? toCell_(obj[h]) : '';
      }));
    },

    // 여러 줄을 한 번에 적는다(줄마다 적으면 사람 수만큼 느려진다).
    appendMany: function (tabName, list) {
      if (!list.length) return;
      var t = readTable_(spreadsheet, tabName);
      var lines = list.map(function (obj) {
        return t.headers.map(function (h) {
          return h !== '' && Object.prototype.hasOwnProperty.call(obj, h) ? toCell_(obj[h]) : '';
        });
      });
      t.sheet.getRange(t.sheet.getLastRow() + 1, 1, lines.length, t.headers.length).setValues(lines);
    },

    update: function (tabName, keyField, keyValue, patch) {
      var t = readTable_(spreadsheet, tabName);
      var keyCol = t.headers.indexOf(keyField);
      if (keyCol === -1) return false;
      for (var r = 0; r < t.rows.length; r++) {
        if (fromCell_(t.rows[r][keyCol]) !== String(keyValue)) continue;
        for (var field in patch) {
          var col = t.headers.indexOf(field);
          if (col === -1) continue;
          t.sheet.getRange(r + 2, col + 1, 1, 1).setValues([[toCell_(patch[field])]]);
        }
        return true;
      }
      return false;
    },

    remove: function (tabName, keyField, keyValue) {
      var t = readTable_(spreadsheet, tabName);
      var keyCol = t.headers.indexOf(keyField);
      if (keyCol === -1) return 0;
      var removed = 0;
      // 아래에서 위로 지워야 줄 번호가 밀리지 않는다. 붙어 있는 줄은 한 번에 지운다.
      var r = t.rows.length - 1;
      while (r >= 0) {
        if (fromCell_(t.rows[r][keyCol]) !== String(keyValue)) { r--; continue; }
        var last = r;
        while (r > 0 && fromCell_(t.rows[r - 1][keyCol]) === String(keyValue)) r--;
        t.sheet.deleteRows(r + 2, last - r + 1);
        removed += last - r + 1;
        r--;
      }
      return removed;
    },
  };
}

// 없는 탭을 만들고 머리글과 기본 줄을 넣는다. 있는 탭은 건드리지 않고 빠진 머리글만 오른쪽에 더한다.
function ensureTabs(spreadsheet) {
  Object.keys(SCHEMA).forEach(function (tabName) {
    var required = SCHEMA[tabName];
    var sheet = spreadsheet.getSheetByName(tabName) || spreadsheet.insertSheet(tabName);
    if (sheet.getLastRow() === 0) {
      sheet.getRange(1, 1, 1, required.length).setValues([required]);
      (DEFAULT_ROWS[tabName] || []).forEach(function (line) { sheet.appendRow(line.map(toCell_)); });
      return;
    }
    var width = sheet.getLastColumn();
    var headers = sheet.getRange(1, 1, 1, width).getValues()[0].map(function (h) { return fromCell_(h).trim(); });
    var missing = required.filter(function (h) { return headers.indexOf(h) === -1; });
    if (missing.length > 0) sheet.getRange(1, width + 1, 1, missing.length).setValues([missing]);
  });
}

// ===== gas/files.js =====
// Files 구현: 관리자 구글 드라이브의 "취합함/이수증/<아이디>/" 폴더에 둔다. 공유 설정은 건드리지 않는다(비공개 그대로).
// 글자 뽑기는 파일을 구글 문서로 바꾼 사본을 만들어 글자만 받고, 사본은 바로 휴지통으로 보낸다.

var DRIVE_API_ = 'https://www.googleapis.com/drive/v3/files/';
var TEMP_DOC_NAME_ = '임시-글자뽑기';
var TEMP_SHEET_NAME_ = '임시-서식';
var XLSX_MIME_ = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

// 만들 때는 구글 서비스를 건드리지 않는다(로그인 같은 요청은 드라이브 없이 돈다).
// lock을 넘기면 드라이브에 저장하고 글자를 뽑는 느린 일을 하는 동안 잠금을 풀어, 다른 사람의 요청이 기다리지 않게 한다.
function makeDriveFiles(lock) {
  var lastError = '';

  // fn을 잠금 밖에서 돌리고 다시 잠근다. 다시 잠그지 못하면 undo로 뒷정리를 하고 사용자에게 알릴 오류를 던진다.
  function outsideLock(fn, undo) {
    if (!lock) return fn();
    lock.releaseLock();
    var result;
    try {
      result = fn();
    } finally {
      try {
        lock.waitLock(30000);
      } catch (e) {
        if (undo) { try { undo(result); } catch (ignore) { /* 뒷정리 실패는 넘어간다 */ } }
        var busy = new Error('잠금을 다시 잡지 못함');
        busy.userMessage = '지금 사용하는 사람이 많습니다. 잠시 뒤 다시 시도해 주세요.';
        throw busy;
      }
    }
    return result;
  }

  function childFolder(parent, name) {
    var found = parent.getFoldersByName(name);
    return found.hasNext() ? found.next() : parent.createFolder(name);
  }

  // 경로의 폴더를 찾거나 만든다. 한 번 찾은 폴더 id는 기억해 둔다.
  function folderFor(parts) {
    var props = PropertiesService.getScriptProperties();
    var key = 'folder.' + parts.join('/');
    var id = props.getProperty(key);
    if (id) {
      try {
        var known = DriveApp.getFolderById(id);
        if (!known.isTrashed()) return known;
      } catch (e) { /* 지워진 폴더: 아래에서 다시 만든다 */ }
    }
    var folder = DriveApp.getRootFolder();
    parts.forEach(function (name) { folder = childFolder(folder, name); });
    props.setProperty(key, folder.getId());
    return folder;
  }

  function liveFile(fileId) {
    if (!fileId) return null;
    try {
      var file = DriveApp.getFileById(String(fileId));
      return file.isTrashed() ? null : file;
    } catch (e) {
      return null;
    }
  }

  function auth() {
    return { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() };
  }

  function trash(fileId) {
    var file = liveFile(fileId);
    if (file) file.setTrashed(true);
  }

  // 줄을 글자 그대로 적는다. 글자 서식에 작은따옴표를 붙여야 =로 시작하는 값도 수식이 되지 않는다.
  function writeLines(sheet, startRow, rows) {
    if (rows.length === 0) return;
    sheet.getRange(startRow, 1, rows.length, rows[0].length).setNumberFormat('@').setValues(rows.map(function (row) {
      return row.map(function (value) { return "'" + String(value === null || value === undefined ? '' : value); });
    }));
  }

  function convertToText(fileId) {
    var docId = '';
    lastError = '';
    try {
      var copied = UrlFetchApp.fetch(DRIVE_API_ + encodeURIComponent(fileId) + '/copy?ocrLanguage=ko', {
        method: 'post',
        contentType: 'application/json',
        headers: auth(),
        payload: JSON.stringify({ mimeType: 'application/vnd.google-apps.document', name: TEMP_DOC_NAME_ }),
        muteHttpExceptions: true,
      });
      if (copied.getResponseCode() !== 200) return failed('문서로 바꾸기', copied);
      docId = JSON.parse(copied.getContentText()).id || '';
      if (!docId) return failed('문서로 바꾸기', copied);
      var exported = UrlFetchApp.fetch(DRIVE_API_ + encodeURIComponent(docId) + '/export?mimeType=' + encodeURIComponent('text/plain'), {
        method: 'get',
        headers: auth(),
        muteHttpExceptions: true,
      });
      if (exported.getResponseCode() !== 200) return failed('글자 받기', exported);
      return String(exported.getContentText()).replace(/^\uFEFF/, '');
    } catch (e) {
      lastError = '글자 뽑기 중 오류: ' + (e && e.message ? e.message : e);
      if (typeof console !== 'undefined') console.error(lastError);
      return '';
    } finally {
      if (docId) {
        try { DriveApp.getFileById(docId).setTrashed(true); } catch (e) { /* 이미 없음 */ }
      }
    }
  }

  // 엑셀 파일을 임시 폴더에 두고 구글 시트로 바꾼 사본을 만든 뒤 work(시트 id)를 돌린다.
  // 끝나면(실패해도) 임시 파일 둘을 휴지통으로 보낸다. 실패하면 까닭을 남기고 null.
  function withTempSheet(base64, work) {
    var tempId = '';
    var sheetId = '';
    lastError = '';
    try {
      var folder = folderFor(['취합함', '임시']);
      var blob = Utilities.newBlob(Utilities.base64Decode(base64), XLSX_MIME_, TEMP_SHEET_NAME_ + '.xlsx');
      tempId = folder.createFile(blob).getId();
      var copied = UrlFetchApp.fetch(DRIVE_API_ + encodeURIComponent(tempId) + '/copy', {
        method: 'post',
        contentType: 'application/json',
        headers: auth(),
        payload: JSON.stringify({ mimeType: 'application/vnd.google-apps.spreadsheet', name: TEMP_SHEET_NAME_, parents: [folder.getId()] }),
        muteHttpExceptions: true,
      });
      if (copied.getResponseCode() !== 200) { failed('시트로 바꾸기', copied); return null; }
      sheetId = JSON.parse(copied.getContentText()).id || '';
      if (!sheetId) { failed('시트로 바꾸기', copied); return null; }
      return work(sheetId);
    } catch (e) {
      lastError = '엑셀 서식 처리 중 오류: ' + (e && e.message ? e.message : e);
      if (typeof console !== 'undefined') console.error(lastError);
      return null;
    } finally {
      [sheetId, tempId].forEach(function (id) {
        if (id) { try { DriveApp.getFileById(id).setTrashed(true); } catch (e) { /* 이미 없음 */ } }
      });
    }
  }

  // 실패한 까닭을 남긴다(실행 기록과 lastError). 이수증 내용이 아니라 구글의 오류 답만 담는다.
  function failed(step, response) {
    lastError = step + ' 실패: HTTP ' + response.getResponseCode() + ' ' + String(response.getContentText()).slice(0, 300);
    if (typeof console !== 'undefined') console.error(lastError);
    return '';
  }

  return {
    save: function (ownerId, fileName, mimeType, base64) {
      var owner = String(ownerId).replace(/[\/\\]/g, '_');
      return outsideLock(function () {
        var blob = Utilities.newBlob(Utilities.base64Decode(base64), mimeType, fileName);
        return folderFor(['취합함', '이수증', owner]).createFile(blob).getId();
      }, trash);
    },

    // 요청으로 받은 파일과 양식: "취합함/요청/<요청번호_제목>/" 같은, 넘겨받은 경로의 폴더에 둔다.
    saveIn: function (parts, fileName, mimeType, base64) {
      var path = parts.map(function (part) { return String(part).replace(/[\/\\]/g, '_'); });
      return outsideLock(function () {
        var blob = Utilities.newBlob(Utilities.base64Decode(base64), mimeType, fileName);
        return folderFor(path).createFile(blob).getId();
      }, trash);
    },

    extractText: function (fileId) {
      return outsideLock(function () { return convertToText(fileId); });
    },

    // 마지막 글자 뽑기가 실패한 까닭('' 이면 성공). 설치 확인에서 쓴다.
    lastError: function () { return lastError; },

    read: function (fileId) {
      var file = liveFile(fileId);
      if (!file) return null;
      return {
        fileName: file.getName(),
        mimeType: file.getMimeType(),
        base64: Utilities.base64Encode(file.getBlob().getBytes()),
      };
    },

    remove: function (fileId) { trash(fileId); },

    // ── 표 입력 취합의 스프레드시트 ──
    // rows: 글자의 2차원 배열(첫 줄은 머리글). 요청 폴더에 새 스프레드시트를 만들고 번호를 돌려준다.
    tableCreate: function (parts, name, rows) {
      var path = parts.map(function (part) { return String(part).replace(/[\/\\]/g, '_'); });
      return outsideLock(function () {
        var book = SpreadsheetApp.create(name);
        var id = book.getId();
        try {
          writeLines(book.getSheets()[0], 1, rows);
          DriveApp.getFileById(id).moveTo(folderFor(path));
        } catch (e) {
          trash(id);
          throw e;
        }
        return id;
      }, trash);
    },

    // 보이는 값 그대로. 시트가 없거나 휴지통에 있으면 null.
    tableRows: function (id) {
      if (!liveFile(id)) return null;
      try {
        return SpreadsheetApp.openById(String(id)).getSheets()[0].getDataRange().getDisplayValues().map(function (row) {
          return row.map(function (cell) { return String(cell === null || cell === undefined ? '' : cell); });
        });
      } catch (e) {
        return null;
      }
    },

    // changes: [{index, values}] (index는 0부터, 머리글이 0).
    tableSetRows: function (id, changes) {
      var sheet = SpreadsheetApp.openById(String(id)).getSheets()[0];
      changes.forEach(function (change) { writeLines(sheet, change.index + 1, [change.values]); });
      SpreadsheetApp.flush();
    },

    tableAppend: function (id, rows) {
      var sheet = SpreadsheetApp.openById(String(id)).getSheets()[0];
      writeLines(sheet, sheet.getLastRow() + 1, rows);
      SpreadsheetApp.flush();
    },

    size: function (fileId) {
      var file = liveFile(fileId);
      return file ? file.getSize() : -1;
    },

    // entries: [{fileId, name}] -> {base64, missing}. 원래 파일의 이름은 바꾸지 않는다.
    zip: function (entries) {
      return outsideLock(function () {
        var blobs = [];
        var missing = [];
        entries.forEach(function (entry) {
          var file = liveFile(entry.fileId);
          if (file) blobs.push(file.getBlob().setName(entry.name));
          else missing.push(entry.name);
        });
        return { base64: Utilities.base64Encode(Utilities.zip(blobs, 'bundle.zip').getBytes()), missing: missing };
      });
    },

    // 엑셀 첫 시트의 보이는 값(최대 300줄 × 40칸). 못 읽으면 null.
    sheetRows: function (fileName, base64) {
      return outsideLock(function () {
        return withTempSheet(base64, function (sheetId) {
          var values = SpreadsheetApp.openById(sheetId).getSheets()[0].getDataRange().getDisplayValues();
          return values.slice(0, 300).map(function (row) {
            return row.slice(0, 40).map(function (cell) { return String(cell === null || cell === undefined ? '' : cell); });
          });
        });
      });
    },

    // cells: [{row, col, value}] (0부터). 글자로 써넣은 엑셀을 base64로. 실패하면 null.
    sheetFill: function (fileName, base64, cells) {
      return outsideLock(function () {
        return withTempSheet(base64, function (sheetId) {
          var sheet = SpreadsheetApp.openById(sheetId).getSheets()[0];
          cells.forEach(function (cell) {
            // 글자 서식만으로는 =로 시작하는 값이 수식으로 들어간다. 앞에 작은따옴표를 붙여야 글자 그대로 남는다.
            sheet.getRange(cell.row + 1, cell.col + 1).setNumberFormat('@').setValue("'" + String(cell.value));
          });
          SpreadsheetApp.flush();
          var exported = UrlFetchApp.fetch(DRIVE_API_ + encodeURIComponent(sheetId) + '/export?mimeType=' + encodeURIComponent(XLSX_MIME_), {
            method: 'get',
            headers: auth(),
            muteHttpExceptions: true,
          });
          if (exported.getResponseCode() !== 200) { failed('엑셀로 내보내기', exported); return null; }
          return Utilities.base64Encode(exported.getContent());
        });
      });
    },

    // odt(압축 파일)를 풀어 본문(content.xml)을 돌려준다. 풀지 못하면 null. 드라이브에는 아무것도 저장하지 않는다.
    odtContent: function (base64) {
      try {
        var found = null;
        Utilities.unzip(Utilities.newBlob(Utilities.base64Decode(base64), 'application/zip', '공문.zip')).forEach(function (blob) {
          if (blob.getName() === 'content.xml') found = blob.getDataAsString('UTF-8');
        });
        return found;
      } catch (e) {
        return null;
      }
    },

    // hwpx(압축 파일)를 풀어 본문 XML(Contents/section0.xml, section1.xml …)을 차례대로 돌려준다. 풀지 못하면 null.
    // 드라이브에는 아무것도 저장하지 않는다.
    hwpxSections: function (base64) {
      try {
        var found = [];
        Utilities.unzip(Utilities.newBlob(Utilities.base64Decode(base64), 'application/zip', '공문.zip')).forEach(function (blob) {
          var m = /^Contents\/section(\d+)\.xml$/.exec(blob.getName());
          if (m) found.push({ no: parseInt(m[1], 10), xml: blob.getDataAsString('UTF-8') });
        });
        found.sort(function (a, b) { return a.no - b.no; });
        return found.map(function (f) { return f.xml; });
      } catch (e) {
        return null;
      }
    },
  };
}

// ===== gas/ai.js =====
// AI 연결: Claude API 키를 스크립트 속성(비밀 보관함)에만 두고, 공문 읽기 요청을 Claude에 보낸다.
// 키는 여기서만 읽어 요청 머리글에 싣는다. 화면·시트·기록 어디에도 내보내지 않는다.

var CLAUDE_URL_ = 'https://api.anthropic.com/v1/messages';
var CLAUDE_VERSION_ = '2026-10-21';
var CLAUDE_KEY_PROP_ = 'claudeApiKey';

// lock을 넘기면 Claude의 답을 기다리는 동안 잠금을 풀어, 다른 사람의 요청이 기다리지 않게 한다.
function makeClaudeAi(lock) {
  function props() {
    return PropertiesService.getScriptProperties();
  }
  function key() {
    return String(props().getProperty(CLAUDE_KEY_PROP_) || '');
  }
  function post(body) {
    try {
      var response = UrlFetchApp.fetch(CLAUDE_URL_, {
        method: 'post',
        contentType: 'application/json',
        headers: { 'x-api-key': key(), 'anthropic-version': CLAUDE_VERSION_ },
        payload: JSON.stringify(body),
        muteHttpExceptions: true,
      });
      var data = null;
      try { data = JSON.parse(response.getContentText()); } catch (e) { data = null; }
      return { code: response.getResponseCode(), data: data };
    } catch (e) {
      return { code: 0, data: null };
    }
  }
  return {
    hasKey: function () { return key() !== ''; },
    setKey: function (value) { props().setProperty(CLAUDE_KEY_PROP_, String(value)); },
    clearKey: function () { props().deleteProperty(CLAUDE_KEY_PROP_); },
    // { code, data }를 돌려준다. code 0은 연결하지 못함.
    send: function (body) {
      if (key() === '') return { code: 0, data: null };
      if (!lock) return post(body);
      lock.releaseLock();
      var result;
      try {
        result = post(body);
      } finally {
        try {
          lock.waitLock(30000);
        } catch (e) {
          var busy = new Error('잠금을 다시 잡지 못함');
          busy.userMessage = '지금 사용하는 사람이 많습니다. 잠시 뒤 다시 시도해 주세요.';
          throw busy;
        }
      }
      return result;
    },
  };
}

// ===== gas/main.js =====
// 웹앱 입구와 설치용 함수. 이 스크립트는 "취합함 자료" 스프레드시트에 붙어서 돈다.

function jsonOut_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function doGet() {
  return jsonOut_(ok({ service: '취합함' }));
}

function doPost(e) {
  var request;
  try {
    request = JSON.parse(e.postData.contents);
  } catch (err) {
    return jsonOut_(fail('UNKNOWN_ACTION'));
  }
  // 여러 사람이 동시에 써도 시트 줄이 섞이지 않게 한 번에 한 요청만 처리한다.
  var lock = LockService.getScriptLock();
  try {
    lock.waitLock(20000);
  } catch (err) {
    return jsonOut_(fail('SERVER', '지금 사용하는 사람이 많습니다. 잠시 뒤 다시 시도해 주세요.'));
  }
  try {
    // 드라이브에 저장하고 글자를 뽑거나 AI의 답을 기다리는 동안에는 잠금을 잠시 풀었다가 다시 잡는다.
    return jsonOut_(handle(request, makeSheetStore(SpreadsheetApp.getActiveSpreadsheet()), makeGasPlatform(), makeDriveFiles(lock), makeClaudeAi(lock)));
  } finally {
    lock.releaseLock();
  }
}

// 설치 3번: 필요한 탭과 머리글을 만든다. 여러 번 실행해도 안전하다.
function 설치_1_시트준비() {
  ensureTabs(SpreadsheetApp.getActiveSpreadsheet());
}

// 설치 4번: 교직원 탭 2행의 사람을 관리자로 만들고 계정을 발급한다.
function 설치_2_관리자만들기() {
  var spreadsheet = SpreadsheetApp.getActiveSpreadsheet();
  ensureTabs(spreadsheet);
  var store = makeSheetStore(spreadsheet);
  var first = store.readAll('교직원').filter(function (r) { return normalizeId(r['아이디']) !== ''; })[0];
  var alreadyIssued = first && (first['상태'] === '사용' || first['상태'] === '중지');
  if (!first || (!alreadyIssued && !normalizeLast4(first['전화뒷자리']))) {
    throw new Error('교직원 탭 2행에 관리자 이름과 전화뒷자리를 먼저 적어 주세요.');
  }
  store.update('교직원', '아이디', first['아이디'], { '관리자': 'TRUE' });
  if (!alreadyIssued) issueAccounts(store, makeGasPlatform());
}

// 2단계 설치: 드라이브에 파일을 저장하고 글자를 뽑는 권한을 한 번 허용받는다. 확인용 파일은 바로 지운다.
function 설치_3_드라이브권한() {
  var CHECK = '취합함 설치 확인';
  var files = makeDriveFiles();
  var id = files.save('설치확인', '설치확인.txt', 'text/plain', Utilities.base64Encode(CHECK, Utilities.Charset.UTF_8));
  var text = '';
  try {
    text = files.extractText(id);
  } finally {
    files.remove(id);
  }
  if (String(text).indexOf(CHECK) === -1) {
    throw new Error('드라이브에 저장은 되지만 파일에서 글자를 읽지 못했습니다. 이 문구를 개발자에게 그대로 전해 주세요. ' + (files.lastError() || '(읽은 글자가 비어 있음)'));
  }
}

// 2단계-나 설치: 엑셀 서식을 읽고 채우는 권한(다른 스프레드시트를 만들고 여는 권한)을 한 번 허용받는다. 확인용 파일은 바로 지운다.
function 설치_4_엑셀권한() {
  var files = makeDriveFiles();
  var sample = buildXlsx('확인', [['이름', '이수일'], ['확인', '']]);
  var problem = '';
  var rows = files.sheetRows('설치확인.xlsx', sample);
  if (!rows || !rows[0] || String(rows[0][0]).indexOf('이름') === -1) problem = '서식 읽기';
  if (!problem) {
    // 날짜와 =로 시작하는 글자를 적어 보고, 돌려받은 엑셀 속을 열어 글자 그대로 들어갔는지(수식이 되지 않았는지) 본다.
    var filled = files.sheetFill('설치확인.xlsx', sample, [{ row: 1, col: 1, value: '2026-01-01' }, { row: 2, col: 1, value: '=1+1' }]);
    if (!filled) problem = '서식 채우기';
    else {
      var xml = '';
      Utilities.unzip(Utilities.newBlob(Utilities.base64Decode(filled), 'application/zip', '설치확인.zip')).forEach(function (part) {
        if (/^xl\/(worksheets\/|sharedStrings)/.test(part.getName())) xml += part.getDataAsString('UTF-8');
      });
      var wrong = /<f[ >\/]/.test(xml) ? '수식이 들어감' : xml.indexOf('=1+1') === -1 ? '=1+1 글자가 없음' : xml.indexOf('2026-01-01') === -1 ? '날짜 글자가 없음' : '';
      if (wrong) throw new Error('엑셀 서식을 읽거나 채우지 못했습니다. 이 문구를 개발자에게 그대로 전해 주세요. 채운 값 확인 단계: ' + wrong);
    }
  }
  if (!problem) {
    var id = files.save('설치확인', '설치확인.txt', 'text/plain', Utilities.base64Encode('취합함 설치 확인', Utilities.Charset.UTF_8));
    try {
      if (!files.zip([{ fileId: id, name: '확인.txt' }]).base64) problem = '묶기';
    } finally {
      files.remove(id);
    }
  }
  if (problem) {
    throw new Error('엑셀 서식을 읽거나 채우지 못했습니다. 이 문구를 개발자에게 그대로 전해 주세요. ' + problem + ' 단계: ' + (files.lastError() || '(까닭이 남지 않음)'));
  }
}
