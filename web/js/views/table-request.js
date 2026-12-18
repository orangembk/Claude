// 표 입력 취합: 새 요청의 칸 정하기, 대상자의 입력 화면, 요청 결과의 모인 표. 누가 무엇을 보고 고칠 수 있는지는 서버가 정한다.

// 새 취합 요청의 '표' 부분. staff는 지금 쓸 수 있는 사람 목록. onMode(미리인지)로 입력 방식이 바뀐 것을 알린다.
// 돌려주는 것: {node, isPreset(), read() -> {error} 또는 {table}}
App.tableSetupForm = function (staff, onMode) {
  var seq = 0;
  var cols = [];
  var colsHolder = App.el('div', { class: 'stack-s' });
  var rowsHolder = App.el('div', { class: 'stack-s' });
  var owners = []; // 줄마다 사람이 직접 고른 담당. 없으면 학년으로 맡긴다.

  var modeOne = App.el('input', { type: 'radio', class: 'check', name: 'tq-mode', id: 'tq-mode-one', checked: true });
  var modePre = App.el('input', { type: 'radio', class: 'check', name: 'tq-mode', id: 'tq-mode-pre' });
  var share = App.el('input', { type: 'checkbox', class: 'check', id: 'tq-share' });
  var paste = App.el('textarea', { id: 'tq-rows', class: 'input textarea', rows: 5, placeholder: '엑셀에서 줄을 복사해 붙여 넣으세요.' });
  var preBox = App.el('div', { class: 'stack-s', hidden: true }, [
    App.el('div', { class: 'field' }, [App.el('label', { for: 'tq-rows', text: '미리 넣을 줄' }), paste]),
    App.el('p', { class: 'hint', text: '한 줄에 한 건씩, "미리 넣는 칸"의 순서대로 넣습니다. "학년"이라는 미리 넣는 칸이 있으면 그 학년 담임에게 자동으로 맡깁니다.' }),
    rowsHolder,
  ]);

  function isPreset() { return modePre.checked; }

  function addCol() {
    var n = ++seq;
    var c = {
      name: App.el('input', { id: 'tq-name-' + n, class: 'input', type: 'text', maxlength: 20, autocomplete: 'off' }),
      type: App.el('select', { id: 'tq-type-' + n, class: 'input select' }, [
        App.el('option', { value: '글자', text: '글자' }), App.el('option', { value: '숫자', text: '숫자' }), App.el('option', { value: '선택', text: '선택 목록' }),
      ]),
      options: App.el('input', { id: 'tq-opt-' + n, class: 'input', type: 'text', maxlength: 400, autocomplete: 'off', placeholder: '예: 참가, 불참' }),
      required: App.el('input', { type: 'checkbox', class: 'check', id: 'tq-req-' + n }),
      preset: App.el('input', { type: 'checkbox', class: 'check', id: 'tq-pre-' + n }),
    };
    c.optionsWrap = App.el('div', { class: 'field', hidden: true }, [App.el('label', { for: 'tq-opt-' + n, text: '선택 목록' }), c.options, App.el('p', { class: 'hint', text: '쉼표로 나눠 적습니다.' })]);
    c.requiredWrap = App.el('label', { class: 'check-row', for: 'tq-req-' + n }, [c.required, App.el('span', { text: '꼭 적기' })]);
    c.presetWrap = App.el('label', { class: 'check-row', for: 'tq-pre-' + n }, [c.preset, App.el('span', { text: '미리 넣는 칸' })]);
    c.legend = App.el('legend', {});
    c.node = App.el('fieldset', { class: 'group col-box' }, [
      c.legend,
      App.el('div', { class: 'form-grid' }, [
        App.el('div', { class: 'field' }, [App.el('label', { for: 'tq-name-' + n, text: '칸 이름' }), c.name]),
        App.el('div', { class: 'field' }, [App.el('label', { for: 'tq-type-' + n, text: '종류' }), c.type]),
      ]),
      c.optionsWrap,
      App.el('div', { class: 'row' }, [
        c.requiredWrap, c.presetWrap,
        App.el('button', { class: 'btn btn-small', type: 'button', text: '칸 빼기', onclick: function () {
          if (cols.length <= 1) return;
          cols.splice(cols.indexOf(c), 1);
          drawCols();
          drawRows();
        } }),
      ]),
    ]);
    function sync() {
      var pre = isPreset() && c.preset.checked;
      c.optionsWrap.hidden = c.type.value !== '선택' || pre;
      c.requiredWrap.hidden = pre;
      c.type.disabled = pre;
    }
    c.sync = sync;
    c.type.addEventListener('change', sync);
    c.preset.addEventListener('change', function () { sync(); drawRows(); });
    c.name.addEventListener('input', drawRows);
    cols.push(c);
    drawCols();
  }
  function drawCols() {
    colsHolder.textContent = '';
    cols.forEach(function (c, i) {
      c.legend.textContent = (i + 1) + '번째 칸';
      c.presetWrap.hidden = !isPreset();
      c.sync();
      colsHolder.appendChild(c.node);
    });
    addButton.disabled = cols.length >= 15;
  }
  var addButton = App.el('button', { class: 'btn', type: 'button', text: '칸 더하기', onclick: addCol });

  // 붙여 넣은 글자를 줄과 칸으로 나눈다.
  function pastedLines() {
    return paste.value.replace(/\r/g, '').split('\n').filter(function (line) { return line.trim() !== ''; }).map(function (line) {
      return line.split('\t').map(function (v) { return v.trim(); });
    });
  }
  function presetCols() { return cols.filter(function (c) { return c.preset.checked; }); }
  // 학년 칸의 값으로 그 학년 담임을 찾는다. 한 사람일 때만 맡긴다.
  function homeroomOf(values) {
    var at = -1;
    presetCols().forEach(function (c, i) { if (at === -1 && c.name.value.trim() === '학년') at = i; });
    var grade = at === -1 ? '' : String(parseInt(values[at], 10) || '');
    if (grade === '') return '';
    var found = staff.filter(function (p) { return String(p.grade) === grade && p.role === '담임'; });
    return found.length === 1 ? found[0].id : '';
  }
  var rowSelects = [];
  function drawRows() {
    rowsHolder.textContent = '';
    rowSelects = [];
    if (!isPreset()) return;
    var lines = pastedLines();
    if (lines.length === 0) return;
    var shown = lines.slice(0, 500);
    rowsHolder.appendChild(App.el('p', { class: 'summary', role: 'status', text: '넣을 줄 ' + lines.length + '줄' + (lines.length > 500 ? ' (500줄까지만 넣을 수 있습니다)' : '') }));
    rowsHolder.appendChild(App.el('ul', { class: 'owner-list', role: 'list', 'aria-label': '줄마다 담당자' }, shown.map(function (values, i) {
      var id = 'tq-owner-' + i;
      var chosen = owners[i] !== undefined ? owners[i] : homeroomOf(values);
      var select = App.el('select', { id: id, class: 'input select', 'aria-label': (i + 1) + '번째 줄 담당' }, [App.el('option', { value: '', text: '담당 고르기' })].concat(staff.map(function (p) {
        return App.el('option', { value: p.id, text: p.id + (p.grade ? ' (' + p.grade + '학년)' : ''), selected: p.id === chosen });
      })));
      select.addEventListener('change', function () { owners[i] = select.value; });
      rowSelects.push(select);
      return App.el('li', { class: 'owner-row' }, [App.el('span', { class: 'owner-text', text: (i + 1) + '. ' + values.join(' · ') }), select]);
    })));
  }
  paste.addEventListener('input', function () { owners = []; drawRows(); });

  function modeChanged() {
    preBox.hidden = !isPreset();
    drawCols();
    drawRows();
    onMode(isPreset());
  }
  modeOne.addEventListener('change', modeChanged);
  modePre.addEventListener('change', modeChanged);
  addCol();

  var node = App.el('div', { class: 'stack-s' }, [
    App.el('fieldset', { class: 'group' }, [
      App.el('legend', { text: '입력 방식' }),
      App.el('label', { class: 'check-row', for: 'tq-mode-one' }, [modeOne, App.el('span', { text: '한 사람이 한 줄' })]),
      App.el('label', { class: 'check-row', for: 'tq-mode-pre' }, [modePre, App.el('span', { text: '미리 넣은 줄 채우기' })]),
    ]),
    App.el('p', { class: 'hint', text: '"미리 넣은 줄 채우기"는 요청하는 사람이 줄(예: 학생 명단)을 미리 넣고, 줄마다 맡은 사람이 빈칸을 채우는 방식입니다.' }),
    colsHolder,
    App.el('div', { class: 'row' }, [addButton]),
    App.el('p', { class: 'hint', text: '칸은 15개까지 만들 수 있고, 요청을 만든 뒤에는 고칠 수 없습니다.' }),
    preBox,
    App.el('label', { class: 'check-row', for: 'tq-share' }, [share, App.el('span', { text: '서로 보기' })]),
    App.el('p', { class: 'hint', text: '켜면 대상자끼리 서로 적은 내용을 봅니다. 끄면 자기 줄만 봅니다.' }),
  ]);

  return {
    node: node,
    isPreset: isPreset,
    read: function () {
      var pre = isPreset();
      var table = { mode: pre ? '미리' : '한줄', share: share.checked, cols: cols.map(function (c) {
        var preset = pre && c.preset.checked;
        return {
          name: c.name.value, type: preset ? '글자' : c.type.value, preset: preset, required: !preset && c.required.checked,
          options: c.type.value === '선택' && !preset ? c.options.value.split(',').map(function (v) { return v.trim(); }).filter(Boolean) : [],
        };
      }) };
      if (!pre) return { table: table };
      var lines = pastedLines();
      for (var i = 0; i < Math.min(lines.length, rowSelects.length); i++) {
        if (!rowSelects[i].value) return { error: (i + 1) + '번째 줄의 담당자를 골라 주세요.', focus: rowSelects[i] };
      }
      table.rows = lines.map(function (values, i) { return { owner: rowSelects[i] ? rowSelects[i].value : '', values: values }; });
      return { table: table };
    },
  };
};

App.tableStatePill = function (state) {
  return App.el('span', { class: 'pill ' + (state === '제출함' ? 'pill-ok' : state === '적는 중' || state === '안 적음' ? 'pill-warn' : 'pill-none'), text: state });
};

// 대상자의 입력 화면. 칸을 벗어나면 그 줄을 저장한다.
App.showTableInput = function (id) {
  var pageKey = 'table/' + id;
  var error = App.notice('error');
  var ok = App.notice('ok');
  var head = App.el('header', { class: 'page-header' }, [App.el('h1', { text: '표 입력' })]);
  var body = App.el('div', { class: 'stack' }, [App.el('p', { class: 'sub', text: '불러오는 중입니다.' })]);
  App.render(App.shell('home', [head, error, ok, body]));

  function draw(data) {
    var open = data.request.status !== '마감';
    var statePill = App.el('span', {});
    function setState(state) { statePill.textContent = ''; statePill.appendChild(App.tableStatePill(state)); }
    setState(data.state);
    head.textContent = '';
    head.appendChild(App.el('div', { class: 'row' }, [App.el('h1', { text: data.request.title }), statePill]));
    head.appendChild(App.el('p', { class: 'lead', text: data.request.maker + ' · 기한 ' + data.request.due + (data.request.late ? ' (기한 지남)' : '') }));

    var saveNote = App.el('p', { class: 'hint', role: 'status', text: data.at ? '저장됨 ' + App.whenText(data.at) : '칸을 벗어나면 저장됩니다.' });
    var dirty = {}; // 줄 번호 -> true
    var saving = Promise.resolve();
    var mine = data.rows.filter(function (r) { return r.mine; });
    var inputs = {}; // 줄 번호 -> 칸마다 입력 요소(고칠 수 없는 칸은 null)

    function valuesOf(row) {
      return data.cols.map(function (c, k) { return inputs[row.row][k] ? inputs[row.row][k].value : row.values[k]; });
    }
    // 고친 줄을 한 번에 저장한다. 앞의 저장이 끝난 뒤에 이어서 한다.
    function flush() {
      saving = saving.then(function () {
        var rows = mine.filter(function (r) { return dirty[r.row]; });
        if (rows.length === 0) return;
        dirty = {};
        saveNote.textContent = '저장하는 중…';
        return App.api.call('request.table.save', { id: id, rows: rows.map(function (r) { return { row: r.row, values: valuesOf(r) }; }) }).then(function (res) {
          error.set('');
          saveNote.textContent = '저장됨 ' + App.whenText(res.at);
          setState(res.state);
        }).catch(function (err) {
          rows.forEach(function (r) { dirty[r.row] = true; });
          saveNote.textContent = '저장하지 못했습니다.';
          if (err.code !== 'AUTH') error.set(err.message);
          throw err;
        });
      });
      var out = saving;
      saving = saving.catch(function () {});
      return out;
    }
    function changed(row) { dirty[row.row] = true; ok.set(''); flush().catch(function () {}); }

    // 엑셀에서 복사한 여러 칸을 붙여 넣는다. 붙인 자리에서 오른쪽·아래로, 고칠 수 있는 칸만 채운다.
    function pasteAt(event, rowIndex, colIndex) {
      var text = (event.clipboardData && event.clipboardData.getData('text/plain')) || '';
      if (text.indexOf('\t') === -1 && text.replace(/[\r\n]+$/, '').indexOf('\n') === -1) return;
      event.preventDefault();
      var lines = text.replace(/\r/g, '').replace(/\n+$/, '').split('\n');
      lines.forEach(function (line, i) {
        var row = mine[rowIndex + i];
        if (!row) return;
        line.split('\t').forEach(function (value, k) {
          var input = inputs[row.row][colIndex + k];
          if (!input) return;
          value = value.trim();
          if (input.tagName === 'SELECT') {
            if (value !== '' && data.cols[colIndex + k].options.indexOf(value) === -1) return;
          }
          input.value = value;
          dirty[row.row] = true;
        });
      });
      ok.set('');
      flush().catch(function () {});
    }

    var mineIndex = 0;
    var table = App.el('div', { class: 'card clip' }, [
      App.el('div', { class: 'table-wrap' }, [
        App.el('table', { class: 't t-compact t-input' }, [
          App.el('caption', { class: 'sr-only', text: '입력할 표' }),
          App.el('thead', {}, [App.el('tr', {}, (data.share ? [App.el('th', { scope: 'col', text: '담당' })] : []).concat(data.cols.map(function (c) {
            return App.el('th', { scope: 'col' }, [c.name, c.required ? App.el('span', { class: 'need', text: ' *', title: '꼭 적기' }) : null]);
          })))]),
          App.el('tbody', {}, data.rows.map(function (row) {
            var editable = row.mine && open;
            var at = row.mine ? mineIndex++ : -1;
            inputs[row.row] = [];
            return App.el('tr', { class: row.mine ? '' : 'row-other' }, (data.share ? [App.el('td', { text: row.owner })] : []).concat(data.cols.map(function (c, k) {
              if (!editable || c.preset) { inputs[row.row].push(null); return App.el('td', { text: row.values[k] || (c.preset ? '' : '-') }); }
              var label = (at + 1) + '번째 줄 ' + c.name;
              var input;
              if (c.type === '선택') {
                input = App.el('select', { class: 'input select cell', 'aria-label': label }, [App.el('option', { value: '', text: '고르기' })].concat(c.options.map(function (o) {
                  return App.el('option', { value: o, text: o, selected: o === row.values[k] });
                })));
              } else {
                input = App.el('input', { class: 'input cell' + (c.type === '숫자' ? ' cell-num' : ''), type: 'text', inputmode: c.type === '숫자' ? 'decimal' : null, maxlength: 200, autocomplete: 'off', value: row.values[k], 'aria-label': label });
                input.value = row.values[k];
              }
              input.addEventListener('change', function () { changed(row); });
              input.addEventListener('paste', function (event) { pasteAt(event, at, k); });
              inputs[row.row].push(input);
              return App.el('td', {}, [input]);
            })));
          })),
        ]),
      ]),
    ]);

    var submit = App.el('button', {
      class: 'btn btn-primary', type: 'button', text: '제출하기',
      onclick: function () {
        error.set('');
        ok.set('');
        submit.disabled = true;
        flush().then(function () { return App.api.call('request.table.submit', { id: id }); }).then(function (res) {
          setState(res.state);
          ok.set('제출했습니다. 마감 전까지는 고칠 수 있습니다.');
        }).catch(function (err) {
          if (err.code !== 'AUTH') error.set(err.message);
        }).then(function () { submit.disabled = false; });
      },
    });

    body.textContent = '';
    [
      data.request.notice ? App.el('section', { class: 'card pad' }, [App.el('p', { class: 'notice-text', text: data.request.notice })]) : null,
      open ? null : App.el('p', { class: 'sub', text: '마감한 요청이라 고칠 수 없습니다.' }),
      table,
      open ? App.el('p', { class: 'hint', text: '엑셀에서 복사한 여러 칸을 표에 붙여 넣을 수 있습니다.' + (data.cols.some(function (c) { return c.required; }) ? ' * 표시는 꼭 적는 칸입니다.' : '') }) : null,
      open ? App.el('div', { class: 'row between' }, [saveNote, submit]) : null,
      App.el('div', { class: 'row' }, [App.el('a', { class: 'btn', href: '#home', text: '돌아가기' })]),
    ].forEach(function (node) { if (node) body.appendChild(node); });
  }

  App.api.call('request.table.get', { id: id }).then(function (data) {
    if (App.isCurrentPage(pageKey)) draw(data);
  }).catch(function (err) {
    if (err.code === 'AUTH' || !App.isCurrentPage(pageKey)) return;
    body.textContent = '';
    error.set(err.message);
    body.appendChild(App.el('div', { class: 'row' }, [App.el('a', { class: 'btn', href: '#home', text: '돌아가기' })]));
  });
};

// 요청 결과 화면의 표 입력 취합 부분.
App.tableResultParts = function (data, onError) {
  var request = data.request;
  var excel = App.el('button', {
    class: 'btn btn-primary', type: 'button', text: '엑셀 받기',
    onclick: function () {
      onError('');
      excel.disabled = true;
      App.api.call('request.table.excel', { id: request.id }).then(function (file) {
        App.download(file.fileName, file.base64, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      }).catch(function (err) { if (err.code !== 'AUTH') onError(err.message); }).then(function () { excel.disabled = false; });
    },
  });
  var peopleHeads = ['이름', '직종', '부서', '상태', '줄 수', '고친 때'];
  var people = App.el('div', { class: 'card clip' }, [
    App.el('div', { class: 'table-wrap' }, [
      App.el('table', { class: 't t-compact' }, [
        App.el('caption', { class: 'sr-only', text: '대상자별 제출 현황' }),
        App.el('thead', {}, [App.el('tr', {}, peopleHeads.map(function (h) { return App.el('th', { scope: 'col', text: h }); }))]),
        App.el('tbody', {}, data.rows.map(function (row) {
          return App.el('tr', { 'data-id': row.id }, [
            App.el('th', { scope: 'row', text: row.id }),
            App.el('td', { text: row.jobType || '-' }),
            App.el('td', { text: row.grade ? row.grade + '학년' : row.dept || '-' }),
            App.el('td', {}, [App.tableStatePill(row.state)]),
            App.el('td', { text: String(row.count) }),
            App.el('td', { text: row.at ? App.whenText(row.at) : '-' }),
          ]);
        })),
      ]),
    ]),
  ]);
  var gathered = App.el('section', { class: 'stack-s', 'aria-label': '모인 표' }, [
    App.el('h2', { text: '모인 표' }),
    App.el('div', { class: 'card clip' }, [
      App.el('div', { class: 'table-wrap' }, [
        App.el('table', { class: 't t-compact' }, [
          App.el('caption', { class: 'sr-only', text: '모인 표' }),
          App.el('thead', {}, [App.el('tr', {}, ['담당'].concat(data.table.cols.map(function (c) { return c.name; })).map(function (h) { return App.el('th', { scope: 'col', text: h }); }))]),
          App.el('tbody', {}, data.table.rows.map(function (row) {
            return App.el('tr', {}, [App.el('th', { scope: 'row', text: row.owner })].concat(row.values.map(function (v) { return App.el('td', { text: v || '-' }); })));
          })),
        ]),
      ]),
    ]),
  ]);
  return {
    facts: [
      ['기한', request.due],
      ['입력 방식', request.table.mode === '미리' ? '미리 넣은 줄 채우기' : '한 사람이 한 줄'],
      ['서로 보기', request.table.share ? '켬' : '끔'],
      ['만든 사람', request.maker],
      ['대상', request.targetCount + '명'],
    ],
    mainButton: excel,
    canEditTargets: request.table.mode !== '미리',
    summary: '제출한 사람 ' + data.summary.done + '명 / 대상 ' + data.summary.total + '명',
    table: people,
    after: [gathered],
    hint: '적은 내용은 본인과 요청을 만든 사람, 관리자만 봅니다.' + (request.table.share ? ' 이 요청은 서로 보기를 켜서 대상자끼리도 봅니다.' : ''),
  };
};
