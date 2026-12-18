// 담당자가 올린 엑셀 서식에 조사 결과를 채운다. 여기서는 어느 칸에 무엇을 쓸지만 정하고,
// 엑셀을 읽고 쓰는 일은 files(구글 드라이브)가 한다.

var TEMPLATE_FIELDS = {
  name: ['이름', '성명'],
  date: ['이수일', '이수일자', '수료일', '이수날짜'],
  jobType: ['직종'],
  dept: ['부서', '소속'],
  minutes: ['이수시간', '연수시간', '시간'],
  certNo: ['이수번호', '수료번호', '이수증번호'],
  course: ['연수명', '과정명', '연수과정'],
  state: ['이수여부', '이수확인'],
};
var TEMPLATE_KEYS_ = ['name', 'date', 'jobType', 'dept', 'minutes', 'certNo', 'course', 'state'];
var TEMPLATE_MAX_BYTES = 5242880;
var TEMPLATE_MAX_ROWS = 300;
var TEMPLATE_MAX_COLS = 40;
var TEMPLATE_UNREADABLE_ = '서식 파일을 읽지 못했습니다. 엑셀에서 다시 저장해 올려 주세요.';

function emptyColumns_() {
  var out = {};
  TEMPLATE_KEYS_.forEach(function (key) { out[key] = null; });
  return out;
}

// 위에서 30줄 안에서 "이름"·"성명" 칸이 있는 첫 줄을 머리글로 본다.
function guessTemplate(rows) {
  var result = { headerRow: -1, columns: emptyColumns_() };
  for (var r = 0; r < rows.length && r < 30 && result.headerRow === -1; r++) {
    var hit = (rows[r] || []).some(function (cell) {
      var text = squash_(cell);
      return TEMPLATE_FIELDS.name.some(function (word) { return text !== '' && text.length <= 12 && text.indexOf(word) !== -1; });
    });
    if (hit) result.headerRow = r;
  }
  if (result.headerRow === -1) return result;
  var header = rows[result.headerRow].map(squash_);
  var used = {};
  // 먼저 글자가 꼭 같은 칸, 그다음 낱말을 담은 칸(긴 낱말부터).
  [true, false].forEach(function (exact) {
    TEMPLATE_KEYS_.forEach(function (key) {
      if (result.columns[key] !== null) return;
      var words = TEMPLATE_FIELDS[key].slice().sort(function (a, b) { return b.length - a.length; });
      for (var w = 0; w < words.length && result.columns[key] === null; w++) {
        for (var c = 0; c < header.length && c < TEMPLATE_MAX_COLS; c++) {
          if (used[c] || header[c] === '') continue;
          if (exact ? header[c] === words[w] : header[c].indexOf(words[w]) !== -1) {
            result.columns[key] = c;
            used[c] = true;
            break;
          }
        }
      }
    });
  });
  return result;
}

function templateValue_(key, row, label) {
  if (key === 'name') return row.id;
  if (key === 'minutes') return minutesText_(row.minutes);
  if (key === 'course') return label;
  return String(row[key] === null || row[key] === undefined ? '' : row[key]);
}

// 채울 칸을 정한다. 서식에 이름이 적혀 있으면 이름이 같은 줄에만, 없으면 머리글 아래부터 차례로.
function planFill(rows, headerRow, columns, resultRows, label) {
  var plan = { cells: [], filled: 0, notInTemplate: [], duplicates: [], noMatch: false };
  var people = resultRows.filter(countsInSurvey_);
  var rowsByName = {};
  var named = 0;
  for (var r = headerRow + 1; r < rows.length; r++) {
    var name = normalizeId((rows[r] || [])[columns.name]);
    if (name === '') continue;
    named++;
    (rowsByName[name] = rowsByName[name] || []).push(r);
  }
  var write = function (rowIndex, person, withName) {
    TEMPLATE_KEYS_.forEach(function (key) {
      if (columns[key] === null || (key === 'name' && !withName)) return;
      plan.cells.push({ row: rowIndex, col: columns[key], value: templateValue_(key, person, label) });
    });
    plan.filled++;
  };
  if (named === 0) {
    people.forEach(function (person, i) { write(headerRow + 1 + i, person, true); });
    return plan;
  }
  people.forEach(function (person) {
    var at = rowsByName[person.id];
    if (!at) plan.notInTemplate.push(person.id);
    else if (at.length > 1) plan.duplicates.push(person.id);
  });
  if (plan.duplicates.length) return plan;
  plan.noMatch = people.length > 0 && plan.notInTemplate.length === people.length;
  people.forEach(function (person) {
    if (rowsByName[person.id]) write(rowsByName[person.id][0], person, false);
  });
  return plan;
}

// 서식 파일을 확인하고 읽는다. {error: 응답} 또는 {rows}.
function loadTemplate_(files, payload) {
  var fileName = String(payload.fileName === null || payload.fileName === undefined ? '' : payload.fileName);
  if (!/\.xlsx$/i.test(fileName.trim())) return { error: fail('INVALID', '엑셀(.xlsx) 파일만 올릴 수 있습니다.') };
  var base64 = typeof payload.base64 === 'string' ? payload.base64 : '';
  if (base64.length * 3 / 4 > TEMPLATE_MAX_BYTES) return { error: fail('INVALID', '서식 파일이 5MB보다 큽니다.') };
  if (base64 === '') return { error: fail('INVALID', TEMPLATE_UNREADABLE_) };
  var rows = files.sheetRows(fileName, base64);
  if (!rows) return { error: fail('INVALID', TEMPLATE_UNREADABLE_) };
  return { fileName: fileName, base64: base64, rows: rows.slice(0, TEMPLATE_MAX_ROWS) };
}

function readTemplate(store, platform, files, user, payload) {
  if (!findRequest_(store, user, payload.id)) return fail('NOT_FOUND', REQUEST_NOT_FOUND_);
  var loaded = loadTemplate_(files, payload);
  if (loaded.error) return loaded.error;
  var guess = guessTemplate(loaded.rows);
  var named = 0;
  if (guess.columns.name !== null) {
    for (var r = guess.headerRow + 1; r < loaded.rows.length; r++) {
      if (normalizeId((loaded.rows[r] || [])[guess.columns.name]) !== '') named++;
    }
  }
  var header = guess.headerRow === -1 ? [] : loaded.rows[guess.headerRow].slice(0, TEMPLATE_MAX_COLS).map(function (cell) { return text_(cell, 40); });
  return ok({ headerRow: guess.headerRow, columns: guess.columns, header: header, named: named });
}

function wholeNumber_(value, max) {
  return typeof value === 'number' && Math.floor(value) === value && value >= 0 && value <= max ? value : null;
}

function fillTemplate(store, platform, files, user, payload) {
  var requestRow = findRequest_(store, user, payload.id);
  if (!requestRow) return fail('NOT_FOUND', REQUEST_NOT_FOUND_);
  var loaded = loadTemplate_(files, payload);
  if (loaded.error) return loaded.error;
  var headerRow = wholeNumber_(payload.headerRow, TEMPLATE_MAX_ROWS - 1);
  if (headerRow === null || headerRow >= loaded.rows.length) return fail('INVALID', '머리글 줄을 다시 확인해 주세요.');
  var asked = payload.columns !== null && typeof payload.columns === 'object' ? payload.columns : {};
  var columns = emptyColumns_();
  var used = {};
  var clash = false;
  TEMPLATE_KEYS_.forEach(function (key) {
    var col = wholeNumber_(asked[key], TEMPLATE_MAX_COLS - 1);
    if (col === null) return;
    if (used[col]) clash = true;
    used[col] = true;
    columns[key] = col;
  });
  if (columns.name === null) return fail('INVALID', '이름을 적을 칸을 골라 주세요.');
  if (clash) return fail('INVALID', '한 칸은 한 가지에만 연결해 주세요.');

  var plan = planFill(loaded.rows, headerRow, columns, surveyRows(store, platform, requestRow), surveyOf_(requestRow).label);
  if (plan.duplicates.length) {
    return fail('INVALID', '서식에 같은 이름이 두 번 있습니다: ' + plan.duplicates.join(', ') + '. 한 줄만 남기고 다시 올려 주세요.');
  }
  if (plan.noMatch) {
    return fail('INVALID', '서식의 이름 칸에 적힌 글자가 대상자 이름과 하나도 맞지 않습니다. 예시 줄이나 합계 줄을 지우고 다시 올리거나, 이름 칸과 머리글 줄을 다시 확인해 주세요.');
  }
  var filled = files.sheetFill(loaded.fileName, loaded.base64, plan.cells);
  if (!filled) return fail('SERVER', '서식에 채우지 못했습니다. 잠시 뒤 다시 시도해 주세요.');
  return ok({ fileName: safeFileName_(requestRow['제목']) + '_서식.xlsx', base64: filled, filled: plan.filled, notInTemplate: plan.notInTemplate });
}
