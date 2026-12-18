// 기준 기간과 이수 판정. 이수증은 시트 줄 모양 그대로 받는다. 날짜는 YYYY-MM-DD 글자라 글자 비교로 앞뒤를 가린다.

function ymd_(ms) {
  var d = new Date(ms);
  var p = function (n) { return (n < 10 ? '0' : '') + n; };
  return d.getUTCFullYear() + '-' + p(d.getUTCMonth() + 1) + '-' + p(d.getUTCDate());
}

function startParts_(yearStart) {
  var m = /^(\d{2})-(\d{2})$/.exec(String(yearStart || ''));
  return m ? { month: parseInt(m[1], 10), day: parseInt(m[2], 10) } : { month: 1, day: 1 };
}

// 기준 연도 year의 기간. 시작일이 01-01이 아니면 학년도로 부른다.
function periodOf(yearStart, year) {
  var s = startParts_(yearStart);
  var from = Date.UTC(year, s.month - 1, s.day);
  var next = Date.UTC(year + 1, s.month - 1, s.day);
  return {
    year: year,
    from: ymd_(from),
    to: ymd_(next - 86400000),
    label: year + (s.month === 1 && s.day === 1 ? '년' : '학년도'),
  };
}

// 지금(한국 시각)이 속한 기준 연도.
function currentYear(yearStart, now) {
  var today = ymd_(now.getTime() + 9 * 3600 * 1000);
  var year = parseInt(today.slice(0, 4), 10);
  return today >= periodOf(yearStart, year).from ? year : year - 1;
}

function shiftYears_(ymd, years) {
  return (parseInt(ymd.slice(0, 4), 10) + years) + ymd.slice(4);
}

function certIsUsable_(row, person, from, to) {
  if (normalizeId(row['아이디']) !== person.id || !toBool(row['확인'])) return false;
  var date = String(row['이수일'] || '');
  return /^\d{4}-\d{2}-\d{2}$/.test(date) && date >= from && date <= to;
}

function certCovers_(row, course) {
  if (toBool(row['꾸러미'])) {
    return String(row['주제'] || '').split(',').some(function (topic) {
      return matchTopic([course], topic) === course.name;
    });
  }
  return String(row['연결연수'] || '').trim() === course.name;
}

// 필요시간이 있는 연수는 주기 안에 받은 개별 이수증의 시간을 더해서 본다(여러 해에 나눠 듣는 연수).
// 꾸러미 이수증이 덮는 연수와, 시간을 알 수 없는 이수증이 낀 경우는 시간을 따지지 않고 이수로 본다.
function judgeCourse(course, certRows, person, period) {
  var result = { state: '미이수', date: '', minutes: null, certNo: '', via: '', certId: '', total: null, need: null };
  if (!courseAppliesTo(course, person.jobType)) {
    result.state = '해당 없음';
    return result;
  }
  result.need = course.minutes;
  var from = shiftYears_(period.from, -(course.cycleYears - 1));
  var best = null;
  var byPackage = false;
  var unknown = false;
  var sum = 0;
  certRows.forEach(function (row) {
    if (!certIsUsable_(row, person, from, period.to) || !certCovers_(row, course)) return;
    if (!best || row['이수일'] > best['이수일']) best = row;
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
  if (course.minutes !== null && !byPackage && !unknown) {
    result.total = sum;
    if (sum < course.minutes) result.state = '시간 부족';
  }
  return result;
}

// 꾸러미 밖 연수의 전 교직원 현황. 남에게 보이는 것은 이수 여부·이수일·더한 시간뿐이다.
function coursesStatus(courses, certRows, staff, period) {
  var extra = courses.filter(function (c) { return !c.inPackage; });
  var rows = [];
  if (extra.length) {
    staff.forEach(function (person) {
      if (person.status === '사용 중지' || person.status === '미발급') return;
      rows.push({
        id: person.id,
        jobType: person.jobType,
        cells: extra.map(function (course) {
          var j = judgeCourse(course, certRows, person, period);
          return { state: j.state, date: j.date, total: j.total };
        }),
      });
    });
  }
  return {
    courses: extra.map(function (c) { return { name: c.name, cycleYears: c.cycleYears, minutes: c.minutes }; }),
    rows: rows,
  };
}

// 본인 직종에 해당하는 연수만, 기준표 순서로.
function myStatus(courses, certRows, person, period) {
  var out = [];
  courses.forEach(function (course) {
    if (!courseAppliesTo(course, person.jobType)) return;
    var j = judgeCourse(course, certRows, person, period);
    j.course = course.name;
    out.push(j);
  });
  return out;
}

function packageStatus(courses, certRows, person, period) {
  var mine = courses.filter(function (c) { return c.inPackage && courseAppliesTo(c, person.jobType); });
  var out = { state: '해당 없음', done: 0, total: mine.length, missing: [], date: '' };
  if (mine.length === 0) return out;
  mine.forEach(function (course) {
    if (judgeCourse(course, certRows, person, period).state === '이수') out.done++;
    else out.missing.push(course.name);
  });
  certRows.forEach(function (row) {
    if (toBool(row['꾸러미']) && certIsUsable_(row, person, period.from, period.to) && row['이수일'] > out.date) out.date = row['이수일'];
  });
  if (out.done === out.total) out.state = '이수';
  else if (out.date !== '') out.state = '이수 · 빠진 연수 ' + out.missing.length + '개';
  else if (out.done > 0) out.state = '일부 이수 (' + out.done + '/' + out.total + ')';
  else out.state = '미이수';
  return out;
}
