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
  '설정': [['학교이름', '마천초등학교'], ['기준연도시작', '01-01'], ['꾸러미공개', 'TRUE'], ['AI사용', 'FALSE'], ['AI모델', 'claude-haiku-5-5']],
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
