const test = require('node:test');
const assert = require('node:assert');
const { loadCore, makeMemStore, makePlatform, makeMemFiles } = require('./helpers.js');
const T = require('./fixtures/cert-texts.js');
const core = loadCore();
const plain = (x) => JSON.parse(JSON.stringify(x));

const kim = { id: '김하늘', jobType: '교원', isAdmin: true };
const park = { id: '박서연', jobType: '교원', isAdmin: false };
const PDF = { fileName: '이수증.pdf', mimeType: 'application/pdf', base64: Buffer.from('가짜 PDF 내용').toString('base64') };

function setup() {
  const store = makeMemStore({ 필수연수: plain(core.DEFAULT_COURSES), 이수증: [] });
  const platform = makePlatform({});
  const files = makeMemFiles();
  let minute = 0;
  const upload = (user, text, file) => {
    platform.setNow(new Date(Date.UTC(2026, 11, 18, 0, minute++)));
    files.setText(text);
    return plain(core.uploadCertificate(store, platform, files, user, file || PDF));
  };
  const confirmBody = (cert, patch) => Object.assign({
    id: cert.id, courseName: cert.courseName, startDate: cert.startDate, endDate: cert.endDate, minutes: cert.minutes,
    certNo: cert.certNo, issuer: cert.issuer, isPackage: cert.isPackage, packageYear: cert.packageYear, topics: cert.topics, course: cert.course,
  }, patch || {});
  const confirm = (user, cert, patch) => plain(core.confirmCertificate(store, user, confirmBody(cert, patch)));
  return { store, platform, files, upload, confirm, rows: () => store.tabs.이수증 };
}

test('올리면 읽은 값이 미확인으로 저장된다', () => {
  const s = setup();
  const r = s.upload(kim, T.SCRAMBLED_2026);
  assert.strictEqual(r.ok, true);
  const cert = r.data.cert;
  assert.strictEqual(cert.isPackage, true);
  assert.strictEqual(cert.topics.length, 16);
  assert.strictEqual(cert.confirmed, false);
  assert.strictEqual(cert.packageYear, 2026);
  assert.strictEqual(cert.minutes, 1500);
  assert.strictEqual(cert.endDate, '2026-03-22');
  assert.strictEqual(cert.certNo, '가상교연-2026-000001');
  assert.strictEqual(cert.fileName, '이수증.pdf');
  assert.strictEqual(cert.uploadedAt, '2026-12-18T00:00:00.000Z');
  assert.strictEqual(r.data.read, true);
  assert.strictEqual(r.data.nameMismatch, false);
  assert.strictEqual(s.rows().length, 1);
  assert.strictEqual(s.rows()[0].아이디, '김하늘');
  assert.strictEqual(s.rows()[0].확인, 'FALSE');
  assert.strictEqual(s.rows()[0].번호, cert.id);
  assert.match(cert.id, /^[0-9a-f]{16}$/);
  assert.strictEqual(Object.keys(s.files.items).length, 1);
  assert.strictEqual(s.files.items[s.rows()[0].파일].ownerId, '김하늘');
});
test('시트에 생년월일과 글자 원문이 남지 않는다', () => {
  const s = setup();
  s.upload(kim, T.SCRAMBLED_2026);
  const all = Object.values(s.rows()[0]).join('|');
  assert.ok(!all.includes('90.01.01'));
  assert.ok(!all.includes('증명합니다'));
  assert.ok(!all.includes('교사'));
});
test('글자를 못 읽어도 저장된다', () => {
  const s = setup();
  const r = s.upload(kim, '');
  assert.strictEqual(r.ok, true);
  assert.strictEqual(r.data.read, false);
  assert.deepStrictEqual(r.data.cert, Object.assign({}, r.data.cert, {
    courseName: '', startDate: '', endDate: '', minutes: null, certNo: '', issuer: '', isPackage: false, packageYear: null, topics: [], course: '', confirmed: false,
  }));
  s.files.failExtract();
  const r2 = s.upload(kim, T.SCRAMBLED_2026);
  assert.strictEqual(r2.ok, true);
  assert.strictEqual(r2.data.read, false);
  assert.strictEqual(r2.data.cert.courseName, '');
  const r3 = s.upload(kim, T.GARBAGE);
  assert.strictEqual(r3.data.read, false);
  assert.strictEqual(s.rows().length, 3);
  assert.strictEqual(Object.keys(s.files.items).length, 3);
});
test('글자 뽑기가 글자가 아닌 것을 돌려줘도 저장된다', () => {
  const s = setup();
  const r = s.upload(kim, null);
  assert.strictEqual(r.ok, true);
  assert.strictEqual(r.data.read, false);
});
test('일반 연수는 필수연수에 이어진다', () => {
  const s = setup();
  const cert = s.upload(kim, T.PLAIN_COURSE).data.cert;
  assert.strictEqual(cert.isPackage, false);
  assert.strictEqual(cert.course, '학교폭력');
  assert.strictEqual(cert.minutes, 900);
  assert.deepStrictEqual(cert.topics, []);
});
test('다른 사람 이름의 이수증은 알려 준다', () => {
  const s = setup();
  // 이름은 화면 순서로 뽑힌 글자에서만 읽힌다(뒤섞인 글자에서는 이름을 읽지 못해 알리지 않는다).
  const r = s.upload(park, T.VISUAL_2024);
  assert.strictEqual(r.ok, true);
  assert.strictEqual(r.data.nameMismatch, true);
  assert.strictEqual(s.upload(kim, T.VISUAL_2024).data.nameMismatch, false);
  assert.strictEqual(s.upload(park, T.SCRAMBLED_2026).data.nameMismatch, false);
  assert.strictEqual(s.rows()[0].아이디, '박서연');
});
test('형식·크기·빈 파일 거절', () => {
  const s = setup();
  const bad = (file, message) => {
    const r = s.upload(kim, T.SCRAMBLED_2026, Object.assign({}, PDF, file));
    assert.deepStrictEqual(r, { ok: false, error: { code: 'INVALID', message } });
  };
  bad({ mimeType: 'text/plain' }, 'PDF, JPG, PNG 파일만 올릴 수 있습니다.');
  bad({ mimeType: undefined }, 'PDF, JPG, PNG 파일만 올릴 수 있습니다.');
  bad({ base64: Buffer.alloc(10 * 1024 * 1024 + 1).toString('base64') }, '파일이 10MB보다 큽니다. 더 작은 파일로 올려 주세요.');
  bad({ base64: '' }, '파일 내용이 비어 있습니다. 다시 골라 주세요.');
  bad({ base64: undefined }, '파일 내용이 비어 있습니다. 다시 골라 주세요.');
  bad({ base64: '한글은 base64가 아니다' }, '파일 내용이 비어 있습니다. 다시 골라 주세요.');
  assert.strictEqual(s.rows().length, 0);
  assert.strictEqual(Object.keys(s.files.items).length, 0);
});
test('딱 10MB인 파일과 사진은 받는다', () => {
  const s = setup();
  assert.strictEqual(s.upload(kim, '', Object.assign({}, PDF, { base64: Buffer.alloc(10 * 1024 * 1024).toString('base64') })).ok, true);
  assert.strictEqual(s.upload(kim, '', { fileName: 'a.jpg', mimeType: 'image/jpeg', base64: 'AAAA' }).ok, true);
  assert.strictEqual(s.upload(kim, '', { fileName: 'a.png', mimeType: 'image/png', base64: 'AAA=' }).ok, true);
});
test('파일 이름은 100자로 자르고 경로 글자를 바꾼다', () => {
  const s = setup();
  const cert = s.upload(kim, '', Object.assign({}, PDF, { fileName: '../a\\b/' + '가'.repeat(200) })).data.cert;
  assert.strictEqual(cert.fileName.length, 100);
  assert.ok(cert.fileName.startsWith('.._a_b_가'));
  assert.strictEqual(s.upload(kim, '', Object.assign({}, PDF, { fileName: undefined })).data.cert.fileName, '이수증');
});
test('확인하면 고친 값이 저장되고 판정에 쓰인다', () => {
  const s = setup();
  const cert = s.upload(kim, T.SCRAMBLED_2026).data.cert;
  const courses = core.listCourses(s.store);
  const period = core.periodOf('01-01', 2026);
  assert.strictEqual(core.packageStatus(courses, s.store.readAll('이수증'), kim, period).state, '미이수');
  const r = s.confirm(kim, cert, { issuer: ' 가상 연수원 ', minutes: '1500' });
  assert.strictEqual(r.ok, true);
  assert.strictEqual(r.data.cert.confirmed, true);
  assert.strictEqual(r.data.cert.issuer, '가상 연수원');
  assert.strictEqual(r.data.cert.minutes, 1500);
  assert.strictEqual(s.rows()[0].확인, 'TRUE');
  assert.strictEqual(s.rows()[0].발급기관, '가상 연수원');
  assert.strictEqual(core.packageStatus(courses, s.store.readAll('이수증'), kim, period).state, '이수');
  // 이미 확인한 것도 다시 고칠 수 있다
  const again = s.confirm(kim, r.data.cert, { endDate: '2026-03-23' });
  assert.strictEqual(again.data.cert.endDate, '2026-03-23');
  assert.strictEqual(again.data.cert.confirmed, true);
});
test('확인 값 검사: 틀리면 문구를 돌려주고 줄이 바뀌지 않는다', () => {
  const s = setup();
  const cert = s.upload(kim, T.PLAIN_COURSE).data.cert;
  const before = plain(s.rows());
  const bad = (patch, message) => {
    assert.deepStrictEqual(s.confirm(kim, cert, patch), { ok: false, error: { code: 'INVALID', message } }, JSON.stringify(patch));
    assert.deepStrictEqual(plain(s.rows()), before);
  };
  bad({ courseName: '   ' }, '연수명을 적어 주세요.');
  bad({ courseName: undefined }, '연수명을 적어 주세요.');
  bad({ endDate: '2026.3.22' }, '이수일은 2026-03-22처럼 적어 주세요.');
  bad({ endDate: '2026-02-30' }, '이수일은 2026-03-22처럼 적어 주세요.');
  bad({ endDate: '' }, '이수일은 2026-03-22처럼 적어 주세요.');
  bad({ startDate: '5월 1일' }, '시작일은 2026-03-21처럼 적어 주세요.');
  bad({ startDate: '2026-05-11' }, '시작일이 이수일보다 뒤입니다.');
  bad({ minutes: '-5' }, '시간은 분 단위 숫자로 적어 주세요. 예: 25시간이면 1500');
  bad({ minutes: 'abc' }, '시간은 분 단위 숫자로 적어 주세요. 예: 25시간이면 1500');
  bad({ minutes: '1.5' }, '시간은 분 단위 숫자로 적어 주세요. 예: 25시간이면 1500');
  bad({ course: '없는연수' }, '고른 연수가 기준표에 없습니다. 다시 골라 주세요.');
  bad({ isPackage: true, packageYear: '이천' }, '꾸러미 연도는 2026처럼 숫자 4자리로 적어 주세요.');
});
test('시작일과 시간은 비워도 된다', () => {
  const s = setup();
  const cert = s.upload(kim, T.PLAIN_COURSE).data.cert;
  const r = s.confirm(kim, cert, { startDate: '', minutes: '', course: '' });
  assert.strictEqual(r.ok, true);
  assert.strictEqual(r.data.cert.startDate, '');
  assert.strictEqual(r.data.cert.minutes, null);
  assert.strictEqual(r.data.cert.course, '');
  assert.strictEqual(s.confirm(kim, cert, { minutes: null }).data.cert.minutes, null);
  assert.strictEqual(s.confirm(kim, cert, { minutes: 0 }).data.cert.minutes, 0);
});
test('꾸러미가 아니면 주제를 비운다 / 꾸러미면 연결연수를 비운다', () => {
  const s = setup();
  const cert = s.upload(kim, T.SCRAMBLED_2026).data.cert;
  const a = s.confirm(kim, cert, { isPackage: false, course: '인성' }).data.cert;
  assert.deepStrictEqual([a.isPackage, a.topics, a.packageYear, a.course], [false, [], null, '인성']);
  assert.strictEqual(s.rows()[0].주제, '');
  assert.strictEqual(s.rows()[0].꾸러미연도, '');
  const b = s.confirm(kim, cert, { isPackage: true, course: '인성', packageYear: '', topics: ' 인성1, 다문화5 ,,인성 ' }).data.cert;
  assert.deepStrictEqual([b.isPackage, b.topics, b.packageYear, b.course], [true, ['인성', '다문화'], 2026, '']);
  assert.strictEqual(s.rows()[0].연결연수, '');
  assert.strictEqual(s.rows()[0].주제, '인성,다문화');
});
test('남의 이수증은 확인·삭제·받기 모두 NOT_FOUND이고 아무것도 바뀌지 않는다', () => {
  const s = setup();
  const cert = s.upload(park, T.PLAIN_COURSE).data.cert;
  const before = plain(s.rows());
  const notFound = { ok: false, error: { code: 'NOT_FOUND', message: '이수증을 찾을 수 없습니다.' } };
  assert.deepStrictEqual(s.confirm(kim, cert, { courseName: '바꿈' }), notFound);
  assert.deepStrictEqual(plain(core.deleteCertificate(s.store, s.files, kim, cert.id)), notFound);
  assert.deepStrictEqual(plain(core.certificateFile(s.store, s.files, kim, cert.id)), notFound);
  assert.deepStrictEqual(plain(core.deleteCertificate(s.store, s.files, kim, '없는번호')), notFound);
  assert.deepStrictEqual(plain(core.certificateFile(s.store, s.files, kim, undefined)), notFound);
  assert.deepStrictEqual(s.confirm(kim, { id: '' }), notFound);
  assert.deepStrictEqual(plain(s.rows()), before);
  assert.strictEqual(Object.keys(s.files.items).length, 1);
});
test('삭제하면 줄과 파일이 함께 사라진다', () => {
  const s = setup();
  const keep = s.upload(kim, T.PLAIN_COURSE).data.cert;
  const gone = s.upload(kim, T.SCRAMBLED_2026).data.cert;
  assert.deepStrictEqual(plain(core.deleteCertificate(s.store, s.files, kim, gone.id)), { ok: true, data: {} });
  assert.deepStrictEqual(s.rows().map((r) => r.번호), [keep.id]);
  assert.strictEqual(Object.keys(s.files.items).length, 1);
});
test('목록에는 내 것만 늦게 올린 순으로 나온다', () => {
  const s = setup();
  const first = s.upload(kim, T.PLAIN_COURSE).data.cert;
  s.upload(park, T.PLAIN_COURSE);
  const second = s.upload(kim, T.SCRAMBLED_2026).data.cert;
  const r = plain(core.listCertificates(s.store, kim));
  assert.deepStrictEqual(r.data.certs.map((c) => c.id), [second.id, first.id]);
  assert.deepStrictEqual(r.data.certs[1], first);
});
test('파일 받기는 올린 내용 그대로 돌려준다', () => {
  const s = setup();
  const cert = s.upload(kim, T.PLAIN_COURSE).data.cert;
  assert.deepStrictEqual(plain(core.certificateFile(s.store, s.files, kim, cert.id)), { ok: true, data: PDF });
});
test('파일이 사라졌으면 받기는 NOT_FOUND', () => {
  const s = setup();
  const cert = s.upload(kim, T.PLAIN_COURSE).data.cert;
  s.files.remove(s.rows()[0].파일);
  assert.strictEqual(plain(core.certificateFile(s.store, s.files, kim, cert.id)).error.code, 'NOT_FOUND');
});
test('Cert 객체에 주인 아이디와 파일 id가 없다', () => {
  const s = setup();
  const cert = s.upload(kim, T.SCRAMBLED_2026).data.cert;
  assert.deepStrictEqual(Object.keys(cert).sort(), ['certNo', 'confirmed', 'course', 'courseName', 'endDate', 'fileName', 'id', 'isPackage', 'issuer', 'minutes', 'packageYear', 'startDate', 'topics', 'uploadedAt'].sort());
  assert.ok(!JSON.stringify(cert).includes(s.rows()[0].파일 + '"'));
  assert.ok(!JSON.stringify(cert).includes('김하늘'));
});
test('글자 뽑기가 사용자에게 알릴 오류를 던지면 파일을 치우고 그대로 알린다', () => {
  const s = setup();
  const busy = Object.assign(new Error('busy'), { userMessage: '지금 사용하는 사람이 많습니다. 잠시 뒤 다시 시도해 주세요.' });
  s.files.extractText = () => { throw busy; };
  assert.throws(() => core.uploadCertificate(s.store, s.platform, s.files, kim, PDF), /busy/);
  assert.strictEqual(s.rows().length, 0);
  assert.strictEqual(Object.keys(s.files.items).length, 0);
  const r = plain(core.handle({ action: 'nope' }, s.store, s.platform, s.files));
  assert.strictEqual(r.error.code, 'UNKNOWN_ACTION');
});
