// 내 할 일. 요청 목록과 연수 현황은 다음 단계에서 채운다.
App.showHome = function () {
  function emptyCard(title, message) {
    return App.el('section', { class: 'stack-s' }, [
      App.el('h2', { text: title }),
      App.el('div', { class: 'card empty', text: message }),
    ]);
  }
  App.render(App.shell('home', [
    App.pageHeader('내 할 일'),
    App.el('div', { class: 'columns' }, [
      emptyCard('내가 내야 할 것', '아직 받은 요청이 없습니다.'),
      emptyCard('내 연수 현황', '이수증 올리기는 다음 단계에서 열립니다.'),
    ]),
  ]));
};
