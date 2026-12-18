// 내가 만든 요청 목록. 관리자는 전체 요청도 볼 수 있다(무엇을 보여 줄지는 서버가 정한다).
App.requestKindLabel = function (request) {
  var kind = request.kind === '연수' ? '연수 이수 조사' : request.kind === '파일' ? '파일 취합' : request.kind === '표' ? '표 입력 취합' : request.kind;
  return request.survey && request.survey.label ? kind + ' · ' + request.survey.label : kind;
};
App.requestStatePill = function (request) {
  var closed = request.status === '마감';
  return App.el('span', { class: 'pill ' + (closed ? 'pill-none' : 'pill-ok'), text: closed ? '마감' : '진행 중' });
};

App.showRequests = function () {
  var me = App.state.user;
  var header = App.pageHeader('내가 만든 요청', '내가 만든 취합 요청입니다. 제목을 누르면 결과를 봅니다.');
  var error = App.notice('error');
  var body = App.el('div', { class: 'stack' }, [App.el('p', { class: 'sub', text: '불러오는 중입니다.' })]);
  var all = App.el('input', { type: 'checkbox', class: 'check', id: 'rl-all' });
  var asked = 0;
  all.addEventListener('change', load);
  App.render(App.shell('requests', [
    header,
    me.isAdmin ? App.el('label', { class: 'check-row', for: 'rl-all' }, [all, App.el('span', { text: '전체 요청 보기' })]) : null,
    error,
    body,
  ]));

  function draw(requests) {
    body.textContent = '';
    if (!requests.length) {
      body.appendChild(App.el('div', { class: 'card pad stack-s' }, [
        App.el('p', { class: 'empty', text: all.checked ? '아직 아무도 요청을 만들지 않았습니다.' : '아직 만든 요청이 없습니다.' }),
        App.el('div', { class: 'row' }, [App.el('a', { class: 'btn btn-primary', href: '#new', text: '새 취합 요청' })]),
      ]));
      return;
    }
    body.appendChild(App.el('ul', { class: 'request-list', role: 'list' }, requests.map(function (request) {
      return App.el('li', { class: 'card pad request-item' }, [
        App.el('div', { class: 'row between' }, [
          App.el('a', { class: 'request-title', href: '#request/' + request.id, text: request.title }),
          App.requestStatePill(request),
        ]),
        App.el('p', { class: 'sub', text: App.requestKindLabel(request) }),
        App.el('p', { class: 'hint request-meta' }, [
          App.el('span', { text: '기한 ' + request.due }),
          App.el('span', { text: '대상 ' + request.targetCount + '명' }),
          request.maker !== me.id ? App.el('span', { text: '만든 사람 ' + request.maker }) : null,
        ]),
      ]);
    })));
  }

  function load() {
    var mine = ++asked;
    error.set('');
    return App.api.call('request.mine', all.checked ? { all: true } : {}).then(function (data) {
      if (mine === asked && App.isCurrentPage('requests')) draw(data.requests);
    }).catch(function (err) {
      if (err.code === 'AUTH' || mine !== asked) return;
      body.textContent = '';
      error.set(err.message);
    });
  }
  load();
};
