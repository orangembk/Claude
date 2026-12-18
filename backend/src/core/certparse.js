// 이수증에서 뽑은 글자를 해석한다. 뽑힌 글자의 줄 순서는 믿을 수 없으므로(항목 이름이 먼저 몰려 나오기도 함)
// 값의 모양으로 찾는다. 생년월일은 읽지 않는다.

var CERT_LABELS_ = '성\\s*명\\s*:|생\\s*년|직\\s*급\\s*:|근\\s*무\\s*기\\s*관|연\\s*수\\s*기\\s*간|연\\s*수\\s*종\\s*류|이\\s*수\\s*시\\s*간|법정의무연수\\s*차|위와\\s*같이';

// 꾸러미 주제 이름 다듬기: 공백을 없애고 뒤에 붙은 시간 표시(숫자, 숫자+시간)를 뗀다.
function normalizeTopic(raw) {
  return String(raw === null || raw === undefined ? '' : raw)
    .normalize('NFC')
    .replace(/\s+/g, '')
    .replace(/\d+(시간)?$/, '');
}

function parseCertificateText(text) {
  var out = {
    courseName: '', startDate: '', endDate: '', minutes: null, certNo: '', issuer: '', personName: '',
    isPackage: false, packageYear: null, packageJob: '', topics: [],
  };
  if (typeof text !== 'string' || text === '') return out;
  var t = text.normalize('NFC').replace(/\r/g, '');
  var m;

  m = /제\s*(\S+-\d{4}-\d+)\s*호/.exec(t);
  if (m) out.certNo = m[1];

  m = /(\d{4})\.(\d{2})\.(\d{2})\.?\s*~\s*(\d{4})\.(\d{2})\.(\d{2})/.exec(t);
  if (m) {
    out.startDate = m[1] + '-' + m[2] + '-' + m[3];
    out.endDate = m[4] + '-' + m[5] + '-' + m[6];
  }

  m = /이\s*수\s*시\s*간\s*:\s*([^\n]*)/.exec(t);
  if (m) {
    var inParens = /\((\d+)\s*분\)/.exec(m[1]);
    var hours = /(\d+)\s*시간(?:\s*(\d+)\s*분)?/.exec(m[1]);
    if (inParens) out.minutes = parseInt(inParens[1], 10);
    else if (hours) out.minutes = parseInt(hours[1], 10) * 60 + (hours[2] ? parseInt(hours[2], 10) : 0);
  }

  m = new RegExp('과\\s*정\\s*명\\s*:\\s*([\\s\\S]*?)\\s*(?=' + CERT_LABELS_ + '|$)').exec(t);
  if (m) out.courseName = m[1].replace(/\s+/g, ' ').trim().slice(0, 200);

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

  m = /성\s*명\s*:\s*([가-힣]{2,5})/.exec(t);
  if (m) out.personName = m[1];

  var issuers = t.match(/[가-힣]+(?: [가-힣]+)*연수원/g);
  if (issuers) out.issuer = issuers[issuers.length - 1];

  return out;
}
