// 시험 도우미: core 파일을 앱스 스크립트처럼 전역 범위 하나에서 실행한다.
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const crypto = require('node:crypto');

const CORE_DIR = path.join(__dirname, '..', 'src', 'core');
const GAS_DIR = path.join(__dirname, '..', 'src', 'gas');
const CORE_FILES = ['util.js', 'password.js', 'accounts.js', 'auth.js', 'settings.js', 'router.js'];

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
