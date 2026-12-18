// 취합 요청: 만들기, 목록, 대상 고치기, 마감, 삭제. 결과는 만든 사람과 관리자만 본다.

var TAB_REQUESTS = '요청';
var TAB_TARGETS = '요청대상';
var TAB_ACCESS = '열람기록';
var REQUEST_NOT_FOUND_ = '요청을 찾을 수 없습니다.';
var NO_TARGETS_ = '대상자가 한 명도 없습니다. 대상 조건을 확인해 주세요.';

function todayKst_(now) {
  return ymd_(now.getTime() + 9 * 3600 * 1000);
}

function parseJson_(text) {
  try {
    var value = JSON.parse(String(text || ''));
    return value !== null && typeof value === 'object' ? value : {};
  } catch (e) {
    return {};
  }
}

function surveyOf_(row) {
  var s = parseJson_(row['설정']);
  var course = text_(s.course, 100);
  var keyword = text_(s.keyword, 30);
  var minutes = parseInt(s.minutes, 10);
  // minutes: 낱말 조사의 필요 시간(분). 없으면 null.
  return { course: course, keyword: keyword, from: text_(s.from, 10), to: text_(s.to, 10), label: course || keyword, minutes: course === '' && minutes > 0 ? minutes : null };
}

function toRequest(row, targetCount) {
  var out = {
    id: String(row['번호'] || ''),
    kind: String(row['종류'] || ''),
    title: String(row['제목'] || ''),
    notice: String(row['안내'] || ''),
    maker: normalizeId(row['만든이']),
    createdAt: String(row['만든때'] || ''),
    due: String(row['기한'] || ''),
    cond: cleanCond(parseJson_(row['대상조건'])),
    survey: surveyOf_(row),
    copies: toBool(row['사본']),
    reason: String(row['사유'] || ''),
    status: row['상태'] === '마감' ? '마감' : '진행',
    targetCount: targetCount,
  };
  if (out.kind === '파일') {
    var setup = fileSetupOf_(row);
    out.file = { max: setup.max, formName: setup.form ? setup.form.fileName : '' };
  }
  if (out.kind === '표') out.table = publicTableSetup_(tableSetupOf_(row));
  return out;
}

// 만든 사람이나 관리자가 보는 연수 조사 줄. 다른 종류의 요청이면 없는 것처럼 답한다.
function findSurvey_(store, user, id) {
  var row = findRequest_(store, user, id);
  return row && row['종류'] === '연수' ? row : null;
}

// 만든 사람이나 관리자에게만 줄을 돌려준다. 그 밖에는 없는 것처럼 답한다.
function findRequest_(store, user, id) {
  var key = String(id === null || id === undefined ? '' : id);
  if (key === '') return null;
  var row = store.readAll(TAB_REQUESTS).filter(function (r) { return String(r['번호']) === key; })[0];
  if (!row) return null;
  return user.isAdmin || normalizeId(row['만든이']) === user.id ? row : null;
}

function targetIdsOf_(store, requestId) {
  var out = [];
  store.readAll(TAB_TARGETS).forEach(function (r) {
    if (String(r['요청']) === String(requestId)) out.push(normalizeId(r['아이디']));
  });
  return out;
}

function targetCounts_(store) {
  var counts = {};
  store.readAll(TAB_TARGETS).forEach(function (r) { counts[r['요청']] = (counts[r['요청']] || 0) + 1; });
  return counts;
}

function requestOptions(store, platform) {
  var staff = listStaff(store, platform.now());
  var options = targetOptions(staff);
  options.classes = studentClasses_(store, staff);
  var yearStart = getSettings(store).yearStart;
  var period = periodOf(yearStart, currentYear(yearStart, platform.now()));
  options.courses = listCourses(store).map(function (c) { return c.name; });
  options.period = { from: period.from, to: period.to };
  return ok(options);
}

function previewTargets(store, platform, payload) {
  return ok({ ids: resolveTargets(listStaff(store, platform.now()), cleanCond(payload.cond)) });
}

// 연수 조사 설정을 다듬는다. 잘못되면 {error: 문구}.
function cleanSurvey_(store, raw) {
  var s = raw !== null && typeof raw === 'object' ? raw : {};
  var course = text_(s.course, 100);
  var keyword = text_(s.keyword, 100);
  if ((course === '') === (keyword === '')) return { error: '확인할 연수를 고르거나 낱말을 적어 주세요.' };
  if (course !== '' && !listCourses(store).some(function (c) { return c.name === course; })) {
    return { error: '고른 연수가 기준표에 없습니다. 다시 골라 주세요.' };
  }
  if (keyword !== '' && (keyword.replace(/\s+/g, '').length < 2 || keyword.length > 30)) return { error: '낱말은 2자 이상 30자 이하로 적어 주세요.' };
  var from = text_(s.from, 10);
  var to = text_(s.to, 10);
  if (!isRealDate_(from) || !isRealDate_(to) || from > to) {
    return { error: '이수 기간을 2026-01-01처럼 적고, 시작이 끝보다 뒤가 되지 않게 해 주세요.' };
  }
  var value = { course: course, keyword: keyword, from: from, to: to };
  var hoursText = text_(s.hours, 20);
  if (keyword !== '' && hoursText !== '') {
    var hours = Number(hoursText);
    if (!(hours > 0 && hours <= 1000)) return { error: '필요 시간은 비워 두거나 0보다 큰 숫자로 적어 주세요.' };
    value.minutes = Math.round(hours * 60);
  }
  return { value: value };
}

function createRequest(store, platform, user, payload, files) {
  var kind = payload.kind;
  if (kind !== '연수' && kind !== '파일' && kind !== '표') return fail('INVALID', '아직 준비 중인 종류입니다.');
  var title = text_(payload.title, 101);
  if (title === '' || title.length > 100) return fail('INVALID', '제목을 100자 안으로 적어 주세요.');
  var notice = String(payload.notice === null || payload.notice === undefined ? '' : payload.notice).normalize('NFC').trim();
  if (notice.length > 2000) return fail('INVALID', '안내문은 2000자까지 적을 수 있습니다.');
  var due = text_(payload.due, 10);
  if (!isRealDate_(due) || due < todayKst_(platform.now())) return fail('INVALID', '기한은 오늘 이후 날짜로 골라 주세요.');
  var survey = kind === '연수' ? cleanSurvey_(store, payload.survey) : { value: {} };
  if (survey.error) return fail('INVALID', survey.error);
  var copies = kind === '연수' && payload.copies === true;
  var reason = copies ? text_(payload.reason, 201) : '';
  if (copies && (reason.length < 5 || reason.length > 200)) return fail('INVALID', '이수증 사본을 받으려면 사유를 5자 이상 200자 이하로 적어 주세요.');
  var staff = listStaff(store, platform.now());
  var table = kind === '표' ? cleanTable_(payload.table, staff, store) : null;
  if (table && table.error) return fail('INVALID', table.error);
  // 미리 넣은 줄을 채우는 표는 줄의 담당자가 곧 대상이다.
  var cond = table && table.rows ? cleanCond({ jobTypes: ['\u0000'], add: tableOwners_(table.rows) }) : cleanCond(payload.cond);
  var ids = resolveTargets(staff, cond);
  if (ids.length === 0) return fail('INVALID', NO_TARGETS_);

  var requestId = platform.randomHex(6);
  var setup = survey;
  if (kind === '파일') {
    // 다른 값이 모두 맞은 뒤에 양식 파일을 보관한다.
    setup = prepareFileRequest_(files, requestId, title, payload.file);
    if (setup.error) return fail('INVALID', setup.error);
  }
  if (kind === '표') setup = prepareTableRequest_(files, requestId, title, table, ids);
  var row = {
    '번호': requestId, '종류': kind, '제목': title, '안내': notice, '만든이': user.id,
    '만든때': platform.now().toISOString(), '기한': due, '대상조건': JSON.stringify(cond), '설정': JSON.stringify(setup.value),
    '사본': copies ? 'TRUE' : 'FALSE', '사유': reason, '상태': '진행',
  };
  store.append(TAB_REQUESTS, row);
  appendRows_(store, TAB_TARGETS, ids.map(function (id) { return { '요청': row['번호'], '아이디': id, '상태': '', '제출때': '' }; }));
  return ok({ request: toRequest(row, ids.length) });
}

function listRequests(store, user, all) {
  var counts = targetCounts_(store);
  var out = [];
  store.readAll(TAB_REQUESTS).forEach(function (row) {
    if (!(all === true && user.isAdmin) && normalizeId(row['만든이']) !== user.id) return;
    out.push(toRequest(row, counts[row['번호']] || 0));
  });
  out.sort(function (a, b) { return a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : 0; });
  return ok({ requests: out });
}

function getRequest(store, user, id) {
  var row = findRequest_(store, user, id);
  if (!row) return fail('NOT_FOUND', REQUEST_NOT_FOUND_);
  var ids = targetIdsOf_(store, row['번호']);
  return ok({ request: toRequest(row, ids.length), targets: ids });
}

function setRequestTargets(store, platform, user, payload, files) {
  var row = findRequest_(store, user, payload.id);
  if (!row) return fail('NOT_FOUND', REQUEST_NOT_FOUND_);
  if (row['상태'] === '마감') return fail('INVALID', '마감한 요청은 고칠 수 없습니다.');
  var tableMode = row['종류'] === '표' ? tableSetupOf_(row).mode : '';
  if (tableMode === '학생') return fail('INVALID', '학생 취합 요청은 대상을 고칠 수 없습니다. 삭제하고 다시 만들어 주세요.');
  if (tableMode === '미리') return fail('INVALID', '미리 넣은 줄을 채우는 요청은 대상을 고칠 수 없습니다. 삭제하고 다시 만들어 주세요.');
  // 지금 쓸 수 있는 사람만, 명단 순서로.
  var ids = resolveTargets(listStaff(store, platform.now()), cleanCond({ jobTypes: ['\u0000'], add: payload.ids }));
  if (ids.length === 0) return fail('INVALID', NO_TARGETS_);
  store.remove(TAB_TARGETS, '요청', row['번호']);
  appendRows_(store, TAB_TARGETS, ids.map(function (id) { return { '요청': row['번호'], '아이디': id, '상태': '', '제출때': '' }; }));
  if (row['종류'] === '표') addTableTargets_(files, row, ids);
  return ok({ request: toRequest(row, ids.length) });
}

function closeRequest(store, user, id) {
  var row = findRequest_(store, user, id);
  if (!row) return fail('NOT_FOUND', REQUEST_NOT_FOUND_);
  store.update(TAB_REQUESTS, '번호', row['번호'], { '상태': '마감' });
  return ok({});
}

// 받은 기록(열람기록)은 요청을 지워도 남긴다.
function deleteRequest(store, user, id, files) {
  var row = findRequest_(store, user, id);
  if (!row) return fail('NOT_FOUND', REQUEST_NOT_FOUND_);
  if (row['종류'] === '파일') removeFileRequestData_(store, files, row);
  if (row['종류'] === '표') removeTableRequestData_(files, row);
  store.remove(TAB_TARGETS, '요청', row['번호']);
  store.remove(TAB_REQUESTS, '번호', row['번호']);
  return ok({});
}
