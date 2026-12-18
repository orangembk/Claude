// 내 할 일: 받은 요청, 내 연수 현황, 내 이수증을 받아 간 기록.
App.statePill = function (state) {
  var quiet = state === '해당 없음' || state === '사용 중지' || state === '명단에 없음';
  var kind = state === '이수' ? 'pill-ok' : quiet ? 'pill-none' : 'pill-warn';
  return App.el('span', { class: 'pill ' + kind, text: state });
};

// ISO 때를 한국 시각 '2026-12-18 14:05'로.
App.whenText = function (iso) {
  var t = new Date(iso).getTime();
  return isNaN(t) ? '-' : new Date(t + 9 * 3600 * 1000).toISOString().slice(0, 16).replace('T', ' ');
};
// 이수증을 받아 간 기록 표. withOwner면 주인 칸도 보인다. 처음에는 10건만 보이고 '모두 보기'로 펼친다.
App.accessTable = function (rows, withOwner, emptyText) {
  var LIMIT = 10;
  var heads = ['받은 사람'].concat(withOwner ? ['주인'] : [], ['연수', '요청', '사유', '때']);
  var tbody = App.el('tbody', {});
  var holder = App.el('div', { class: 'card clip' });
  function fill(all) {
    tbody.textContent = '';
    (all ? rows : rows.slice(0, LIMIT)).forEach(function (row) {
      tbody.appendChild(App.el('tr', {}, [App.el('th', { scope: 'row', text: row.who })].concat(
        withOwner ? [App.el('td', { text: row.owner })] : [],
        [row.course, row.title, row.reason, App.whenText(row.at)].map(function (v) { return App.el('td', { text: v || '-' }); })
      )));
    });
  }
  if (!rows.length) {
    holder.appendChild(App.el('p', { class: 'empty', text: emptyText }));
    return holder;
  }
  fill(false);
  holder.appendChild(App.el('div', { class: 'table-wrap' }, [
    App.el('table', { class: 't t-compact' }, [
      App.el('caption', { class: 'sr-only', text: '이수증을 받아 간 기록' }),
      App.el('thead', {}, [App.el('tr', {}, heads.map(function (h) { return App.el('th', { scope: 'col', text: h }); }))]),
      tbody,
    ]),
  ]));
  if (rows.length > LIMIT) {
    var more = App.el('div', { class: 'status-foot' }, [App.el('button', {
      class: 'btn', type: 'button', text: '모두 보기 (' + rows.length + '건)',
      onclick: function () { fill(true); more.remove(); },
    })]);
    holder.appendChild(more);
  }
  return holder;
};

App.showHome = function () {
  var inboxBody = App.el('div', { class: 'stack-s' }, [App.el('div', { class: 'card empty', text: '불러오는 중입니다.' })]);
  var accessBody = App.el('div', {}, [App.el('div', { class: 'card empty', text: '불러오는 중입니다.' })]);

  function dueText(due) {
    var m = /^\d{4}-(\d{2})-(\d{2})$/.exec(due);
    return m ? Number(m[1]) + '월 ' + Number(m[2]) + '일' : due;
  }
  function drawInbox(items) {
    inboxBody.textContent = '';
    if (!items.length) {
      inboxBody.appendChild(App.el('div', { class: 'card empty', text: '아직 받은 요청이 없습니다.' }));
      return;
    }
    inboxBody.appendChild(App.el('ul', { class: 'request-list', role: 'list' }, items.map(function (item, i) {
      if (item.kind === '표') {
        return App.el('li', { class: 'card pad request-item inbox-item' }, [
          App.el('div', { class: 'row between' }, [
            App.el('strong', { class: 'inbox-title', text: item.title }),
            item.late ? App.el('span', { class: 'pill pill-warn', text: '기한 지남' }) : null,
          ]),
          App.el('p', { class: 'hint', text: item.maker + ' · 기한 ' + dueText(item.due) }),
          App.el('p', { class: 'sub', text: '표 입력 취합 · ' + item.count + '줄' }),
          item.notice ? App.el('p', { class: 'notice-text', text: item.notice }) : null,
          item.state === '제출함' ? App.el('p', { class: 'inbox-done', text: '제출함' }) : item.state === '적는 중' ? App.el('p', { class: 'sub', text: '적는 중 (아직 제출하지 않음)' }) : null,
          App.el('div', { class: 'row' }, [App.el('a', { class: 'btn' + (item.state === '제출함' ? '' : ' btn-primary'), href: '#table/' + item.id, text: '입력하기' })]),
        ]);
      }
      if (item.kind === '파일') {
        return App.el('li', { class: 'card pad request-item inbox-item' }, [
          App.el('div', { class: 'row between' }, [
            App.el('strong', { class: 'inbox-title', text: item.title }),
            item.late ? App.el('span', { class: 'pill pill-warn', text: '기한 지남' }) : null,
          ]),
          App.el('p', { class: 'hint', text: item.maker + ' · 기한 ' + dueText(item.due) }),
          App.el('p', { class: 'sub', text: '파일 취합 · ' + (item.max === 1 ? '한 개' : item.max + '개까지') }),
          item.notice ? App.el('p', { class: 'notice-text', text: item.notice }) : null,
          App.fileInboxBody(item, i),
        ]);
      }
      var action = item.state === '이수' ? App.el('p', { class: 'inbox-done', text: '이수 확인됨' + (item.date ? ' (' + item.date + ')' : '') })
        : item.state === '해당 없음' ? App.el('p', { class: 'sub', text: '내 직종은 해당 없음' })
        : App.el('div', { class: 'row' }, [App.el('a', { class: 'btn btn-primary', href: '#certs', text: '이수증 올리기' })]);
      return App.el('li', { class: 'card pad request-item inbox-item' }, [
        App.el('div', { class: 'row between' }, [
          App.el('strong', { class: 'inbox-title', text: item.title }),
          item.late ? App.el('span', { class: 'pill pill-warn', text: '기한 지남' }) : null,
        ]),
        App.el('p', { class: 'hint', text: item.maker + ' · 기한 ' + dueText(item.due) }),
        App.el('p', { class: 'sub', text: '연수 이수 조사 · ' + item.label }),
        item.notice ? App.el('p', { class: 'notice-text', text: item.notice }) : null,
        item.state === '시간 부족' && item.need ? App.el('p', { class: 'sub', text: '지금까지 ' + App.hoursText(item.total) + '시간 / 필요 ' + App.hoursText(item.need) + '시간' }) : null,
        action,
      ]);
    })));
  }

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
              App.el('td', {}, [App.statePill(row.state), row.state === '시간 부족' ? App.el('span', { class: 'tag', text: App.sumText(row.total, row.need) }) : null]),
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
      App.el('section', { class: 'stack-s', 'aria-labelledby': 'home-inbox-title' }, [
        App.el('h2', { id: 'home-inbox-title', text: '내가 내야 할 것' }),
        inboxBody,
      ]),
      App.el('section', { class: 'stack-s', 'aria-labelledby': 'home-status-title' }, [
        App.el('h2', { id: 'home-status-title' }, ['내 연수 현황', period]),
        alertHolder,
        statusBody,
      ]),
    ]),
    App.el('section', { class: 'stack-s', 'aria-labelledby': 'home-access-title' }, [
      App.el('h2', { id: 'home-access-title', text: '내 이수증을 받아 간 기록' }),
      App.el('p', { class: 'hint', text: '누가, 어떤 요청으로, 왜 내 이수증 파일을 받아 갔는지 남은 기록입니다.' }),
      accessBody,
    ]),
  ]));

  function showError(holder) {
    return function (err) {
      if (err.code === 'AUTH' || !App.isCurrentPage('home')) return;
      holder.textContent = '';
      holder.appendChild(App.el('div', { class: 'card empty', role: 'alert', text: err.message }));
    };
  }
  App.api.call('request.inbox').then(function (data) {
    if (App.isCurrentPage('home')) drawInbox(data.items);
  }).catch(showError(inboxBody));
  App.api.call('access.mine').then(function (data) {
    if (!App.isCurrentPage('home')) return;
    accessBody.textContent = '';
    accessBody.appendChild(App.accessTable(data.rows, false, '아직 없습니다.'));
  }).catch(showError(accessBody));

  App.api.call('status.mine').then(drawStatus).catch(function (err) {
    if (err.code === 'AUTH') return; // api가 이미 로그인 화면을 띄웠다
    statusBody.textContent = '';
    statusBody.appendChild(App.el('p', { class: 'empty', role: 'alert', text: err.message }));
  });
};
