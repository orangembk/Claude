// 시험 도우미: core 파일을 앱스 스크립트처럼 전역 범위 하나에서 실행한다.
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const crypto = require('node:crypto');

const CORE_DIR = path.join(__dirname, '..', 'src', 'core');
const GAS_DIR = path.join(__dirname, '..', 'src', 'gas');
const CORE_FILES = ['util.js', 'password.js', 'accounts.js', 'auth.js', 'settings.js', 'certparse.js', 'courses.js', 'status.js', 'certs.js', 'targets.js', 'requests.js', 'survey.js', 'xlsx.js', 'template.js', 'bundle.js', 'filereq.js', 'tablereq.js', 'hwp.js', 'notice.js', 'router.js'];

function readExisting(dir, names) {
  return names
    .map((n) => path.join(dir, n))
    .filter((p) => fs.existsSync(p))
    .map((p) => fs.readFileSync(p, 'utf8'))
    .join('\n');
}

function loadCore(extraGasFiles, globals) {
  const source = readExisting(CORE_DIR, CORE_FILES) + '\n' + readExisting(GAS_DIR, extraGasFiles || []);
  const context = Object.assign({}, globals || {});
  vm.createContext(context);
  vm.runInContext(source, context, { filename: 'core-bundle.js' });
  return context;
}

function makeMemStore(initial) {
  const tabs = {};
  for (const [name, rows] of Object.entries(initial || {})) {
    tabs[name] = rows.map((r) => stringifyRow(r));
  }
  const tab = (name) => (tabs[name] = tabs[name] || []);
  return {
    tabs,
    readAll: (name) => tab(name).map((r) => Object.assign({}, r)),
    append: (name, obj) => { tab(name).push(stringifyRow(obj)); },
    appendMany: (name, list) => { list.forEach((obj) => tab(name).push(stringifyRow(obj))); },
    update: (name, keyField, keyValue, patch) => {
      const row = tab(name).find((r) => r[keyField] === String(keyValue));
      if (!row) return false;
      Object.assign(row, stringifyRow(patch));
      return true;
    },
    remove: (name, keyField, keyValue) => {
      const before = tab(name).length;
      tabs[name] = tab(name).filter((r) => r[keyField] !== String(keyValue));
      return before - tabs[name].length;
    },
  };
}

function stringifyRow(obj) {
  const out = {};
  for (const [k, v] of Object.entries(obj)) {
    out[k] = v === true ? 'TRUE' : v === false ? 'FALSE' : v == null ? '' : String(v);
  }
  return out;
}

function makePlatform(opts) {
  let now = (opts && opts.now) || new Date('2026-12-18T00:00:00.000Z');
  return {
    sha256Hex: (str) => crypto.createHash('sha256').update(String(str), 'utf8').digest('hex'),
    randomHex: (bytes) => crypto.randomBytes(bytes).toString('hex'),
    now: () => new Date(now.getTime()),
    setNow: (d) => { now = d; },
  };
}

module.exports = { loadCore, makeMemStore, makePlatform };

// 2차원 배열로 된 가짜 스프레드시트. 앱스 스크립트 Sheet API 중 sheets.js가 쓰는 것만 흉내 낸다.
function makeFakeSpreadsheet(tabs) {
  const sheets = {};
  const makeSheet = (name, grid) => {
    const data = grid.map((r) => r.slice());
    const rawWrites = [];
    // 실제 시트처럼: 작은따옴표로 시작하는 문자열은 따옴표를 뺀 글자 그대로 저장된다.
    const store = (v) => { rawWrites.push(v); return typeof v === 'string' && v.charAt(0) === "'" ? v.slice(1) : v; };
    const width = () => data.reduce((m, r) => Math.max(m, r.length), 0);
    const pad = () => { const w = width(); data.forEach((r) => { while (r.length < w) r.push(''); }); };
    const sheet = {
      data,
      rawWrites,
      setCalls: 0,
      deleteCalls: 0,
      getName: () => name,
      getLastRow: () => data.length,
      getLastColumn: () => width(),
      getDataRange: () => ({ getValues: () => { pad(); return data.map((r) => r.slice()); } }),
      getRange: (row, col, nRows, nCols) => ({
        getValues: () => {
          const out = [];
          for (let r = 0; r < (nRows || 1); r++) {
            const line = [];
            for (let c = 0; c < (nCols || 1); c++) line.push((data[row - 1 + r] || [])[col - 1 + c] ?? '');
            out.push(line);
          }
          return out;
        },
        setValues: (values) => {
          sheet.setCalls++;
          values.forEach((line, r) => {
            while (data.length < row + r) data.push([]);
            line.forEach((v, c) => { data[row - 1 + r][col - 1 + c] = store(v); });
          });
          pad();
        },
      }),
      appendRow: (line) => { data.push(line.map(store)); pad(); },
      deleteRow: (row) => { sheet.deleteCalls++; data.splice(row - 1, 1); },
      deleteRows: (row, count) => { sheet.deleteCalls++; data.splice(row - 1, count); },
    };
    return sheet;
  };
  for (const [name, grid] of Object.entries(tabs || {})) sheets[name] = makeSheet(name, grid);
  return {
    sheets,
    getSheetByName: (name) => sheets[name] || null,
    insertSheet: (name) => (sheets[name] = makeSheet(name, [])),
  };
}

module.exports.makeFakeSpreadsheet = makeFakeSpreadsheet;

// 메모리 Files 구현. extractText는 setText로 정해 둔 글자를 돌려준다.
function makeMemFiles(textById) {
  const items = {};
  const tables = {};
  const texts = Object.assign({}, textById || {});
  let nextText = '';
  let failNext = false;
  let seq = 0;
  return {
    items,
    setText: (text) => { nextText = text; },
    // 시험용 odt: 'ODT:' 뒤에 content.xml을 적은 글자를 base64로 준다.
    odtContent: (base64) => {
      const raw = Buffer.from(String(base64), 'base64').toString('utf8');
      return raw.startsWith('ODT:') ? raw.slice(4) : null;
    },
    // 시험용 hwpx: 'HWPX:' 뒤에 본문 XML을 적은 글자를 base64로 준다.
    hwpxSections: (base64) => {
      const raw = Buffer.from(String(base64), 'base64').toString('utf8');
      return raw.startsWith('HWPX:') ? [raw.slice(5)] : null;
    },
    failExtract: () => { failNext = true; },
    save: (ownerId, fileName, mimeType, base64) => {
      const id = 'f' + (++seq);
      items[id] = { ownerId, fileName, mimeType, base64 };
      return id;
    },
    saveIn: (parts, fileName, mimeType, base64) => {
      const id = 'f' + (++seq);
      items[id] = { folder: parts.join('/'), fileName, mimeType, base64 };
      return id;
    },
    extractText: (fileId) => {
      if (failNext) { failNext = false; throw new Error('글자 뽑기 실패'); }
      return fileId in texts ? texts[fileId] : nextText;
    },
    read: (fileId) => {
      const it = items[fileId];
      return it ? { fileName: it.fileName, mimeType: it.mimeType, base64: it.base64 } : null;
    },
    remove: (fileId) => { delete items[fileId]; delete tables[fileId]; },
    // 표 입력 취합의 스프레드시트 흉내. tables: id -> {folder, name, rows}
    tables,
    tableCreate: (parts, name, rows) => {
      const id = 't' + (++seq);
      tables[id] = { folder: Array.from(parts).join('/'), name, rows: Array.from(rows, (r) => Array.from(r, String)) };
      return id;
    },
    tableRows: (id) => (tables[id] ? tables[id].rows.map((r) => r.slice()) : null),
    tableSetRows: (id, changes) => { changes.forEach((c) => { tables[id].rows[c.index] = Array.from(c.values, String); }); },
    tableAppend: (id, rows) => { rows.forEach((r) => tables[id].rows.push(Array.from(r, String))); },
    // 아래 넷은 실제로는 구글이 하는 일. 가짜 엑셀은 탭과 줄바꿈으로 나눈 글자다.
    size: (fileId) => (items[fileId] ? Buffer.from(items[fileId].base64, 'base64').length : -1),
    zip: (entries) => {
      const missing = entries.filter((e) => !items[e.fileId]).map((e) => e.name);
      const names = entries.filter((e) => items[e.fileId]).map((e) => e.name);
      return { base64: Buffer.from(JSON.stringify(names), 'utf8').toString('base64'), missing };
    },
    sheetRows: (fileName, base64) => {
      const text = Buffer.from(base64, 'base64').toString('utf8');
      return text === '읽기실패' ? null : text.split('\n').map((line) => line.split('\t'));
    },
    failFill: false,
    sheetFill(fileName, base64, cells) {
      if (this.failFill) return null;
      const rows = Buffer.from(base64, 'base64').toString('utf8').split('\n').map((line) => line.split('\t'));
      cells.forEach((c) => {
        while (rows.length <= c.row) rows.push([]);
        while (rows[c.row].length <= c.col) rows[c.row].push('');
        rows[c.row][c.col] = c.value;
      });
      return Buffer.from(rows.map((r) => r.join('\t')).join('\n'), 'utf8').toString('base64');
    },
  };
}

module.exports.makeMemFiles = makeMemFiles;

// 가짜 구글 드라이브. files.js가 쓰는 DriveApp·PropertiesService·UrlFetchApp·ScriptApp만 흉내 낸다.
//   drive.nodes: id -> {id, kind:'folder'|'file', name, parent, trashed, bytes, mimeType}
//   drive.calls: UrlFetchApp.fetch 기록.  drive.ocrText: 글자 뽑기가 돌려줄 글자.
//   drive.failCopy / drive.failExport: true면 그 단계가 실패한다.
function makeFakeDrive() {
  const nodes = {};
  const props = {};
  let seq = 0;
  const drive = { nodes, props, calls: [], ocrText: '', failCopy: false, failExport: false, failOpen: false, sheetValues: [['이름', '이수일'], ['확인', '']], written: [], flushed: 0, zipped: [] };
  const iter = (list) => { let i = 0; return { hasNext: () => i < list.length, next: () => list[i++] }; };
  const wrap = (n) => (n.kind === 'folder' ? folderApi(n) : fileApi(n));
  const add = (n) => { n.id = 'id' + (++seq); n.trashed = false; nodes[n.id] = n; return n; };
  const folderApi = (n) => ({
    getId: () => n.id,
    getName: () => n.name,
    isTrashed: () => n.trashed,
    getFoldersByName: (name) => iter(Object.values(nodes).filter((c) => c.kind === 'folder' && c.parent === n.id && c.name === name && !c.trashed).map(wrap)),
    createFolder: (name) => wrap(add({ kind: 'folder', name, parent: n.id })),
    createFile: (blob) => wrap(add({ kind: 'file', name: blob.name, parent: n.id, bytes: blob.bytes, mimeType: blob.mimeType })),
  });
  const fileApi = (n) => ({
    getId: () => n.id,
    getName: () => n.name,
    getMimeType: () => n.mimeType,
    isTrashed: () => n.trashed,
    setTrashed: (v) => { n.trashed = v; },
    moveTo: (folder) => { n.parent = folder.getId(); },
    getSize: () => n.bytes.length,
    getBlob: () => ({ name: n.name, getBytes: () => n.bytes, setName(name) { this.name = name; return this; } }),
  });
  const root = add({ kind: 'folder', name: '내 드라이브', parent: null });
  // 실제 시트처럼: 작은따옴표로 시작하는 글자는 따옴표를 뺀 글자로 들어간다.
  const gridSheet = (n) => ({
    getLastRow: () => n.grid.length,
    getDataRange: () => ({ getDisplayValues: () => n.grid.map((r) => r.slice()) }),
    getRange: (row, col, rows, cols) => {
      let format = '';
      return { setNumberFormat(f) { format = f; return this; }, setValues(values) {
        if (values.length !== rows || values.some((r) => r.length !== cols)) throw new Error('범위와 값의 크기가 다름');
        values.forEach((r, i) => {
          while (n.grid.length < row + i) n.grid.push([]);
          r.forEach((v, k) => { n.grid[row - 1 + i][col - 1 + k] = String(v).charAt(0) === "'" ? String(v).slice(1) : String(v); });
          n.formats.push(format);
        });
        return this;
      } };
    },
  });
  const get = (id, kind) => {
    const n = nodes[id];
    if (!n || n.kind !== kind) throw new Error('찾을 수 없음: ' + id);
    return wrap(n);
  };
  const response = (code, text) => ({ getResponseCode: () => code, getContentText: () => text });
  drive.globals = {
    DriveApp: { getRootFolder: () => wrap(root), getFolderById: (id) => get(id, 'folder'), getFileById: (id) => get(id, 'file') },
    PropertiesService: { getScriptProperties: () => ({
      getProperty: (k) => (k in props ? props[k] : null),
      setProperty: (k, v) => { props[k] = String(v); },
    }) },
    ScriptApp: { getOAuthToken: () => 'fake-token' },
    SpreadsheetApp: {
      flush: () => { drive.flushed++; },
      // 새 스프레드시트는 내 드라이브 맨 위에 생긴다. grid에 칸 값을, formats에 적을 때 쓴 서식을 둔다.
      create: (name) => {
        const n = add({ kind: 'file', name, parent: root.id, bytes: [], mimeType: 'application/vnd.google-apps.spreadsheet', grid: [], formats: [] });
        return { getId: () => n.id, getSheets: () => [gridSheet(n)] };
      },
      openById: (id) => {
        const n = nodes[id];
        if (n && n.grid) return { getSheets: () => [gridSheet(n)] };
        if (drive.failOpen || !n || n.mimeType !== 'application/vnd.google-apps.spreadsheet') throw new Error('열 수 없음');
        return { getSheets: () => [{
          getDataRange: () => ({ getDisplayValues: () => {
            const values = drive.sheetValues.map((r) => r.slice());
            // 앞서 내보낸 파일을 다시 올린 것이면 그때 적은 값이 보인다. 수식으로 풀리는 상황(runFormulas)도 흉내 낸다.
            const source = nodes[n.copiedFrom];
            const text = source ? Buffer.from(source.bytes).toString('utf8') : '';
            if (text.indexOf('XLSX:') === 0) {
              JSON.parse(text.slice(5)).forEach((c) => {
                while (values.length < c.row) values.push([]);
                values[c.row - 1][c.col - 1] = c.formula ? '2' : String(c.value);
              });
            }
            return values;
          } }),
          getRange: (row, col) => {
            const cell = { row, col, format: '' };
            return { setNumberFormat(f) { cell.format = f; return this; }, setValue(v) {
              // 실제 시트처럼: 작은따옴표로 시작하면 따옴표를 뺀 글자로, =로 시작하면 수식으로 들어간다.
              const quoted = typeof v === 'string' && v.charAt(0) === "'";
              cell.value = quoted ? v.slice(1) : v;
              cell.formula = drive.runFormulas ? String(cell.value).charAt(0) === '=' : !quoted && String(v).charAt(0) === '=';
              drive.written.push(cell);
              return this;
            } };
          },
        }] };
      },
    },
    UrlFetchApp: { fetch: (url, options) => {
      drive.calls.push({ url, options });
      if (drive.onFetch) drive.onFetch(url);
      const copy = /\/drive\/v3\/files\/([^/?]+)\/copy/.exec(url);
      if (copy) {
        if (drive.failCopy) return response(403, '{"error":{}}');
        const source = nodes[copy[1]];
        const body = JSON.parse(options.payload);
        const doc = add({ kind: 'file', name: body.name, parent: body.parents ? body.parents[0] : source.parent, bytes: [], mimeType: body.mimeType, copiedFrom: source.id });
        return response(200, JSON.stringify({ id: doc.id }));
      }
      if (/\/export\?/.test(url)) {
        if (drive.failExport) throw new Error('export 실패');
        const doc = nodes[/files\/([^/?]+)\/export/.exec(url)[1]];
        if (doc.mimeType === 'application/vnd.google-apps.spreadsheet') {
          const out = Buffer.from('XLSX:' + JSON.stringify(drive.dropWrites ? [] : drive.written), 'utf8');
          return { getResponseCode: () => 200, getContentText: () => '', getContent: () => Array.from(out) };
        }
        const source = Object.values(nodes).find((n) => n.kind === 'file' && n.id === doc.copiedFrom);
        // 글자 파일은 내용 그대로, 그 밖에는 정해 둔 글자를 돌려준다.
        const text = source && source.mimeType === 'text/plain' ? Buffer.from(source.bytes).toString('utf8') : drive.ocrText;
        return response(200, '\uFEFF' + text);
      }
      return response(404, '');
    } },
    Utilities: {
      Charset: { UTF_8: 'utf8' },
      base64Decode: (s) => Array.from(Buffer.from(s, 'base64')),
      base64Encode: (v) => Buffer.from(v).toString('base64'),
      newBlob: (bytes, mimeType, name) => ({ bytes, mimeType, name }),
      // 가짜 엑셀 속: 적은 칸마다 글자면 <t>, 수식이면 <f>.
      unzip: (blob) => {
        const text = Buffer.from(blob.bytes).toString('utf8');
        const cells = text.indexOf('XLSX:') === 0 ? JSON.parse(text.slice(5)) : [];
        const xml = cells.map((c) => (c.formula ? '<c><f>' + String(c.value).slice(1) + '</f></c>' : '<c><is><t>' + c.value + '</t></is></c>')).join('');
        return [{ getName: () => 'xl/worksheets/sheet1.xml', getDataAsString: () => '<worksheet>' + xml + '</worksheet>' }, { getName: () => 'xl/styles.xml', getDataAsString: () => '<fonts/>' }];
      },
      zip: (blobs, name) => { drive.zipped = blobs.map((x) => x.name); return { getBytes: () => Array.from(Buffer.from('ZIP:' + drive.zipped.join('|'), 'utf8')) }; },
    },
  };
  drive.live = () => Object.values(nodes).filter((n) => !n.trashed);
  drive.pathOf = (n) => { const parts = []; for (let c = n; c && c.parent; c = nodes[c.parent]) parts.unshift(c.name); return parts.join('/'); };
  return drive;
}

module.exports.makeFakeDrive = makeFakeDrive;

// AI 연결 흉내. 키는 여기(비밀 보관함 흉내)에만 있고, 보낸 요청은 sent에 쌓인다.
function makeMemAi() {
  const ai = {
    key: '',
    sent: [],
    reply: { code: 200, data: { stop_reason: 'end_turn', content: [{ type: 'text', text: '{}' }] } },
    hasKey: () => ai.key !== '',
    setKey: (key) => { ai.key = key; },
    clearKey: () => { ai.key = ''; },
    send: (body) => { ai.sent.push(JSON.parse(JSON.stringify(body))); return ai.reply; },
  };
  return ai;
}
module.exports.makeMemAi = makeMemAi;
