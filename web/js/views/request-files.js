// 요청 결과 화면 아래의 두 카드: 서식에 채워 받기, 이수증 묶음 받기.
// 누가 받을 수 있는지, 무엇이 묶음에 들어가는지는 서버가 정한다.
(function () {
  var XLSX_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
  var FIELDS = [
    ['name', '이름'], ['date', '이수일'], ['jobType', '직종'], ['dept', '부서'],
    ['minutes', '이수시간'], ['certNo', '이수번호'], ['course', '연수명'], ['state', '이수 여부'],
  ];
  var MAX_COLS = 40;

  function columnLetter(index) {
    var s = '';
    for (var n = index + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + (n - 1) % 26) + s;
    return s;
  }
  function readBase64(file) {
    return new Promise(function (resolve, reject) {
      var reader = new FileReader();
      reader.onload = function () { resolve(String(reader.result).split(',')[1] || ''); };
      reader.onerror = function () { reject(new Error('파일을 읽지 못했습니다. 다시 골라 주세요.')); };
      reader.readAsDataURL(file);
    });
  }

  // ── 서식에 채워 받기 ──
  App.templateCard = function (requestId) {
    var error = App.notice('error');
    var ok = App.notice('ok');
    var mapHolder = App.el('div', { class: 'stack-s', hidden: true });
    var fileInput = App.el('input', { id: 'tp-file', class: 'file-input', type: 'file', accept: '.xlsx' });
    var readButton = App.el('button', { class: 'btn', type: 'submit', text: '서식 읽기' });
    var loaded = null; // {fileName, base64}

    function fail(err) {
      if (err.code !== 'AUTH') error.set(err.message);
    }

    function drawMap(info) {
      var guessed = info.headerRow !== -1;
      var rowInput = App.el('input', { id: 'tp-row', class: 'input narrow', type: 'number', min: 1, max: 300, value: guessed ? info.headerRow + 1 : 1 });
      var selects = {};
      // 머리글 줄을 찾았으면 그 줄의 글자로, 못 찾았거나 줄을 바꾸면 A칸·B칸으로 고르게 한다.
      function fillOptions() {
        var byHeader = guessed && Number(rowInput.value) === info.headerRow + 1;
        FIELDS.forEach(function (field) {
          var select = selects[field[0]];
          var before = select.value;
          select.textContent = '';
          select.appendChild(App.el('option', { value: '', text: '연결 안 함' }));
          for (var i = 0; i < (byHeader ? info.header.length : MAX_COLS); i++) {
            if (byHeader && !info.header[i]) continue;
            select.appendChild(App.el('option', { value: i, text: byHeader ? info.header[i] : columnLetter(i) + '칸' }));
          }
          var guess = info.columns[field[0]];
          select.value = before !== '' ? before : byHeader && guess !== null && guess !== undefined ? String(guess) : '';
        });
      }
      var grid = App.el('div', { class: 'form-grid' }, FIELDS.map(function (field) {
        var id = 'tp-col-' + field[0];
        selects[field[0]] = App.el('select', { id: id, class: 'input select' });
        return App.el('div', { class: 'field' }, [App.el('label', { for: id, text: field[1] }), selects[field[0]]]);
      }));
      fillOptions();
      rowInput.addEventListener('change', function () {
        FIELDS.forEach(function (field) { selects[field[0]].value = ''; });
        fillOptions();
      });

      var fillButton = App.el('button', {
        class: 'btn btn-primary', type: 'button', text: '채워서 받기',
        onclick: function () {
          error.set('');
          ok.set('');
          var columns = {};
          FIELDS.forEach(function (field) {
            var value = selects[field[0]].value;
            columns[field[0]] = value === '' ? null : Number(value);
          });
          fillButton.disabled = true;
          App.api.call('request.template.fill', {
            id: requestId, fileName: loaded.fileName, base64: loaded.base64, headerRow: Number(rowInput.value) - 1, columns: columns,
          }).then(function (file) {
            App.download(file.fileName, file.base64, XLSX_TYPE);
            ok.set(file.filled + '명을 채웠습니다.' + (file.notInTemplate.length ? ' 서식에 없는 사람: ' + file.notInTemplate.join(', ') : ''));
          }).catch(fail).then(function () { fillButton.disabled = false; });
        },
      });

      mapHolder.textContent = '';
      [
        App.el('p', {
          class: guessed ? 'summary' : 'notice notice-warn',
          text: guessed ? '머리글은 ' + (info.headerRow + 1) + '번째 줄입니다.' : '머리글 줄을 찾지 못했습니다. 머리글이 몇 번째 줄인지 적고, 항목마다 칸을 골라 주세요.',
        }),
        App.el('div', { class: 'row' }, [App.el('label', { for: 'tp-row', class: 'inline-label', text: '머리글 줄' }), rowInput]),
        info.named ? App.el('p', { class: 'hint', text: '서식에 이름이 ' + info.named + '명 적혀 있습니다. 이름이 같은 줄에만 채웁니다.' })
          : App.el('p', { class: 'hint', text: '서식에 이름이 없으면 머리글 아래 줄부터 대상자를 차례로 적습니다.' }),
        grid,
        App.el('div', { class: 'row' }, [fillButton]),
      ].forEach(function (node) { mapHolder.appendChild(node); });
      mapHolder.hidden = false;
    }

    function read(file) {
      error.set('');
      ok.set('');
      mapHolder.hidden = true;
      mapHolder.textContent = '';
      loaded = null;
      if (!file) { error.set('엑셀 서식 파일을 골라 주세요.'); return; }
      if (file.size > 5242880) { error.set('서식 파일이 5MB보다 큽니다.'); return; }
      readButton.disabled = true;
      readBase64(file).then(function (base64) {
        var mine = { fileName: file.name, base64: base64 };
        return App.api.call('request.template.read', { id: requestId, fileName: mine.fileName, base64: mine.base64 }).then(function (info) {
          loaded = mine;
          drawMap(info);
        });
      }).catch(fail).then(function () { readButton.disabled = false; });
    }

    var form = App.el('form', {
      class: 'stack-s drop-zone', novalidate: true,
      onsubmit: function (event) { event.preventDefault(); read(fileInput.files && fileInput.files[0]); },
      ondragover: function (event) { event.preventDefault(); form.classList.add('dragging'); },
      ondragleave: function () { form.classList.remove('dragging'); },
      ondrop: function (event) {
        event.preventDefault();
        form.classList.remove('dragging');
        var files = event.dataTransfer && event.dataTransfer.files;
        if (files && files.length) read(files[0]);
      },
    }, [
      App.el('div', { class: 'field' }, [App.el('label', { for: 'tp-file', text: '엑셀 서식 파일' }), fileInput]),
      App.el('p', { class: 'hint', text: '공문에 붙은 엑셀(.xlsx) 서식을 고르세요. 파일을 이 칸에 끌어다 놓아도 됩니다.' }),
      App.el('div', { class: 'row' }, [readButton]),
    ]);

    return App.el('section', { class: 'card pad stack-s', 'aria-labelledby': 'tp-title' }, [
      App.el('h2', { id: 'tp-title', text: '서식에 채워 받기' }),
      App.el('p', { class: 'sub', text: '받은 엑셀 서식에 이름·이수일 등을 채워서 돌려받습니다. 올린 서식은 저장하지 않습니다.' }),
      form, error, mapHolder, ok,
    ]);
  };

  // ── 이수증 묶음 받기 ──
  App.bundleCard = function (request) {
    var error = App.notice('error');
    var warn = App.notice('warn');
    var holder = App.el('div', { class: 'stack-s', hidden: true });

    function fail(err) {
      if (err.code !== 'AUTH') error.set(err.message);
    }
    function drawList(data) {
      holder.textContent = '';
      if (!data.items.length) {
        holder.appendChild(App.el('p', { class: 'empty', text: '받을 이수증 파일이 아직 없습니다.' }));
      } else {
        holder.appendChild(App.el('ul', { class: 'file-list' }, data.items.map(function (item) { return App.el('li', { text: item.name }); })));
      }
      if (data.none.length) holder.appendChild(App.el('p', { class: 'hint', text: '파일이 없는 사람: ' + data.none.join(', ') }));
      holder.appendChild(App.el('div', { class: 'row' }, data.parts.map(function (part, index) {
        var button = App.el('button', {
          class: 'btn btn-primary', type: 'button', text: '묶음 ' + (index + 1) + ' 받기 (' + part.count + '개)',
          onclick: function () {
            error.set('');
            warn.set('');
            button.disabled = true;
            App.api.call('request.bundle.get', { id: request.id, part: index }).then(function (file) {
              App.download(file.fileName, file.base64, 'application/zip');
              if (file.missing.length) warn.set('드라이브에서 찾지 못한 파일: ' + file.missing.join(', '));
            }).catch(fail).then(function () { button.disabled = false; });
          },
        });
        return button;
      })));
      holder.hidden = false;
    }
    var listButton = App.el('button', {
      class: 'btn', type: 'button', text: '받을 파일 보기',
      onclick: function () {
        error.set('');
        warn.set('');
        listButton.disabled = true;
        App.api.call('request.bundle.list', { id: request.id }).then(drawList).catch(fail).then(function () { listButton.disabled = false; });
      },
    });

    return App.el('section', { class: 'card pad stack-s', 'aria-labelledby': 'bd-title' }, [
      App.el('h2', { id: 'bd-title', text: '이수증 묶음 받기' }),
      App.el('dl', { class: 'facts' }, [App.el('div', {}, [App.el('dt', { text: '사유' }), App.el('dd', { text: request.reason })])]),
      App.el('p', { class: 'hint', text: '받을 때마다 기록이 남고, 이수증 주인이 그 기록을 봅니다.' }),
      App.el('div', { class: 'row' }, [listButton]),
      error, holder, warn,
    ]);
  };
})();
