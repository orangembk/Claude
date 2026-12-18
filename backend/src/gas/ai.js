// AI 연결: Claude API 키를 스크립트 속성(비밀 보관함)에만 두고, 공문 읽기 요청을 Claude에 보낸다.
// 키는 여기서만 읽어 요청 머리글에 싣는다. 화면·시트·기록 어디에도 내보내지 않는다.

var CLAUDE_URL_ = 'https://api.anthropic.com/v1/messages';
var CLAUDE_VERSION_ = '2026-10-21';
var CLAUDE_KEY_PROP_ = 'claudeApiKey';

// lock을 넘기면 Claude의 답을 기다리는 동안 잠금을 풀어, 다른 사람의 요청이 기다리지 않게 한다.
function makeClaudeAi(lock) {
  function props() {
    return PropertiesService.getScriptProperties();
  }
  function key() {
    return String(props().getProperty(CLAUDE_KEY_PROP_) || '');
  }
  function post(body) {
    try {
      var response = UrlFetchApp.fetch(CLAUDE_URL_, {
        method: 'post',
        contentType: 'application/json',
        headers: { 'x-api-key': key(), 'anthropic-version': CLAUDE_VERSION_ },
        payload: JSON.stringify(body),
        muteHttpExceptions: true,
      });
      var data = null;
      try { data = JSON.parse(response.getContentText()); } catch (e) { data = null; }
      return { code: response.getResponseCode(), data: data };
    } catch (e) {
      return { code: 0, data: null };
    }
  }
  return {
    hasKey: function () { return key() !== ''; },
    setKey: function (value) { props().setProperty(CLAUDE_KEY_PROP_, String(value)); },
    clearKey: function () { props().deleteProperty(CLAUDE_KEY_PROP_); },
    // { code, data }를 돌려준다. code 0은 연결하지 못함.
    send: function (body) {
      if (key() === '') return { code: 0, data: null };
      if (!lock) return post(body);
      lock.releaseLock();
      var result;
      try {
        result = post(body);
      } finally {
        try {
          lock.waitLock(30000);
        } catch (e) {
          var busy = new Error('잠금을 다시 잡지 못함');
          busy.userMessage = '지금 사용하는 사람이 많습니다. 잠시 뒤 다시 시도해 주세요.';
          throw busy;
        }
      }
      return result;
    },
  };
}
