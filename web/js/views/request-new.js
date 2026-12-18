// 새 취합 요청: 종류를 고르고 대상을 정한다(연수 이수 조사, 파일 취합, 표 입력 취합). 공문에서 초안을 읽어 올 수도 있다. 값이 맞는지는 서버가 다시 확인한다.
App.showRequestNew = function () {
  var header = App.pageHeader('새 취합 요청', '연수 이수 조사는 쌓인 이수증으로 이수 여부를 바로 보여 주고, 파일 취합은 파일을, 표 입력 취합은 표에 적은 내용을 모읍니다.');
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
    var kindCourse = radio('rq-kind', 'rq-kind-course', '연수 이수 조사', { checked: true });
    var kindFile = radio('rq-kind', 'rq-kind-file', '파일 취합');
    var kindTable = radio('rq-kind', 'rq-kind-table', '표 입력 취합');
    var kinds = App.el('fieldset', { class: 'group' }, [
      App.el('legend', { class: 'sr-only', text: '종류' }),
      kindCourse.wrap,
      kindFile.wrap,
      kindTable.wrap,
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
            type: 'checkbox', class: 'check', id: id, 'data-cond': key, value: value,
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
    // 법정꾸러미에 든 연수는 '법정꾸러미 현황'에서 바로 보이므로, 여기서는 그 밖의 연수 이름을 직접 적는다.
    var word = App.field('rq-word', '연수 이름', { type: 'text', maxlength: 30, autocomplete: 'off', placeholder: '예: 심폐소생술', 'aria-describedby': 'rq-word-hint' });
    var wordHint = App.el('p', { id: 'rq-word-hint', class: 'hint', text: '이수증의 연수 이름에 이 글자가 들어 있으면 이수로 봅니다. 이름 전체보다 핵심 낱말만 적는 편이 잘 찾습니다. 띄어쓰기는 상관없습니다.' });
    var need = App.field('rq-need', '필요 시간', { type: 'number', min: 0, step: 'any', inputmode: 'decimal', placeholder: '예: 15', 'aria-describedby': 'rq-need-hint' });
    need.wrap.appendChild(App.el('p', { id: 'rq-need-hint', class: 'hint', text: '채워야 하는 시간이 있을 때만 적습니다. 적으면 이수 기간 안에 받은 이수증의 시간을 더해서, 모자라면 시간 부족으로 봅니다.' }));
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

    var courseSection = section('확인할 연수', [
      word.wrap,
      wordHint,
      App.el('div', { class: 'form-grid' }, [from.wrap, to.wrap]),
      App.el('p', { class: 'hint', text: '이 기간 안에 이수한 것만 이수로 봅니다. 여러 해에 걸쳐 시간을 채우는 연수는 기간을 그만큼 넓혀 주세요.' }),
      App.el('div', { class: 'narrow-field' }, [need.wrap]),
    ]);
    var copiesSection = section('이수증 사본', [
      App.el('label', { class: 'check-row', for: 'rq-copies' }, [copies, App.el('span', { text: '이수증 사본도 받기' })]),
      App.el('p', { class: 'hint', text: '켜지 않으면 이수 여부와 이수일만 보고, 이수증 파일은 받을 수 없습니다.' }),
      reasonBox,
    ]);

    // ── 낼 파일(파일 취합) ──
    var maxSelect = App.el('select', { id: 'rq-max', class: 'input select' }, [1, 2, 3, 4, 5].map(function (n) {
      return App.el('option', { value: n, text: n === 1 ? '한 개' : n + '개까지' });
    }));
    var formFile = App.el('input', { id: 'rq-form', class: 'file-input', type: 'file', accept: App.FILE_ACCEPT });
    var fileSection = section('낼 파일', [
      App.el('div', { class: 'field narrow-field' }, [App.el('label', { for: 'rq-max', text: '한 사람이 낼 파일 수' }), maxSelect]),
      App.el('p', { class: 'hint', text: '한 개로 하면 다시 낼 때 앞의 파일을 바꿉니다.' }),
      App.el('div', { class: 'field' }, [App.el('label', { for: 'rq-form', text: '양식 파일 (선택)' }), formFile]),
      App.el('p', { class: 'hint', text: '붙여 두면 대상자가 양식을 받아 작성한 뒤 냅니다. 한글, PDF, 엑셀, 워드, 파워포인트, 사진, ZIP · 10MB까지' }),
    ]);

    // ── 표(표 입력 취합) ──
    var tableForm = App.tableSetupForm(options.classes || [], function () { showKind(); });
    var tableSection = section('표', [tableForm.node]);
    var presetNote = App.el('section', { class: 'card pad', hidden: true }, [App.el('p', { class: 'sub', text: '대상은 따로 고르지 않습니다. 아래에서 고른 학년·반의 담임이 대상이 됩니다.' })]);

    var targetSection = section('대상', [
        App.el('p', { class: 'hint', text: '아무것도 고르지 않은 구분은 전체로 봅니다.' }),
        condGroup('jobTypes', '직종', options.jobTypes),
        condGroup('depts', '부서', options.depts),
        condGroup('grades', '학년', options.grades, '학년'),
        condGroup('roles', '교원 구분', options.roles),
        count,
        list,
        App.el('div', { class: 'field narrow-field' }, [App.el('label', { for: 'rq-add', text: '사람 더하기' }), adder]),
      ]);
    // ── 공문에서 읽어 오기 ── (관리자가 공문 자동 읽기를 켰을 때만 보인다)
    // 읽은 값은 초안일 뿐이다. 칸에 채워 넣기만 하고, 요청은 사람이 '요청 만들기'를 눌러야 만들어진다.
    function applyDraft(d) {
      if (d.kind === '연수') kindCourse.input.checked = true;
      if (d.kind === '파일') kindFile.input.checked = true;
      if (d.kind === '표') kindTable.input.checked = true;
      if (d.title) title.input.value = d.title;
      if (d.notice) notice.value = d.notice;
      if (d.due && d.due >= daysLater(0)) due.input.value = d.due;
      if (d.kind === '연수') {
        if (d.course.name) word.input.value = d.course.name;
        if (d.course.from) from.input.value = d.course.from;
        if (d.course.to) to.input.value = d.course.to;
        if (d.course.hours) need.input.value = d.course.hours;
      }
      if (d.kind === '표') tableForm.fill(d.cols);
      if (d.jobTypes.length) {
        cond.jobTypes = d.jobTypes.slice();
        Array.prototype.forEach.call(form.querySelectorAll('input[data-cond="jobTypes"]'), function (box) {
          box.checked = cond.jobTypes.indexOf(box.value) !== -1;
        });
        preview();
      }
      showKind();
    }
    function noticeSection() {
      var picker = App.el('input', { id: 'rq-doc', class: 'file-input', type: 'file', accept: '.pdf,.hwp,.hwpx,.odt', 'aria-describedby': 'rq-doc-hint' });
      var readError = App.notice('error');
      var readDone = App.notice('ok');
      var readButton = App.el('button', { class: 'btn', type: 'button', text: '읽어 오기' });
      function stop(message) {
        readButton.disabled = false;
        readButton.textContent = '읽어 오기';
        if (message) readError.set(message);
      }
      readButton.addEventListener('click', function () {
        var file = picker.files && picker.files[0];
        readError.set('');
        readDone.set('');
        if (!file) return stop('공문 파일을 먼저 골라 주세요.');
        if (!/\.(pdf|hwp|hwpx|odt)$/i.test(file.name)) return stop('공문은 PDF, 한글(hwp·hwpx), odt 파일만 읽을 수 있습니다.');
        if (file.size > 10485760) return stop('파일이 10MB보다 큽니다. 더 작은 파일로 올려 주세요.');
        if (file.size === 0) return stop('파일 내용이 비어 있습니다. 다시 골라 주세요.');
        readButton.disabled = true;
        readButton.textContent = '읽는 중…';
        App.readBase64(file).then(function (base64) {
          return App.api.call('notice.read', { fileName: file.name, mimeType: file.type, base64: base64 });
        }).then(function (draft) {
          if (!App.isCurrentPage('new')) return;
          applyDraft(draft);
          stop('');
          readDone.set('공문에서 읽었습니다. 확인하고 고쳐 주세요.' + (draft.kind ? '' : ' 종류는 알아내지 못했으니 직접 골라 주세요.'));
        }).catch(function (err) {
          stop(err.code === 'AUTH' ? '' : err.message);
        });
      });
      return App.el('section', { class: 'card pad stack-s', 'aria-labelledby': 'rq-doc-title' }, [
        App.el('h2', { id: 'rq-doc-title', text: '공문에서 읽어 오기 (선택)' }),
        App.el('p', { class: 'sub', text: '공문 파일을 올리면 AI가 읽어서 아래 칸을 초안으로 채웁니다. 요청은 저절로 만들어지지 않습니다.' }),
        App.el('div', { class: 'field' }, [App.el('label', { for: 'rq-doc', text: '공문 파일' }), picker]),
        App.el('p', { id: 'rq-doc-hint', class: 'hint', text: 'PDF, 한글(hwp·hwpx), odt · 10MB까지. 공문 내용은 AI(Claude)로 보내지고, 여기에는 저장되지 않습니다. 개인 정보가 든 공문은 올리지 마세요.' }),
        App.el('div', { class: 'row' }, [readButton]),
        readError, readDone,
      ]);
    }

    var submit = App.el('button', { class: 'btn btn-primary', type: 'submit', text: '요청 만들기' });
    var form = App.el('form', { class: 'stack', novalidate: true, 'aria-label': '새 취합 요청' }, [
      options.noticeRead ? noticeSection() : null,
      section('종류', [kinds]),
      section('안내', [
        title.wrap,
        App.el('div', { class: 'field' }, [App.el('label', { for: 'rq-notice', text: '안내문' }), notice]),
        App.el('div', { class: 'form-grid' }, [due.wrap]),
      ]),
      targetSection,
      presetNote,
      courseSection,
      fileSection,
      tableSection,
      copiesSection,
      App.el('div', { class: 'row end' }, [submit]),
    ]);
    function showKind() {
      var file = kindFile.input.checked;
      var table = kindTable.input.checked;
      courseSection.hidden = file || table;
      copiesSection.hidden = file || table;
      fileSection.hidden = !file;
      tableSection.hidden = !table;
      var preset = table && tableForm.isStudent();
      targetSection.hidden = preset;
      presetNote.hidden = !preset;
    }
    kindTable.input.addEventListener('change', showKind);
    kindCourse.input.addEventListener('change', showKind);
    kindFile.input.addEventListener('change', showKind);
    showKind();
    form.addEventListener('submit', function (event) {
      event.preventDefault();
      error.set('');
      function failed(err) {
        submit.disabled = false;
        if (err.code === 'AUTH') return;
        error.set(err.message);
        if (error.scrollIntoView) error.scrollIntoView({ block: 'center' });
      }
      function send(payload) {
        App.api.call('request.create', payload).then(function (data) { location.hash = '#request/' + data.request.id; }).catch(failed);
      }
      var base = { title: title.input.value, notice: notice.value, due: due.input.value, cond: cond };
      if (kindFile.input.checked) {
        var picked = formFile.files && formFile.files[0];
        var fileProblem = picked ? App.fileProblem(picked) : '';
        if (fileProblem) return failed({ message: '양식 파일: ' + fileProblem });
        submit.disabled = true;
        var setup = { max: Number(maxSelect.value) };
        if (!picked) return send(Object.assign(base, { kind: '파일', file: setup }));
        return App.readBase64(picked).then(function (base64) {
          setup.form = { fileName: picked.name, mimeType: picked.type, base64: base64 };
          send(Object.assign(base, { kind: '파일', file: setup }));
        }).catch(failed);
      }
      if (kindTable.input.checked) {
        var read = tableForm.read();
        if (read.error) { failed({ message: read.error }); if (read.focus) read.focus.focus(); return; }
        submit.disabled = true;
        return send(Object.assign(base, { kind: '표', table: read.table }));
      }
      var name = word.input.value.trim();
      var problem = title.input.value.trim() === '' ? '' // 제목은 서버가 알려 준다
        : name === '' ? '확인할 연수 이름을 적어 주세요.'
        : name.replace(/\s+/g, '').length < 2 || name.length > 30 ? '연수 이름은 2자 이상 30자 이하로 적어 주세요.' : '';
      if (problem) return failed({ message: problem });
      submit.disabled = true;
      send(Object.assign(base, {
        kind: '연수',
        survey: { course: '', keyword: name, from: from.input.value, to: to.input.value, hours: need.input.value },
        copies: copies.checked, reason: copies.checked ? reason.input.value : '',
      }));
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
