App.showLogin = function () {
  var name = App.field('login-name', '이름', { type: 'text', autocomplete: 'username', required: true });
  var password = App.field('login-password', '비밀번호', { type: 'password', autocomplete: 'current-password', required: true });
  var notice = App.notice('error');
  var button = App.el('button', { class: 'btn btn-primary btn-block', type: 'submit', text: '로그인' });

  var form = App.el('form', {
    class: 'stack',
    novalidate: true,
    onsubmit: function (event) {
      event.preventDefault();
      notice.set('');
      if (name.input.value.trim() === '' || password.input.value === '') {
        notice.set('이름과 비밀번호를 모두 넣어 주세요.');
        return;
      }
      button.disabled = true;
      App.api.call('login', { name: name.input.value, password: password.input.value }).then(function (data) {
        App.state.user = data.user;
        return App.start();
      }).catch(function (err) {
        notice.set(err.message);
        password.input.value = '';
        password.input.focus();
      }).then(function () { button.disabled = false; });
    },
  }, [name.wrap, password.wrap, notice, button, App.el('p', { class: 'hint', text: '처음이라면 비밀번호는 휴대전화 뒷자리 4자리입니다.' })]);

  App.render(App.el('main', { class: 'center' }, [
    App.el('div', { class: 'card auth-card' }, [
      App.el('p', { class: 'eyebrow', text: App.state.schoolName }),
      App.el('h1', { text: '취합함' }),
      form,
    ]),
  ]));
  name.input.focus();
};
