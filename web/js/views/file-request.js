// 파일 취합: 내 할 일의 "파일 내기" 카드와 요청 결과의 낸 파일 표. 누가 무엇을 받을 수 있는지는 서버가 정한다.
App.FILE_EXTS = ['hwp', 'hwpx', 'pdf', 'xlsx', 'xls', 'docx', 'doc', 'pptx', 'ppt', 'jpg', 'jpeg', 'png', 'zip'];
App.FILE_ACCEPT = App.FILE_EXTS.map(function (ext) { return '.' + ext; }).join(',');

// 올리기 전에 미리 알려 줄 수 있는 문제. 없으면 ''. 같은 검사를 서버가 다시 한다.
App.fileProblem = function (file) {
  if (!file) return '올릴 파일을 먼저 골라 주세요.';
  var m = /\.([A-Za-z0-9]{1,5})$/.exec(file.name);
  if (!m || App.FILE_EXTS.indexOf(m[1].toLowerCase()) === -1) return '한글, PDF, 엑셀, 워드, 파워포인트, 사진(JPG, PNG), ZIP 파일만 올릴 수 있습니다.';
  if (file.size > 10485760) return '파일이 10MB보다 큽니다. 더 작은 파일로 올려 주세요.';
  if (file.size === 0) return '파일 내용이 비어 있습니다. 다시 골라 주세요.';
  return '';
};
App.readBase64 = function (file) {
  return new Promise(function (resolve, reject) {
    var reader = new FileReader();
    reader.onload = function () { resolve(String(reader.result).replace(/^[^,]*,/, '')); };
    reader.onerror = function () { reject(new Error('파일을 읽지 못했습니다. 다시 골라 주세요.')); };
    reader.readAsDataURL(file);
  });
};
// 서버에서 파일 하나를 받아 내려받게 한다. button은 받는 동안 잠근다.
App.fetchFile = function (button, action, payload, onError) {
  button.disabled = true;
  return App.api.call(action, payload).then(function (file) {
    App.download(file.fileName, file.base64, file.mimeType);
  }).catch(function (err) {
    if (err.code !== 'AUTH') onError(err.message);
  }).then(function () { button.disabled = false; });
};

// 내 할 일에 보이는 파일 취합 카드의 아랫부분(양식 받기, 낸 파일, 파일 내기). item은 request.inbox의 한 줄.
App.fileInboxBody = function (item, seq) {
  var holder = App.el('div', { class: 'stack-s' });
  var error = App.notice('error');
  var files = item.files;
  var sending = false;

  function draw() {
    var inputId = 'fi-' + seq;
    var input = App.el('input', { id: inputId, class: 'file-input', type: 'file', accept: App.FILE_ACCEPT });
    var again = item.max === 1 && files.length > 0;
    var send = App.el('button', { class: 'btn btn-primary', type: 'submit', text: again ? '다시 내기' : '파일 내기' });

    function sendFile(file) {
      if (sending) return;
      var problem = App.fileProblem(file);
      if (problem) return error.set(problem);
      error.set('');
      sending = true;
      send.disabled = true;
      send.textContent = '올리는 중…';
      App.readBase64(file).then(function (base64) {
        return App.api.call('request.file.submit', { id: item.id, fileName: file.name, mimeType: file.type, base64: base64 });
      }).then(function (data) {
        sending = false;
        files = data.files;
        draw();
      }).catch(function (err) {
        sending = false;
        send.disabled = false;
        send.textContent = again ? '다시 내기' : '파일 내기';
        if (err.code !== 'AUTH') error.set(err.message);
      });
    }
    function hasFiles(event) {
      var types = event.dataTransfer && event.dataTransfer.types;
      return !!types && Array.prototype.indexOf.call(types, 'Files') !== -1;
    }

    var formButton = item.formName ? App.el('button', {
      class: 'btn', type: 'button', text: '양식 받기', title: item.formName,
      onclick: function () { error.set(''); App.fetchFile(formButton, 'request.file.form', { id: item.id }, error.set); },
    }) : null;

    var form = App.el('form', {
      class: 'stack-s drop-zone file-drop', novalidate: true,
      onsubmit: function (event) { event.preventDefault(); sendFile(input.files && input.files[0]); },
      ondragover: function (event) { if (!hasFiles(event)) return; event.preventDefault(); form.classList.add('dragging'); },
      ondragleave: function (event) { if (!form.contains(event.relatedTarget)) form.classList.remove('dragging'); },
      ondrop: function (event) {
        if (!hasFiles(event)) return;
        event.preventDefault();
        form.classList.remove('dragging');
        if (event.dataTransfer.files.length > 1) return error.set('파일은 한 번에 한 개씩 올려 주세요.');
        sendFile(event.dataTransfer.files[0]);
      },
    }, [
      App.el('div', { class: 'field' }, [App.el('label', { for: inputId, text: '낼 파일' }), input]),
      App.el('p', { class: 'hint', text: '파일을 고르거나 여기로 끌어다 놓으세요. 한글, PDF, 엑셀, 워드, 파워포인트, 사진, ZIP · 10MB까지' + (again ? ' · 다시 내면 앞의 파일을 바꿉니다.' : '') }),
      App.el('div', { class: 'row' }, [send]),
    ]);

    holder.textContent = '';
    [
      formButton ? App.el('div', { class: 'row' }, [formButton]) : null,
      files.length ? App.el('p', { class: 'inbox-done', text: '냄 (' + App.whenText(files[files.length - 1].at) + ')' }) : null,
      files.length ? App.el('ul', { class: 'file-list', role: 'list', 'aria-label': '낸 파일' }, files.map(function (file) {
        var get = App.el('button', {
          class: 'btn btn-small', type: 'button', text: '받기', 'aria-label': file.name + ' 받기',
          onclick: function () { error.set(''); App.fetchFile(get, 'request.file.get', { file: file.id }, error.set); },
        });
        var remove = App.el('button', {
          class: 'btn btn-danger btn-small', type: 'button', text: '지우기', 'aria-label': file.name + ' 지우기',
          onclick: function () {
            error.set('');
            remove.disabled = true;
            App.api.call('request.file.remove', { id: item.id, file: file.id }).then(function (data) {
              files = data.files;
              draw();
            }).catch(function (err) {
              remove.disabled = false;
              if (err.code !== 'AUTH') error.set(err.message);
            });
          },
        });
        return App.el('li', { class: 'file-row' }, [App.el('span', { class: 'file-name', text: file.name }), App.el('span', { class: 'row tight' }, [get, remove])]);
      })) : null,
      error,
      form,
    ].forEach(function (node) { if (node) holder.appendChild(node); });
  }
  draw();
  return holder;
};

// 요청 결과 화면의 파일 취합 부분: 묶음 받기 단추와 낸 사람 표. onError(문구)로 오류를 알린다.
App.fileResultParts = function (data, onError) {
  var request = data.request;
  var partsHolder = App.el('div', { class: 'row', hidden: true });
  var note = App.notice('ok');

  function getPart(button, index) {
    return App.fetchFile(button, 'request.file.bundle.get', { id: request.id, part: index }, onError);
  }
  var bundleButton = App.el('button', {
    class: 'btn btn-primary', type: 'button', text: '전체 묶음 받기',
    onclick: function () {
      onError('');
      note.set('');
      partsHolder.hidden = true;
      bundleButton.disabled = true;
      App.api.call('request.file.bundle.list', { id: request.id }).then(function (list) {
        bundleButton.disabled = false;
        if (!list.parts.length) return note.set('아직 낸 파일이 없습니다.');
        if (list.parts.length === 1) return getPart(bundleButton, 0);
        partsHolder.textContent = '';
        partsHolder.appendChild(App.el('span', { class: 'hint', text: '파일이 커서 묶음 ' + list.parts.length + '개로 나눴습니다.' }));
        list.parts.forEach(function (part, i) {
          var b = App.el('button', { class: 'btn btn-small', type: 'button', text: '묶음 ' + (i + 1) + ' 받기 (' + part.count + '개)', onclick: function () { onError(''); getPart(b, i); } });
          partsHolder.appendChild(b);
        });
        partsHolder.hidden = false;
      }).catch(function (err) {
        bundleButton.disabled = false;
        if (err.code !== 'AUTH') onError(err.message);
      });
    },
  });

  var heads = ['이름', '직종', '부서', '상태', '낸 때', '파일'];
  var table = App.el('div', { class: 'card clip' }, [
    App.el('div', { class: 'table-wrap' }, [
      App.el('table', { class: 't t-compact' }, [
        App.el('caption', { class: 'sr-only', text: '대상자별 제출 현황' }),
        App.el('thead', {}, [App.el('tr', {}, heads.map(function (h) { return App.el('th', { scope: 'col', text: h }); }))]),
        App.el('tbody', {}, data.rows.map(function (row) {
          return App.el('tr', { 'data-id': row.id }, [
            App.el('th', { scope: 'row', text: row.id }),
            App.el('td', { text: row.jobType || '-' }),
            App.el('td', { text: row.grade ? row.grade + '학년' : row.dept || '-' }),
            App.el('td', {}, [App.el('span', { class: 'pill ' + (row.state === '냄' ? 'pill-ok' : row.state === '안 냄' ? 'pill-warn' : 'pill-none'), text: row.state })]),
            App.el('td', { text: row.at ? App.whenText(row.at) : '-' }),
            App.el('td', {}, row.files.length ? row.files.map(function (file) {
              var get = App.el('button', {
                class: 'btn btn-small', type: 'button', text: '받기', 'aria-label': file.name + ' 받기',
                onclick: function () { onError(''); App.fetchFile(get, 'request.file.get', { file: file.id }, onError); },
              });
              return App.el('div', { class: 'file-row' }, [App.el('span', { class: 'file-name', text: file.name }), get]);
            }) : ['-']),
          ]);
        })),
      ]),
    ]),
  ]);

  var formButton = request.file.formName ? App.el('button', {
    class: 'btn btn-small', type: 'button', text: '양식 받기',
    onclick: function () { onError(''); App.fetchFile(formButton, 'request.file.form', { id: request.id }, onError); },
  }) : null;

  return {
    facts: [
      ['기한', request.due],
      ['낼 파일 수', request.file.max === 1 ? '한 사람당 한 개' : '한 사람당 ' + request.file.max + '개까지'],
      ['양식 파일', request.file.formName || '없음'],
      ['만든 사람', request.maker],
      ['대상', request.targetCount + '명'],
    ],
    formButton: formButton,
    mainButton: bundleButton,
    canEditTargets: true,
    extra: [partsHolder, note],
    after: [],
    summary: '낸 사람 ' + data.summary.done + '명 / 대상 ' + data.summary.total + '명',
    table: table,
    hint: '낸 파일은 낸 사람과 요청을 만든 사람, 관리자만 받을 수 있습니다.',
  };
};
