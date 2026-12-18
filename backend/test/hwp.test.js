// 한글(hwp) 파일에서 글자 뽑기: base64 풀기, 압축 풀기, 묶음 파일 읽기. 시험 자료는 가짜 내용으로 만든 hwp다.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const { loadCore } = require('./helpers.js');
const core = loadCore();
const fixture = (name) => fs.readFileSync(path.join(__dirname, 'fixtures', name));
const bytesOf = (buf) => core.base64ToBytes_(buf.toString('base64'));

test('base64ToBytes_: 바이트로 되돌린다', () => {
  for (const s of ['', 'a', 'ab', 'abc', '한글 공문', '\u0000\u00ff']) {
    const buf = Buffer.from(s, 'utf8');
    assert.deepStrictEqual(Array.from(core.base64ToBytes_(buf.toString('base64'))), Array.from(buf), s);
  }
  const all = Buffer.from(Array.from({ length: 256 }, (_, i) => i));
  assert.deepStrictEqual(Array.from(core.base64ToBytes_(all.toString('base64'))), Array.from(all));
});

test('inflateRaw_: zlib과 같은 결과를 낸다', () => {
  let seed = 7;
  const rand = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed; };
  const noise = Buffer.from(Array.from({ length: 70000 }, () => rand() & 255));
  const words = Buffer.from(Array.from({ length: 30000 }, () => '가나다라 abc 123\n'[rand() % 15]).join(''), 'utf8');
  const samples = [Buffer.alloc(0), Buffer.from('a'), Buffer.from('공문 '.repeat(5000), 'utf8'), noise, words, Buffer.alloc(100000, 1)];
  for (const sample of samples) {
    for (const level of [0, 1, 6, 9]) {
      const packed = zlib.deflateRawSync(sample, { level });
      const out = core.inflateRaw_(new Uint8Array(packed));
      assert.strictEqual(Buffer.from(out).equals(sample), true, sample.length + ' level ' + level);
    }
  }
  const fixed = zlib.deflateRawSync(Buffer.from('fixed huffman 고정'), { strategy: zlib.constants.Z_FIXED });
  assert.strictEqual(Buffer.from(core.inflateRaw_(new Uint8Array(fixed))).toString(), 'fixed huffman 고정');
});

test('inflateRaw_: 깨진 자료는 null', () => {
  assert.strictEqual(core.inflateRaw_(new Uint8Array([0xff, 0xff, 0xff, 0xff, 0xff])), null);
  const packed = zlib.deflateRawSync(Buffer.from('공문 '.repeat(500), 'utf8'));
  assert.strictEqual(core.inflateRaw_(new Uint8Array(packed.subarray(0, packed.length - 4))), null);
});

test('hwpText_: 문단과 표 속 글자를 차례대로 뽑는다', () => {
  const r = core.hwpText_(bytesOf(fixture('gongmun.hwp')));
  assert.strictEqual(r.locked, false);
  const lines = r.text.split('\n');
  const at = ['제목: 체육복 치수 조사 안내', '1. 학생 체육복 치수를 12. 24.(목)까지 내 주시기 바랍니다.', '치수', '수량', 'S, M, L', '숫자', '붙임 서식 1부. 끝.'].map((line) => lines.indexOf(line));
  assert.strictEqual(at.every((i) => i !== -1), true, JSON.stringify(lines));
  assert.deepStrictEqual(at, at.slice().sort((a, b) => a - b));
  assert.strictEqual(/[\u0000-\u0009\u000b-\u001f]/.test(r.text), false);
});

test('hwpText_: 큰 파일(큰 묶음)도 끝까지 읽는다', () => {
  const lines = core.hwpText_(bytesOf(fixture('gongmun-big.hwp'))).text.split('\n');
  assert.ok(lines.some((l) => /^1번째 줄 [0-9a-f]{64} 가상 내용$/.test(l)));
  assert.ok(lines.some((l) => /^400번째 줄 [0-9a-f]{64} 가상 내용$/.test(l)));
  assert.strictEqual(lines.filter((l) => /번째 줄/.test(l)).length, 400);
});

test('hwpText_: 암호가 걸렸거나 배포용이면 locked', () => {
  for (const bit of [2, 4]) {
    const buf = Buffer.from(fixture('gongmun.hwp'));
    const at = buf.indexOf('HWP Document File');
    buf[at + 36] |= bit;
    assert.deepStrictEqual(JSON.parse(JSON.stringify(core.hwpText_(bytesOf(buf)))), { text: '', locked: true });
  }
});

test('hwpText_: 한글 파일이 아니거나 깨졌으면 빈 글자', () => {
  const empty = { text: '', locked: false };
  const same = (bytes) => assert.deepStrictEqual(JSON.parse(JSON.stringify(core.hwpText_(bytes))), empty);
  same(new Uint8Array(0));
  same(bytesOf(Buffer.from('그냥 글자 파일입니다')));
  same(bytesOf(Buffer.from('HWP Document File V3.00 \u001a\u0001\u0002\u0003\u0004\u0005' + 'x'.repeat(600))));
  const cut = fixture('gongmun.hwp').subarray(0, 3000);
  same(bytesOf(cut));
  const broken = Buffer.from(fixture('gongmun.hwp'));
  for (let i = 512; i < broken.length; i += 7) broken[i] ^= 0x5a;
  assert.doesNotThrow(() => core.hwpText_(bytesOf(broken)));
});

test('odtText_: 문단마다 줄을 바꿔 글자만 뽑는다', () => {
  const xml = '<office:body><office:text><text:h text:outline-level="1">제목: 수영 교육</text:h><text:p text:style-name="P1">기한 &lt;12. 24.&gt;<text:tab/>까지<text:s text:c="2"/>제출<text:line-break/>둘째 줄</text:p><table:table><table:table-cell><text:p>칸 &amp; 값</text:p></table:table-cell></table:table><text:p/></office:text></office:body>';
  assert.strictEqual(core.odtText_(xml), '제목: 수영 교육\n기한 <12. 24.> 까지 제출\n둘째 줄\n칸 & 값');
  assert.strictEqual(core.odtText_(null), '');
});
