// first=true: 첫 로그인이라 반드시 바꿔야 하는 경우. false: 메뉴에서 스스로 들어온 경우.
App.showChangePassword = function (first) {
  var current = App.field('pw-current', '지금 비밀번호', { type: 'password', autocomplete: 'current-password' });
  var next = App.field('pw-new', '새 비밀번호', { type: 'password', autocomplete: 'new-password' });
  var confirm = App.field('pw-confirm', '새 비밀번호 확인', { type: 'password', autocomplete: 'new-password' });
  var notice = App.notice('error');
  var button = App.el('button', { class: 'btn btn-primary', type: 'submit', text: first ? '바꾸고 시작하기' : '비밀번호 바꾸기' });

  var form = App.el('form', {
    class: 'stack',
    novalidate: true,
    onsubmit: function (event) {
      event.preventDefault();
      notice.set('');
      if (next.input.value !== confirm.input.value) {
        notice.set('새 비밀번호 두 칸이 서로 다릅니다.');
        return;
      }
      button.disabled = true;
      App.api.call('changePassword', { currentPassword: current.input.value, newPassword: next.input.value }).then(function (data) {
        App.state.user = data.user;
        location.hash = '#home';
        return App.start();
      }).catch(function (err) {
        notice.set(err.message);
      }).then(function () { button.disabled = false; });
    },
  }, [
    current.wrap, next.wrap, confirm.wrap, notice,
    App.el('div', { class: 'row end' }, [
      first ? null : App.el('a', { class: 'btn', href: '#home', text: '취소' }),
      button,
    ]),
  ]);

  App.render(App.el('main', { class: 'center' }, [
    App.el('div', { class: 'card auth-card' }, [
      App.el('h1', { text: '비밀번호 바꾸기' }),
      App.el('p', { class: 'sub', text: first
        ? '처음 로그인했습니다. 앞으로 쓸 비밀번호를 정해 주세요. 8자 이상이어야 합니다.'
        : '새 비밀번호는 8자 이상이어야 합니다. 바꾸면 다른 기기에서는 로그아웃됩니다.' }),
      form,
    ]),
  ]));
  current.input.focus();
};
