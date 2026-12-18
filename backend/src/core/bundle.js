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
  var requestRow = findRequest_(store, user, id);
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
