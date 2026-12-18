const test = require('node:test');
const assert = require('node:assert');
const { loadCore, makeMemStore, makePlatform } = require('./helpers.js');
const core = loadCore();
const row = (o) => Object.assign({아이디:'',직종:'교원',부서:'교무부',학년:'',반:'',교원구분:'',관리자:'',전화뒷자리:'',비밀번호:'',상태:'',첫로그인:'',실패횟수:''}, o);
const plain = (x) => JSON.parse(JSON.stringify(x));
const ADMIN_ACTIONS = ['admin.staff.list', 'admin.staff.issue', 'admin.staff.unlock', 'admin.staff.resetPassword', 'admin.staff.deactivate', 'admin.settings.set'];

function setup() {
  const platform = makePlatform({});
  const store = makeMemStore({ 교직원: [
    row({아이디:'김하늘', 전화뒷자리:'0123', 관리자:'TRUE'}),
    row({아이디:'박서연', 전화뒷자리:'4821'}),
    row({아이디:'정다은', 전화뒷자리:'0007'}),
  ], 세션: [], 설정: [{항목:'학교이름', 값:'마천초등학교'}] });
  core.issueAccounts(store, platform);
  const call = (action, token, payload) => core.handle({ action, token, payload }, store, platform);
  const signIn = (name, pw, change) => {
    const token = call('login', undefined, { name, password: pw }).data.token;
    if (change) assert.strictEqual(call('changePassword', token, { currentPassword: pw, newPassword: 'sae-bimil-99' }).ok, true);
    return token;
  };
  return { store, platform, call, admin: signIn('김하늘', '0123', true), staff: signIn('박서연', '4821', true), fresh: signIn('정다은', '0007', false) };
}

test('알 수 없는 action', () => {
  const { store, platform, call } = setup();
  assert.strictEqual(call('nope').error.code, 'UNKNOWN_ACTION');
  assert.strictEqual(core.handle(null, store, platform).error.code, 'UNKNOWN_ACTION');
  assert.strictEqual(core.handle('x', store, platform).error.code, 'UNKNOWN_ACTION');
  assert.strictEqual(call('constructor').error.code, 'UNKNOWN_ACTION');
});
test('토큰이 없으면 AUTH', () => {
  const { call } = setup();
  assert.strictEqual(call('me').error.code, 'AUTH');
  assert.strictEqual(call('admin.staff.list', 'garbage').error.code, 'AUTH');
});
test('비밀번호를 바꾸기 전에는 me·changePassword·logout만 된다', () => {
  const { call, fresh } = setup();
  assert.strictEqual(call('settings.get', fresh).error.code, 'MUST_CHANGE_PASSWORD');
  assert.strictEqual(call('me', fresh).ok, true);
  assert.strictEqual(call('changePassword', fresh, { currentPassword: '0007', newPassword: 'sae-bimil-99' }).ok, true);
  assert.strictEqual(call('settings.get', fresh).ok, true);
});
test('일반 교직원은 admin action을 못 한다', () => {
  const { call, staff } = setup();
  for (const a of ADMIN_ACTIONS) assert.strictEqual(call(a, staff, { id: '김하늘', last4: '1234' }).error.code, 'FORBIDDEN', a);
});
test('관리자는 명단을 보고, 응답에 비밀번호가 없다', () => {
  const { call, admin } = setup();
  const r = call('admin.staff.list', admin);
  assert.strictEqual(r.data.staff.length, 3);
  for (const s of r.data.staff) {
    assert.strictEqual('비밀번호' in s, false);
    assert.strictEqual('tokenHash' in s, false);
  }
});
test('me: 사용자와 학교 이름', () => {
  const { call, admin } = setup();
  const r = call('me', admin);
  assert.strictEqual(r.data.user.id, '김하늘');
  assert.strictEqual(r.data.user.isAdmin, true);
  assert.strictEqual('tokenHash' in r.data.user, false);
  assert.strictEqual(r.data.settings.schoolName, '마천초등학교');
});
test('admin.staff: 자기 자신은 중지할 수 없고 없는 사람은 NOT_FOUND', () => {
  const { call, admin } = setup();
  const self = call('admin.staff.deactivate', admin, { id: ' 김 하늘' });
  assert.strictEqual(self.error.code, 'INVALID');
  assert.strictEqual(self.error.message, '자기 계정은 사용 중지할 수 없습니다.');
  assert.strictEqual(call('admin.staff.deactivate', admin, { id: '없는사람' }).error.code, 'NOT_FOUND');
  assert.strictEqual(call('admin.staff.unlock', admin, { id: '없는사람' }).error.code, 'NOT_FOUND');
  assert.strictEqual(call('admin.staff.resetPassword', admin, { id: '없는사람', last4: '1234' }).error.code, 'NOT_FOUND');
  const bad = call('admin.staff.resetPassword', admin, { id: '박서연', last4: 'abcd' });
  assert.strictEqual(bad.error.code, 'INVALID');
  assert.strictEqual(bad.error.message, '전화 뒷자리는 숫자 4자리여야 합니다.');
  assert.strictEqual(call('admin.staff.resetPassword', admin, { id: '박서연', last4: '12' }).ok, true);
  assert.strictEqual(call('admin.staff.deactivate', admin, { id: '박서연' }).ok, true);
  assert.strictEqual(call('admin.staff.unlock', admin, {}).error.code, 'NOT_FOUND');
});
test('admin.staff.issue: 결과를 돌려준다', () => {
  const { store, call, admin } = setup();
  store.append('교직원', row({아이디:'한지우', 전화뒷자리:'2718'}));
  assert.deepStrictEqual(plain(call('admin.staff.issue', admin).data), { issued: ['한지우'], skipped: [] });
});
test('설정: 기본값, 저장, 검증', () => {
  const { store, call, admin, staff } = setup();
  assert.deepStrictEqual(plain(call('settings.get', staff).data), { schoolName: '마천초등학교', yearStart: '01-01', packagePublic: true, aiEnabled: false, aiModel: 'claude-haiku-5-5' });
  const bad = call('admin.settings.set', admin, { yearStart: '3월' });
  assert.strictEqual(bad.error.code, 'INVALID');
  assert.strictEqual(bad.error.message, '기준 연도 시작일은 03-01처럼 월-일로 적어 주세요.');
  assert.strictEqual(call('admin.settings.set', admin, { yearStart: '13-40' }).error.code, 'INVALID');
  assert.strictEqual(call('admin.settings.set', admin, { schoolName: '  ' }).error.message, '학교 이름을 적어 주세요.');
  const r = call('admin.settings.set', admin, { yearStart: '03-01', aiEnabled: true, packagePublic: false });
  assert.strictEqual(r.data.yearStart, '03-01');
  assert.strictEqual(r.data.aiEnabled, true);
  assert.strictEqual(r.data.packagePublic, false);
  assert.strictEqual(call('settings.get', staff).data.yearStart, '03-01');
  assert.strictEqual(store.tabs.설정.filter((s) => s.항목 === '학교이름').length, 1);
});
test('설정: 허용되지 않은 키는 무시한다', () => {
  const { store, call, admin } = setup();
  assert.strictEqual(call('admin.settings.set', admin, { apiKey: 'x', __proto__: { a: 1 } }).ok, true);
  assert.strictEqual(store.tabs.설정.some((s) => s.항목 === 'apiKey'), false);
});
test('처리 중 예외는 SERVER 오류로 바꾼다', () => {
  const { store, platform, admin } = setup();
  const broken = Object.assign({}, store, { readAll: () => { throw new Error('시트 고장'); } });
  const r = core.handle({ action: 'me', token: admin }, broken, platform);
  assert.strictEqual(r.error.code, 'SERVER');
  assert.strictEqual(r.error.message.includes('시트 고장'), false);
});

// ---- 2단계-가: 이수증과 현황 ----
const { makeMemFiles } = require('./helpers.js');
const CERT_TEXTS = require('./fixtures/cert-texts.js');
const CERT_ACTIONS = ['cert.upload', 'cert.list', 'cert.confirm', 'cert.delete', 'cert.file', 'courses.list', 'status.mine', 'status.package'];
const PDF = { fileName: '이수증.pdf', mimeType: 'application/pdf', base64: Buffer.from('가짜 PDF').toString('base64') };

function setup2() {
  const platform = makePlatform({});
  const files = makeMemFiles();
  const store = makeMemStore({
    교직원: [
      row({아이디:'김하늘', 전화뒷자리:'0123', 관리자:'TRUE'}),
      row({아이디:'박서연', 전화뒷자리:'4821'}),
      row({아이디:'정다은', 전화뒷자리:'0007'}),
      row({아이디:'한지우', 직종:'공무직', 전화뒷자리:'2718'}),
      row({아이디:'오세훈', 직종:'일반직', 전화뒷자리:'3141'}),
      row({아이디:'이준호', 전화뒷자리:''}),
    ],
    세션: [], 설정: [], 필수연수: plain(core.DEFAULT_COURSES), 이수증: [],
  });
  core.issueAccounts(store, platform);
  core.deactivateAccount(store, '오세훈');
  const call = (action, token, payload) => plain(core.handle({ action, token, payload }, store, platform, files));
  const signIn = (name, pw, change) => {
    const token = call('login', undefined, { name, password: pw }).data.token;
    if (change) assert.strictEqual(call('changePassword', token, { currentPassword: pw, newPassword: 'sae-bimil-99' }).ok, true);
    return token;
  };
  const s = { store, platform, files, call, admin: signIn('김하늘', '0123', true), staff: signIn('박서연', '4821', true), fresh: signIn('정다은', '0007', false) };
  s.uploadAndConfirm = (token, text, patch) => {
    files.setText(text);
    const cert = call('cert.upload', token, PDF).data.cert;
    const r = call('cert.confirm', token, Object.assign({}, cert, patch || {}));
    assert.strictEqual(r.ok, true, JSON.stringify(r));
    return r.data.cert;
  };
  return s;
}

test('로그인 없이 cert.* / status.* 는 AUTH', () => {
  const { call } = setup2();
  CERT_ACTIONS.forEach((a) => assert.strictEqual(call(a).error.code, 'AUTH', a));
});
test('첫 비밀번호 변경 전에는 MUST_CHANGE_PASSWORD', () => {
  const { call, fresh } = setup2();
  CERT_ACTIONS.forEach((a) => assert.strictEqual(call(a, fresh).error.code, 'MUST_CHANGE_PASSWORD', a));
});
test('올리고 → 확인하고 → status.mine에 이수로 보인다', () => {
  const s = setup2();
  s.files.setText(CERT_TEXTS.SCRAMBLED_2026);
  const up = s.call('cert.upload', s.staff, PDF);
  assert.strictEqual(up.ok, true);
  assert.strictEqual(up.data.read, true);
  assert.strictEqual(s.call('status.mine', s.staff).data.package.state, '미이수');
  assert.strictEqual(s.call('cert.confirm', s.staff, up.data.cert).ok, true);
  const mine = s.call('status.mine', s.staff);
  assert.deepStrictEqual(mine.data.period, { year: 2026, from: '2026-01-01', to: '2026-12-31', label: '2026년' });
  assert.deepStrictEqual(mine.data.years, [2026, 2025, 2024]);
  assert.deepStrictEqual(mine.data.package, { state: '이수', done: 16, total: 16, missing: [], date: '2026-03-22' });
  assert.strictEqual(mine.data.rows.length, 16);
  assert.deepStrictEqual(mine.data.rows[0], { course: '긴급복지', state: '이수', date: '2026-03-22', minutes: 1500, via: '꾸러미', total: null, need: null });
  assert.deepStrictEqual(s.call('cert.list', s.staff).data.certs.map((c) => c.confirmed), [true]);
  assert.deepStrictEqual(s.call('cert.list', s.admin).data.certs, []);
  assert.deepStrictEqual(s.call('cert.file', s.staff, { id: up.data.cert.id }).data, PDF);
  assert.deepStrictEqual(s.call('cert.delete', s.staff, { id: up.data.cert.id }), { ok: true, data: {} });
  assert.strictEqual(s.call('status.mine', s.staff).data.package.state, '미이수');
});
test('courses.list: 내 직종에 해당하는지 함께 알려 준다', () => {
  const s = setup2();
  const r = s.call('courses.list', s.staff);
  assert.strictEqual(r.data.courses.length, 16);
  assert.deepStrictEqual(r.data.courses[0], { name: '긴급복지', inPackage: true, applies: true });
});
test('status.package: 모두에게 이름과 이수 여부만 보인다', () => {
  const s = setup2();
  s.uploadAndConfirm(s.admin, CERT_TEXTS.SCRAMBLED_2026);
  s.uploadAndConfirm(s.staff, CERT_TEXTS.SCRAMBLED_2025, { endDate: '2026-07-15', startDate: '' });
  const r = s.call('status.package', s.staff);
  assert.strictEqual(r.ok, true);
  assert.strictEqual(r.data.public, true);
  assert.deepStrictEqual(r.data.years, [2026, 2025, 2024]);
  assert.deepStrictEqual(r.data.rows, [
    { id: '김하늘', jobType: '교원', state: '이수', date: '2026-03-22' },
    { id: '박서연', jobType: '교원', state: '이수 · 빠진 연수 1개', date: '2026-07-15' },
    { id: '정다은', jobType: '교원', state: '미이수', date: '' },
    { id: '한지우', jobType: '공무직', state: '해당 없음', date: '' },
  ]);
  const text = JSON.stringify(r);
  ['가상교연', '이수증.pdf', 'missing', '4대폭력', 'minutes', 'certNo'].forEach((w) => assert.ok(!text.includes(w), w));
});
test('꾸러미 현황을 비공개로 바꾸면 일반 교직원은 FORBIDDEN, 관리자는 본다', () => {
  const s = setup2();
  assert.strictEqual(s.call('admin.settings.set', s.admin, { packagePublic: false }).ok, true);
  assert.deepStrictEqual(s.call('status.package', s.staff), { ok: false, error: { code: 'FORBIDDEN', message: '법정꾸러미 현황은 관리자만 볼 수 있게 설정되어 있습니다.' } });
  const r = s.call('status.package', s.admin);
  assert.strictEqual(r.ok, true);
  assert.strictEqual(r.data.public, false);
  assert.strictEqual(r.data.rows.length, 4);
});
test('다른 사람의 cert.file / cert.confirm / cert.delete 는 NOT_FOUND', () => {
  const s = setup2();
  const cert = s.uploadAndConfirm(s.staff, CERT_TEXTS.PLAIN_COURSE);
  const before = plain(s.store.tabs.이수증);
  assert.strictEqual(s.call('cert.file', s.admin, { id: cert.id }).error.code, 'NOT_FOUND');
  assert.strictEqual(s.call('cert.confirm', s.admin, Object.assign({}, cert, { courseName: '바꿈' })).error.code, 'NOT_FOUND');
  assert.strictEqual(s.call('cert.delete', s.admin, { id: cert.id }).error.code, 'NOT_FOUND');
  assert.deepStrictEqual(plain(s.store.tabs.이수증), before);
  assert.strictEqual(Object.keys(s.files.items).length, 1);
});
test('year: 2025를 주면 그해 이수증으로 판정한다', () => {
  const s = setup2();
  s.uploadAndConfirm(s.staff, CERT_TEXTS.SCRAMBLED_2025);
  assert.strictEqual(s.call('status.mine', s.staff).data.package.state, '미이수');
  const r = s.call('status.mine', s.staff, { year: 2025 });
  assert.strictEqual(r.data.period.label, '2025년');
  assert.strictEqual(r.data.package.state, '이수 · 빠진 연수 1개');
  assert.deepStrictEqual(r.data.package.missing, ['4대폭력']);
  assert.strictEqual(s.call('status.mine', s.staff, { year: '2025' }).data.period.year, 2025);
  assert.strictEqual(s.call('status.package', s.staff, { year: 2025 }).data.rows[1].state, '이수 · 빠진 연수 1개');
  assert.strictEqual(s.call('status.mine', s.staff, { year: 'abc' }).data.period.year, 2026);
});
test('year: 1999는 INVALID', () => {
  const s = setup2();
  const bad = { ok: false, error: { code: 'INVALID', message: '볼 수 있는 연도가 아닙니다.' } };
  assert.deepStrictEqual(s.call('status.mine', s.staff, { year: 1999 }), bad);
  assert.deepStrictEqual(s.call('status.package', s.staff, { year: 2027 }), bad);
  assert.deepStrictEqual(s.call('status.package', s.staff, { year: 2023 }), bad);
});
test('기준 연도 시작이 03-01이면 학년도로 판정한다', () => {
  const s = setup2();
  s.call('admin.settings.set', s.admin, { yearStart: '03-01' });
  s.platform.setNow(new Date('2027-02-10T00:00:00Z'));
  const token = s.call('login', undefined, { name: '박서연', password: 'sae-bimil-99' }).data.token;
  const r = s.call('status.mine', token);
  assert.deepStrictEqual(r.data.period, { year: 2026, from: '2026-03-01', to: '2027-02-28', label: '2026학년도' });
});
test('files 없이 부른 1단계 action은 그대로 돈다', () => {
  const s = setup2();
  const r = core.handle({ action: 'me', token: s.staff }, s.store, s.platform);
  assert.strictEqual(r.ok, true);
  assert.strictEqual(core.handle({ action: 'settings.get', token: s.staff }, s.store, s.platform).ok, true);
});
test('이수증 응답에는 주제마다 이어지는 연수 이름이 함께 온다', () => {
  const s = setup2();
  s.files.setText(CERT_TEXTS.VISUAL_2024);
  const up = s.call('cert.upload', s.staff, PDF).data.cert;
  assert.strictEqual(up.topicCourses.length, up.topics.length);
  const pairs = Object.fromEntries(up.topics.map((t, i) => [t, up.topicCourses[i]]));
  assert.strictEqual(pairs['4대폭력예방'], '4대폭력');
  assert.strictEqual(pairs['다문화'], '다문화교육');
  assert.strictEqual(pairs['통일의식'], '');
  assert.deepStrictEqual(s.call('cert.list', s.staff).data.certs[0].topicCourses, up.topicCourses);
  const saved = s.call('cert.confirm', s.staff, Object.assign({}, up, { topics: ['인성', '통일의식'] })).data.cert;
  assert.deepStrictEqual(saved.topicCourses, ['인성', '']);
});
test('status.mine: 확인하지 않은 내 이수증 수를 함께 알려 준다', () => {
  const s = setup2();
  assert.strictEqual(s.call('status.mine', s.staff).data.unconfirmed, 0);
  s.files.setText(CERT_TEXTS.PLAIN_COURSE);
  s.call('cert.upload', s.staff, PDF);
  s.call('cert.upload', s.admin, PDF);
  s.uploadAndConfirm(s.staff, CERT_TEXTS.SCRAMBLED_2026);
  assert.strictEqual(s.call('status.mine', s.staff).data.unconfirmed, 1);
  assert.strictEqual(s.call('status.mine', s.staff, { year: 2024 }).data.unconfirmed, 1);
});

// ---- 연수 현황(꾸러미 밖 연수)과 연수 목록 관리 ----
const EXTRA = { 이름: '학교안전교육', 대상직종: '전체', 주기: '3', 필요시간: '900', 찾는낱말: '학교안전', 꾸러미: '' };
let certSeq = 0;
const certRow = (o) => Object.assign({ 번호: 'x' + (++certSeq), 아이디: '박서연', 연수명: '학교안전교육 직무연수', 시작일: '', 이수일: '2026-05-01', 시간: '600', 이수번호: 'S-1', 꾸러미: '', 꾸러미연도: '', 주제: '', 연결연수: '학교안전교육', 파일: 'f', 파일이름: '이수증.pdf', 파일종류: 'application/pdf', 올린때: '', 확인: 'TRUE' }, o);

test('status.courses: 꾸러미 밖 연수의 전 교직원 현황(이수 여부·이수일·시간만)', () => {
  const s = setup2();
  s.store.append('필수연수', EXTRA);
  s.store.append('이수증', certRow({}));
  s.store.append('이수증', certRow({ 아이디: '한지우', 이수일: '2025-05-01', 시간: '300' }));
  s.store.append('이수증', certRow({ 아이디: '한지우', 이수일: '2026-06-01', 시간: '600' }));
  const r = s.call('status.courses', s.staff);
  assert.strictEqual(r.ok, true, JSON.stringify(r));
  assert.strictEqual(r.data.public, true);
  assert.deepStrictEqual(r.data.years, [2026, 2025, 2024]);
  assert.deepStrictEqual(r.data.courses, [{ name: '학교안전교육', cycleYears: 3, minutes: 900 }]);
  assert.deepStrictEqual(r.data.rows, [
    { id: '김하늘', jobType: '교원', cells: [{ state: '미이수', date: '', total: null }] },
    { id: '박서연', jobType: '교원', cells: [{ state: '시간 부족', date: '2026-05-01', total: 600 }] },
    { id: '정다은', jobType: '교원', cells: [{ state: '미이수', date: '', total: null }] },
    { id: '한지우', jobType: '공무직', cells: [{ state: '이수', date: '2026-06-01', total: 900 }] },
  ]);
  const text = JSON.stringify(r);
  ['S-1', '이수증.pdf', '직무연수', 'certNo', 'certId'].forEach((w) => assert.ok(!text.includes(w), w));
});
test('status.courses: 꾸러미 밖 연수가 없으면 빈 목록', () => {
  const s = setup2();
  const r = s.call('status.courses', s.staff);
  assert.deepStrictEqual(r.data.courses, []);
  assert.deepStrictEqual(r.data.rows, []);
});
test('status.courses: 비공개 설정이면 일반 교직원은 FORBIDDEN, 관리자는 본다', () => {
  const s = setup2();
  s.store.append('필수연수', EXTRA);
  s.call('admin.settings.set', s.admin, { packagePublic: false });
  assert.deepStrictEqual(s.call('status.courses', s.staff), { ok: false, error: { code: 'FORBIDDEN', message: '연수 현황은 관리자만 볼 수 있게 설정되어 있습니다.' } });
  assert.strictEqual(s.call('status.courses', s.admin).data.public, false);
  assert.strictEqual(s.call('status.courses', s.admin, { year: 1999 }).error.code, 'INVALID');
});
test('status.mine: 시간 부족과 더한 시간을 알려 준다', () => {
  const s = setup2();
  s.store.append('필수연수', EXTRA);
  s.store.append('이수증', certRow({}));
  const row = s.call('status.mine', s.staff).data.rows.find((x) => x.course === '학교안전교육');
  assert.deepStrictEqual(row, { course: '학교안전교육', state: '시간 부족', date: '2026-05-01', minutes: 600, via: '개별', total: 600, need: 900 });
});

const COURSE_ADMIN = ['admin.courses.list', 'admin.courses.save', 'admin.courses.delete'];
test('admin.courses.*: 관리자만', () => {
  const s = setup2();
  COURSE_ADMIN.forEach((a) => {
    assert.strictEqual(s.call(a).error.code, 'AUTH', a);
    assert.strictEqual(s.call(a, s.staff, {}).error.code, 'FORBIDDEN', a);
  });
});
test('admin.courses.list: 연수 목록과 직종 목록', () => {
  const s = setup2();
  s.store.append('필수연수', EXTRA);
  const r = s.call('admin.courses.list', s.admin);
  assert.strictEqual(r.data.courses.length, 17);
  assert.deepStrictEqual(r.data.courses[16], { name: '학교안전교육', jobs: '전체', cycleYears: 3, minutes: 900, keywords: ['학교안전'], inPackage: false });
  assert.deepStrictEqual(r.data.jobTypes, ['교원', '공무직', '일반직']);
});
test('admin.courses.save: 새 연수를 더하고, 이미 올린 이수증을 이름으로 잇는다', () => {
  const s = setup2();
  s.store.append('이수증', certRow({ 번호: 'old1', 연결연수: '' }));
  s.store.append('이수증', certRow({ 번호: 'old2', 연결연수: '', 연수명: '독서 교육' }));
  const r = s.call('admin.courses.save', s.admin, { original: '', name: ' 학교안전교육 ', jobs: ['교원', '공무직'], cycleYears: 3, hours: 15, keywords: '학교안전, 안전교육', inPackage: false });
  assert.strictEqual(r.ok, true, JSON.stringify(r));
  assert.deepStrictEqual(r.data.courses[16], { name: '학교안전교육', jobs: ['교원', '공무직'], cycleYears: 3, minutes: 900, keywords: ['학교안전', '안전교육'], inPackage: false });
  assert.deepStrictEqual(s.store.tabs.필수연수[16], { 이름: '학교안전교육', 대상직종: '교원,공무직', 주기: '3', 필요시간: '900', 찾는낱말: '학교안전,안전교육', 꾸러미: '' });
  assert.strictEqual(s.store.tabs.이수증.find((c) => c.번호 === 'old1').연결연수, '학교안전교육');
  assert.strictEqual(s.store.tabs.이수증.find((c) => c.번호 === 'old2').연결연수, '');
});
test('admin.courses.save: 고치기 — 이름을 바꾸면 이어진 이수증도 따라간다', () => {
  const s = setup2();
  s.store.append('필수연수', EXTRA);
  s.store.append('이수증', certRow({ 번호: 'k1' }));
  const r = s.call('admin.courses.save', s.admin, { original: '학교안전교육', name: '학교 안전교육', jobs: '전체', cycleYears: 1, hours: '', keywords: '', inPackage: false });
  assert.strictEqual(r.ok, true, JSON.stringify(r));
  assert.strictEqual(r.data.courses.length, 17);
  assert.deepStrictEqual(r.data.courses[16], { name: '학교 안전교육', jobs: '전체', cycleYears: 1, minutes: null, keywords: ['학교 안전교육'], inPackage: false });
  assert.strictEqual(s.store.tabs.이수증.find((c) => c.번호 === 'k1').연결연수, '학교 안전교육');
});
test('admin.courses.save: 잘못된 값은 INVALID', () => {
  const s = setup2();
  const base = { original: '', name: '학교안전교육', jobs: '전체', cycleYears: 1, hours: '', keywords: '', inPackage: false };
  const bad = (patch, message) => {
    const r = s.call('admin.courses.save', s.admin, Object.assign({}, base, patch));
    assert.deepStrictEqual(r, { ok: false, error: { code: 'INVALID', message } }, JSON.stringify(patch));
  };
  bad({ name: ' ' }, '연수 이름을 적어 주세요.');
  bad({ name: '가'.repeat(31) }, '연수 이름은 30자 이하로 적어 주세요.');
  bad({ name: '안전,보건' }, '연수 이름에는 쉼표를 쓸 수 없습니다.');
  bad({ name: '인성' }, '같은 이름의 연수가 이미 있습니다.');
  bad({ jobs: [] }, '대상 직종을 하나 이상 골라 주세요.');
  bad({ cycleYears: 0 }, '주기는 1년부터 10년까지 정할 수 있습니다.');
  bad({ cycleYears: 11 }, '주기는 1년부터 10년까지 정할 수 있습니다.');
  bad({ hours: -1 }, '필요 시간은 비워 두거나 0보다 큰 숫자로 적어 주세요.');
  bad({ hours: '열다섯' }, '필요 시간은 비워 두거나 0보다 큰 숫자로 적어 주세요.');
  bad({ keywords: '안' }, '찾는 낱말은 두 글자 이상으로 적어 주세요.');
  bad({ original: '없는연수' }, '고치려는 연수를 찾지 못했습니다. 화면을 새로 고쳐 주세요.');
  assert.strictEqual(s.store.tabs.필수연수.length, 16);
});
test('admin.courses.delete: 지우면 이어진 이수증의 연결도 풀린다', () => {
  const s = setup2();
  s.store.append('필수연수', EXTRA);
  s.store.append('이수증', certRow({ 번호: 'd1' }));
  assert.strictEqual(s.call('admin.courses.delete', s.admin, { name: '없는연수' }).error.code, 'NOT_FOUND');
  const r = s.call('admin.courses.delete', s.admin, { name: '학교안전교육' });
  assert.strictEqual(r.ok, true);
  assert.strictEqual(r.data.courses.length, 16);
  assert.strictEqual(s.store.tabs.이수증.find((c) => c.번호 === 'd1').연결연수, '');
});
