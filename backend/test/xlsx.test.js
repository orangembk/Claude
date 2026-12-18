const test = require('node:test');
const assert = require('node:assert');
const { core, plain, setup, T2026 } = require('./request-helpers.js');
const { readZip } = require('./zip-reader.js');
const unzip = (base64) => readZip(Buffer.from(base64, 'base64'));

test('crc32_: 표준 확인값', () => {
  assert.strictEqual(core.crc32_(core.utf8Bytes_('123456789')), 0xCBF43926);
  assert.strictEqual(core.crc32_([]), 0);
});
test('utf8Bytes_: 한글과 대리 쌍', () => {
  assert.deepStrictEqual(plain(core.utf8Bytes_('가a')), [0xEA, 0xB0, 0x80, 0x61]);
  assert.deepStrictEqual(plain(core.utf8Bytes_('😀')), [0xF0, 0x9F, 0x98, 0x80]);
  assert.deepStrictEqual(plain(core.utf8Bytes_('é')), [0xC3, 0xA9]);
});
test('bytesToBase64_', () => {
  assert.strictEqual(core.bytesToBase64_([104, 105]), 'aGk=');
  assert.strictEqual(core.bytesToBase64_([]), '');
  assert.strictEqual(core.bytesToBase64_([1, 2, 3]), 'AQID');
  assert.strictEqual(core.bytesToBase64_([255, 254, 253, 252]), '//79/A==');
  const big = Array.from({ length: 100000 }, (_, i) => i % 256);
  assert.strictEqual(core.bytesToBase64_(big), Buffer.from(big).toString('base64'));
});
test('buildXlsx: 엑셀이 여는 파일 모양', () => {
  const z = unzip(core.buildXlsx('현황', [['이름', '이수일'], ['김하늘', '2026-03-22'], ['=1+1', '<a&b> "x"'], ['', '']]));
  assert.deepStrictEqual(Object.keys(z).sort(), ['[Content_Types].xml', '_rels/.rels', 'xl/_rels/workbook.xml.rels', 'xl/styles.xml', 'xl/workbook.xml', 'xl/worksheets/sheet1.xml'].sort());
  const sheet = z['xl/worksheets/sheet1.xml'].toString('utf8');
  assert.ok(sheet.includes('<c r="A2" t="inlineStr"><is><t xml:space="preserve">김하늘</t></is></c>'), sheet);
  assert.ok(sheet.includes('<c r="A1" t="inlineStr" s="1">'));
  assert.ok(sheet.includes('>=1+1</t>'));
  assert.ok(!sheet.includes('<f>'));
  assert.ok(sheet.includes('&lt;a&amp;b&gt; "x"'));
  assert.ok(z['xl/workbook.xml'].toString('utf8').includes('name="현황"'));
});
test('buildXlsx: 시트 이름과 제어 글자를 다듬는다', () => {
  const z = unzip(core.buildXlsx('가/나*다[라]:마?' + '바'.repeat(40), [['a\u0001b\n다음']]));
  const name = /<sheet name="([^"]*)"/.exec(z['xl/workbook.xml'].toString('utf8'))[1];
  assert.strictEqual(name.length, 31);
  assert.ok(!/[\/*\[\]:?\\]/.test(name));
  assert.ok(z['xl/worksheets/sheet1.xml'].toString('utf8').includes('>ab\n다음<'));
});
test('buildXlsx: 27번째 칸은 AA', () => {
  const z = unzip(core.buildXlsx('x', [Array.from({ length: 28 }, (_, i) => 'v' + i)]));
  const sheet = z['xl/worksheets/sheet1.xml'].toString('utf8');
  assert.ok(sheet.includes('r="Z1"') && sheet.includes('r="AA1"') && sheet.includes('r="AB1"'));
});
test('safeFileName_', () => {
  assert.strictEqual(core.safeFileName_('2026 아동학대/예방: 조사?'), '2026 아동학대_예방_ 조사_');
  assert.strictEqual(core.safeFileName_(' .. '), '취합함');
  assert.strictEqual(core.safeFileName_('a\nb\\c|d"e<f>g*h'), 'a_b_c_d_e_f_g_h');
  assert.strictEqual(core.safeFileName_('가'.repeat(120)).length, 80);
});
test('minutesText_', () => {
  assert.strictEqual(core.minutesText_(1500), '25시간');
  assert.strictEqual(core.minutesText_(1384), '23시간 4분');
  assert.strictEqual(core.minutesText_(40), '40분');
  assert.strictEqual(core.minutesText_(0), '0분');
  assert.strictEqual(core.minutesText_(null), '');
});
test('request.excel: 조사 현황을 엑셀로', () => {
  const t = setup();
  t.addCert({ 아이디: '김하늘', 꾸러미: 'TRUE', 주제: T2026, 시간: '1500', 이수번호: '가상교연-2026-000001' });
  const id = t.make({ cond: { jobTypes: ['교원'], add: ['오세훈'] } }).data.request.id;
  const d = t.call('request.excel', t.as('박서연'), { id }).data;
  assert.strictEqual(d.fileName, '2026 아동학대 예방교육 이수 조사_현황.xlsx');
  const sheet = unzip(d.base64)['xl/worksheets/sheet1.xml'].toString('utf8');
  const cells = [...sheet.matchAll(/<row r="(\d+)">(.*?)<\/row>/gs)].map((m) => [...m[2].matchAll(/<t[^>]*>(.*?)<\/t>/gs)].map((c) => c[1]));
  assert.deepStrictEqual(cells[0], ['이름', '직종', '부서', '연수명', '이수일', '시간', '이수번호', '이수 여부']);
  assert.deepStrictEqual(cells[1], ['김하늘', '교원', '교무부', '아동학대', '2026-03-22', '25시간', '가상교연-2026-000001', '이수']);
  assert.deepStrictEqual(cells[3], ['이준호', '교원', '교무부', '아동학대', '', '', '', '미이수']);
  assert.strictEqual(cells[5][7], '해당 없음');
  assert.strictEqual(cells.length, 6);
  assert.strictEqual(t.call('request.excel', t.as('이준호'), { id }).error.code, 'NOT_FOUND');
});
test('buildXlsx: 시트를 더 넣을 수 있다', () => {
  const z = unzip(core.buildXlsx('표', [['이름'], ['김하늘']], [{ name: '합계', rows: [['사이즈', 'S'], ['전체', '2']] }]));
  assert.ok(z['xl/worksheets/sheet2.xml'].includes('전체'));
  assert.ok(z['xl/workbook.xml'].includes('<sheet name="합계" sheetId="2" r:id="rId3"/>'));
  assert.ok(z['xl/_rels/workbook.xml.rels'].includes('Id="rId3"') && z['xl/_rels/workbook.xml.rels'].includes('worksheets/sheet2.xml'));
  assert.ok(z['[Content_Types].xml'].includes('/xl/worksheets/sheet2.xml'));
  assert.ok(z['xl/worksheets/sheet1.xml'].includes('김하늘'));
});
