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
