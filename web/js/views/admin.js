// 관리 화면: 교직원 명단과 학교 설정. 권한 검사는 서버가 한다(여기서는 응답을 보여 줄 뿐).
App.showAdmin = function () {
  var HELP = '아이디는 본인 이름, 초기 비밀번호는 휴대전화 뒷자리 4자리입니다. 명단은 구글 스프레드시트의 "교직원" 탭에서 고칩니다.';
  var me = App.state.user;
  var rosterError = App.notice('error');
  var rosterOk = App.el('div', { class: 'notice notice-ok', role: 'status', hidden: true });
  var tableHolder = App.el('div', { class: 'table-wrap' });
  var settingsHolder = App.el('div', {});
  var accessHolder = App.el('div', {}, [App.el('div', { class: 'card empty', text: '불러오는 중입니다.' })]);

  function say(message, items) {
    rosterError.set('');
    rosterOk.textContent = '';
    rosterOk.appendChild(App.el('p', { text: message }));
    if (items && items.length) {
      rosterOk.appendChild(App.el('ul', {}, items.map(function (s) { return App.el('li', { text: s.id + ' — ' + s.reason }); })));
    }
    rosterOk.hidden = false;
  }
  function fail(err) {
    rosterOk.hidden = true;
    rosterError.set(err.message);
  }

  function loadStaff() {
    return App.api.call('admin.staff.list').then(function (data) { drawTable(data.staff); });
  }

  function drawTable(staff) {
    var body = App.el('tbody');
    var open = null; // 지금 펼쳐진 줄

    function closeOpen() {
      if (open) open.remove();
      open = null;
    }
    function expand(afterRow, children) {
      closeOpen();
      open = App.el('tr', { class: 'expand' }, [App.el('td', { colspan: 7 }, [App.el('div', { class: 'row' }, children)])]);
      afterRow.after(open);
    }

    function resetForm(person, row) {
      var id = 'reset-last4';
      var input = App.el('input', { id: id, class: 'input narrow', inputmode: 'numeric', maxlength: 4, autocomplete: 'off' });
      var error = App.notice('error');
      var form = App.el('form', {
        class: 'row',
        novalidate: true,
        onsubmit: function (event) {
          event.preventDefault();
          error.set('');
          App.api.call('admin.staff.resetPassword', { id: person.id, last4: input.value }).then(function () {
            say(person.id + ' 님의 비밀번호를 초기화했습니다. 새 초기 비밀번호는 방금 적은 4자리입니다.');
            return loadStaff();
          }).catch(function (err) { error.set(err.message); });
        },
      }, [
        App.el('label', { for: id, class: 'inline-label', text: '전화 뒷자리 4자리' }),
        input,
        App.el('button', { class: 'btn btn-primary btn-small', type: 'submit', text: '초기화' }),
        App.el('button', { class: 'btn btn-small', type: 'button', text: '취소', onclick: closeOpen }),
      ]);
      expand(row, [form, error]);
      input.focus();
    }

    function stopConfirm(person, row) {
      var go = App.el('button', {
        class: 'btn btn-danger btn-small', type: 'button', text: '사용 중지',
        onclick: function () {
          App.api.call('admin.staff.deactivate', { id: person.id }).then(function () {
            say(person.id + ' 님을 사용 중지했습니다.');
            return loadStaff();
          }).catch(fail);
        },
      });
      expand(row, [
        App.el('span', { text: person.id + ' 님을 정말 사용 중지할까요? 그 뒤로는 로그인할 수 없습니다.' }),
        go,
        App.el('button', { class: 'btn btn-small', type: 'button', text: '취소', onclick: closeOpen }),
      ]);
      go.focus();
    }

    staff.forEach(function (person) {
      var actions = [];
      var row;
      var active = person.status !== '미발급' && person.status !== '사용 중지';
      if (person.status === '잠김') {
        actions.push(App.el('button', {
          class: 'btn btn-small', type: 'button', text: '잠금 풀기',
          onclick: function () {
            App.api.call('admin.staff.unlock', { id: person.id }).then(function () {
              say(person.id + ' 님의 잠금을 풀었습니다.');
              return loadStaff();
            }).catch(fail);
          },
        }));
      }
      if (active) {
        actions.push(App.el('button', { class: 'btn btn-small', type: 'button', text: '비밀번호 초기화', onclick: function () { resetForm(person, row); } }));
        if (person.id !== me.id) {
          actions.push(App.el('button', { class: 'btn btn-danger btn-small', type: 'button', text: '사용 중지', onclick: function () { stopConfirm(person, row); } }));
        }
      }
      row = App.el('tr', { 'data-id': person.id }, [
        App.el('th', { scope: 'row' }, [person.id, person.isAdmin ? App.el('span', { class: 'tag', text: '관리자' }) : null]),
        App.el('td', { text: person.jobType || '-' }),
        App.el('td', { text: person.dept || '-' }),
        App.el('td', { text: person.grade ? person.grade + '학년' + (person.klass ? ' ' + person.klass + '반' : '') : '-' }),
        App.el('td', { text: person.role || '-' }),
        App.el('td', {}, [App.el('span', { class: 'pill ' + (person.status === '사용 중' ? 'pill-ok' : 'pill-warn'), text: person.status })]),
        App.el('td', {}, [App.el('div', { class: 'row tight' }, actions)]),
      ]);
      body.appendChild(row);
    });

    var heads = ['아이디 (이름)', '직종', '부서', '학년', '교원 구분', '계정 상태', '관리'];
    tableHolder.textContent = '';
    tableHolder.appendChild(App.el('table', { class: 't' }, [
      App.el('caption', { class: 'sr-only', text: '교직원 명단' }),
      App.el('thead', {}, [App.el('tr', {}, heads.map(function (h) { return App.el('th', { scope: 'col', text: h }); }))]),
      body,
    ]));
    if (!staff.length) tableHolder.appendChild(App.el('p', { class: 'empty', text: '명단이 비어 있습니다. 구글 스프레드시트의 "교직원" 탭에 이름을 적어 주세요.' }));
  }

  function drawSettings(settings) {
    var school = App.field('set-school', '학교 이름', { value: settings.schoolName });
    var start = App.field('set-start', '기준 연도 시작일', { value: settings.yearStart, placeholder: '01-01', 'aria-describedby': 'set-start-hint' });
    start.wrap.appendChild(App.el('p', { id: 'set-start-hint', class: 'hint', text: '월-일로 적습니다. 예: 01-01, 학년도 기준이면 03-01' }));
    var open = App.el('input', { id: 'set-public', type: 'checkbox', class: 'check' });
    open.checked = !!settings.packagePublic;
    var error = App.notice('error');
    var done = App.notice('ok');
    var button = App.el('button', { class: 'btn btn-primary', type: 'submit', text: '저장' });

    settingsHolder.textContent = '';
    settingsHolder.appendChild(App.el('form', {
      class: 'card pad stack',
      novalidate: true,
      onsubmit: function (event) {
        event.preventDefault();
        error.set('');
        done.set('');
        button.disabled = true;
        App.api.call('admin.settings.set', { schoolName: school.input.value, yearStart: start.input.value, packagePublic: open.checked }).then(function (saved) {
          App.setSchoolName(saved.schoolName);
          var shown = document.querySelector('.side-school');
          if (shown) shown.textContent = App.state.schoolName;
          done.set('저장했습니다.');
        }).catch(function (err) { error.set(err.message); }).then(function () { button.disabled = false; });
      },
    }, [
      error, done,
      App.el('div', { class: 'form-grid' }, [school.wrap, start.wrap]),
      App.el('label', { class: 'check-row', for: 'set-public' }, [open, '법정꾸러미 현황 공개']),
      App.el('p', { class: 'hint', text: '끄면 법정꾸러미 현황과 연수 현황을 관리자만 봅니다.' }),
      App.el('div', { class: 'row end' }, [button]),
    ]));
  }

  function issue(event) {
    var button = event.currentTarget;
    button.disabled = true;
    App.api.call('admin.staff.issue').then(function (result) {
      if (!result.issued.length && !result.skipped.length) {
        say('새로 발급할 사람이 없습니다. 명단 시트에 이름과 전화뒷자리를 먼저 적어 주세요.');
      } else {
        say(result.issued.length + '명에게 계정을 발급했습니다.' + (result.skipped.length ? ' 아래 ' + result.skipped.length + '명은 건너뛰었습니다.' : ''), result.skipped);
      }
      return loadStaff();
    }).catch(fail).then(function () { button.disabled = false; });
  }

  var header = App.pageHeader('명단과 설정', '교직원 계정을 발급·관리하고 학교 설정을 고칩니다.');
  var loading = App.el('p', { class: 'sub', text: '불러오는 중입니다.' });
  var topError = App.notice('error');
  App.render(App.shell('admin', [header, topError, loading]));

  Promise.all([App.api.call('admin.staff.list'), App.api.call('settings.get')]).then(function (results) {
    if (!App.isCurrentPage('admin')) return; // 답이 오기 전에 다른 화면으로 옮겼다
    drawTable(results[0].staff);
    drawSettings(results[1]);
    App.render(App.shell('admin', [
      header,
      App.el('section', { class: 'stack-s' }, [
        App.el('div', { class: 'row between' }, [
          App.el('div', { class: 'grow' }, [App.el('h2', { text: '교직원 명단' }), App.el('p', { class: 'hint', text: HELP })]),
          App.el('button', { class: 'btn btn-primary', type: 'button', text: '계정 일괄 발급', onclick: issue }),
        ]),
        rosterError, rosterOk,
        App.el('div', { class: 'card clip' }, [tableHolder]),
      ]),
      App.el('section', { class: 'stack-s' }, [App.el('h2', { text: '설정' }), settingsHolder]),
      App.el('section', { class: 'stack-s', 'aria-labelledby': 'adm-access-title' }, [
        App.el('h2', { id: 'adm-access-title', text: '이수증 받은 기록' }),
        App.el('p', { class: 'hint', text: '취합 요청으로 이수증 파일을 받아 간 기록입니다. 요청을 지워도 기록은 남습니다.' }),
        accessHolder,
      ]),
    ]));
    App.api.call('admin.access.list').then(function (data) {
      if (!App.isCurrentPage('admin')) return;
      accessHolder.textContent = '';
      accessHolder.appendChild(App.accessTable(data.rows, true, '아직 이수증을 받아 간 기록이 없습니다.'));
    }).catch(function (err) {
      if (err.code === 'AUTH') return;
      accessHolder.textContent = '';
      accessHolder.appendChild(App.el('div', { class: 'card empty', role: 'alert', text: err.message }));
    });
  }).catch(function (err) {
    if (err.code === 'AUTH') return; // api가 이미 로그인 화면을 띄웠다
    loading.remove();
    topError.set(err.message);
  });
};
