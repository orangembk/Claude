// 새 취합 요청: 대상을 고르고 확인할 연수를 정한다. 값이 맞는지는 서버가 다시 확인한다.
App.showRequestNew = function () {
  var header = App.pageHeader('새 취합 요청', '대상을 고르고 확인할 연수를 정하면, 쌓인 이수증으로 이수 여부를 바로 볼 수 있습니다.');
  var error = App.notice('error');
  var body = App.el('div', { class: 'stack' }, [App.el('p', { class: 'sub', text: '불러오는 중입니다.' })]);
  App.render(App.shell('new', [header, error, body]));

  function daysLater(n) {
    return new Date(Date.now() + 9 * 3600 * 1000 + n * 86400000).toISOString().slice(0, 10);
  }
  function radio(name, id, label, attrs, extra) {
    var input = App.el('input', Object.assign({ type: 'radio', class: 'check', name: name, id: id }, attrs || {}));
    return { input: input, wrap: App.el('label', { class: 'check-row', for: id }, [input, App.el('span', { text: label }), extra || null]) };
  }
  function section(title, children) {
    return App.el('section', { class: 'card pad stack-s' }, [App.el('h2', { text: title })].concat(children));
  }

  function draw(options) {
    // ── 종류 ──
    var kinds = App.el('fieldset', { class: 'group' }, [
      App.el('legend', { class: 'sr-only', text: '종류' }),
      radio('rq-kind', 'rq-kind-course', '연수 이수 조사', { checked: true }).wrap,
      radio('rq-kind', 'rq-kind-file', '파일 취합', { disabled: true }, App.el('span', { class: 'tag', text: '준비 중' })).wrap,
      radio('rq-kind', 'rq-kind-table', '표 입력 취합', { disabled: true }, App.el('span', { class: 'tag', text: '준비 중' })).wrap,
    ]);

    // ── 기본 ──
    var title = App.field('rq-title', '제목', { type: 'text', maxlength: 100, autocomplete: 'off' });
    var notice = App.el('textarea', { id: 'rq-notice', class: 'input textarea', rows: 4, maxlength: 2000 });
    var due = App.field('rq-due', '기한', { type: 'date', value: daysLater(7), min: daysLater(0) });

    // ── 대상 ──
    var cond = { jobTypes: [], depts: [], grades: [], roles: [], add: [], remove: [] };
    var ids = [];
    var asked = 0;
    var count = App.el('p', { class: 'summary', role: 'status', text: '대상을 세는 중입니다.' });
    var list = App.el('ul', { class: 'chip-list', role: 'list', 'aria-label': '대상자' });
    var adder = App.el('select', { id: 'rq-add', class: 'input select' });

    function drawTargets() {
      count.textContent = '대상 ' + ids.length + '명';
      list.textContent = '';
      ids.forEach(function (id) {
        list.appendChild(App.el('li', { class: 'chip', 'data-id': id }, [
          App.el('span', { text: id }),
          App.el('button', {
            class: 'chip-x', type: 'button', text: '빼기', 'aria-label': id + ' 빼기',
            onclick: function () {
              cond.add = cond.add.filter(function (x) { return x !== id; });
              if (cond.remove.indexOf(id) === -1) cond.remove.push(id);
              preview();
            },
          }),
        ]));
      });
      adder.textContent = '';
      adder.appendChild(App.el('option', { value: '', text: '고르기' }));
      options.staff.forEach(function (person) {
        if (ids.indexOf(person.id) !== -1) return;
        var who = [person.jobType, person.grade ? person.grade + '학년' : '', person.role].filter(Boolean).join(' · ');
        adder.appendChild(App.el('option', { value: person.id, text: person.id + (who ? ' (' + who + ')' : '') }));
      });
    }
    // 조건이 바뀔 때마다 서버에 대상자를 다시 묻는다. 늦게 온 답이 새 답을 덮지 않게 번호를 센다.
    function preview() {
      var mine = ++asked;
      return App.api.call('request.preview', { cond: cond }).then(function (data) {
        if (mine !== asked || !App.isCurrentPage('new')) return;
        ids = data.ids;
        drawTargets();
      }).catch(function (err) {
        if (err.code !== 'AUTH' && mine === asked) error.set(err.message);
      });
    }
    adder.addEventListener('change', function () {
      var id = adder.value;
      if (!id) return;
      cond.remove = cond.remove.filter(function (x) { return x !== id; });
      if (cond.add.indexOf(id) === -1) cond.add.push(id);
      preview();
    });

    function condGroup(key, legend, values, suffix) {
      if (!values.length) return null;
      return App.el('fieldset', { class: 'group' }, [
        App.el('legend', { text: legend }),
        App.el('div', { class: 'check-grid' }, values.map(function (value, i) {
          var id = 'rq-' + key + '-' + i;
          var box = App.el('input', {
            type: 'checkbox', class: 'check', id: id,
            onchange: function () {
              cond[key] = cond[key].filter(function (x) { return x !== value; });
              if (box.checked) cond[key].push(value);
              preview();
            },
          });
          return App.el('label', { class: 'check-row', for: id }, [box, App.el('span', { text: value + (suffix || '') })]);
        })),
      ]);
    }

    // ── 확인할 연수 ──
    var byCourse = radio('rq-mode', 'rq-mode-course', '필수연수에서 고르기', { checked: true });
    var byWord = radio('rq-mode', 'rq-mode-word', '낱말로 찾기');
    var course = App.el('select', { id: 'rq-course', class: 'input select' }, [App.el('option', { value: '', text: '고르기' })].concat(
      options.courses.map(function (name) { return App.el('option', { value: name, text: name }); })));
    var courseField = App.el('div', { class: 'field' }, [App.el('label', { for: 'rq-course', text: '확인할 연수' }), course]);
    var word = App.field('rq-word', '찾을 낱말', { type: 'text', maxlength: 30, autocomplete: 'off' });
    var wordHint = App.el('p', { class: 'hint', text: '이수증의 연수 이름에 이 낱말이 들어 있으면 이수로 봅니다.' });
    var wordField = App.el('div', { class: 'stack-s', hidden: true }, [word.wrap, wordHint]);
    function showMode() {
      courseField.hidden = !byCourse.input.checked;
      wordField.hidden = byCourse.input.checked;
    }
    byCourse.input.addEventListener('change', showMode);
    byWord.input.addEventListener('change', showMode);
    var from = App.field('rq-from', '이수 기간 시작', { type: 'date', value: options.period.from });
    var to = App.field('rq-to', '이수 기간 끝', { type: 'date', value: options.period.to });

    // ── 이수증 사본 ──
    var copies = App.el('input', { type: 'checkbox', class: 'check', id: 'rq-copies' });
    var reason = App.field('rq-reason', '사유', { type: 'text', maxlength: 200, autocomplete: 'off' });
    var reasonBox = App.el('div', { class: 'stack-s', hidden: true }, [
      reason.wrap,
      App.el('p', { class: 'hint', text: '받을 때마다 기록이 남고, 이수증 주인이 그 기록을 봅니다.' }),
    ]);
    copies.addEventListener('change', function () { reasonBox.hidden = !copies.checked; });

    var submit = App.el('button', { class: 'btn btn-primary', type: 'submit', text: '요청 만들기' });
    var form = App.el('form', { class: 'stack', novalidate: true, 'aria-label': '새 취합 요청' }, [
      section('종류', [kinds]),
      section('안내', [
        title.wrap,
        App.el('div', { class: 'field' }, [App.el('label', { for: 'rq-notice', text: '안내문' }), notice]),
        App.el('div', { class: 'form-grid' }, [due.wrap]),
      ]),
      section('대상', [
        App.el('p', { class: 'hint', text: '아무것도 고르지 않은 구분은 전체로 봅니다.' }),
        condGroup('jobTypes', '직종', options.jobTypes),
        condGroup('depts', '부서', options.depts),
        condGroup('grades', '학년', options.grades, '학년'),
        condGroup('roles', '교원 구분', options.roles),
        count,
        list,
        App.el('div', { class: 'field narrow-field' }, [App.el('label', { for: 'rq-add', text: '사람 더하기' }), adder]),
      ]),
      section('확인할 연수', [
        App.el('fieldset', { class: 'group' }, [App.el('legend', { class: 'sr-only', text: '연수를 찾는 방법' }), byCourse.wrap, byWord.wrap]),
        courseField,
        wordField,
        App.el('div', { class: 'form-grid' }, [from.wrap, to.wrap]),
        App.el('p', { class: 'hint', text: '이 기간 안에 이수한 것만 이수로 봅니다.' }),
      ]),
      section('이수증 사본', [
        App.el('label', { class: 'check-row', for: 'rq-copies' }, [copies, App.el('span', { text: '이수증 사본도 받기' })]),
        App.el('p', { class: 'hint', text: '켜지 않으면 이수 여부와 이수일만 보고, 이수증 파일은 받을 수 없습니다.' }),
        reasonBox,
      ]),
      App.el('div', { class: 'row end' }, [submit]),
    ]);
    form.addEventListener('submit', function (event) {
      event.preventDefault();
      error.set('');
      submit.disabled = true;
      App.api.call('request.create', {
        kind: '연수', title: title.input.value, notice: notice.value, due: due.input.value, cond: cond,
        survey: {
          course: byCourse.input.checked ? course.value : '', keyword: byCourse.input.checked ? '' : word.input.value,
          from: from.input.value, to: to.input.value,
        },
        copies: copies.checked, reason: copies.checked ? reason.input.value : '',
      }).then(function (data) {
        location.hash = '#request/' + data.request.id;
      }).catch(function (err) {
        submit.disabled = false;
        if (err.code === 'AUTH') return;
        error.set(err.message);
        if (error.scrollIntoView) error.scrollIntoView({ block: 'center' });
      });
    });

    body.textContent = '';
    body.appendChild(form);
    preview();
  }

  App.api.call('request.options').then(function (options) {
    if (App.isCurrentPage('new')) draw(options);
  }).catch(function (err) {
    if (err.code === 'AUTH') return;
    body.textContent = '';
    error.set(err.message);
  });
};
