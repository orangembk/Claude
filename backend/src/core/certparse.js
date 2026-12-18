// 이수증에서 뽑은 글자를 해석한다. 뽑힌 글자의 줄 순서는 믿을 수 없으므로(항목 이름이 먼저 몰려 나오기도 함)
// 값의 모양으로 찾는다. 생년월일은 읽지 않는다.

var CERT_LABELS_ = '성\\s*명\\s*[:：]|생\\s*년|직\\s*급\\s*[:：]|근\\s*무\\s*기\\s*관|연\\s*수\\s*기\\s*간|연\\s*수\\s*종\\s*류|이\\s*수\\s*시\\s*간|법정의무연수\\s*차|위와\\s*같이';

// 꾸러미 주제 이름 다듬기: 공백을 없애고 뒤에 붙은 시간 표시(숫자, 숫자+시간)를 뗀다.
function normalizeTopic(raw) {
  return String(raw === null || raw === undefined ? '' : raw)
    .normalize('NFC')
    .replace(/\s+/g, '')
    .replace(/\d+(시간)?$/, '');
}

function pad2_(n) {
  return (String(n).length < 2 ? '0' : '') + n;
}

// 과정명: 같은 줄의 값과, 이어지는 줄 하나까지만. 다른 항목(낱말 뒤에 쌍점)이 나오면 멈추고,
// 날짜·주민번호처럼 생긴 것은 버린다. 낯선 양식에서도 연수명 칸에 다른 개인정보가 딸려 가지 않게 하려는 것이다.
function courseNameFrom_(t) {
  var m = /과\s*정\s*명\s*[:：][ \t]*([^\n]*)((?:\n[^\n]*){0,1})/.exec(t);
  if (!m) return '';
  var personal = /\d{6}\s*-\s*\d{7}|\d{2,4}\s*[.\-\/]\s*\d{1,2}\s*[.\-\/]\s*\d{1,2}\s*\.?/g;
  var label = new RegExp('^\\s*(?:' + CERT_LABELS_ + '|[가-힣](?:[ \\t]*[가-힣]){0,7}[ \\t]*[:：])');
  var cutAtLabel = function (line) {
    var at = line.search(new RegExp('\\s(?:' + CERT_LABELS_ + ')'));
    return at === -1 ? line : line.slice(0, at);
  };
  var name = cutAtLabel(m[1]).replace(personal, ' ');
  var next = m[2].replace(/^\n/, '');
  var nextIsValue = next.trim() !== '' && !label.test(next) && !/\d{6}\s*-\s*\d{7}|\d{2,4}\s*[.\-\/]\s*\d{1,2}\s*[.\-\/]\s*\d{1,2}/.test(next) && !/^\s*[가-힣]{2,4}\s*$/.test(next);
  if (nextIsValue) name += ' ' + cutAtLabel(next);
  return name.replace(/\s+/g, ' ').trim().slice(0, 200);
}

function parseCertificateText(text) {
  var out = {
    courseName: '', startDate: '', endDate: '', minutes: null, certNo: '', issuer: '', personName: '',
    isPackage: false, packageYear: null, packageJob: '', topics: [],
  };
  if (typeof text !== 'string' || text === '') return out;
  var t = text.normalize('NFC').replace(/\r/g, '');
  var m;

  m = /제\s*([^\s-]+)\s*-\s*(\d{4})\s*-\s*(\d+)\s*호/.exec(t);
  if (m) out.certNo = m[1] + '-' + m[2] + '-' + m[3];

  // 연수 기간: 띄어쓰기, 한 자리 월·일, 구분 글자(. - /), 물결표 변형을 모두 받는다.
  var D = '(\\d{4})\\s*[.\\-\\/]\\s*(\\d{1,2})\\s*[.\\-\\/]\\s*(\\d{1,2})';
  m = new RegExp(D + '\\s*\\.?\\s*[~∼～\\-–]\\s*' + D).exec(t);
  if (m) {
    out.startDate = m[1] + '-' + pad2_(m[2]) + '-' + pad2_(m[3]);
    out.endDate = m[4] + '-' + pad2_(m[5]) + '-' + pad2_(m[6]);
  }

  m = /이\s*수\s*시\s*간\s*[:：]\s*([^\n]*)/.exec(t);
  if (m) {
    var inParens = /\((\d+)\s*분\)/.exec(m[1]);
    var hours = /(\d+)\s*시간(?:\s*(\d+)\s*분)?/.exec(m[1]);
    if (inParens) out.minutes = parseInt(inParens[1], 10);
    else if (hours) out.minutes = parseInt(hours[1], 10) * 60 + (hours[2] ? parseInt(hours[2], 10) : 0);
  }

  out.courseName = courseNameFrom_(t);

  m = /법정의무연수\s*차([\s\S]*?)(?=위와\s*같이|$)/.exec(t);
  if (m) {
    out.topics = m[1].replace(/\s+/g, '').split(',').map(normalizeTopic).filter(function (x, i, all) {
      return x !== '' && all.indexOf(x) === i;
    });
  }

  var compact = out.courseName.replace(/\s+/g, '');
  if (compact.indexOf('법정의무연수') !== -1 && compact.indexOf('꾸러미') !== -1) {
    out.isPackage = true;
    var year = /(\d{4})년/.exec(compact);
    if (year) out.packageYear = parseInt(year[1], 10);
    else if (out.endDate) out.packageYear = parseInt(out.endDate.slice(0, 4), 10);
    var job = /^\(([^)]+)\)/.exec(compact);
    if (job) out.packageJob = job[1];
  } else {
    out.topics = [];
  }

  m = /성\s*명\s*[:：]\s*([가-힣]{2,5})/.exec(t);
  if (m) out.personName = m[1];

  var issuers = t.match(/[가-힣]+(?: [가-힣]+)*연수원/g);
  if (issuers) out.issuer = issuers[issuers.length - 1];

  return out;
}
