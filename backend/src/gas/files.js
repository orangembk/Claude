// Files 구현: 관리자 구글 드라이브의 "취합함/이수증/<아이디>/" 폴더에 둔다. 공유 설정은 건드리지 않는다(비공개 그대로).
// 글자 뽑기는 파일을 구글 문서로 바꾼 사본을 만들어 글자만 받고, 사본은 바로 휴지통으로 보낸다.

var DRIVE_API_ = 'https://www.googleapis.com/drive/v3/files/';
var TEMP_DOC_NAME_ = '임시-글자뽑기';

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
  };
}
