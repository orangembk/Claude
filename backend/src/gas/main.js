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
