const test = require('node:test');
const assert = require('node:assert');
const { loadCore } = require('./helpers.js');
const T = require('./fixtures/cert-texts.js');
const core = loadCore();
const parse = (text) => JSON.parse(JSON.stringify(core.parseCertificateText(text)));

test('뒤섞인 순서(2026): 값의 모양으로 찾는다', () => {
  const r = parse(T.SCRAMBLED_2026);
  assert.strictEqual(r.courseName, '(교원)2026년 법정의무연수 꾸러미 과정 I, II (통합)');
  assert.strictEqual(r.startDate, '2026-03-21');
  assert.strictEqual(r.endDate, '2026-03-22');
  assert.strictEqual(r.minutes, 1500);
  assert.strictEqual(r.certNo, '가상교연-2026-000001');
  assert.strictEqual(r.isPackage, true);
  assert.strictEqual(r.packageYear, 2026);
  assert.strictEqual(r.packageJob, '교원');
  assert.strictEqual(r.topics.length, 16);
  ['교육활동침해', '4대폭력', '다문화교육'].forEach((t) => assert.ok(r.topics.includes(t), t));
  ['교', '육활동침해'].forEach((t) => assert.ok(!r.topics.includes(t), t));
});
test('뒤섞인 순서(2025): 주제 뒤의 숫자와 끊긴 낱말을 다듬는다', () => {
  const r = parse(T.SCRAMBLED_2025);
  assert.strictEqual(r.minutes, 1384);
  assert.strictEqual(r.courseName, '(교원)2025년 법정의무연수 꾸러미 과정 A, B (통합)');
  assert.strictEqual(r.endDate, '2025-07-15');
  assert.strictEqual(r.topics.length, 15);
  ['공직자안보', '다문화', '적극행정'].forEach((t) => assert.ok(r.topics.includes(t), t));
  assert.ok(!r.topics.includes('4대폭력'));
  assert.ok(r.topics.every((t) => !/\d$/.test(t) && !/시간$/.test(t)), r.topics.join());
});
test('화면 순서(2024)', () => {
  const r = parse(T.VISUAL_2024);
  assert.strictEqual(r.certNo, '가상교연-2024-000004');
  assert.strictEqual(r.courseName, '(교원)2024년 법정의무연수 꾸러미');
  assert.strictEqual(r.endDate, '2024-04-11');
  assert.strictEqual(r.minutes, 1530);
  assert.strictEqual(r.personName, '김하늘');
  assert.strictEqual(r.issuer, '가상도교육청 교육연수원');
  assert.strictEqual(r.packageYear, 2024);
  ['통일의식', '4대폭력예방'].forEach((t) => assert.ok(r.topics.includes(t), t));
  assert.strictEqual(r.topics.length, 16);
});
test('일반 연수', () => {
  const r = parse(T.PLAIN_COURSE);
  assert.strictEqual(r.courseName, '학교폭력 예방 및 대처 역량 강화');
  assert.strictEqual(r.isPackage, false);
  assert.strictEqual(r.packageYear, null);
  assert.deepStrictEqual(r.topics, []);
  assert.strictEqual(r.minutes, 900);
  assert.strictEqual(r.endDate, '2026-05-10');
});
test('못 읽는 글자는 예외 없이 빈 결과', () => {
  [T.GARBAGE, '', null, undefined, 42].forEach((input) => {
    const r = parse(input);
    assert.strictEqual(r.courseName, '');
    assert.strictEqual(r.minutes, null);
    assert.strictEqual(r.isPackage, false);
    assert.deepStrictEqual(r.topics, []);
    assert.strictEqual(r.endDate, '');
  });
});
test('생년월일을 돌려주지 않는다', () => {
  [T.SCRAMBLED_2026, T.SCRAMBLED_2025, T.VISUAL_2024, T.PLAIN_COURSE].forEach((text) => {
    assert.ok(!JSON.stringify(parse(text)).includes('90.01.01'));
  });
});
test('normalizeTopic', () => {
  assert.strictEqual(core.normalizeTopic('다문화5'), '다문화');
  assert.strictEqual(core.normalizeTopic('적극행정3시간'), '적극행정');
  assert.strictEqual(core.normalizeTopic('4대폭력'), '4대폭력');
  assert.strictEqual(core.normalizeTopic(' 공직자 안보1 '), '공직자안보');
});

// ---- 최종 검토에서 나온 것 ----
{
  const { loadCore: load2 } = require('./helpers.js');
  const c2 = load2();
  const parse = (t) => JSON.parse(JSON.stringify(c2.parseCertificateText(t)));

  test('낯선 양식에서도 연수명에 다른 항목·생년월일·주민번호가 딸려 오지 않는다', () => {
    const r = parse('과 정 명 : 어떤 연수\n소 속 : 가상초등학교\n이 름 : 김하늘\n주민번호 900101-1234567\n1990.01.01.\n기 간 : 2026.05.01.~2026.05.10.');
    assert.strictEqual(r.courseName, '어떤 연수');
    const r2 = parse('과정명: 수업 나눔 직무연수\n900101-1234567\n90.01.01.\n김하늘');
    assert.strictEqual(r2.courseName, '수업 나눔 직무연수');
    const r3 = parse('과 정 명 : 긴 이름의 연수 과정\n둘째 줄\n셋째 줄은 연수명이 아니다\n넷째 줄');
    assert.strictEqual(r3.courseName, '긴 이름의 연수 과정 둘째 줄');
    const r4 = parse('과 정 명 : 생활지도 연수 90.01.01. 900101-1234567');
    assert.strictEqual(r4.courseName, '생활지도 연수');
  });
  test('날짜의 띄어쓰기·구분 글자 변형을 읽는다', () => {
    const want = { startDate: '2026-05-01', endDate: '2026-05-10' };
    ['2026. 05. 01. ~ 2026. 05. 10.', '2026.5.1.~2026.5.10.', '2026.05.01.∼2026.05.10.', '2026.05.01～2026.05.10', '2026-05-01 ~ 2026-05-10', '2026/05/01 – 2026/05/10'].forEach((d) => {
      const r = parse('과 정 명 : 가짜 연수\n연 수 기 간 : ' + d + '\n이 수 시 간 : 15시간');
      assert.deepStrictEqual({ startDate: r.startDate, endDate: r.endDate }, want, d);
    });
    assert.strictEqual(parse('제 가상교연-2026-000001 호').startDate, '');
  });
  test('전각 쌍점과 띄어 쓴 이수번호를 읽는다', () => {
    const r = parse('제 가상교연 - 2026 - 000003 호\n과 정 명 ： 가짜 연수\n이 수 시 간 ： 15시간\n성 명 ： 김하늘');
    assert.strictEqual(r.certNo, '가상교연-2026-000003');
    assert.strictEqual(r.courseName, '가짜 연수');
    assert.strictEqual(r.minutes, 900);
    assert.strictEqual(r.personName, '김하늘');
  });
}
