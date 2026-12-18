// 공문 자동 읽기. 올린 공문(PDF·hwp·hwpx·odt)을 Claude에 보내 새 취합 요청의 초안을 받는다.
// AI에는 공문 내용과 오늘 날짜, 직종 이름만 보낸다. 교직원 이름·명단, 학생 명렬, 이수 자료는 보내지 않는다.
// 올린 공문은 드라이브에 저장하지 않는다. API 키는 ai(비밀 보관함)만 알고, 여기서는 읽지 않는다.

var NOTICE_EXTS_ = ['pdf', 'hwp', 'hwpx', 'odt'];
var NOTICE_MODELS_ = ['claude-haiku-5-5', 'claude-sonnet-5-5', 'claude-opus-5-5'];
var NOTICE_OFF_ = '공문 자동 읽기가 꺼져 있습니다. 직접 적어 주세요.';
var NOTICE_FAILED_ = '공문을 읽지 못했습니다. 직접 적어 주세요.';
var NOTICE_NO_TEXT_ = '공문에서 글자를 찾지 못했습니다. PDF로 저장해 다시 올리거나 직접 적어 주세요.';
var NOTICE_MAX_CHARS_ = 60000;
var NOTICE_MAX_COLS_ = 11;
var NOTICE_COL_TYPES_ = ['글자', '숫자', '선택'];

function aiStatus_(store, ai) {
  var model = getSettings(store).aiModel;
  return { on: !!(ai && ai.hasKey()), model: NOTICE_MODELS_.indexOf(model) === -1 ? NOTICE_MODELS_[0] : model, models: NOTICE_MODELS_.slice() };
}

function aiStatus(store, ai) {
  return ok(aiStatus_(store, ai));
}

// payload: { key?, model? }. 키는 비밀 보관함에만 넣고 어디에도 되돌려 주지 않는다.
function aiSave(store, ai, payload) {
  var p = payload !== null && typeof payload === 'object' ? payload : {};
  if (!ai) return fail('SERVER');
  var hasKey = p.key !== undefined && p.key !== null && String(p.key).trim() !== '';
  var hasModel = p.model !== undefined && p.model !== null && String(p.model).trim() !== '';
  var key = hasKey ? String(p.key).trim() : '';
  var model = hasModel ? String(p.model).trim() : '';
  if (!hasKey && !(hasModel && ai.hasKey())) return fail('INVALID', 'Claude API 키를 넣어 주세요.');
  if (hasKey && !/^sk-ant-[A-Za-z0-9_-]{20,300}$/.test(key)) return fail('INVALID', 'Claude API 키 모양이 아닙니다. sk-ant- 로 시작하는 키를 빈칸 없이 붙여 넣어 주세요.');
  if (hasModel && NOTICE_MODELS_.indexOf(model) === -1) return fail('INVALID', '고를 수 없는 모델입니다.');
  if (hasModel) {
    var r = setSettings(store, { aiModel: model });
    if (!r.ok) return fail('INVALID', r.reason);
  }
  if (hasKey) ai.setKey(key);
  return ok(aiStatus_(store, ai));
}

function aiClear(store, ai) {
  if (ai) ai.clearKey();
  return ok(aiStatus_(store, ai));
}

// 꼬리표를 걷어 낸 글자를 줄 단위로 다듬는다(줄 안의 빈칸은 하나로, 빈 줄은 뺀다).
function xmlLines_(marked) {
  var out = [];
  String(marked).replace(/<[^>]*>/g, '')
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&')
    .split('\n').forEach(function (line) {
      var t = line.replace(/[ \t\r]+/g, ' ').trim();
      if (t !== '') out.push(t);
    });
  return out;
}

// hwpx 본문 XML에서 글자만 뽑는다. 문단마다 줄을 바꾼다.
function hwpxText_(sections) {
  var out = [];
  (sections || []).forEach(function (xml) {
    out = out.concat(xmlLines_(String(xml || '').replace(/<\/hp:p>/g, '\n').replace(/<hp:(tab|lineBreak)\b[^>]*\/?>/g, ' ')));
  });
  return out.join('\n');
}

// odt의 content.xml에서 글자만 뽑는다. 문단·제목마다 줄을 바꾼다.
function odtText_(xml) {
  if (xml === null || xml === undefined) return '';
  return xmlLines_(String(xml).replace(/<\/text:(p|h)>/g, '\n').replace(/<text:line-break\b[^>]*\/?>/g, '\n').replace(/<text:(tab|s)\b[^>]*\/?>/g, ' ')).join('\n');
}

function noticeSchema_() {
  var str = { type: 'string' };
  return {
    type: 'object',
    properties: {
      kind: { type: 'string', enum: ['연수', '파일', '표', '모름'] },
      title: str, notice: str, due: str,
      courseName: str, courseFrom: str, courseTo: str, courseHours: str,
      cols: {
        type: 'array',
        items: {
          type: 'object',
          properties: { name: str, type: { type: 'string', enum: NOTICE_COL_TYPES_ }, options: { type: 'array', items: str } },
          required: ['name', 'type', 'options'], additionalProperties: false,
        },
      },
      jobTypes: { type: 'array', items: str },
    },
    required: ['kind', 'title', 'notice', 'due', 'courseName', 'courseFrom', 'courseTo', 'courseHours', 'cols', 'jobTypes'],
    additionalProperties: false,
  };
}

function noticePrompt_(today, jobTypes) {
  return [
    '붙인 문서는 한국 학교에 온 공문입니다. 이 공문을 보고 교직원에게 보낼 "취합 요청"의 초안을 만들어 주세요.',
    '사람이 초안을 확인하고 고칠 것이므로, 공문에 없는 내용은 지어내지 말고 빈 글자("")나 빈 목록으로 두세요.',
    '오늘 날짜: ' + today,
    '',
    '채울 값:',
    '- kind: 공문이 요구하는 일의 종류. "연수"(연수·교육 이수 여부나 이수 현황 조사), "파일"(서식·계획서·이수증 같은 파일을 받아 모음), "표"(사람마다 값을 적어 표로 모음. 예: 치수, 메뉴, 희망 여부, 수량), 알 수 없으면 "모름".',
    '- title: 취합 요청 제목. 40자 안팎으로 짧게.',
    '- notice: 교직원에게 보여 줄 안내문. 무엇을 언제까지 어떻게 내는지 요지만 두세 문장으로.',
    '- due: 학교 안에서 모을 기한. YYYY-MM-DD. 공문에 제출 기한이 있으면 그 날짜를 쓰고, 연도가 없으면 오늘 날짜를 보고 가장 가까운 앞날로 정하세요. 없으면 "".',
    '- courseName, courseFrom, courseTo, courseHours: kind가 "연수"일 때만. 연수 이름(이수증에서 찾을 핵심 낱말만, 30자 안. 예: 심폐소생술), 이수로 인정하는 기간의 시작일과 끝일(YYYY-MM-DD), 필요한 시간(숫자만). 모르면 "".',
    '- cols: kind가 "표"일 때만. 사람마다 적을 칸. name은 칸 이름(20자 안), type은 "글자"·"숫자"·"선택" 가운데 하나, options는 type이 "선택"일 때 고를 수 있는 값들(그 밖에는 빈 목록). 이름·학년·반·번호처럼 누구인지 적는 칸은 넣지 마세요.',
    '- jobTypes: 공문에 대상 직종이 뚜렷이 적혀 있을 때만, 다음 가운데 해당하는 것: ' + (jobTypes.length ? jobTypes.join(', ') : '(없음)') + '. 뚜렷하지 않으면 빈 목록.',
    '',
    '공문에 사람 이름이나 연락처가 있어도 초안에 옮기지 마세요.',
  ].join('\n');
}

function noticeBody_(model, document, today, jobTypes) {
  return {
    model: model,
    max_tokens: 8000,
    output_config: { format: { type: 'json_schema', schema: noticeSchema_() } },
    messages: [{ role: 'user', content: [document, { type: 'text', text: noticePrompt_(today, jobTypes) }] }],
  };
}

function noticeDate_(value) {
  var s = text_(value, 10);
  return isRealDate_(s) ? s : '';
}

function noticeCols_(raw) {
  var out = [];
  var seen = {};
  (Array.isArray(raw) ? raw : []).forEach(function (c) {
    if (out.length >= NOTICE_MAX_COLS_ || c === null || typeof c !== 'object') return;
    var name = text_(c.name, 20);
    if (name === '' || seen[name]) return;
    seen[name] = true;
    var type = NOTICE_COL_TYPES_.indexOf(c.type) === -1 ? '글자' : c.type;
    var options = [];
    if (type === '선택') {
      (Array.isArray(c.options) ? c.options : []).forEach(function (o) {
        var v = text_(o, 20);
        if (v !== '' && options.indexOf(v) === -1 && options.length < 20) options.push(v);
      });
      if (options.length < 2) { type = '글자'; options = []; }
    }
    out.push({ name: name, type: type, options: options });
  });
  return out;
}

// AI가 준 값을 화면에 넣을 수 있는 초안으로 다듬는다.
function noticeDraft_(raw, jobTypes) {
  var d = raw !== null && typeof raw === 'object' ? raw : {};
  var hours = text_(d.courseHours, 10).replace(/,/g, '');
  var jobs = [];
  (Array.isArray(d.jobTypes) ? d.jobTypes : []).forEach(function (j) {
    if (typeof j === 'string' && jobTypes.indexOf(j.trim()) !== -1 && jobs.indexOf(j.trim()) === -1) jobs.push(j.trim());
  });
  return {
    kind: ['연수', '파일', '표'].indexOf(d.kind) === -1 ? '' : d.kind,
    title: text_(d.title, 100),
    notice: text_(d.notice, 2000),
    due: noticeDate_(d.due),
    course: { name: text_(d.courseName, 30), from: noticeDate_(d.courseFrom), to: noticeDate_(d.courseTo), hours: /^\d+(\.\d+)?$/.test(hours) ? hours : '' },
    cols: noticeCols_(d.cols),
    jobTypes: jobs,
  };
}

// AI 답에서 글자 블록을 찾아 JSON으로 읽는다. 읽지 못하면 null.
function noticeAnswer_(data) {
  if (data === null || typeof data !== 'object' || data.stop_reason !== 'end_turn' || !Array.isArray(data.content)) return null;
  for (var i = 0; i < data.content.length; i++) {
    var block = data.content[i];
    if (block && block.type === 'text' && typeof block.text === 'string') {
      try {
        var parsed = JSON.parse(block.text);
        return parsed !== null && typeof parsed === 'object' ? parsed : null;
      } catch (e) {
        return null;
      }
    }
  }
  return null;
}

// payload: { fileName, mimeType, base64 }
function noticeRead(store, platform, files, ai, payload) {
  if (!ai || !ai.hasKey()) return fail('INVALID', NOTICE_OFF_);
  var p = payload !== null && typeof payload === 'object' ? payload : {};
  var ext = fileExt_(text_(p.fileName, 100));
  if (NOTICE_EXTS_.indexOf(ext) === -1) return fail('INVALID', '공문은 PDF, 한글(hwp·hwpx), odt 파일만 읽을 수 있습니다.');
  var bytes = base64Bytes_(p.base64);
  if (bytes <= 0) return fail('INVALID', '파일 내용이 비어 있습니다. 다시 골라 주세요.');
  if (bytes > MAX_FILE_BYTES) return fail('INVALID', '파일이 10MB보다 큽니다. 더 작은 파일로 올려 주세요.');

  var document;
  if (ext === 'pdf') {
    document = { type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: p.base64 } };
  } else {
    var text;
    if (ext === 'hwp') {
      var hwp = hwpText_(base64ToBytes_(p.base64));
      if (hwp.locked) return fail('INVALID', '암호가 걸렸거나 배포용으로 만든 한글 파일은 읽지 못합니다. PDF로 저장해 올리거나 직접 적어 주세요.');
      text = hwp.text;
    } else {
      text = ext === 'hwpx' ? hwpxText_(files.hwpxSections(p.base64)) : odtText_(files.odtContent(p.base64));
    }
    if (text === '') return fail('INVALID', NOTICE_NO_TEXT_);
    document = { type: 'text', text: '<공문>\n' + text.slice(0, NOTICE_MAX_CHARS_) + '\n</공문>' };
  }

  var jobTypes = targetOptions(listStaff(store, platform.now())).jobTypes;
  var reply = ai.send(noticeBody_(aiStatus_(store, ai).model, document, todayKst_(platform.now()), jobTypes)) || {};
  var code = Number(reply.code) || 0;
  if (code === 0) return fail('SERVER', 'AI에 연결하지 못했습니다. 잠시 뒤 다시 하거나 직접 적어 주세요.');
  if (code === 401 || code === 403) return fail('SERVER', 'Claude API 키가 맞지 않습니다. 관리자에게 알려 주세요. 지금은 직접 적어 주세요.');
  if (code === 429 || code >= 500) return fail('SERVER', 'AI가 지금 바쁩니다. 잠시 뒤 다시 하거나 직접 적어 주세요.');
  if (code !== 200) return fail('SERVER', NOTICE_FAILED_);
  var answer = noticeAnswer_(reply.data);
  if (!answer) return fail('SERVER', NOTICE_FAILED_);
  return ok(noticeDraft_(answer, jobTypes));
}
