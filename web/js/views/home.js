// 내 할 일. 받은 요청 목록은 다음 단계에서 채운다.
App.statePill = function (state) {
  var quiet = state === '해당 없음' || state === '사용 중지' || state === '명단에 없음';
  var kind = state === '이수' ? 'pill-ok' : quiet ? 'pill-none' : 'pill-warn';
  return App.el('span', { class: 'pill ' + kind, text: state });
};

App.showHome = function () {
  var statusBody = App.el('div', { class: 'card clip' }, [App.el('p', { class: 'empty', text: '불러오는 중입니다.' })]);
  var period = App.el('span', { class: 'h2-note' });
  var alertHolder = App.el('div', { hidden: true });

  function drawStatus(data) {
    period.textContent = data.period.label;
    alertHolder.textContent = '';
    alertHolder.hidden = !data.unconfirmed;
    if (data.unconfirmed) {
      alertHolder.appendChild(App.el('div', { class: 'notice notice-warn row', role: 'status' }, [
        App.el('span', { text: '확인이 필요한 이수증이 ' + data.unconfirmed + '장 있습니다.' }),
        App.el('a', { href: '#certs', text: '확인하러 가기' }),
      ]));
    }

    var pack = data.package;
    var parts = [
      App.el('div', { class: 'status-top' }, [
        App.el('strong', { text: '법정꾸러미' }),
        App.statePill(pack.state),
        pack.missing.length && pack.state !== '미이수' ? App.el('span', { class: 'hint', text: '빠진 연수: ' + pack.missing.join(', ') }) : null,
      ]),
    ];
    if (!data.rows.length) {
      parts.push(App.el('p', { class: 'empty', text: '내 직종에 해당하는 필수연수가 없습니다.' }));
    } else {
      parts.push(App.el('div', { class: 'table-wrap' }, [
        App.el('table', { class: 't t-compact' }, [
          App.el('caption', { class: 'sr-only', text: '내 필수연수 현황' }),
          App.el('thead', {}, [App.el('tr', {}, ['연수', '상태', '이수일', '근거'].map(function (h) { return App.el('th', { scope: 'col', text: h }); }))]),
          App.el('tbody', {}, data.rows.map(function (row) {
            return App.el('tr', { 'data-course': row.course }, [
              App.el('th', { scope: 'row', text: row.course }),
              App.el('td', {}, [App.statePill(row.state), row.short ? App.el('span', { class: 'tag', text: '시간 부족' }) : null]),
              App.el('td', { text: row.date || '-' }),
              App.el('td', { text: row.via || '-' }),
            ]);
          })),
        ]),
      ]));
    }
    parts.push(App.el('div', { class: 'status-foot' }, [App.el('a', { class: 'btn', href: '#certs', text: '이수증 올리기' })]));
    statusBody.textContent = '';
    parts.forEach(function (p) { statusBody.appendChild(p); });
  }

  App.render(App.shell('home', [
    App.pageHeader('내 할 일'),
    App.el('div', { class: 'columns' }, [
      App.el('section', { class: 'stack-s' }, [
        App.el('h2', { text: '내가 내야 할 것' }),
        App.el('div', { class: 'card empty', text: '아직 받은 요청이 없습니다.' }),
      ]),
      App.el('section', { class: 'stack-s', 'aria-labelledby': 'home-status-title' }, [
        App.el('h2', { id: 'home-status-title' }, ['내 연수 현황', period]),
        alertHolder,
        statusBody,
      ]),
    ]),
  ]));

  App.api.call('status.mine').then(drawStatus).catch(function (err) {
    if (err.code === 'AUTH') return; // api가 이미 로그인 화면을 띄웠다
    statusBody.textContent = '';
    statusBody.appendChild(App.el('p', { class: 'empty', role: 'alert', text: err.message }));
  });
};
