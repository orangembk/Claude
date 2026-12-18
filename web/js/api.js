// 뒷단 호출. 실제 모드는 앱스 스크립트 웹앱으로, 데모 모드는 브라우저 안 가짜 뒷단으로 보낸다.
(function () {
  var TOKEN_KEY = 'chwihap.token';
  var endpoint = '';
  var demo = false;

  function getToken() {
    try { return sessionStorage.getItem(TOKEN_KEY) || ''; } catch (e) { return ''; }
  }
  function setToken(token) {
    try {
      if (token) sessionStorage.setItem(TOKEN_KEY, token);
      else sessionStorage.removeItem(TOKEN_KEY);
    } catch (e) { /* 저장소를 못 쓰는 브라우저에서는 새로고침 때 다시 로그인한다 */ }
  }

  function send(request) {
    if (demo) return Promise.resolve().then(function () { return App.demo.handle(request); });
    return fetch(endpoint, {
      method: 'POST',
      // text/plain 으로 보내야 브라우저가 사전 요청(preflight)을 하지 않는다. 앱스 스크립트는 그 요청에 답하지 못한다.
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(request),
    }).then(function (res) {
      // 배포 설정이 잘못되면 JSON 대신 구글 로그인·오류 화면(HTML)이 온다.
      return res.json().catch(function () {
        return { ok: false, error: { code: 'BAD_RESPONSE', message: '뒷단이 올바른 답을 주지 않았습니다. 관리자에게 배포 설정(액세스: 모든 사용자)을 확인해 달라고 알려 주세요.' } };
      });
    }, function () {
      return { ok: false, error: { code: 'NETWORK', message: '서버에 연결하지 못했습니다. 인터넷 연결을 확인하고 다시 시도해 주세요.' } };
    });
  }

  function call(action, payload) {
    return send({ action: action, token: getToken(), payload: payload || {} }).then(function (res) {
      if (res && res.ok) {
        if (action === 'login') setToken(res.data.token);
        if (action === 'logout') setToken('');
        return res.data;
      }
      var info = (res && res.error) || { code: 'SERVER', message: '처리 중 문제가 생겼습니다. 잠시 뒤 다시 시도해 주세요.' };
      var err = new Error(info.message);
      err.code = info.code;
      if (info.code === 'AUTH') {
        // 토큰이 만료되었거나 잘못됨: 지우고 로그인 화면으로.
        setToken('');
        App.state.user = null;
        App.showLogin();
      }
      throw err;
    });
  }

  App.api = {
    call: call,
    hasToken: function () { return getToken() !== ''; },
    clearToken: function () { setToken(''); },
    useEndpoint: function (url) { endpoint = url; demo = false; },
    useDemo: function () { demo = true; },
  };
})();
