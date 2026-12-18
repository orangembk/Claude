// 필수연수 기준표. "필수연수" 탭을 관리자가 직접 고치므로 너그럽게 읽는다.

var TAB_COURSES = '필수연수';

// 2026년 교원 법정꾸러미 이수증에 적힌 16개 주제. 다른 직종의 대상 여부는 관리자가 시트에서 정한다.
var DEFAULT_COURSES = [
  ['긴급복지', '긴급복지'], ['장애인식', '장애인식,장애인인식'], ['장애인학대', '장애인학대'], ['부정청탁', '부정청탁,청탁금지'],
  ['부패방지', '부패방지,청렴'], ['정보공개', '정보공개'], ['감염병예방', '감염병'], ['공직자안보', '공직자안보,안보'],
  ['인성', '인성'], ['교육활동침해', '교육활동침해,교권'], ['아동학대', '아동학대'], ['학교폭력', '학교폭력'],
  ['다문화교육', '다문화'], ['적극행정', '적극행정'], ['이해충돌방지', '이해충돌'],
  ['4대폭력', '4대폭력,성희롱,성폭력,성매매,가정폭력'],
].map(function (pair) {
  return { '이름': pair[0], '대상직종': '교원', '주기': '1', '필요시간': '', '찾는낱말': pair[1], '꾸러미': 'TRUE' };
});

function splitList_(value) {
  return String(value === null || value === undefined ? '' : value).split(',')
    .map(function (x) { return x.normalize('NFC').trim(); })
    .filter(function (x) { return x !== ''; });
}

function listCourses(store) {
  var out = [];
  store.readAll(TAB_COURSES).forEach(function (r) {
    var name = String(r['이름'] || '').normalize('NFC').trim();
    if (name === '') return;
    var jobs = splitList_(r['대상직종']);
    var cycle = parseInt(r['주기'], 10);
    var minutes = parseInt(r['필요시간'], 10);
    var keywords = splitList_(r['찾는낱말']);
    out.push({
      name: name,
      jobs: jobs.indexOf('전체') !== -1 ? '전체' : jobs,
      cycleYears: cycle >= 1 ? cycle : 1,
      minutes: minutes > 0 ? minutes : null,
      keywords: keywords.length ? keywords : [name],
      inPackage: toBool(r['꾸러미']),
    });
  });
  return out;
}

function courseAppliesTo(course, jobType) {
  if (course.jobs === '전체') return true;
  return course.jobs.indexOf(String(jobType || '').trim()) !== -1;
}

// 주제(또는 연수명)에 어떤 연수의 낱말이 들어 있으면 그 연수. 여럿이면 가장 긴 낱말이 맞은 연수.
function matchTopic(courses, topic) {
  var text = normalizeTopic(topic);
  var best = '';
  var bestLength = 1; // 한 글자 낱말은 쓰지 않는다
  // 연수 이름과 똑같으면 낱말을 볼 것 없이 그 연수다(화면에서 연수 이름으로 저장한 주제).
  for (var i = 0; i < courses.length; i++) {
    if (text !== '' && normalizeTopic(courses[i].name) === text) return courses[i].name;
  }
  courses.forEach(function (course) {
    course.keywords.forEach(function (raw) {
      var keyword = raw.replace(/\s+/g, '');
      if (keyword.length > bestLength && text.indexOf(keyword) !== -1) {
        best = course.name;
        bestLength = keyword.length;
      }
    });
  });
  return best;
}

// 연수명으로 필수연수 찾기. 꾸러미 주제와 달리 문장이므로, 세 글자 이하 낱말은 띄어 쓴 한 덩어리 안에서만 찾는다
// ("개인 성장"을 "인성"으로, "방안 보고서"를 "안보"로 잘못 잇지 않게). 네 글자 이상은 띄어쓰기를 무시하고 찾는다.
function matchCourseName(courses, courseName) {
  var raw = String(courseName === null || courseName === undefined ? '' : courseName).normalize('NFC');
  var words = raw.split(/\s+/);
  var joined = raw.replace(/\s+/g, '');
  var best = '';
  var bestLength = 1;
  courses.forEach(function (course) {
    course.keywords.forEach(function (rawKeyword) {
      var keyword = rawKeyword.replace(/\s+/g, '');
      if (keyword.length <= bestLength) return;
      var hit = keyword.length >= 4
        ? joined.indexOf(keyword) !== -1
        : words.some(function (w) { return w.indexOf(keyword) !== -1; });
      if (hit) { best = course.name; bestLength = keyword.length; }
    });
  });
  return best;
}
