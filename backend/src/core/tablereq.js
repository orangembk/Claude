// 표 입력 취합: 요청마다 스프레드시트 하나를 만들고, 대상자가 자기 줄의 칸을 채운다.
// 시트의 줄: [담당, 상태, 고친때, 칸1, 칸2, ...]. 첫 줄은 머리글이다.
// 적은 내용은 본인, 요청을 만든 사람, 관리자만 본다. '서로 보기'를 켠 요청만 대상자끼리 본다.

var TABLE_MAX_COLS_ = 15;
var TABLE_MAX_ROWS_ = 500;
var TABLE_CELL_MAX_ = 200;
var TABLE_TYPES_ = ['글자', '숫자', '선택'];
var TABLE_HEAD_ = ['담당', '상태', '고친때'];
var TABLE_GONE_ = '표를 찾을 수 없습니다. 드라이브에서 지워졌을 수 있습니다.';

function cleanCols_(raw, preMode) {
  var list = Array.isArray(raw) ? raw : [];
  if (list.length === 0) return { error: '칸을 하나 이상 만들어 주세요.' };
  if (list.length > TABLE_MAX_COLS_) return { error: '칸은 15개까지 만들 수 있습니다.' };
  var cols = [];
  var seen = {};
  for (var i = 0; i < list.length; i++) {
    var c = list[i] !== null && typeof list[i] === 'object' ? list[i] : {};
    var name = text_(c.name, 21);
    if (name === '' || name.length > 20) return { error: '칸 이름을 20자 안으로 적어 주세요.' };
    if (seen[name] || TABLE_HEAD_.indexOf(name) !== -1) return { error: '같은 이름의 칸이 있습니다: ' + name };
    seen[name] = true;
    if (TABLE_TYPES_.indexOf(c.type) === -1) return { error: '칸 종류를 다시 골라 주세요.' };
    var options = [];
    if (c.type === '선택') {
      (Array.isArray(c.options) ? c.options : []).forEach(function (o) {
        var value = text_(o, 30);
        if (value !== '' && options.indexOf(value) === -1) options.push(value);
      });
      if (options.length < 2 || options.length > 20) return { error: "'" + name + "' 칸의 선택 목록을 2개 이상 20개 이하로 적어 주세요." };
    }
    var preset = preMode && c.preset === true;
    cols.push({ name: name, type: c.type, options: options, required: !preset && c.required === true, preset: preset });
  }
  return { value: cols };
}

// ── 학생 취합: 자료 시트 '학생' 탭(학년, 반, 번호, 이름)의 명렬을 줄로 넣는다 ──
var TAB_STUDENTS = '학생';

function numberOrder_(a, b) {
  return (parseInt(a, 10) || 0) - (parseInt(b, 10) || 0) || (a < b ? -1 : a > b ? 1 : 0);
}

function studentRoster_(store) {
  var rows;
  try { rows = store.readAll(TAB_STUDENTS); } catch (e) { rows = []; } // 탭을 아직 만들지 않은 학교
  var out = [];
  rows.forEach(function (r) {
    var grade = text_(r['학년'], 10).replace(/\s*학년$/, '');
    if (grade === '') return;
    out.push({ grade: grade, klass: text_(r['반'], 10).replace(/\s*반$/, ''), no: text_(r['번호'], 10), name: text_(r['이름'], 50) });
  });
  out.sort(function (a, b) { return numberOrder_(a.grade, b.grade) || numberOrder_(a.klass, b.klass) || numberOrder_(a.no, b.no); });
  return out;
}

// 그 학년(과 반)의 담임이 한 사람일 때만 그 사람. 아니면 ''.
function homeroomOf_(staff, grade, klass) {
  var found = staff.filter(function (p) {
    return isActiveStaff_(p) && p.role === '담임' && String(p.grade) === grade && (String(p.klass || '') === '' || klass === '' || String(p.klass) === klass);
  });
  return found.length === 1 ? found[0].id : '';
}

function classLabel_(grade, klass) {
  return grade + '학년' + (klass !== '' ? ' ' + klass + '반' : '');
}

// 새 요청 화면에 줄 학년·반 목록. 학생 이름은 싣지 않는다.
function studentClasses_(store, staff) {
  var out = [];
  var at = {};
  studentRoster_(store).forEach(function (p) {
    var key = p.grade + '\u0000' + p.klass;
    if (at[key] === undefined) { at[key] = out.length; out.push({ grade: p.grade, klass: p.klass, count: 0, owner: homeroomOf_(staff, p.grade, p.klass) }); }
    out[at[key]].count++;
  });
  return out;
}

// 고른 학년·반의 학생으로 칸과 줄을 만든다. {error} 또는 {cols(다듬기 전), rows}.
function studentRows_(store, staff, s) {
  var userCols = Array.isArray(s.cols) ? s.cols : [];
  if (userCols.length === 0) return { error: '칸을 하나 이상 만들어 주세요.' };
  var chosen = Array.isArray(s.classes) ? s.classes : [];
  if (chosen.length === 0) return { error: '대상 학년·반을 하나 이상 골라 주세요.' };
  var roster = studentRoster_(store);
  var ownerOf = {};
  for (var i = 0; i < chosen.length; i++) {
    var c = chosen[i] !== null && typeof chosen[i] === 'object' ? chosen[i] : {};
    var grade = text_(c.grade, 10);
    var klass = text_(c.klass, 10);
    var label = classLabel_(grade, klass);
    if (!roster.some(function (p) { return p.grade === grade && p.klass === klass; })) return { error: label + ' 학생이 학생 명렬에 없습니다. 화면을 새로 고쳐 주세요.' };
    var owner = homeroomOf_(staff, grade, klass);
    if (owner === '') return { error: label + ' 담임을 교직원 명단에서 찾지 못했습니다. 명단의 학년과 교원 구분(담임)을 확인해 주세요.' };
    ownerOf[grade + '\u0000' + klass] = owner;
  }
  var picked = roster.filter(function (p) { return ownerOf[p.grade + '\u0000' + p.klass] !== undefined; });
  var hasKlass = picked.some(function (p) { return p.klass !== ''; });
  var hasName = picked.some(function (p) { return p.name !== ''; });
  var preset = ['학년'].concat(hasKlass ? ['반'] : [], ['번호'], hasName ? ['이름'] : []);
  return {
    cols: preset.map(function (name) { return { name: name, type: '글자', preset: true }; }).concat(userCols.map(function (col) {
      var o = col !== null && typeof col === 'object' ? col : {};
      return { name: o.name, type: o.type, options: o.options, required: o.required, preset: false };
    })),
    rows: picked.map(function (p) {
      return { owner: ownerOf[p.grade + '\u0000' + p.klass], values: [p.grade].concat(hasKlass ? [p.klass] : [], [p.no], hasName ? [p.name] : []) };
    }),
  };
}

// 요청을 만들 때 표 설정을 검사한다. {error} 또는 {value: {cols, mode, share}, rows: [[담당, 미리 넣은 값...]]}.
// 입력 방식: 한줄(대상자마다 한 줄), 학생(학생 명렬), 미리(줄을 직접 넣음. 화면에서는 쓰지 않는다).
function cleanTable_(raw, staff, store) {
  var s = raw !== null && typeof raw === 'object' ? raw : {};
  if (s.mode !== '한줄' && s.mode !== '미리' && s.mode !== '학생') return { error: '입력 방식을 다시 골라 주세요.' };
  if (s.mode === '학생') {
    var built = studentRows_(store, staff, s);
    if (built.error) return built;
    s = { mode: '학생', share: s.share, cols: built.cols, rows: built.rows };
  }
  var cols = cleanCols_(s.cols, s.mode !== '한줄');
  if (cols.error) return cols;
  var value = { cols: cols.value, mode: s.mode, share: s.share === true };
  if (s.mode === '한줄') return { value: value, rows: null };
  var presetCount = value.cols.filter(function (c) { return c.preset; }).length;
  if (presetCount === 0) return { error: '미리 넣는 칸을 하나 이상 만들어 주세요.' };
  if (presetCount === value.cols.length) return { error: '대상자가 채울 칸을 하나 이상 만들어 주세요.' };
  var list = Array.isArray(s.rows) ? s.rows : [];
  if (list.length === 0) return { error: '미리 넣을 줄을 한 줄 이상 넣어 주세요.' };
  if (list.length > TABLE_MAX_ROWS_) return { error: '한 요청에는 500줄까지 넣을 수 있습니다.' };
  var active = {};
  targetOptions(staff).staff.forEach(function (p) { active[p.id] = true; });
  var rows = [];
  for (var i = 0; i < list.length; i++) {
    var r = list[i] !== null && typeof list[i] === 'object' ? list[i] : {};
    var owner = normalizeId(r.owner);
    if (!active[owner]) return { error: (i + 1) + '번째 줄의 담당자를 다시 골라 주세요.' };
    var given = Array.isArray(r.values) ? r.values : [];
    var at = 0;
    rows.push([owner].concat(value.cols.map(function (c) { return c.preset ? text_(given[at++], TABLE_CELL_MAX_) : ''; })));
  }
  return { value: value, rows: rows };
}

function tableOwners_(rows) {
  return rows.map(function (r) { return r[0]; });
}

function sheetLine_(owner, values) {
  return [owner, '', ''].concat(values);
}

// createRequest가 부른다. 시트를 만들고 설정에 시트 번호를 적는다.
function prepareTableRequest_(files, requestId, title, clean, ids) {
  var blank = clean.value.cols.map(function () { return ''; });
  var lines = [TABLE_HEAD_.concat(clean.value.cols.map(function (c) { return c.name; }))];
  if (clean.rows) clean.rows.forEach(function (r) { lines.push(sheetLine_(r[0], r.slice(1))); });
  else ids.forEach(function (id) { lines.push(sheetLine_(id, blank)); });
  var value = { cols: clean.value.cols, mode: clean.value.mode, share: clean.value.share, sheet: files.tableCreate(fileFolder_(requestId, title), safeFileName_(title), lines) };
  return { value: value };
}

function tableSetupOf_(row) {
  var s = parseJson_(row['설정']);
  var cols = (Array.isArray(s.cols) ? s.cols : []).map(function (c) {
    return { name: String(c.name || ''), type: TABLE_TYPES_.indexOf(c.type) === -1 ? '글자' : c.type, options: Array.isArray(c.options) ? c.options.map(String) : [], required: c.required === true, preset: c.preset === true };
  });
  return { cols: cols, mode: s.mode === '미리' || s.mode === '학생' ? s.mode : '한줄', share: s.share === true, sheet: String(s.sheet || '') };
}

function publicTableSetup_(setup) {
  return { mode: setup.mode, share: setup.share, cols: setup.cols };
}

// 시트의 줄을 읽는다. 시트가 없으면 null. [{row, owner, state, at, values}]
function tableLines_(files, setup) {
  var raw = setup.sheet ? files.tableRows(setup.sheet) : null;
  if (!raw) return null;
  var out = [];
  for (var i = 1; i < raw.length; i++) {
    var line = raw[i];
    var owner = normalizeId(line[0]);
    if (owner === '') continue;
    out.push({
      row: i, owner: owner, state: String(line[1] || ''), at: String(line[2] || ''),
      values: setup.cols.map(function (c, k) { var v = line[TABLE_HEAD_.length + k]; return v === undefined || v === null ? '' : String(v); }),
    });
  }
  return out;
}

function personTableState_(mine) {
  if (mine.length > 0 && mine.every(function (l) { return l.state === '제출함'; })) return '제출함';
  return mine.some(function (l) { return l.at !== ''; }) ? '적는 중' : '안 적음';
}

function linesOf_(lines, userId) {
  return lines.filter(function (l) { return l.owner === userId; });
}

function tableRequestForTarget_(store, user, id) {
  var row = anyRequest_(store, id);
  if (!row || row['종류'] !== '표') return null;
  return targetIdsOf_(store, row['번호']).indexOf(user.id) !== -1 ? row : null;
}

function tableGet(store, platform, files, user, id) {
  var row = tableRequestForTarget_(store, user, id);
  if (!row) return fail('NOT_FOUND', REQUEST_NOT_FOUND_);
  var setup = tableSetupOf_(row);
  var lines = tableLines_(files, setup);
  if (!lines) return fail('NOT_FOUND', TABLE_GONE_);
  var targets = targetIdsOf_(store, row['번호']);
  var mine = linesOf_(lines, user.id);
  var at = '';
  mine.forEach(function (l) { if (l.at > at) at = l.at; });
  return ok({
    request: {
      id: String(row['번호']), title: String(row['제목'] || ''), notice: String(row['안내'] || ''), maker: normalizeId(row['만든이']),
      due: String(row['기한'] || ''), late: String(row['기한'] || '') < todayKst_(platform.now()), status: row['상태'] === '마감' ? '마감' : '진행',
    },
    cols: setup.cols, mode: setup.mode, share: setup.share, state: personTableState_(mine), at: at,
    rows: lines.filter(function (l) { return l.owner === user.id || (setup.share && targets.indexOf(l.owner) !== -1); }).map(function (l) {
      return { row: l.row, owner: l.owner, mine: l.owner === user.id, values: l.values };
    }),
  });
}

// 한 칸의 값을 다듬는다. {error} 또는 {value}.
function cleanCell_(col, raw) {
  var value = String(raw === null || raw === undefined ? '' : raw).normalize('NFC').replace(/[\r\n\t]+/g, ' ').trim();
  if (value === '') return { value: '' };
  if (col.type === '숫자') {
    value = value.replace(/,/g, '');
    if (!/^-?\d+(\.\d+)?$/.test(value) || value.length > 20) return { error: "'" + col.name + "' 칸에는 숫자만 적을 수 있습니다." };
  } else if (col.type === '선택') {
    if (col.options.indexOf(value) === -1) return { error: "'" + col.name + "' 칸은 목록에서 골라 주세요." };
  } else if (value.length > TABLE_CELL_MAX_) {
    return { error: "'" + col.name + "' 칸은 200자까지 적을 수 있습니다." };
  }
  return { value: value };
}

function tableSave(store, platform, files, user, payload) {
  var row = tableRequestForTarget_(store, user, payload.id);
  if (!row) return fail('NOT_FOUND', REQUEST_NOT_FOUND_);
  var setup = tableSetupOf_(row);
  var lines = tableLines_(files, setup);
  if (!lines) return fail('NOT_FOUND', TABLE_GONE_);
  var byRow = {};
  linesOf_(lines, user.id).forEach(function (l) { byRow[l.row] = l; });
  var list = Array.isArray(payload.rows) ? payload.rows : [];
  if (list.length === 0 || list.length > TABLE_MAX_ROWS_) return fail('INVALID', '저장할 내용이 없습니다.');
  var now = platform.now().toISOString();
  var changes = [];
  for (var i = 0; i < list.length; i++) {
    var item = list[i] !== null && typeof list[i] === 'object' ? list[i] : {};
    var line = byRow[item.row];
    if (!line) return fail('NOT_FOUND', '내 줄을 찾을 수 없습니다. 화면을 새로 고쳐 주세요.');
    if (row['상태'] === '마감') return fail('INVALID', '마감한 요청은 고칠 수 없습니다.');
    var given = Array.isArray(item.values) ? item.values : [];
    var values = [];
    for (var k = 0; k < setup.cols.length; k++) {
      if (setup.cols[k].preset) { values.push(line.values[k]); continue; }
      var cell = cleanCell_(setup.cols[k], given[k]);
      if (cell.error) return fail('INVALID', cell.error);
      values.push(cell.value);
    }
    line.values = values;
    line.at = now;
    changes.push({ index: line.row, values: [line.owner, line.state, now].concat(values) });
  }
  files.tableSetRows(setup.sheet, changes);
  return ok({ at: now, state: personTableState_(linesOf_(lines, user.id)) });
}

function tableSubmit(store, platform, files, user, id) {
  var row = tableRequestForTarget_(store, user, id);
  if (!row) return fail('NOT_FOUND', REQUEST_NOT_FOUND_);
  if (row['상태'] === '마감') return fail('INVALID', '마감한 요청은 고칠 수 없습니다.');
  var setup = tableSetupOf_(row);
  var lines = tableLines_(files, setup);
  if (!lines) return fail('NOT_FOUND', TABLE_GONE_);
  var mine = linesOf_(lines, user.id);
  if (mine.length === 0) return fail('NOT_FOUND', '내 줄을 찾을 수 없습니다. 화면을 새로 고쳐 주세요.');
  for (var k = 0; k < setup.cols.length; k++) {
    if (!setup.cols[k].required) continue;
    for (var i = 0; i < mine.length; i++) {
      if (mine[i].values[k] === '') return fail('INVALID', "꼭 적어야 하는 '" + setup.cols[k].name + "' 칸이 비어 있습니다.");
    }
  }
  var now = platform.now().toISOString();
  files.tableSetRows(setup.sheet, mine.map(function (l) { return { index: l.row, values: [l.owner, '제출함', l.at || now].concat(l.values) }; }));
  return ok({ state: '제출함' });
}

// 대상 순서대로 사람별 상태와, 대상자의 줄만 모은 표.
function tablePeople_(store, platform, files, requestRow) {
  var setup = tableSetupOf_(requestRow);
  var lines = tableLines_(files, setup);
  if (!lines) return null;
  var staff = {};
  listStaff(store, platform.now()).forEach(function (p) { staff[p.id] = p; });
  var targets = targetIdsOf_(store, requestRow['번호']);
  var people = targets.map(function (id) {
    var person = staff[id];
    var mine = linesOf_(lines, id);
    var out = { id: id, jobType: '', dept: '', grade: '', state: '명단에 없음', at: '', count: mine.length };
    if (!person) return out;
    out.jobType = person.jobType;
    out.dept = person.dept;
    out.grade = person.grade;
    if (person.status === '사용 중지' || person.status === '미발급') { out.state = '사용 중지'; return out; }
    out.state = personTableState_(mine);
    mine.forEach(function (l) { if (l.at > out.at) out.at = l.at; });
    return out;
  });
  var stateOf = {};
  people.forEach(function (p) { stateOf[p.id] = p.state; });
  // 한 줄 요청은 대상 순서로, 미리 넣은 줄은 넣은 순서 그대로.
  var kept = lines.filter(function (l) { return targets.indexOf(l.owner) !== -1; });
  if (setup.mode === '한줄') kept.sort(function (a, b) { return targets.indexOf(a.owner) - targets.indexOf(b.owner) || a.row - b.row; });
  return { setup: setup, people: people, lines: kept, stateOf: stateOf };
}

// 합계: 선택 칸은 항목마다 몇 줄인지 세고, 숫자 칸은 더한다. 학년(과 반) 칸이 미리 들어 있으면 그 묶음별로도 낸다.
// [{col, type, heads, groups: [{label, values}]}]. 값은 모두 글자.
function tableTotals_(setup, lines) {
  var gradeAt = -1;
  var klassAt = -1;
  setup.cols.forEach(function (c, k) {
    if (c.preset && c.name === '학년' && gradeAt === -1) gradeAt = k;
    if (c.preset && c.name === '반' && klassAt === -1) klassAt = k;
  });
  var groups = [];
  if (gradeAt !== -1) {
    var at = {};
    lines.forEach(function (l) {
      var label = classLabel_(l.values[gradeAt], klassAt === -1 ? '' : l.values[klassAt]);
      if (at[label] === undefined) { at[label] = groups.length; groups.push({ label: label, lines: [] }); }
      groups[at[label]].lines.push(l);
    });
  }
  groups.push({ label: '전체', lines: lines });
  var out = [];
  setup.cols.forEach(function (c, k) {
    if (c.preset) return;
    if (c.type === '선택') {
      out.push({ col: c.name, type: '선택', heads: c.options.concat(['총수량', '안 고름']), groups: groups.map(function (g) {
        var counts = c.options.map(function () { return 0; });
        var blank = 0;
        g.lines.forEach(function (l) {
          var i = c.options.indexOf(l.values[k]);
          if (i === -1) blank++; else counts[i]++;
        });
        return { label: g.label, values: counts.concat([g.lines.length - blank, blank]).map(String) };
      }) });
    } else if (c.type === '숫자') {
      out.push({ col: c.name, type: '숫자', heads: ['합계', '적은 줄', '빈 줄'], groups: groups.map(function (g) {
        var sum = 0;
        var filled = 0;
        g.lines.forEach(function (l) {
          var n = Number(l.values[k]);
          if (l.values[k] === '' || isNaN(n)) return;
          sum += n;
          filled++;
        });
        return { label: g.label, values: [String(Math.round(sum * 1000000) / 1000000), String(filled), String(g.lines.length - filled)] };
      }) });
    }
  });
  return out;
}

function tableResult(store, platform, files, requestRow) {
  var t = tablePeople_(store, platform, files, requestRow);
  if (!t) return fail('NOT_FOUND', TABLE_GONE_);
  var counted = ['제출함', '적는 중', '안 적음'];
  return ok({
    request: toRequest(requestRow, t.people.length),
    rows: t.people,
    summary: {
      done: t.people.filter(function (p) { return p.state === '제출함'; }).length,
      total: t.people.filter(function (p) { return counted.indexOf(p.state) !== -1; }).length,
    },
    table: { cols: t.setup.cols, rows: t.lines.map(function (l) { return { owner: l.owner, values: l.values }; }) },
    totals: tableTotals_(t.setup, t.lines),
  });
}

function tableExcel(store, platform, files, user, id) {
  var row = findRequest_(store, user, id);
  if (!row || row['종류'] !== '표') return fail('NOT_FOUND', REQUEST_NOT_FOUND_);
  var t = tablePeople_(store, platform, files, row);
  if (!t) return fail('NOT_FOUND', TABLE_GONE_);
  var rows = [['담당'].concat(t.setup.cols.map(function (c) { return c.name; }), ['상태'])];
  t.lines.forEach(function (l) { rows.push([l.owner].concat(l.values, [t.stateOf[l.owner] || ''])); });
  // 합계 시트: 칸마다 머리글 한 줄, 묶음마다 한 줄, 사이에 빈 줄.
  var sums = [];
  tableTotals_(t.setup, t.lines).forEach(function (total) {
    if (sums.length > 0) sums.push([]);
    sums.push([total.col].concat(total.heads));
    total.groups.forEach(function (g) { sums.push([g.label].concat(g.values)); });
  });
  return ok({ fileName: safeFileName_(row['제목']) + '_표.xlsx', base64: buildXlsx('표', rows, sums.length > 0 ? [{ name: '합계', rows: sums }] : []) });
}

// 내 할 일에 보일 한 줄. 내 줄이 없으면 null.
function tableInboxItem_(files, row, user, today) {
  var lines = tableLines_(files, tableSetupOf_(row));
  var mine = lines ? linesOf_(lines, user.id) : [];
  if (mine.length === 0) return null;
  return {
    id: String(row['번호']), title: String(row['제목'] || ''), notice: String(row['안내'] || ''), maker: normalizeId(row['만든이']),
    due: String(row['기한'] || ''), late: String(row['기한'] || '') < today, kind: '표', state: personTableState_(mine), count: mine.length,
  };
}

// 대상을 고칠 때: 새로 들어온 사람의 빈 줄을 더한다. 뺀 사람의 줄은 시트에 남기되 결과에서는 뺀다.
function addTableTargets_(files, requestRow, ids) {
  var setup = tableSetupOf_(requestRow);
  var lines = tableLines_(files, setup);
  if (!lines) return;
  var blank = setup.cols.map(function () { return ''; });
  var fresh = ids.filter(function (id) { return linesOf_(lines, id).length === 0; }).map(function (id) { return sheetLine_(id, blank); });
  if (fresh.length > 0) files.tableAppend(setup.sheet, fresh);
}

function removeTableRequestData_(files, requestRow) {
  var sheet = tableSetupOf_(requestRow).sheet;
  if (sheet) files.remove(sheet);
}
