// 요청 결과: 대상자별 이수 여부(연수 이수 조사), 낸 파일(파일 취합), 모인 표(표 입력 취합). 만든 사람과 관리자만 볼 수 있고, 그 확인은 서버가 한다.
App.showRequestResult = function (id) {
  var pageKey = 'request/' + id;
  var error = App.notice('error');
  var ok = App.notice('ok');
  var body = App.el('div', { class: 'stack' }, [App.el('p', { class: 'sub', text: '불러오는 중입니다.' })]);
  var head = App.el('header', { class: 'page-header' }, [App.el('h1', { text: '요청 결과' })]);
  App.render(App.shell('requests', [head, error, ok, body]));

  function fail(err) {
    if (err.code !== 'AUTH') error.set(err.message);
  }

  function draw(data) {
    var request = data.request;
    var open = request.status !== '마감';
    head.textContent = '';
    head.appendChild(App.el('div', { class: 'row' }, [App.el('h1', { text: request.title }), App.requestStatePill(request)]));
    head.appendChild(App.el('p', { class: 'lead', text: App.requestKindLabel(request) }));

    var filePart = request.kind === '파일' ? App.fileResultParts(data, function (message) { error.set(message); })
      : request.kind === '표' ? App.tableResultParts(data, function (message) { error.set(message); }) : null;
    var facts = filePart ? filePart.facts : [
      ['기한', request.due],
      ['이수 기간', request.survey.from + ' ~ ' + request.survey.to],
      request.survey.minutes ? ['필요 시간', App.hoursText(request.survey.minutes) + '시간'] : null,
      ['만든 사람', request.maker],
      ['대상', request.targetCount + '명'],
      ['이수증 사본', request.copies ? '받음 (사유: ' + request.reason + ')' : '받지 않음'],
    ];
    var info = App.el('section', { class: 'card pad stack-s', 'aria-label': '요청 내용' }, [
      request.notice ? App.el('p', { class: 'notice-text', text: request.notice }) : null,
      App.el('dl', { class: 'facts' }, facts.filter(Boolean).map(function (pair) {
        return App.el('div', {}, [App.el('dt', { text: pair[0] }), App.el('dd', { text: pair[1] })]);
      })),
      filePart && filePart.formButton ? App.el('div', { class: 'row' }, [filePart.formButton]) : null,
    ]);

    // ── 버튼과 그 자리에서 묻기 ──
    var ask = App.el('div', { class: 'cert-ask row', hidden: true });
    var editor = App.el('div', { hidden: true });
    function closeAsk() {
      ask.textContent = '';
      ask.hidden = true;
    }
    function confirmHere(question, action) {
      ask.textContent = '';
      ask.appendChild(App.el('span', { text: question }));
      ask.appendChild(App.el('button', {
        class: 'btn btn-danger btn-small', type: 'button', text: '예',
        onclick: function () { closeAsk(); error.set(''); ok.set(''); action(); },
      }));
      ask.appendChild(App.el('button', { class: 'btn btn-small', type: 'button', text: '아니요', onclick: closeAsk }));
      ask.hidden = false;
    }
    var excelButton = App.el('button', {
      class: 'btn btn-primary', type: 'button', text: '현황 엑셀 받기',
      onclick: function () {
        error.set('');
        excelButton.disabled = true;
        App.api.call('request.excel', { id: id }).then(function (file) {
          App.download(file.fileName, file.base64, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
        }).catch(fail).then(function () { excelButton.disabled = false; });
      },
    });
    var buttons = App.el('div', { class: 'row' }, [
      filePart ? filePart.mainButton : excelButton,
      open && (!filePart || filePart.canEditTargets) ? App.el('button', { class: 'btn', type: 'button', text: '대상 고치기', 'aria-expanded': 'false', onclick: function (event) { toggleEditor(event.currentTarget); } }) : null,
      open ? App.el('button', {
        class: 'btn', type: 'button', text: '마감하기',
        onclick: function () {
          confirmHere(request.kind === '표' ? '정말 마감할까요? 마감하면 대상을 고칠 수 없고, 표를 더 고칠 수 없습니다.' : filePart ? '정말 마감할까요? 마감하면 대상을 고칠 수 없고, 파일을 더 낼 수 없습니다.' : '정말 마감할까요? 마감하면 대상을 고칠 수 없습니다.', function () {
            App.api.call('request.close', { id: id }).then(function () { ok.set('요청을 마감했습니다.'); return load(); }).catch(fail);
          });
        },
      }) : null,
      App.el('button', {
        class: 'btn btn-danger', type: 'button', text: '삭제',
        onclick: function () {
          confirmHere(request.kind === '표' ? '정말 삭제할까요? 모인 표도 함께 지워지고 되돌릴 수 없습니다.' : filePart ? '정말 삭제할까요? 받은 파일도 함께 지워지고 되돌릴 수 없습니다.' : '정말 삭제할까요? 되돌릴 수 없습니다.', function () {
            App.api.call('request.delete', { id: id }).then(function () { location.hash = '#requests'; }).catch(fail);
          });
        },
      }),
    ]);

    // ── 대상 고치기 ──
    function toggleEditor(button) {
      if (!editor.hidden) { editor.hidden = true; button.setAttribute('aria-expanded', 'false'); return; }
      error.set('');
      Promise.all([App.api.call('request.options'), App.api.call('request.get', { id: id })]).then(function (both) {
        if (!App.isCurrentPage(pageKey)) return;
        var chosen = both[1].targets;
        var boxes = both[0].staff.map(function (person, i) {
          var boxId = 'rr-t-' + i;
          var box = App.el('input', { type: 'checkbox', class: 'check', id: boxId, value: person.id, checked: chosen.indexOf(person.id) !== -1 });
          return { box: box, wrap: App.el('label', { class: 'check-row', for: boxId }, [box, App.el('span', { text: person.id })]) };
        });
        var save = App.el('button', {
          class: 'btn btn-primary', type: 'button', text: '대상 저장',
          onclick: function () {
            error.set('');
            save.disabled = true;
            var ids = boxes.filter(function (b) { return b.box.checked; }).map(function (b) { return b.box.value; });
            App.api.call('request.setTargets', { id: id, ids: ids }).then(function () {
              ok.set('대상을 고쳤습니다.');
              return load();
            }).catch(function (err) { save.disabled = false; fail(err); });
          },
        });
        editor.textContent = '';
        editor.appendChild(App.el('div', { class: 'card pad stack-s' }, [
          App.el('fieldset', { class: 'group' }, [
            App.el('legend', { text: '대상자 고르기' }),
            App.el('div', { class: 'check-grid' }, boxes.map(function (b) { return b.wrap; })),
          ]),
          App.el('p', { class: 'hint', text: '지금 사용 중인 사람만 고를 수 있습니다.' }),
          App.el('div', { class: 'row' }, [save]),
        ]));
        editor.hidden = false;
        button.setAttribute('aria-expanded', 'true');
      }).catch(fail);
    }

    // ── 표 ──
    var heads = ['이름', '직종', '부서', '상태', '이수일', '시간', '이수번호', '근거'];
    var table = App.el('div', { class: 'card clip' }, [
      App.el('div', { class: 'table-wrap' }, [
        App.el('table', { class: 't t-compact' }, [
          App.el('caption', { class: 'sr-only', text: '대상자별 이수 현황' }),
          App.el('thead', {}, [App.el('tr', {}, heads.map(function (h) { return App.el('th', { scope: 'col', text: h }); }))]),
          App.el('tbody', {}, data.rows.map(function (row) {
            return App.el('tr', { 'data-id': row.id }, [
              App.el('th', { scope: 'row', text: row.id }),
              App.el('td', { text: row.jobType || '-' }),
              App.el('td', { text: row.dept || '-' }),
              App.el('td', {}, [App.statePill(row.state)]),
              App.el('td', { text: row.date || '-' }),
              App.el('td', { text: row.total !== null && row.total !== undefined && request.survey.minutes ? App.sumText(row.total, request.survey.minutes) : App.minutesText(row.minutes) }),
              App.el('td', { text: row.certNo || '-' }),
              App.el('td', { text: row.via || '-' }),
            ]);
          })),
        ]),
      ]),
    ]);

    body.textContent = '';
    if (filePart) {
      [info, buttons].concat(filePart.extra || [], [ask, editor,
        App.el('p', { class: 'summary', role: 'status', text: filePart.summary }),
        filePart.table,
        App.el('p', { class: 'hint', text: filePart.hint }),
      ], filePart.after).forEach(function (node) { if (node) body.appendChild(node); });
      return;
    }
    [info, buttons, ask, editor,
      App.el('p', { class: 'summary', role: 'status', text: '이수 ' + data.summary.done + '명 / 대상 ' + data.summary.total + '명' }),
      table,
      App.el('p', { class: 'hint', text: '본인이 올려 확인한 이수증으로 지금 계산한 결과입니다. 이수증을 새로 올리면 바로 바뀝니다.' }),
      App.templateCard(id),
      request.copies ? App.bundleCard(request) : null,
    ].forEach(function (node) { if (node) body.appendChild(node); });
  }

  function load() {
    return App.api.call('request.result', { id: id }).then(function (data) {
      if (App.isCurrentPage(pageKey)) draw(data);
    }).catch(function (err) {
      if (err.code === 'AUTH' || !App.isCurrentPage(pageKey)) return;
      body.textContent = '';
      error.set(err.message);
      if (err.code === 'NOT_FOUND') body.appendChild(App.el('div', { class: 'row' }, [App.el('a', { class: 'btn', href: '#requests', text: '내가 만든 요청으로' })]));
    });
  }
  load();
};
