// 취합 대상 계산. 구분(직종·부서·학년·교원 구분) 안에서는 "고른 것 중 하나라도", 구분끼리는 "모두 만족".

var COND_KEYS_ = ['jobTypes', 'depts', 'grades', 'roles'];
var COND_MAX_ = 50;
// 더하기·빼기에 적는 사람 수. 큰 학교에서도 잘리지 않게 넉넉히 둔다.
var COND_IDS_MAX_ = 2000;

function condList_(value, asId) {
  var out = [];
  if (Object.prototype.toString.call(value) !== '[object Array]') return out;
  value.forEach(function (item) {
    if (item === null || item === undefined || out.length >= (asId ? COND_IDS_MAX_ : COND_MAX_)) return;
    var text = asId ? normalizeId(item) : String(item).normalize('NFC').trim();
    if (text !== '' && out.indexOf(text) === -1) out.push(text);
  });
  return out;
}

function cleanCond(raw) {
  var src = raw !== null && typeof raw === 'object' ? raw : {};
  return {
    jobTypes: condList_(src.jobTypes), depts: condList_(src.depts), grades: condList_(src.grades), roles: condList_(src.roles),
    add: condList_(src.add, true), remove: condList_(src.remove, true),
  };
}

function isActiveStaff_(person) {
  return person.status !== '사용 중지' && person.status !== '미발급';
}

function condField_(key) {
  return { jobTypes: 'jobType', depts: 'dept', grades: 'grade', roles: 'role' }[key];
}

function resolveTargets(staff, cond) {
  var out = [];
  staff.forEach(function (person) {
    if (!isActiveStaff_(person) || cond.remove.indexOf(person.id) !== -1) return;
    var matches = COND_KEYS_.every(function (key) {
      return cond[key].length === 0 || cond[key].indexOf(String(person[condField_(key)] || '').trim()) !== -1;
    });
    if (matches || cond.add.indexOf(person.id) !== -1) out.push(person.id);
  });
  return out;
}

function targetOptions(staff) {
  var out = { jobTypes: [], depts: [], grades: [], roles: [], staff: [] };
  staff.forEach(function (person) {
    if (!isActiveStaff_(person)) return;
    COND_KEYS_.forEach(function (key) {
      var value = String(person[condField_(key)] || '').trim();
      if (value !== '' && out[key].indexOf(value) === -1) out[key].push(value);
    });
    out.staff.push({ id: person.id, jobType: person.jobType, dept: person.dept, grade: person.grade, role: person.role });
  });
  out.grades.sort(function (a, b) { return (parseInt(a, 10) || 0) - (parseInt(b, 10) || 0) || (a < b ? -1 : 1); });
  return out;
}
