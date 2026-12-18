// 옆 메뉴 + 본문 틀. 로그인한 뒤의 모든 화면이 이 틀 안에 들어간다.
App.shell = function (activeKey, content) {
  var user = App.state.user;

  function link(key, label, href) {
    var active = key === activeKey;
    return App.el('a', { class: 'side-link' + (active ? ' active' : ''), href: href, 'aria-current': active ? 'page' : null, text: label });
  }

  var place = user.grade ? user.grade + '학년' + (user.klass ? ' ' + user.klass + '반' : '') : user.dept;
  var who = [user.jobType, place, user.role, user.isAdmin ? '관리자' : ''].filter(Boolean).join(' · ');

  var nav = App.el('nav', { class: 'side', 'aria-label': '주 메뉴' }, [
    App.el('div', { class: 'side-brand' }, [
      App.el('div', { class: 'side-school', text: App.state.schoolName }),
      App.el('div', { class: 'side-title', text: '취합함' }),
    ]),
    App.el('div', { class: 'side-links' }, [
      link('home', '내 할 일', '#home'),
      link('certs', '내 이수증', '#certs'),
      link('package', '법정꾸러미 현황', '#package'),
      link('courses', '연수 현황', '#courses'),
      link('requests', '내가 만든 요청', '#requests'),
      user.isAdmin ? link('admin', '관리 · 명단과 설정', '#admin') : null,
      user.isAdmin ? link('admin-courses', '관리 · 연수 목록', '#admin-courses') : null,
    ]),
    App.el('a', { class: 'side-call', href: '#new', 'aria-current': activeKey === 'new' ? 'page' : null, text: '새 취합 요청' }),
    App.el('div', { class: 'side-user' }, [
      App.el('div', { class: 'side-name', text: user.id }),
      App.el('div', { class: 'side-who', text: who }),
      App.el('div', { class: 'side-actions' }, [
        App.el('a', { class: 'side-action', href: '#password', text: '비밀번호 바꾸기' }),
        App.el('button', { class: 'side-action', type: 'button', text: '로그아웃', onclick: function () { App.logout(); } }),
      ]),
    ]),
  ]);

  return App.el('div', { class: 'layout' }, [
    nav,
    App.el('main', { class: 'main' }, [App.el('div', { class: 'main-inner' }, content)]),
  ]);
};

// 제목과 설명 한 줄.
App.pageHeader = function (title, sub) {
  return App.el('header', { class: 'page-header' }, [
    App.el('h1', { text: title }),
    sub ? App.el('p', { class: 'lead', text: sub }) : null,
  ]);
};
