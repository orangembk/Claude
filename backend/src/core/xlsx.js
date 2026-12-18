// 한 시트짜리 엑셀(xlsx) 만들기. xlsx는 XML 몇 개를 zip으로 묶은 것이라, 압축 없는 zip을 직접 쓴다.
// 구글 서비스 없이 돌아가므로 Node에서도 그대로 시험한다.

var CRC_TABLE_ = null;

function crc32_(bytes) {
  if (!CRC_TABLE_) {
    CRC_TABLE_ = [];
    for (var n = 0; n < 256; n++) {
      var c = n;
      for (var k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1;
      CRC_TABLE_[n] = c >>> 0;
    }
  }
  var crc = 0xFFFFFFFF;
  for (var i = 0; i < bytes.length; i++) crc = CRC_TABLE_[(crc ^ bytes[i]) & 255] ^ (crc >>> 8);
  return (crc ^ 0xFFFFFFFF) >>> 0;
}

function utf8Bytes_(text) {
  var s = String(text);
  var out = [];
  for (var i = 0; i < s.length; i++) {
    var code = s.charCodeAt(i);
    if (code >= 0xD800 && code <= 0xDBFF && i + 1 < s.length) {
      var low = s.charCodeAt(i + 1);
      if (low >= 0xDC00 && low <= 0xDFFF) {
        code = 0x10000 + ((code - 0xD800) << 10) + (low - 0xDC00);
        i++;
      }
    }
    if (code < 0x80) out.push(code);
    else if (code < 0x800) out.push(0xC0 | (code >> 6), 0x80 | (code & 63));
    else if (code < 0x10000) out.push(0xE0 | (code >> 12), 0x80 | ((code >> 6) & 63), 0x80 | (code & 63));
    else out.push(0xF0 | (code >> 18), 0x80 | ((code >> 12) & 63), 0x80 | ((code >> 6) & 63), 0x80 | (code & 63));
  }
  return out;
}

function bytesToBase64_(bytes) {
  var A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  var parts = [];
  var chunk = '';
  for (var i = 0; i < bytes.length; i += 3) {
    var b0 = bytes[i];
    var b1 = i + 1 < bytes.length ? bytes[i + 1] : 0;
    var b2 = i + 2 < bytes.length ? bytes[i + 2] : 0;
    chunk += A.charAt(b0 >> 2) + A.charAt(((b0 & 3) << 4) | (b1 >> 4)) +
      (i + 1 < bytes.length ? A.charAt(((b1 & 15) << 2) | (b2 >> 6)) : '=') +
      (i + 2 < bytes.length ? A.charAt(b2 & 63) : '=');
    if (chunk.length >= 8192) { parts.push(chunk); chunk = ''; }
  }
  parts.push(chunk);
  return parts.join('');
}

function le_(out, value, size) {
  for (var i = 0; i < size; i++) out.push((value >>> (8 * i)) & 255);
}

// entries: [{name, bytes}]. 압축하지 않고 담는다. 날짜는 고정값(1980-01-01)이다.
function zipStore_(entries) {
  var out = [];
  var central = [];
  entries.forEach(function (entry) {
    var name = utf8Bytes_(entry.name);
    var crc = crc32_(entry.bytes);
    var offset = out.length;
    var head = function (target) {
      le_(target, 20, 2); le_(target, 0x0800, 2); le_(target, 0, 2); le_(target, 0, 2); le_(target, 0x0021, 2);
      le_(target, crc, 4); le_(target, entry.bytes.length, 4); le_(target, entry.bytes.length, 4);
      le_(target, name.length, 2); le_(target, 0, 2);
    };
    le_(out, 0x04034b50, 4);
    head(out);
    for (var i = 0; i < name.length; i++) out.push(name[i]);
    for (var j = 0; j < entry.bytes.length; j++) out.push(entry.bytes[j]);
    le_(central, 0x02014b50, 4); le_(central, 20, 2);
    head(central);
    le_(central, 0, 2); le_(central, 0, 2); le_(central, 0, 2); le_(central, 0, 4); le_(central, offset, 4);
    for (var k = 0; k < name.length; k++) central.push(name[k]);
  });
  var centralAt = out.length;
  for (var i = 0; i < central.length; i++) out.push(central[i]);
  le_(out, 0x06054b50, 4); le_(out, 0, 2); le_(out, 0, 2); le_(out, entries.length, 2); le_(out, entries.length, 2);
  le_(out, central.length, 4); le_(out, centralAt, 4); le_(out, 0, 2);
  return out;
}

// XML에 넣을 글자: 쓸 수 없는 제어 글자를 빼고 특수 글자를 바꾼다.
function xmlText_(value) {
  return String(value === null || value === undefined ? '' : value)
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function columnName_(index) {
  var name = '';
  for (var n = index + 1; n > 0; n = Math.floor((n - 1) / 26)) name = String.fromCharCode(65 + ((n - 1) % 26)) + name;
  return name;
}

function sheetName_(text) {
  return xmlText_(String(text || '').replace(/[\\\/?*\[\]:]/g, ' ').slice(0, 31).trim() || 'Sheet1').replace(/"/g, '&quot;');
}

function sheetXml_(rows) {
  var widest = 1;
  var body = rows.map(function (row, r) {
    if (row.length > widest) widest = row.length;
    return '<row r="' + (r + 1) + '">' + row.map(function (value, c) {
      return '<c r="' + columnName_(c) + (r + 1) + '" t="inlineStr"' + (r === 0 ? ' s="1"' : '') + '><is><t xml:space="preserve">' + xmlText_(value) + '</t></is></c>';
    }).join('') + '</row>';
  }).join('');
  var cols = '';
  for (var c = 0; c < widest; c++) cols += '<col min="' + (c + 1) + '" max="' + (c + 1) + '" width="18" customWidth="1"/>';
  return '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><cols>' + cols + '</cols><sheetData>' + body + '</sheetData></worksheet>';
}

// rows: 글자의 2차원 배열. 모든 칸을 글자로 쓴다(=로 시작해도 수식이 되지 않는다). 첫 줄은 굵게.
// more: 더 넣을 시트 [{name, rows}] (없어도 된다).
function buildXlsx(sheetName, rows, more) {
  var sheets = [{ name: sheetName, rows: rows }].concat(more || []);
  var X = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
  var MAIN = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
  var REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  var PKG = 'http://schemas.openxmlformats.org/package/2006/';
  var files = [
    ['[Content_Types].xml', X + '<Types xmlns="' + PKG + 'content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>' +
      '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
      sheets.map(function (sheet, i) { return '<Override PartName="/xl/worksheets/sheet' + (i + 1) + '.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>'; }).join('') +
      '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>'],
    ['_rels/.rels', X + '<Relationships xmlns="' + PKG + 'relationships"><Relationship Id="rId1" Type="' + REL + '/officeDocument" Target="xl/workbook.xml"/></Relationships>'],
    ['xl/workbook.xml', X + '<workbook xmlns="' + MAIN + '" xmlns:r="' + REL + '"><sheets>' + sheets.map(function (sheet, i) {
      return '<sheet name="' + sheetName_(sheet.name) + '" sheetId="' + (i + 1) + '" r:id="rId' + (i === 0 ? 1 : i + 2) + '"/>';
    }).join('') + '</sheets></workbook>'],
    ['xl/_rels/workbook.xml.rels', X + '<Relationships xmlns="' + PKG + 'relationships"><Relationship Id="rId1" Type="' + REL + '/worksheet" Target="worksheets/sheet1.xml"/>' +
      '<Relationship Id="rId2" Type="' + REL + '/styles" Target="styles.xml"/>' + sheets.slice(1).map(function (sheet, i) {
        return '<Relationship Id="rId' + (i + 3) + '" Type="' + REL + '/worksheet" Target="worksheets/sheet' + (i + 2) + '.xml"/>';
      }).join('') + '</Relationships>'],
    ['xl/styles.xml', X + '<styleSheet xmlns="' + MAIN + '"><fonts count="2"><font><sz val="11"/><name val="맑은 고딕"/></font><font><b/><sz val="11"/><name val="맑은 고딕"/></font></fonts>' +
      '<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>' +
      '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
      '<cellXfs count="2"><xf numFmtId="49" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="49" fontId="1" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyFont="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>'],
  ].concat(sheets.map(function (sheet, i) { return ['xl/worksheets/sheet' + (i + 1) + '.xml', X + sheetXml_(sheet.rows)]; }));
  return bytesToBase64_(zipStore_(files.map(function (f) { return { name: f[0], bytes: utf8Bytes_(f[1]) }; })));
}

// 윈도우에서 파일 이름에 쓸 수 없는 글자를 바꾼다.
function safeFileName_(text) {
  var s = String(text === null || text === undefined ? '' : text).normalize('NFC')
    .replace(/[\\\/:*?"<>|\u0000-\u001F]/g, '_').replace(/^[\s.]+|[\s.]+$/g, '').slice(0, 80);
  return s === '' ? '취합함' : s;
}

function minutesText_(minutes) {
  if (minutes === null || minutes === undefined || minutes === '' || !(minutes >= 0)) return '';
  var hours = Math.floor(minutes / 60);
  var rest = minutes % 60;
  if (hours === 0) return rest + '분';
  return hours + '시간' + (rest ? ' ' + rest + '분' : '');
}

function requestExcel(store, platform, user, id) {
  var requestRow = findSurvey_(store, user, id);
  if (!requestRow) return fail('NOT_FOUND', REQUEST_NOT_FOUND_);
  var label = surveyOf_(requestRow).label;
  var rows = [['이름', '직종', '부서', '연수명', '이수일', '시간', '이수번호', '이수 여부']];
  surveyRows(store, platform, requestRow).forEach(function (r) {
    rows.push([r.id, r.jobType, r.dept, label, r.date, minutesText_(r.minutes), r.certNo, r.state]);
  });
  return ok({ fileName: safeFileName_(requestRow['제목']) + '_현황.xlsx', base64: buildXlsx('현황', rows) });
}
