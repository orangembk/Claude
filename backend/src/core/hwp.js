// 한글(hwp, HWP 5.0) 파일에서 글자만 뽑는다. 구글 서비스 없이 순수 계산만 한다.
// hwp는 여러 조각을 담은 묶음 파일(OLE 복합 문서)이고, 본문(BodyText/Section0, 1, …)은 보통 압축(deflate)돼 있다.
// 본문은 꼬리표가 붙은 기록의 줄이며, 그 가운데 "문단 글자" 기록(꼬리표 67)에 UTF-16 글자가 들어 있다.

function base64ToBytes_(base64) {
  var s = String(base64 === null || base64 === undefined ? '' : base64).replace(/[^A-Za-z0-9+/]/g, '');
  var table = base64ToBytes_.table;
  if (!table) {
    table = base64ToBytes_.table = {};
    var chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
    for (var k = 0; k < 64; k++) table[chars.charCodeAt(k)] = k;
  }
  var out = new Uint8Array(Math.floor(s.length * 3 / 4));
  var n = 0;
  var buf = 0;
  var bits = 0;
  for (var i = 0; i < s.length; i++) {
    buf = ((buf << 6) | table[s.charCodeAt(i)]) & 0xffffff;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      out[n++] = (buf >> bits) & 0xff;
    }
  }
  return out.subarray(0, n);
}

var INFLATE_MAX_ = 64 * 1024 * 1024;
var INFLATE_LEN_BASE_ = [3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31, 35, 43, 51, 59, 67, 83, 99, 115, 131, 163, 195, 227, 258];
var INFLATE_LEN_EXTRA_ = [0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0];
var INFLATE_DIST_BASE_ = [1, 2, 3, 4, 5, 7, 9, 13, 17, 25, 33, 49, 65, 97, 129, 193, 257, 385, 513, 769, 1025, 1537, 2049, 3073, 4097, 6145, 8193, 12289, 16385, 24577];
var INFLATE_DIST_EXTRA_ = [0, 0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10, 10, 11, 11, 12, 12, 13, 13];
var INFLATE_ORDER_ = [16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15];

// 머리글 없는 deflate 자료를 푼다. 깨졌으면 null.
function inflateRaw_(src) {
  var pos = 0;
  var bitBuf = 0;
  var bitCnt = 0;
  var out = new Uint8Array(Math.max(1024, src.length * 4));
  var n = 0;

  function bad() { throw new Error('inflate'); }
  function room(k) {
    if (n + k <= out.length) return;
    if (n + k > INFLATE_MAX_) bad();
    var bigger = new Uint8Array(Math.min(INFLATE_MAX_, Math.max(out.length * 2, n + k)));
    bigger.set(out.subarray(0, n));
    out = bigger;
  }
  function bits(count) {
    while (bitCnt < count) {
      if (pos >= src.length) bad();
      bitBuf |= src[pos++] << bitCnt;
      bitCnt += 8;
    }
    var v = bitBuf & ((1 << count) - 1);
    bitBuf >>>= count;
    bitCnt -= count;
    return v;
  }
  function table(lengths) {
    var count = [];
    var i;
    for (i = 0; i <= 15; i++) count.push(0);
    for (i = 0; i < lengths.length; i++) count[lengths[i]]++;
    count[0] = 0;
    var offs = [0, 0];
    for (i = 1; i < 15; i++) offs.push(offs[i] + count[i]);
    var symbol = [];
    for (i = 0; i < lengths.length; i++) if (lengths[i] !== 0) symbol[offs[lengths[i]]++] = i;
    return { count: count, symbol: symbol };
  }
  function decode(h) {
    var code = 0;
    var first = 0;
    var index = 0;
    for (var len = 1; len <= 15; len++) {
      code |= bits(1);
      var count = h.count[len];
      if (code - count < first) return h.symbol[index + (code - first)];
      index += count;
      first += count;
      first <<= 1;
      code <<= 1;
    }
    return bad();
  }
  function codes(lencode, distcode) {
    for (;;) {
      var sym = decode(lencode);
      if (sym === undefined) bad();
      if (sym < 256) {
        room(1);
        out[n++] = sym;
      } else if (sym === 256) {
        return;
      } else {
        sym -= 257;
        if (sym >= 29) bad();
        var len = INFLATE_LEN_BASE_[sym] + bits(INFLATE_LEN_EXTRA_[sym]);
        var ds = decode(distcode);
        if (ds === undefined || ds >= 30) bad();
        var dist = INFLATE_DIST_BASE_[ds] + bits(INFLATE_DIST_EXTRA_[ds]);
        if (dist > n) bad();
        room(len);
        for (var k = 0; k < len; k++) { out[n] = out[n - dist]; n++; }
      }
    }
  }
  function fixedTables() {
    var l = [];
    var i;
    for (i = 0; i < 144; i++) l.push(8);
    for (; i < 256; i++) l.push(9);
    for (; i < 280; i++) l.push(7);
    for (; i < 288; i++) l.push(8);
    var d = [];
    for (i = 0; i < 30; i++) d.push(5);
    return [table(l), table(d)];
  }
  function dynamicTables() {
    var nlen = bits(5) + 257;
    var ndist = bits(5) + 1;
    var ncode = bits(4) + 4;
    if (nlen > 286 || ndist > 30) bad();
    var lengths = [];
    var i;
    for (i = 0; i < 19; i++) lengths.push(0);
    for (i = 0; i < ncode; i++) lengths[INFLATE_ORDER_[i]] = bits(3);
    var lencode = table(lengths);
    lengths = [];
    while (lengths.length < nlen + ndist) {
      var sym = decode(lencode);
      if (sym === undefined) bad();
      if (sym < 16) {
        lengths.push(sym);
      } else {
        var prev = 0;
        var repeat;
        if (sym === 16) {
          if (lengths.length === 0) bad();
          prev = lengths[lengths.length - 1];
          repeat = 3 + bits(2);
        } else if (sym === 17) {
          repeat = 3 + bits(3);
        } else {
          repeat = 11 + bits(7);
        }
        if (lengths.length + repeat > nlen + ndist) bad();
        while (repeat--) lengths.push(prev);
      }
    }
    if (lengths[256] === 0) bad();
    return [table(lengths.slice(0, nlen)), table(lengths.slice(nlen))];
  }

  try {
    var last;
    do {
      last = bits(1);
      var type = bits(2);
      if (type === 0) {
        bitBuf = 0;
        bitCnt = 0;
        if (pos + 4 > src.length) bad();
        var len = src[pos] | (src[pos + 1] << 8);
        var nlen = src[pos + 2] | (src[pos + 3] << 8);
        if (len !== (~nlen & 0xffff)) bad();
        pos += 4;
        if (pos + len > src.length) bad();
        room(len);
        out.set(src.subarray(pos, pos + len), n);
        n += len;
        pos += len;
      } else if (type === 1) {
        var fixed = fixedTables();
        codes(fixed[0], fixed[1]);
      } else if (type === 2) {
        var dyn = dynamicTables();
        codes(dyn[0], dyn[1]);
      } else {
        bad();
      }
    } while (!last);
    return out.subarray(0, n);
  } catch (e) {
    return null;
  }
}

// 묶음 파일(OLE 복합 문서)을 연다. 돌려주는 것: { find(부모 번호, 이름), children(번호), read(항목) }. 모양이 아니면 던진다.
function openCompound_(bytes) {
  function bad() { throw new Error('compound'); }
  function u16(at) { if (at + 2 > bytes.length) bad(); return bytes[at] | (bytes[at + 1] << 8); }
  function u32(at) { if (at + 4 > bytes.length) bad(); return (bytes[at] | (bytes[at + 1] << 8) | (bytes[at + 2] << 16) | (bytes[at + 3] << 24)) >>> 0; }
  var MAGIC = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1];
  for (var m = 0; m < 8; m++) if (bytes[m] !== MAGIC[m]) bad();
  var sectorShift = u16(30);
  var miniShift = u16(32);
  if ((sectorShift !== 9 && sectorShift !== 12) || miniShift !== 6) bad();
  var sectorSize = 1 << sectorShift;
  var perSector = sectorSize / 4;
  var maxSectors = Math.floor(bytes.length / sectorSize);
  var miniCutoff = u32(56);
  function sectorAt(sid) {
    var at = (sid + 1) * sectorSize;
    if (sid >= maxSectors || at + sectorSize > bytes.length) bad();
    return at;
  }

  // 조각 이음표(FAT)를 모은다.
  var fatSectors = [];
  var i;
  for (i = 0; i < 109; i++) {
    var sid = u32(76 + i * 4);
    if (sid < 0xfffffffa) fatSectors.push(sid);
  }
  var difat = u32(68);
  var guard = 0;
  while (difat < 0xfffffffa) {
    if (++guard > maxSectors) bad();
    var base = sectorAt(difat);
    for (i = 0; i < perSector - 1; i++) {
      var more = u32(base + i * 4);
      if (more < 0xfffffffa) fatSectors.push(more);
    }
    difat = u32(base + (perSector - 1) * 4);
  }
  function fatNext(sid) {
    var which = Math.floor(sid / perSector);
    if (which >= fatSectors.length) bad();
    return u32(sectorAt(fatSectors[which]) + (sid % perSector) * 4);
  }
  function chain(start) {
    var list = [];
    var sid = start;
    while (sid < 0xfffffffa) {
      if (list.length > maxSectors) bad();
      list.push(sid);
      sid = fatNext(sid);
    }
    return list;
  }
  function readBig(start, size) {
    var list = chain(start);
    var total = size === null ? list.length * sectorSize : size;
    if (total > list.length * sectorSize) bad();
    var out = new Uint8Array(total);
    for (var k = 0; k * sectorSize < total; k++) {
      var at = sectorAt(list[k]);
      out.set(bytes.subarray(at, at + Math.min(sectorSize, total - k * sectorSize)), k * sectorSize);
    }
    return out;
  }

  // 차례표(디렉터리)
  var dir = readBig(u32(48), null);
  function d16(at) { return dir[at] | (dir[at + 1] << 8); }
  function d32(at) { return (dir[at] | (dir[at + 1] << 8) | (dir[at + 2] << 16) | (dir[at + 3] << 24)) >>> 0; }
  var entries = [];
  for (i = 0; i + 128 <= dir.length; i += 128) {
    var nameLen = Math.min(64, d16(i + 64));
    var name = '';
    for (var c = 0; c + 2 < nameLen; c += 2) name += String.fromCharCode(d16(i + c));
    entries.push({ name: name, type: dir[i + 66], left: d32(i + 68), right: d32(i + 72), child: d32(i + 76), start: d32(i + 116), size: d32(i + 120) });
  }
  if (!entries.length || entries[0].type !== 5) bad();

  // 작은 조각 모음(4096바이트보다 작은 조각은 여기에 64바이트 단위로 들어 있다)
  var mini = null;
  var miniFat = null;
  function readSmall(start, size) {
    if (!mini) {
      mini = readBig(entries[0].start, null);
      miniFat = readBig(u32(60), null);
    }
    var out = new Uint8Array(size);
    var sid = start;
    var done = 0;
    var steps = 0;
    while (done < size) {
      if (sid >= 0xfffffffa || ++steps > mini.length / 64 + 1) bad();
      var at = sid * 64;
      if (at + 64 > mini.length) bad();
      out.set(mini.subarray(at, at + Math.min(64, size - done)), done);
      done += 64;
      if (sid * 4 + 4 > miniFat.length) bad();
      sid = (miniFat[sid * 4] | (miniFat[sid * 4 + 1] << 8) | (miniFat[sid * 4 + 2] << 16) | (miniFat[sid * 4 + 3] << 24)) >>> 0;
    }
    return out;
  }

  function children(parent) {
    var out = [];
    var seen = {};
    var stack = [entries[parent] ? entries[parent].child : 0xffffffff];
    while (stack.length) {
      var id = stack.pop();
      if (id >= entries.length || seen[id]) continue;
      seen[id] = true;
      out.push(id);
      stack.push(entries[id].left, entries[id].right);
    }
    return out;
  }
  return {
    entries: entries,
    children: children,
    find: function (parent, name) {
      var list = children(parent);
      for (var k = 0; k < list.length; k++) if (entries[list[k]].name === name) return list[k];
      return -1;
    },
    read: function (id) {
      var e = entries[id];
      if (!e || e.type !== 2) bad();
      if (e.size === 0) return new Uint8Array(0);
      return e.size < miniCutoff ? readSmall(e.start, e.size) : readBig(e.start, e.size);
    },
  };
}

// 본문 한 구역의 기록에서 문단 글자를 뽑아 lines에 더한다.
function hwpSectionLines_(data, lines) {
  var pos = 0;
  while (pos + 4 <= data.length) {
    var head = (data[pos] | (data[pos + 1] << 8) | (data[pos + 2] << 16) | (data[pos + 3] << 24)) >>> 0;
    var tag = head & 0x3ff;
    var size = head >>> 20;
    pos += 4;
    if (size === 0xfff) {
      if (pos + 4 > data.length) return;
      size = (data[pos] | (data[pos + 1] << 8) | (data[pos + 2] << 16) | (data[pos + 3] << 24)) >>> 0;
      pos += 4;
    }
    if (pos + size > data.length) return;
    if (tag === 67) {
      var parts = [];
      var count = Math.floor(size / 2);
      for (var i = 0; i < count; i++) {
        var ch = data[pos + i * 2] | (data[pos + i * 2 + 1] << 8);
        if (ch >= 32) parts.push(String.fromCharCode(ch));
        else if (ch === 10) parts.push('\n');
        else if (ch === 13) break;
        else if (ch === 24) parts.push('-');
        else if (ch === 30 || ch === 31) parts.push(' ');
        else if (ch === 0 || (ch >= 25 && ch <= 29)) continue;
        else {
          // 표·그림·탭 같은 조종 글자는 여덟 칸을 차지한다.
          if (ch === 9) parts.push(' ');
          i += 7;
        }
      }
      parts.join('').split('\n').forEach(function (line) { lines.push(line); });
    }
    pos += size;
  }
}

// hwp 파일의 글자. { text, locked }. locked는 암호가 걸렸거나 배포용 문서라 읽을 수 없음.
function hwpText_(bytes) {
  var none = { text: '', locked: false };
  try {
    var doc = openCompound_(bytes);
    var headId = doc.find(0, 'FileHeader');
    if (headId === -1) return none;
    var head = doc.read(headId);
    var SIGN = 'HWP Document File';
    if (head.length < 40) return none;
    for (var s = 0; s < SIGN.length; s++) if (head[s] !== SIGN.charCodeAt(s)) return none;
    var props = head[36];
    if (props & 6) return { text: '', locked: true };
    var bodyId = doc.find(0, 'BodyText');
    if (bodyId === -1) return none;
    var sections = [];
    doc.children(bodyId).forEach(function (id) {
      var m = /^Section(\d+)$/.exec(doc.entries[id].name);
      if (m) sections.push({ no: parseInt(m[1], 10), id: id });
    });
    sections.sort(function (a, b) { return a.no - b.no; });
    var lines = [];
    sections.forEach(function (sec) {
      var data = doc.read(sec.id);
      if (props & 1) data = inflateRaw_(data);
      if (data) hwpSectionLines_(data, lines);
    });
    var out = [];
    lines.forEach(function (line) {
      var t = line.replace(/\s+/g, ' ').trim();
      if (t !== '') out.push(t);
    });
    return { text: out.join('\n'), locked: false };
  } catch (e) {
    return none;
  }
}
