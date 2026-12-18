// 연습용 가짜 뒷단 (개발·시험 전용, localhost에서만 열린다).
// 실제 뒷단과 같은 core 코드를 브라우저에서 돌리고, 자료는 이 탭의 sessionStorage에만 둔다.
(function () {
  var DATA_KEY = 'chwihap.demo';
  var FILES_KEY = 'chwihap.demo.files';
  var CORE = ['util.js', 'password.js', 'accounts.js', 'auth.js', 'settings.js', 'certparse.js', 'courses.js', 'status.js', 'certs.js', 'targets.js', 'requests.js', 'survey.js', 'xlsx.js', 'template.js', 'bundle.js', 'filereq.js', 'tablereq.js', 'hwp.js', 'notice.js', 'router.js'];

  // 동기 SHA-256 (UTF-8 입력, hex 출력). Web Crypto는 비동기라 core가 쓸 수 없다.
  var K = [];
  (function () {
    var n = 2, found = 0;
    while (found < 64) {
      var prime = true;
      for (var d = 2; d * d <= n; d++) if (n % d === 0) { prime = false; break; }
      if (prime) { K[found++] = (Math.pow(n, 1 / 3) % 1) * 4294967296 | 0; }
      n++;
    }
  })();
  function sha256Hex(text) {
    var bytes = Array.from(new TextEncoder().encode(String(text)));
    var bitLen = bytes.length * 8;
    bytes.push(0x80);
    while (bytes.length % 64 !== 56) bytes.push(0);
    for (var s = 7; s >= 0; s--) bytes.push(s >= 4 ? (Math.floor(bitLen / 4294967296) >>> ((s - 4) * 8)) & 255 : (bitLen >>> (s * 8)) & 255);
    var h = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
    var w = new Array(64);
    var rotr = function (x, n) { return (x >>> n) | (x << (32 - n)); };
    for (var off = 0; off < bytes.length; off += 64) {
      for (var i = 0; i < 16; i++) w[i] = (bytes[off + i * 4] << 24) | (bytes[off + i * 4 + 1] << 16) | (bytes[off + i * 4 + 2] << 8) | bytes[off + i * 4 + 3];
      for (i = 16; i < 64; i++) {
        var s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
        var s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
        w[i] = (w[i - 16] + s0 + w[i - 7] + s1) | 0;
      }
      var a = h[0], b = h[1], c = h[2], d = h[3], e = h[4], f = h[5], g = h[6], hh = h[7];
      for (i = 0; i < 64; i++) {
        var t1 = (hh + (rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25)) + ((e & f) ^ (~e & g)) + K[i] + w[i]) | 0;
        var t2 = ((rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) | 0;
        hh = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0;
      }
      h[0] = (h[0] + a) | 0; h[1] = (h[1] + b) | 0; h[2] = (h[2] + c) | 0; h[3] = (h[3] + d) | 0;
      h[4] = (h[4] + e) | 0; h[5] = (h[5] + f) | 0; h[6] = (h[6] + g) | 0; h[7] = (h[7] + hh) | 0;
    }
    return h.map(function (x) { return ('00000000' + (x >>> 0).toString(16)).slice(-8); }).join('');
  }

  var platform = {
    sha256Hex: sha256Hex,
    randomHex: function (n) {
      var buf = new Uint8Array(n);
      crypto.getRandomValues(buf);
      return Array.from(buf).map(function (b) { return ('0' + b.toString(16)).slice(-2); }).join('');
    },
    now: function () { return new Date(); },
  };

  var tabs = null;
  function text(v) { return v === true ? 'TRUE' : v === false ? 'FALSE' : v === null || v === undefined ? '' : String(v); }
  function textRow(obj) { var o = {}; Object.keys(obj).forEach(function (k) { o[k] = text(obj[k]); }); return o; }
  function tab(name) { return (tabs[name] = tabs[name] || []); }
  var store = {
    readAll: function (name) { return tab(name).map(function (r) { return Object.assign({}, r); }); },
    append: function (name, obj) { tab(name).push(textRow(obj)); },
    update: function (name, field, value, patch) {
      var row = tab(name).filter(function (r) { return r[field] === String(value); })[0];
      if (!row) return false;
      Object.assign(row, textRow(patch));
      return true;
    },
    remove: function (name, field, value) {
      var before = tab(name).length;
      tabs[name] = tab(name).filter(function (r) { return r[field] !== String(value); });
      return before - tabs[name].length;
    },
  };

  // 연습용 파일 보관함. 실제로는 구글 드라이브가 맡는 일이다.
  // 글자 뽑기 흉내: 올린 내용이 글자이고 "이 수 증"이 들어 있으면 그 글자를 그대로 돌려준다.
  var fileItems = {};
  var tableItems = {};
  // 올린 파일의 글자(연습용 공문은 그냥 글자 파일로 본다).
  function plainText(base64) {
    try {
      var bin = atob(base64);
      var bytes = new Uint8Array(bin.length);
      for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      return new TextDecoder('utf-8').decode(bytes);
    } catch (e) { return ''; }
  }
  // 연습용 AI. 키는 받아도 어디에도 두지 않고 "켜짐"만 기억한다. Claude에 보내지 않고 정해 둔 초안을 돌려준다.
  var AI_KEY = DATA_KEY + '.ai';
  var ai = {
    hasKey: function () { try { return sessionStorage.getItem(AI_KEY) === '1'; } catch (e) { return false; } },
    setKey: function () { try { sessionStorage.setItem(AI_KEY, '1'); } catch (e) { /* 넘어감 */ } },
    clearKey: function () { try { sessionStorage.removeItem(AI_KEY); } catch (e) { /* 넘어감 */ } },
    send: function (body) {
      var doc = body.messages[0].content[0];
      var text = doc.type === 'text' ? doc.text : plainText(doc.source.data);
      if (text.indexOf('오류') !== -1) return { code: 529, data: null };
      var year = todayKst_(platform.now()).slice(0, 4);
      var due = ymd_(platform.now().getTime() + 9 * 3600 * 1000 + 5 * 86400000);
      var draft = { kind: '표', title: '체육복 치수 조사', notice: '학생 체육복 치수와 수량을 적어 주세요.', due: due, courseName: '', courseFrom: '', courseTo: '', courseHours: '', cols: [{ name: '치수', type: '선택', options: ['S', 'M', 'L'] }, { name: '수량', type: '숫자', options: [] }], jobTypes: ['교원'] };
      if (text.indexOf('연수') !== -1) draft = { kind: '연수', title: '심폐소생술 연수 이수 현황 제출', notice: '올해 심폐소생술 연수 이수 현황을 확인합니다.', due: due, courseName: '심폐소생술', courseFrom: year + '-01-01', courseTo: year + '-12-31', courseHours: '4', cols: [], jobTypes: [] };
      else if (text.indexOf('계획서') !== -1) draft = { kind: '파일', title: '학급 운영 계획서 제출', notice: '양식에 맞춰 계획서를 내 주세요.', due: due, courseName: '', courseFrom: '', courseTo: '', courseHours: '', cols: [], jobTypes: [] };
      return { code: 200, data: { stop_reason: 'end_turn', content: [{ type: 'text', text: JSON.stringify(draft) }] } };
    },
  };

  var files = {
    odtContent: function (base64) {
      var text = plainText(base64);
      return text === '' ? null : '<text:p>' + text.replace(/&/g, '&amp;').replace(/</g, '&lt;') + '</text:p>';
    },
    hwpxSections: function (base64) {
      var text = plainText(base64);
      return text === '' ? null : ['<hp:p><hp:t>' + text.replace(/&/g, '&amp;').replace(/</g, '&lt;') + '</hp:t></hp:p>'];
    },
    save: function (ownerId, fileName, mimeType, base64) {
      var id = 'demo-' + platform.randomHex(6);
      fileItems[id] = { fileName: fileName, mimeType: mimeType, base64: base64 };
      return id;
    },
    saveIn: function (parts, fileName, mimeType, base64) {
      var id = 'demo-' + platform.randomHex(6);
      fileItems[id] = { fileName: fileName, mimeType: mimeType, base64: base64 };
      return id;
    },
    extractText: function (fileId) {
      var item = fileItems[fileId];
      if (!item) return '';
      var binary = atob(item.base64);
      var bytes = new Uint8Array(binary.length);
      for (var i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
      var decoded = new TextDecoder('utf-8').decode(bytes);
      return decoded.indexOf('이 수 증') !== -1 ? decoded : '';
    },
    read: function (fileId) {
      var item = fileItems[fileId];
      return item ? { fileName: item.fileName, mimeType: item.mimeType, base64: item.base64 } : null;
    },
    remove: function (fileId) { delete fileItems[fileId]; delete tableItems[fileId]; },
    // 표 입력 취합의 스프레드시트 흉내.
    tableCreate: function (parts, name, rows) {
      var id = 'demo-' + platform.randomHex(6);
      tableItems[id] = rows.map(function (r) { return r.map(String); });
      return id;
    },
    tableRows: function (id) { return tableItems[id] ? tableItems[id].map(function (r) { return r.slice(); }) : null; },
    tableSetRows: function (id, changes) { changes.forEach(function (c) { tableItems[id][c.index] = c.values.map(String); }); },
    tableAppend: function (id, rows) { rows.forEach(function (r) { tableItems[id].push(r.map(String)); }); },
    // 아래 넷은 실제로는 구글이 하는 일이다. 연습용 엑셀은 탭과 줄바꿈으로 나눈 글자로 친다.
    size: function (fileId) { return fileItems[fileId] ? atob(fileItems[fileId].base64).length : -1; },
    zip: function (entries) {
      var missing = [];
      var inside = [];
      entries.forEach(function (entry) {
        var item = fileItems[entry.fileId];
        if (!item) { missing.push(entry.name); return; }
        inside.push({ name: entry.name, bytes: bytesOf(item.base64) });
      });
      return { base64: bytesToBase64_(zipStore_(inside)), missing: missing };
    },
    sheetRows: function (fileName, base64) {
      var decoded = textOf(base64);
      return decoded === '읽기실패' ? null : decoded.split('\n').map(function (line) { return line.split('\t'); });
    },
    sheetFill: function (fileName, base64, cells) {
      var rows = textOf(base64).split('\n').map(function (line) { return line.split('\t'); });
      cells.forEach(function (c) {
        while (rows.length <= c.row) rows.push([]);
        while (rows[c.row].length <= c.col) rows[c.row].push('');
        rows[c.row][c.col] = c.value;
      });
      return bytesToBase64_(utf8Bytes_(rows.map(function (r) { return r.join('\t'); }).join('\n')));
    },
  };
  function bytesOf(base64) {
    var binary = atob(base64);
    var bytes = [];
    for (var i = 0; i < binary.length; i++) bytes.push(binary.charCodeAt(i));
    return bytes;
  }
  function textOf(base64) { return new TextDecoder('utf-8').decode(new Uint8Array(bytesOf(base64))); }

  function person(id, job, dept, grade, role, last4, admin) {
    return { 아이디: id, 직종: job, 부서: dept, 학년: grade, 반: '', 교원구분: role, 관리자: admin ? 'TRUE' : '', 전화뒷자리: last4, 비밀번호: '', 상태: '', 첫로그인: '', 실패횟수: '' };
  }
  function seed() {
    tabs = {
      교직원: [
        person('김하늘', '교원', '교무부', '3', '담임', '0123', true),
        person('박서연', '교원', '교무부', '', '비교과', '4821'),
        person('이준호', '교원', '교무부', '', '전담', '5550'),
        person('정다은', '교원', '교무부', '1', '담임', '0007'),
        person('오세훈', '일반직', '행정실', '', '', '3141'),
        person('한지우', '공무직', '행정실', '', '', '2718'),
      ],
      세션: [],
      설정: [{ 항목: '학교이름', 값: '마천초등학교' }],
      직종: [{ 이름: '교원' }, { 이름: '일반직' }, { 이름: '공무직' }],
      필수연수: DEFAULT_COURSES.map(textRow),
      이수증: [],
      요청: [],
      요청대상: [],
      제출파일: [],
      학생: [
        { 학년: '3', 반: '', 번호: '1', 이름: '가상학생1' }, { 학년: '3', 반: '', 번호: '2', 이름: '가상학생2' },
        { 학년: '1', 반: '', 번호: '1', 이름: '가상학생3' }, { 학년: '5', 반: '', 번호: '1', 이름: '가상학생4' },
      ],
      열람기록: [],
    };
    issueAccounts(store, platform);
  }
  function save() {
    // 저장 못 해도(큰 파일로 저장 공간이 넘쳐도) 이 화면에서는 계속 쓸 수 있다.
    try { sessionStorage.setItem(DATA_KEY, JSON.stringify(tabs)); } catch (e) { /* 넘어감 */ }
    try { sessionStorage.setItem(FILES_KEY, JSON.stringify(fileItems)); } catch (e) { /* 넘어감 */ }
    try { sessionStorage.setItem(FILES_KEY + '.tables', JSON.stringify(tableItems)); } catch (e) { /* 넘어감 */ }
  }

  function loadCore(i) {
    if (i >= CORE.length) return Promise.resolve();
    return new Promise(function (resolve, reject) {
      var s = document.createElement('script');
      s.src = '../backend/src/core/' + CORE[i];
      s.onload = resolve;
      s.onerror = function () { reject(new Error(CORE[i])); };
      document.head.appendChild(s);
    }).then(function () { return loadCore(i + 1); });
  }

  App.demo = {
    sha256Hex: sha256Hex,
    handle: function (request) {
      // 실제 뒷단처럼 JSON으로 한 번 오갔다 온 값을 돌려준다.
      var response = JSON.parse(JSON.stringify(handle(JSON.parse(JSON.stringify(request)), store, platform, files, ai)));
      save();
      return response;
    },
    ready: loadCore(0).then(function () {
      var saved = null;
      try { saved = JSON.parse(sessionStorage.getItem(DATA_KEY)); } catch (e) { saved = null; }
      if (saved && saved['교직원'] && saved['필수연수'] && saved['요청']) {
        tabs = saved;
        try { fileItems = JSON.parse(sessionStorage.getItem(FILES_KEY)) || {}; } catch (e) { fileItems = {}; }
        try { tableItems = JSON.parse(sessionStorage.getItem(FILES_KEY + '.tables')) || {}; } catch (e) { tableItems = {}; }
      } else { seed(); save(); }
    }),
  };
})();
