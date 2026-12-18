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
