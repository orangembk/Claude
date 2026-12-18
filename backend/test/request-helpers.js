// 요청 관련 시험이 함께 쓰는 준비물: 가짜 교직원 여섯 명, 로그인, 조사 만들기.
const assert = require('node:assert');
const { loadCore, makeMemStore, makePlatform, makeMemFiles, makeMemAi } = require('./helpers.js');
const core = loadCore();
const plain = (x) => JSON.parse(JSON.stringify(x));
const person = (id, job, dept, grade, role, last4, admin) => ({ 아이디: id, 직종: job, 부서: dept, 학년: grade, 반: '', 교원구분: role, 관리자: admin ? 'TRUE' : '', 전화뒷자리: last4, 비밀번호: '', 상태: '', 첫로그인: '', 실패횟수: '', 잠긴때: '' });
const T2026 = '긴급복지,장애인식,장애인학대,부정청탁,부패방지,정보공개,감염병예방,공직자안보,인성,교육활동침해,아동학대,학교폭력,다문화교육,적극행정,이해충돌방지,4대폭력';
let seq = 0;
const cert = (o) => Object.assign({ 번호: 'c' + (++seq), 아이디: '김하늘', 연수명: '', 시작일: '', 이수일: '2026-03-22', 시간: '', 이수번호: '', 발급기관: '', 꾸러미: '', 꾸러미연도: '', 주제: '', 연결연수: '', 파일: '', 파일이름: '', 파일종류: '', 올린때: '', 확인: 'TRUE' }, o);

function setup() {
  const platform = makePlatform({ now: new Date('2026-12-18T03:00:00.000Z') });
  const files = makeMemFiles();
  const ai = makeMemAi();
  const store = makeMemStore({
    교직원: [
      person('김하늘', '교원', '교무부', '3', '담임', '0123', true), person('박서연', '교원', '교무부', '', '비교과', '4821'),
      person('이준호', '교원', '교무부', '', '전담', '5550'), person('정다은', '교원', '교무부', '1', '담임', '0007'),
      person('오세훈', '일반직', '행정실', '', '', '3141'), person('한지우', '공무직', '행정실', '', '', '2718'),
    ],
    세션: [], 설정: [{ 항목: '학교이름', 값: '마천초등학교' }], 직종: [], 필수연수: plain(core.DEFAULT_COURSES), 이수증: [], 요청: [], 요청대상: [], 열람기록: [],
  });
  core.issueAccounts(store, platform);
  const call = (action, token, payload) => plain(core.handle({ action, token, payload }, store, platform, files, ai));
  const last4 = { 김하늘: '0123', 박서연: '4821', 이준호: '5550', 정다은: '0007', 오세훈: '3141', 한지우: '2718' };
  let tokens = {};
  const changed = {};
  const as = (name) => {
    if (!tokens[name]) {
      const token = call('login', undefined, { name, password: changed[name] ? 'sae-bimil-99' : last4[name] }).data.token;
      if (!changed[name]) assert.strictEqual(call('changePassword', token, { currentPassword: last4[name], newPassword: 'sae-bimil-99' }).ok, true);
      changed[name] = true;
      tokens[name] = token;
    }
    return tokens[name];
  };
  // 시각을 옮긴다. 로그인은 12시간 뒤 끝나므로 다시 로그인하게 한다.
  const goTo = (iso) => { platform.setNow(new Date(iso)); tokens = {}; };
  const SURVEY = { kind: '연수', title: '2026 아동학대 예방교육 이수 조사', notice: '', due: '2026-12-24', cond: { jobTypes: ['교원'] }, survey: { course: '아동학대', from: '2026-01-01', to: '2026-12-31' } };
  const make = (over, who) => call('request.create', as(who || '박서연'), Object.assign({}, SURVEY, over || {}));
  // 이수증 줄을 넣고, file이 있으면 파일도 보관함에 넣어 잇는다.
  const addCert = (o, fileBase64) => {
    const row = cert(o);
    if (fileBase64 !== undefined) {
      row['파일'] = files.save(row['아이디'], row['파일이름'] || '이수증.pdf', 'application/pdf', fileBase64);
      row['파일이름'] = row['파일이름'] || '이수증.pdf';
      row['파일종류'] = 'application/pdf';
    }
    store.append('이수증', row);
    return row;
  };
  return { store, platform, files, ai, call, as, make, addCert, goTo, SURVEY };
}

module.exports = { core, plain, setup, cert, T2026 };
