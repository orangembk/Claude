// 내 이수증: 올리기 → 읽은 내용 확인 → 목록. 이수증은 본인 것만 보인다(서버가 가린다).
App.minutesText = function (minutes) {
  if (minutes === null || minutes === undefined || minutes === '') return '-';
  var hours = Math.floor(minutes / 60);
  var rest = minutes % 60;
  if (hours === 0) return rest + '분';
  return hours + '시간' + (rest ? ' ' + rest + '분' : '');
};

App.showCerts = function () {
  var MAX_BYTES = 10 * 1024 * 1024;
  var TYPES = { pdf: 'application/pdf', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png' };
  var courses = [];
  var uploadError = App.notice('error');
  var listError = App.notice('error');
  var listOk = App.notice('ok');
  var formHolder = App.el('div', { hidden: true });
  var listHolder = App.el('div', { class: 'card clip' });

  function mimeOf(file) {
    var ext = (/\.([A-Za-z0-9]+)$/.exec(file.name) || [])[1];
    var byName = ext ? TYPES[ext.toLowerCase()] : '';
    var known = Object.keys(TYPES).some(function (k) { return TYPES[k] === file.type; });
    return known ? file.type : (file.type ? '' : byName || '');
  }

  function readBase64(file) {
    return new Promise(function (resolve, reject) {
      var reader = new FileReader();
      reader.onload = function () { resolve(String(reader.result).replace(/^[^,]*,/, '')); };
      reader.onerror = function () { reject(new Error('파일을 읽지 못했습니다. 다시 골라 주세요.')); };
      reader.readAsDataURL(file);
    });
  }

  // ── 올리기 ──
  var fileInput = App.el('input', { id: 'cert-file', class: 'file-input', type: 'file', accept: '.pdf,.jpg,.jpeg,.png' });
  var uploadButton = App.el('button', { class: 'btn btn-primary', type: 'submit', text: '올리기' });
  var uploading = false;

  // 고른 파일이든 끌어다 놓은 파일이든 같은 검사를 거쳐 올린다.
  function sendFile(file) {
    if (uploading) return;
    uploadError.set('');
    listOk.set('');
    if (!file) return uploadError.set('올릴 파일을 먼저 골라 주세요.');
    var mimeType = mimeOf(file);
    if (!mimeType) return uploadError.set('PDF, JPG, PNG 파일만 올릴 수 있습니다.');
    if (file.size > MAX_BYTES) return uploadError.set('파일이 10MB보다 큽니다. 더 작은 파일로 올려 주세요.');
    if (file.size === 0) return uploadError.set('파일 내용이 비어 있습니다. 다시 골라 주세요.');
    uploading = true;
    uploadButton.disabled = true;
    uploadButton.textContent = '올리는 중…';
    readBase64(file).then(function (base64) {
      return App.api.call('cert.upload', { fileName: file.name, mimeType: mimeType, base64: base64 });
    }).then(function (result) {
      fileInput.value = '';
      openForm(result.cert, { read: result.read, nameMismatch: result.nameMismatch, fresh: true });
      return loadList();
    }).catch(function (err) {
      if (err.code !== 'AUTH') uploadError.set(err.message);
    }).then(function () {
      uploading = false;
      uploadButton.disabled = false;
      uploadButton.textContent = '올리기';
    });
  }

  function hasFiles(event) {
    var types = event.dataTransfer && event.dataTransfer.types;
    return !!types && Array.prototype.indexOf.call(types, 'Files') !== -1;
  }

  var uploadForm = App.el('form', {
    class: 'card pad stack drop-zone',
    novalidate: true,
    onsubmit: function (event) {
      event.preventDefault();
      sendFile(fileInput.files && fileInput.files[0]);
    },
    ondragover: function (event) {
      if (!hasFiles(event)) return;
      event.preventDefault();
      uploadForm.classList.add('dragging');
    },
    ondragleave: function (event) {
      if (!uploadForm.contains(event.relatedTarget)) uploadForm.classList.remove('dragging');
    },
    ondrop: function (event) {
      if (!hasFiles(event)) return;
      event.preventDefault();
      uploadForm.classList.remove('dragging');
      var files = event.dataTransfer.files;
      if (files.length > 1) {
        listOk.set('');
        return uploadError.set('이수증은 한 번에 한 개씩 올려 주세요.');
      }
      sendFile(files[0]);
    },
  }, [
    App.el('h2', { text: '이수증 올리기' }),
    uploadError,
    App.el('div', { class: 'field' }, [
      App.el('label', { for: 'cert-file', text: '이수증 파일 (PDF, JPG, PNG · 10MB까지)' }),
      fileInput,
      App.el('p', { class: 'hint', text: '파일을 이 칸에 끌어다 놓아도 됩니다.' }),
      App.el('p', { class: 'hint', text: '사진이나 스캔한 파일은 글자를 읽지 못할 수 있습니다. 그럴 때는 내용을 직접 적으면 됩니다.' }),
    ]),
    App.el('div', { class: 'row end' }, [uploadButton]),
  ]);

  // ── 확인 양식 ──
  function closeForm() {
    formHolder.hidden = true;
    formHolder.textContent = '';
  }

  function openForm(cert, info) {
    var error = App.notice('error');
    var name = App.field('cf-name', '연수명', { value: cert.courseName, maxlength: 200 });
    var start = App.field('cf-start', '시작일', { type: 'date', value: cert.startDate });
    var end = App.field('cf-end', '이수일', { type: 'date', value: cert.endDate });
    var minutes = App.field('cf-minutes', '시간(분)', { value: cert.minutes === null ? '' : cert.minutes, inputmode: 'numeric', 'aria-describedby': 'cf-minutes-hint' });
    minutes.wrap.appendChild(App.el('p', { id: 'cf-minutes-hint', class: 'hint', text: '25시간 = 1500분' }));
    var certNo = App.field('cf-no', '이수번호', { value: cert.certNo, maxlength: 100 });
    var issuer = App.field('cf-issuer', '발급 기관', { value: cert.issuer, maxlength: 100 });
    var isPackage = App.el('input', { id: 'cf-package', type: 'checkbox', class: 'check' });
    isPackage.checked = cert.isPackage;
    var detail = App.el('div', { class: 'stack' });

    // 꾸러미일 때: 연도와 포함된 연수. 기준표에 없는 주제는 보여 주기만 하고 그대로 둔다.
    var year = App.field('cf-year', '꾸러미 연도', { value: cert.packageYear === null ? '' : cert.packageYear, inputmode: 'numeric', maxlength: 4, class: 'input narrow' });
    var matched = cert.topicCourses || [];
    var unknown = cert.topics.filter(function (topic, i) { return !matched[i]; });
    var boxes = courses.filter(function (c) { return c.inPackage; }).map(function (course, i) {
      var box = App.el('input', { id: 'cf-topic-' + i, type: 'checkbox', class: 'check', value: course.name });
      box.checked = matched.indexOf(course.name) !== -1;
      return { box: box, label: App.el('label', { class: 'check-row', for: 'cf-topic-' + i }, [box, course.name]) };
    });
    var packagePart = App.el('div', { class: 'stack' }, [
      year.wrap,
      App.el('fieldset', { class: 'group' }, [
        App.el('legend', { text: '포함된 연수' }),
        App.el('p', { class: 'hint', text: '이수증에 적힌 연수에만 체크해 주세요.' }),
        App.el('div', { class: 'check-grid' }, boxes.map(function (b) { return b.label; })),
        unknown.length ? App.el('p', { class: 'hint', text: '기준표에 없는 주제: ' + unknown.join(', ') }) : null,
      ]),
    ]);

    // 꾸러미가 아닐 때: 이 이수증이 채우는 필수연수 하나.
    var options = courses.filter(function (c) { return c.applies || c.name === cert.course; }).map(function (c) { return c.name; });
    var course = App.el('select', { id: 'cf-course', class: 'input select' }, [App.el('option', { value: '', text: '없음(일반 연수)' })].concat(
      options.map(function (n) { return App.el('option', { value: n, text: n }); })
    ));
    course.value = options.indexOf(cert.course) !== -1 ? cert.course : '';
    var coursePart = App.el('div', { class: 'field' }, [App.el('label', { for: 'cf-course', text: '해당하는 필수연수' }), course]);

    function drawDetail() {
      detail.textContent = '';
      if (isPackage.checked && year.input.value === '' && /^\d{4}/.test(end.input.value)) year.input.value = end.input.value.slice(0, 4);
      detail.appendChild(isPackage.checked ? packagePart : coursePart);
    }
    isPackage.addEventListener('change', drawDetail);
    drawDetail();

    var notes = [];
    if (info && info.fresh) {
      notes.push(info.read
        ? App.el('div', { class: 'notice notice-ok', role: 'status', text: '이수증에서 읽은 내용입니다. 맞는지 확인하고 저장해 주세요.' })
        : App.el('div', { class: 'notice notice-warn', role: 'alert', text: '이수증 글자를 읽지 못했습니다. 아래 칸을 직접 채워 주세요.' }));
      if (info.nameMismatch) {
        notes.push(App.el('div', { class: 'notice notice-warn', role: 'alert', text: '이수증의 이름이 로그인한 이름과 다릅니다. 본인 이수증이 맞는지 확인해 주세요.' }));
      }
    }

    var saveButton = App.el('button', { class: 'btn btn-primary', type: 'submit', text: '확인하고 저장' });
    var form = App.el('form', {
      class: 'card pad stack',
      novalidate: true,
      'aria-labelledby': 'cf-title',
      onsubmit: function (event) {
        event.preventDefault();
        error.set('');
        listOk.set('');
        saveButton.disabled = true;
        App.api.call('cert.confirm', {
          id: cert.id,
          courseName: name.input.value,
          startDate: start.input.value,
          endDate: end.input.value,
          minutes: minutes.input.value,
          certNo: certNo.input.value,
          issuer: issuer.input.value,
          isPackage: isPackage.checked,
          packageYear: year.input.value,
          topics: boxes.filter(function (b) { return b.box.checked; }).map(function (b) { return b.box.value; }).concat(unknown),
          course: course.value,
        }).then(function () {
          closeForm();
          listOk.set('저장했습니다.');
          return loadList();
        }).catch(function (err) {
          saveButton.disabled = false;
          if (err.code !== 'AUTH') error.set(err.message);
        });
      },
    }, [
      App.el('div', {}, [
        App.el('h2', { id: 'cf-title', text: '이수증 내용 확인' }),
        App.el('p', { class: 'hint', text: cert.fileName }),
      ]),
    ].concat(notes, [
      error,
      name.wrap,
      App.el('div', { class: 'form-grid' }, [start.wrap, end.wrap, minutes.wrap]),
      App.el('div', { class: 'form-grid' }, [certNo.wrap, issuer.wrap]),
      App.el('label', { class: 'check-row', for: 'cf-package' }, [isPackage, '법정의무연수 꾸러미 이수증입니다']),
      detail,
      App.el('div', { class: 'row end' }, [
        App.el('button', { class: 'btn', type: 'button', text: '취소', onclick: closeForm }),
        saveButton,
      ]),
    ]));
    formHolder.textContent = '';
    formHolder.appendChild(form);
    formHolder.hidden = false;
    name.input.focus();
    if (form.scrollIntoView) form.scrollIntoView({ block: 'nearest' });
  }

  // ── 목록 ──
  function download(cert, button) {
    listError.set('');
    button.disabled = true;
    App.api.call('cert.file', { id: cert.id }).then(function (file) {
      var binary = atob(file.base64);
      var bytes = new Uint8Array(binary.length);
      for (var i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
      var url = URL.createObjectURL(new Blob([bytes], { type: file.mimeType }));
      var link = App.el('a', { href: url, download: file.fileName });
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
    }).catch(function (err) {
      if (err.code !== 'AUTH') listError.set(err.message);
    }).then(function () { button.disabled = false; });
  }

  function drawList(certs) {
    listHolder.textContent = '';
    if (!certs.length) {
      listHolder.appendChild(App.el('p', { class: 'empty', text: '아직 올린 이수증이 없습니다.' }));
      return;
    }
    var list = App.el('ul', { class: 'cert-list', role: 'list' });
    certs.forEach(function (cert) {
      var ask = App.el('div', { class: 'cert-ask row', hidden: true });
      var removeButton = App.el('button', {
        class: 'btn btn-danger btn-small', type: 'button', text: '삭제',
        onclick: function () {
          ask.textContent = '';
          var go = App.el('button', {
            class: 'btn btn-danger btn-small', type: 'button', text: '삭제',
            onclick: function () {
              listError.set('');
              listOk.set('');
              App.api.call('cert.delete', { id: cert.id }).then(function () {
                closeForm();
                listOk.set('이수증을 지웠습니다.');
                return loadList();
              }).catch(function (err) { if (err.code !== 'AUTH') listError.set(err.message); });
            },
          });
          ask.appendChild(App.el('span', { text: '이 이수증을 지울까요? 파일도 함께 지워집니다.' }));
          ask.appendChild(go);
          ask.appendChild(App.el('button', { class: 'btn btn-small', type: 'button', text: '취소', onclick: function () { ask.hidden = true; removeButton.focus(); } }));
          ask.hidden = false;
          go.focus();
        },
      });
      var fileButton = App.el('button', { class: 'btn btn-small', type: 'button', text: '파일 받기', onclick: function () { download(cert, fileButton); } });
      list.appendChild(App.el('li', { class: 'cert-item' }, [
        App.el('div', { class: 'cert-head' }, [
          App.el('div', { class: 'cert-text' }, [
            App.el('div', { class: 'cert-name' }, [
              cert.isPackage ? App.el('span', { class: 'tag', text: '꾸러미' + (cert.packageYear ? ' ' + cert.packageYear : '') }) : null,
              cert.courseName || '(연수명 없음)',
            ]),
            App.el('div', { class: 'cert-meta', text: [cert.endDate || '-', App.minutesText(cert.minutes), cert.certNo || '-'].join(' · ') }),
          ]),
          App.el('span', { class: 'pill ' + (cert.confirmed ? 'pill-ok' : 'pill-warn'), text: cert.confirmed ? '확인함' : '확인 필요' }),
        ]),
        App.el('div', { class: 'row' }, [
          App.el('button', { class: 'btn btn-small', type: 'button', text: '고치기', onclick: function () { listOk.set(''); openForm(cert); } }),
          fileButton,
          removeButton,
        ]),
        ask,
      ]));
    });
    listHolder.appendChild(list);
  }

  function loadList() {
    return App.api.call('cert.list').then(function (data) { drawList(data.certs); });
  }

  var header = App.pageHeader('내 이수증', '이수증을 올려 두면 조사가 올 때마다 다시 내지 않아도 됩니다. 파일은 본인만 볼 수 있습니다.');
  var loading = App.el('p', { class: 'sub', text: '불러오는 중입니다.' });
  var topError = App.notice('error');
  App.render(App.shell('certs', [header, topError, loading]));

  Promise.all([App.api.call('courses.list'), App.api.call('cert.list')]).then(function (results) {
    if (!App.isCurrentPage('certs')) return; // 답이 오기 전에 다른 화면으로 옮겼다
    courses = results[0].courses;
    drawList(results[1].certs);
    App.render(App.shell('certs', [
      header,
      uploadForm,
      formHolder,
      App.el('section', { class: 'stack-s' }, [
        App.el('h2', { text: '올린 이수증' }),
        listError, listOk,
        listHolder,
      ]),
    ]));
  }).catch(function (err) {
    if (err.code === 'AUTH' || !App.isCurrentPage('certs')) return; // api가 이미 로그인 화면을 띄웠거나 다른 화면으로 옮겼다
    loading.remove();
    topError.set(err.message);
  });
};
