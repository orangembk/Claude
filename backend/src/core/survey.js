// 연수 이수 조사: 요청의 대상자마다 쌓인 이수증에서 이수 여부를 찾는다. 볼 때마다 새로 계산한다.

function squash_(text) {
  return String(text === null || text === undefined ? '' : text).normalize('NFC').replace(/\s+/g, '').toLowerCase();
}

// 낱말로 찾는 조사. 연수명이나 꾸러미 주제에 낱말이 들어 있는 이수증 가운데 가장 늦은 것.
// need(분)가 있으면 기간 안 개별 이수증의 시간을 더해서 모자라면 '시간 부족'. 꾸러미 이수증이 맞거나
// 시간을 모르는 이수증이 끼면 시간을 따지지 않는다. certIds는 판정에 쓰인 이수증들(묶음에 넣을 것).
function judgeKeyword(keyword, certRows, person, period, need) {
  var result = { state: '미이수', date: '', minutes: null, certNo: '', via: '', certId: '', total: null, certIds: [] };
  var needle = squash_(keyword);
  if (needle.length < 2) return result;
  var best = null;
  var hits = [];
  var byPackage = false;
  var unknown = false;
  var sum = 0;
  certRows.forEach(function (row) {
    if (!certIsUsable_(row, person, period.from, period.to)) return;
    var inName = squash_(row['연수명']).indexOf(needle) !== -1;
    var inTopics = toBool(row['꾸러미']) && squash_(row['주제']).indexOf(needle) !== -1;
    if (!inName && !inTopics) return;
    if (!best || row['이수일'] > best['이수일']) best = row;
    hits.push(row);
    if (toBool(row['꾸러미'])) { byPackage = true; return; }
    var m = parseInt(row['시간'], 10);
    if (m >= 0) sum += m;
    else unknown = true;
  });
  if (!best) return result;
  var minutes = parseInt(best['시간'], 10);
  result.state = '이수';
  result.date = best['이수일'];
  result.minutes = minutes >= 0 ? minutes : null;
  result.certNo = String(best['이수번호'] || '');
  result.via = toBool(best['꾸러미']) ? '꾸러미' : '개별';
  result.certId = String(best['번호'] || '');
  result.certIds = [result.certId];
  if (need > 0 && !byPackage && !unknown) {
    result.total = sum;
    if (sum < need) result.state = '시간 부족';
    hits.sort(function (x, y) { return x['이수일'] < y['이수일'] ? -1 : x['이수일'] > y['이수일'] ? 1 : 0; });
    result.certIds = hits.map(function (row) { return String(row['번호'] || ''); });
  }
  return result;
}

// 한 사람의 판정. survey는 {course, keyword, from, to}.
function judgeSurvey_(survey, course, certRows, person) {
  var period = { from: survey.from, to: survey.to };
  if (survey.course !== '') {
    // 기준표에서 지워진 연수는 이름을 낱말 삼아 찾는다.
    return course ? judgeCourse(course, certRows, person, period) : judgeKeyword(survey.course, certRows, person, period);
  }
  return judgeKeyword(survey.keyword, certRows, person, period, survey.minutes);
}

// 대상 순서대로 한 줄씩. certId는 묶음을 만들 때만 쓰고 화면으로는 보내지 않는다.
function surveyRows(store, platform, requestRow) {
  var survey = surveyOf_(requestRow);
  var course = listCourses(store).filter(function (c) { return c.name === survey.course; })[0] || null;
  var certRows = store.readAll(TAB_CERTS);
  var fileOf = {};
  certRows.forEach(function (r) { fileOf[String(r['번호'])] = String(r['파일'] || ''); });
  var staff = {};
  listStaff(store, platform.now()).forEach(function (p) { staff[p.id] = p; });

  return targetIdsOf_(store, requestRow['번호']).map(function (id) {
    var person = staff[id];
    var row = { id: id, jobType: '', dept: '', grade: '', state: '명단에 없음', date: '', minutes: null, total: null, certNo: '', via: '', hasFile: false, certId: '', certIds: [] };
    if (!person) return row;
    row.jobType = person.jobType;
    row.dept = person.dept;
    row.grade = person.grade;
    if (person.status === '사용 중지' || person.status === '미발급') {
      row.state = '사용 중지';
      return row;
    }
    var j = judgeSurvey_(survey, course, certRows, person);
    row.state = j.state;
    row.date = j.date;
    // 시간을 더한 판정이면 시간 칸에는 더한 시간을 싣는다(엑셀·서식에도 그대로 나간다).
    row.total = j.total === undefined ? null : j.total;
    row.minutes = row.total !== null ? row.total : j.minutes;
    row.certNo = j.certNo;
    row.via = j.via;
    row.certId = j.certId;
    row.certIds = j.certIds || (j.certId !== '' ? [j.certId] : []);
    row.hasFile = j.certId !== '' && !!fileOf[j.certId];
    return row;
  });
}

function countsInSurvey_(row) {
  return row.state === '이수' || row.state === '미이수' || row.state === '시간 부족';
}

function publicSurveyRow_(row) {
  return { id: row.id, jobType: row.jobType, dept: row.dept, grade: row.grade, state: row.state, date: row.date, minutes: row.minutes, total: row.total, certNo: row.certNo, via: row.via, hasFile: row.hasFile };
}

function requestResult(store, platform, user, id, files) {
  var requestRow = findRequest_(store, user, id);
  if (!requestRow) return fail('NOT_FOUND', REQUEST_NOT_FOUND_);
  if (requestRow['종류'] === '파일') return fileResult(store, platform, requestRow);
  if (requestRow['종류'] === '표') return tableResult(store, platform, files, requestRow);
  var rows = surveyRows(store, platform, requestRow);
  return ok({
    request: toRequest(requestRow, rows.length),
    rows: rows.map(publicSurveyRow_),
    summary: {
      done: rows.filter(function (r) { return r.state === '이수'; }).length,
      total: rows.filter(countsInSurvey_).length,
    },
  });
}

// 내가 대상인 진행 중 요청. 기한 빠른 순.
function requestInbox(store, platform, user, files) {
  var mine = {};
  store.readAll(TAB_TARGETS).forEach(function (r) { if (normalizeId(r['아이디']) === user.id) mine[r['요청']] = true; });
  var today = todayKst_(platform.now());
  var courses = listCourses(store);
  var certRows = null;
  var items = [];
  store.readAll(TAB_REQUESTS).forEach(function (row) {
    if (!mine[row['번호']] || row['상태'] === '마감') return;
    if (row['종류'] === '파일') { items.push(fileInboxItem_(store, row, user, today)); return; }
    if (row['종류'] === '표') { var tableItem = tableInboxItem_(files, row, user, today); if (tableItem) items.push(tableItem); return; }
    if (row['종류'] !== '연수') return;
    if (certRows === null) certRows = store.readAll(TAB_CERTS);
    var survey = surveyOf_(row);
    var course = courses.filter(function (c) { return c.name === survey.course; })[0] || null;
    var j = judgeSurvey_(survey, course, certRows, user);
    items.push({
      id: String(row['번호']), title: String(row['제목'] || ''), notice: String(row['안내'] || ''), maker: normalizeId(row['만든이']),
      due: String(row['기한'] || ''), late: String(row['기한'] || '') < today, kind: '연수', label: survey.label, state: j.state, date: j.date,
      total: j.total === undefined ? null : j.total, need: survey.minutes,
    });
  });
  items.sort(function (a, b) { return a.due < b.due ? -1 : a.due > b.due ? 1 : 0; });
  return ok({ items: items });
}
