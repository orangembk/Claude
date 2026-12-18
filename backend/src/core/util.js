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
