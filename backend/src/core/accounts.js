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
