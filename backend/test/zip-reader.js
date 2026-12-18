// 시험용: 압축하지 않은 zip을 읽어 {이름: Buffer}로 돌려준다. 항목마다 CRC도 확인한다.
const assert = require('node:assert');
const TABLE = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc = (buf) => { let c = 0xFFFFFFFF; for (const b of buf) c = TABLE[(c ^ b) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
function readZip(buffer) {
  const end = buffer.length - 22;
  assert.strictEqual(buffer.readUInt32LE(end), 0x06054b50, 'zip 끝 표시');
  const count = buffer.readUInt16LE(end + 10);
  let at = buffer.readUInt32LE(end + 16);
  const out = {};
  for (let i = 0; i < count; i++) {
    assert.strictEqual(buffer.readUInt32LE(at), 0x02014b50, '중앙 목록 표시');
    assert.strictEqual(buffer.readUInt16LE(at + 10), 0, '무압축');
    const sum = buffer.readUInt32LE(at + 16);
    const size = buffer.readUInt32LE(at + 24);
    const nameLength = buffer.readUInt16LE(at + 28);
    const local = buffer.readUInt32LE(at + 42);
    const name = buffer.slice(at + 46, at + 46 + nameLength).toString('utf8');
    assert.strictEqual(buffer.readUInt32LE(local), 0x04034b50, '항목 표시');
    const dataAt = local + 30 + buffer.readUInt16LE(local + 26) + buffer.readUInt16LE(local + 28);
    const data = buffer.slice(dataAt, dataAt + size);
    assert.strictEqual(crc(data), sum, name + ' CRC');
    out[name] = data;
    at += 46 + nameLength + buffer.readUInt16LE(at + 30) + buffer.readUInt16LE(at + 32);
  }
  return out;
}
module.exports = { readZip };
