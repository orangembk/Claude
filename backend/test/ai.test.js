// Claude 연결(ai.js)과 hwpx 풀기를 가짜 구글 서비스로 돌려 본다. 실제 호출은 배포 뒤 실제 공문으로 확인한다.
const test = require('node:test');
const assert = require('node:assert');
const { loadCore, makeFakeDrive } = require('./helpers.js');

const KEY = 'sk-ant-' + 'k'.repeat(40);

function setup(lock) {
  const props = {};
  const calls = [];
  const net = { status: 200, text: '{"stop_reason":"end_turn","content":[]}', fail: false };
  const globals = {
    PropertiesService: { getScriptProperties: () => ({
      getProperty: (k) => (k in props ? props[k] : null),
      setProperty: (k, v) => { props[k] = String(v); },
      deleteProperty: (k) => { delete props[k]; },
    }) },
    UrlFetchApp: { fetch: (url, options) => {
      calls.push({ url, options, locked: lock ? lock.held : null });
      if (net.fail) throw new Error('DNS error');
      return { getResponseCode: () => net.status, getContentText: () => net.text };
    } },
  };
  const ctx = loadCore(['ai.js'], globals);
  return { props, calls, net, ai: ctx.makeClaudeAi(lock) };
}

test('키는 스크립트 속성에만 두고 있는지만 알려 준다', () => {
  const t = setup();
  assert.strictEqual(t.ai.hasKey(), false);
  t.ai.setKey(KEY);
  assert.strictEqual(t.ai.hasKey(), true);
  assert.deepStrictEqual(Object.values(t.props), [KEY]);
  assert.strictEqual(JSON.stringify(t.ai).includes(KEY), false);
  t.ai.clearKey();
  assert.strictEqual(t.ai.hasKey(), false);
  assert.deepStrictEqual(t.props, {});
});

test('send: Claude 메시지 주소로 키와 버전을 머리글에 실어 보낸다', () => {
  const t = setup();
  t.ai.setKey(KEY);
  const r = t.ai.send({ model: 'claude-haiku-5-5', max_tokens: 8000, messages: [] });
  assert.deepStrictEqual(JSON.parse(JSON.stringify(r)), { code: 200, data: { stop_reason: 'end_turn', content: [] } });
  const c = t.calls[0];
  assert.strictEqual(c.url, 'https://api.anthropic.com/v1/messages');
  assert.strictEqual(c.options.method, 'post');
  assert.strictEqual(c.options.contentType, 'application/json');
  assert.strictEqual(c.options.muteHttpExceptions, true);
  assert.strictEqual(c.options.headers['x-api-key'], KEY);
  assert.strictEqual(c.options.headers['anthropic-version'], '2026-10-21');
  assert.deepStrictEqual(JSON.parse(c.options.payload), { model: 'claude-haiku-5-5', max_tokens: 8000, messages: [] });
  assert.strictEqual(c.options.payload.includes(KEY), false);
});

test('send: 오류 응답과 연결 실패도 던지지 않고 돌려준다', () => {
  const t = setup();
  t.ai.setKey(KEY);
  t.net.status = 401;
  t.net.text = '{"type":"error"}';
  assert.strictEqual(t.ai.send({}).code, 401);
  t.net.text = '<html>';
  assert.deepStrictEqual(JSON.parse(JSON.stringify(t.ai.send({}))), { code: 401, data: null });
  t.net.fail = true;
  assert.deepStrictEqual(JSON.parse(JSON.stringify(t.ai.send({}))), { code: 0, data: null });
});

test('send: 키가 없으면 보내지 않는다', () => {
  const t = setup();
  assert.deepStrictEqual(JSON.parse(JSON.stringify(t.ai.send({}))), { code: 0, data: null });
  assert.strictEqual(t.calls.length, 0);
});

test('send: 기다리는 동안 잠금을 풀었다가 다시 잡는다', () => {
  const lock = { held: true, releaseLock() { this.held = false; }, waitLock() { this.held = true; } };
  const t = setup(lock);
  t.ai.setKey(KEY);
  t.ai.send({});
  assert.strictEqual(t.calls[0].locked, false);
  assert.strictEqual(lock.held, true);
});

test('send: 잠금을 다시 못 잡으면 알릴 말을 담아 던진다', () => {
  const lock = { releaseLock() {}, waitLock() { throw new Error('timeout'); } };
  const t = setup(lock);
  t.ai.setKey(KEY);
  assert.throws(() => t.ai.send({}), (e) => /잠시 뒤/.test(e.userMessage));
});

test('hwpxSections: 압축을 풀어 본문 XML을 차례대로 준다', () => {
  const drive = makeFakeDrive();
  const blob = (name, text) => ({ getName: () => name, getDataAsString: () => text });
  drive.globals.Utilities.unzip = (b) => {
    if (Buffer.from(b.bytes).toString() !== '압축') throw new Error('not zip');
    return [blob('Contents/section10.xml', '열'), blob('mimetype', 'x'), blob('Contents/section2.xml', '둘'), blob('Contents/header.xml', 'h'), blob('Contents/section0.xml', '영')];
  };
  const files = loadCore(['files.js'], drive.globals).makeDriveFiles();
  assert.deepStrictEqual(Array.from(files.hwpxSections(Buffer.from('압축').toString('base64'))), ['영', '둘', '열']);
  assert.strictEqual(files.hwpxSections(Buffer.from('아님').toString('base64')), null);
});

test('odtContent: 압축을 풀어 content.xml을 준다', () => {
  const drive = makeFakeDrive();
  const blob = (name, text) => ({ getName: () => name, getDataAsString: () => text });
  drive.globals.Utilities.unzip = (b) => {
    if (Buffer.from(b.bytes).toString() !== '압축') throw new Error('not zip');
    return [blob('mimetype', 'x'), blob('styles.xml', 's'), blob('content.xml', '<text:p>본문</text:p>')];
  };
  const files = loadCore(['files.js'], drive.globals).makeDriveFiles();
  assert.strictEqual(files.odtContent(Buffer.from('압축').toString('base64')), '<text:p>본문</text:p>');
  assert.strictEqual(files.odtContent(Buffer.from('아님').toString('base64')), null);
});
