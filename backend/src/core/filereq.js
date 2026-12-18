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
