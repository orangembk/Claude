// 학교 설정. "설정" 탭의 항목/값 줄로 저장한다.

var TAB_SETTINGS = '설정';
var SETTING_DEFS = {
  // 학교 이름이 비어 있으면 화면은 앱에 등록한 학교 이름(web/schools.json)을 보여 준다.
  schoolName: { label: '학교이름', type: 'text', fallback: '' },
  yearStart: { label: '기준연도시작', type: 'text', fallback: '01-01' },
  packagePublic: { label: '꾸러미공개', type: 'bool', fallback: true },
  aiEnabled: { label: 'AI사용', type: 'bool', fallback: false },
  aiModel: { label: 'AI모델', type: 'text', fallback: 'claude-haiku-5-5' },
};
var SETTING_KEYS = ['schoolName', 'yearStart', 'packagePublic', 'aiEnabled', 'aiModel'];

function getSettings(store) {
  var stored = {};
  store.readAll(TAB_SETTINGS).forEach(function (r) { stored[String(r['항목']).trim()] = r['값']; });
  var out = {};
  SETTING_KEYS.forEach(function (key) {
    var def = SETTING_DEFS[key];
    var has = Object.prototype.hasOwnProperty.call(stored, def.label) && String(stored[def.label]).trim() !== '';
    if (!has) out[key] = def.fallback;
    else out[key] = def.type === 'bool' ? toBool(stored[def.label]) : String(stored[def.label]).trim();
  });
  return out;
}

function isValidMonthDay_(value) {
  var m = /^(\d{2})-(\d{2})$/.exec(value);
  if (!m) return false;
  var month = parseInt(m[1], 10);
  var day = parseInt(m[2], 10);
  var days = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  return month >= 1 && month <= 12 && day >= 1 && day <= days[month - 1];
}

function setSettings(store, patch) {
  var changes = [];
  for (var i = 0; i < SETTING_KEYS.length; i++) {
    var key = SETTING_KEYS[i];
    if (!patch || !Object.prototype.hasOwnProperty.call(patch, key)) continue;
    var def = SETTING_DEFS[key];
    var value;
    if (def.type === 'bool') {
      value = toBool(patch[key]) ? 'TRUE' : 'FALSE';
    } else {
      value = String(patch[key] === null || patch[key] === undefined ? '' : patch[key]).trim();
      if (key === 'schoolName' && value === '') return { ok: false, reason: '학교 이름을 적어 주세요.' };
      if (key === 'yearStart' && !isValidMonthDay_(value)) return { ok: false, reason: '기준 연도 시작일은 03-01처럼 월-일로 적어 주세요.' };
      if (key === 'aiModel' && value === '') return { ok: false, reason: 'AI 모델 이름을 적어 주세요.' };
    }
    changes.push({ label: def.label, value: value });
  }
  // 검증을 모두 통과한 뒤에만 쓴다(일부만 저장되는 일을 막음).
  changes.forEach(function (c) {
    if (!store.update(TAB_SETTINGS, '항목', c.label, { '값': c.value })) {
      store.append(TAB_SETTINGS, { '항목': c.label, '값': c.value });
    }
  });
  return { ok: true };
}
