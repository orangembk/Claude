// 시작과 화면 전환.
(function () {
  function loadScript(src) {
    return new Promise(function (resolve, reject) {
      var s = document.createElement('script');
      s.src = src;
      s.onload = resolve;
      s.onerror = function () { reject(new Error(src)); };
      document.head.appendChild(s);
    });
  }

  // 주소의 ?s=학교코드 로 연결할 뒷단을 정한다. 준비되면 true.
  function connect() {
    var code = new URLSearchParams(location.search).get('s');
    if (code === 'demo' && App.isDemoAllowed(location.hostname)) {
      return loadScript('js/demo-backend.js').then(function () { return App.demo.ready; }).then(function () {
        App.api.useDemo();
        App.state.demo = true;
        App.setSchoolName('마천초등학교');
        return true;
      });
    }
    return fetch('schools.json', { cache: 'no-store' }).then(function (res) { return res.json(); }).then(function (schools) {
      var codes = Object.keys(schools);
      var school = code ? schools[code] : schools[codes[0]];
      if (!school || (code && !Object.prototype.hasOwnProperty.call(schools, code))) {
        App.message('취합함', '주소의 학교 코드를 찾을 수 없습니다. 받은 주소를 다시 확인해 주세요.');
        return false;
      }
      App.setSchoolName(school.name);
      if (!school.endpoint) {
        App.message('취합함', '아직 뒷단 주소가 등록되지 않았습니다. 설치 안내(docs/install.md)의 5번을 따라 주소를 넣어 주세요.');
        return false;
      }
      App.api.useEndpoint(school.endpoint);
      return true;
    }, function () {
      App.message('취합함', '학교 목록을 불러오지 못했습니다. 인터넷 연결을 확인하고 새로고침해 주세요.');
      return false;
    });
  }

  // 연습용 화면은 학교 이름 뒤에 표시를 붙여 실제 자료와 헷갈리지 않게 한다.
  App.setSchoolName = function (name) {
    App.state.schoolBase = name;
    App.state.schoolName = name + (App.state.demo ? ' (연습용)' : '');
  };

  function route() {
    var user = App.state.user;
    if (!user) return App.showLogin();
    if (user.mustChangePassword) return App.showChangePassword(true);
    var page = location.hash.replace('#', '') || 'home';
    if (page === 'admin') return App.showAdmin();
    if (page === 'certs') return App.showCerts();
    if (page === 'admin-courses') return App.showAdminCourses();
    if (page === 'package') return App.showPackage();
    if (page === 'new') return App.showRequestNew();
    if (page === 'requests') return App.showRequests();
    if (page.indexOf('table/') === 0) return App.showTableInput(page.slice(6));
    if (page.indexOf('request/') === 0) return App.showRequestResult(page.slice(8));
    if (page === 'password') return App.showChangePassword(false);
    return App.showHome();
  }

  // 로그인 상태를 확인하고 알맞은 화면을 보여 준다.
  App.start = function () {
    if (!App.api.hasToken()) {
      App.state.user = null;
      return Promise.resolve(route());
    }
    return App.api.call('me').then(function (data) {
      App.state.user = data.user;
      if (data.settings.schoolName) App.setSchoolName(data.settings.schoolName);
      route();
    }).catch(function (err) {
      // AUTH면 api가 이미 로그인 화면을 띄웠다. 그 밖의 오류는 알려 준다.
      if (err.code !== 'AUTH') App.message('취합함', err.message);
    });
  };

  App.logout = function () {
    return App.api.call('logout').catch(function () { App.api.clearToken(); }).then(function () {
      App.state.user = null;
      location.hash = '';
      App.showLogin();
    });
  };

  window.addEventListener('hashchange', function () { if (App.state.user) route(); });

  connect().then(function (ready) { if (ready) return App.start(); });
})();
