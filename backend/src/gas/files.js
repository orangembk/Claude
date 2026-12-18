// Files 구현: 관리자 구글 드라이브의 "취합함/이수증/<아이디>/" 폴더에 둔다. 공유 설정은 건드리지 않는다(비공개 그대로).
// 글자 뽑기는 파일을 구글 문서로 바꾼 사본을 만들어 글자만 받고, 사본은 바로 휴지통으로 보낸다.

var DRIVE_API_ = 'https://www.googleapis.com/drive/v3/files/';
var TEMP_DOC_NAME_ = '임시-글자뽑기';

// 만들 때는 구글 서비스를 건드리지 않는다(로그인 같은 요청은 드라이브 없이 돈다).
function makeDriveFiles() {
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

  return {
    save: function (ownerId, fileName, mimeType, base64) {
      var owner = String(ownerId).replace(/[\/\\]/g, '_');
      var blob = Utilities.newBlob(Utilities.base64Decode(base64), mimeType, fileName);
      return folderFor(['취합함', '이수증', owner]).createFile(blob).getId();
    },

    extractText: function (fileId) {
      var docId = '';
      try {
        var copied = UrlFetchApp.fetch(DRIVE_API_ + encodeURIComponent(fileId) + '/copy?ocrLanguage=ko', {
          method: 'post',
          contentType: 'application/json',
          headers: auth(),
          payload: JSON.stringify({ mimeType: 'application/vnd.google-apps.document', name: TEMP_DOC_NAME_ }),
          muteHttpExceptions: true,
        });
        if (copied.getResponseCode() !== 200) return '';
        docId = JSON.parse(copied.getContentText()).id || '';
        if (!docId) return '';
        var exported = UrlFetchApp.fetch(DRIVE_API_ + encodeURIComponent(docId) + '/export?mimeType=' + encodeURIComponent('text/plain'), {
          method: 'get',
          headers: auth(),
          muteHttpExceptions: true,
        });
        if (exported.getResponseCode() !== 200) return '';
        return String(exported.getContentText()).replace(/^\uFEFF/, '');
      } catch (e) {
        return '';
      } finally {
        if (docId) {
          try { DriveApp.getFileById(docId).setTrashed(true); } catch (e) { /* 이미 없음 */ }
        }
      }
    },

    read: function (fileId) {
      var file = liveFile(fileId);
      if (!file) return null;
      return {
        fileName: file.getName(),
        mimeType: file.getMimeType(),
        base64: Utilities.base64Encode(file.getBlob().getBytes()),
      };
    },

    remove: function (fileId) {
      var file = liveFile(fileId);
      if (file) file.setTrashed(true);
    },
  };
}
