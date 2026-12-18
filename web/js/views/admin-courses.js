// 관리 · 연수 목록: 직종별 필수연수를 고치고 지운다. 새 연수는 '새 취합 요청'에서 이름을 적어 조사하므로 여기서 더하지 않는다. 권한 검사와 값 검사는 서버가 한다.
App.showAdminCourses = function () {
  var header = App.pageHeader('연수 목록', '법정꾸러미에 든 연수와 대상 직종을 고칩니다. 법정꾸러미 밖의 연수는 새 취합 요청에서 연수 이름을 적어 조사합니다.');
  var topError = App.notice('error');
  var listError = App.notice('error');
  var listOk = App.notice('ok');
  var tableHolder = App.el('div', { class: 'table-wrap' }, [App.el('p', { class: 'empty', text: '불러오는 중입니다.' })]);
  var formHolder = App.el('div', {});
  var jobTypes = [];
  var courses = [];

  function jobsText(course) { return course.jobs === '전체' ? '전체' : course.jobs.join(', '); }

  function drawTable() {
    var body = App.el('tbody');
    var open = null; // 지금 펼쳐진 확인 줄
    function closeOpen() { if (open) open.remove(); open = null; }

    courses.forEach(function (course) {
      var row = App.el('tr', { 'data-course': course.name }, [
        App.el('th', { scope: 'row' }, [course.name, course.inPackage ? App.el('span', { class: 'tag', text: '꾸러미' }) : null]),
        App.el('td', { text: jobsText(course) }),
        App.el('td', { text: course.cycleYears + '년' }),
        App.el('td', { text: course.minutes === null ? '-' : App.hoursText(course.minutes) + '시간' }),
        App.el('td', { text: course.keywords.join(', ') }),
        App.el('td', {}, [App.el('div', { class: 'row tight' }, [
          App.el('button', { class: 'btn btn-small', type: 'button', text: '고치기', onclick: function () { closeOpen(); drawForm(course); formHolder.scrollIntoView({ block: 'start' }); } }),
          App.el('button', {
            class: 'btn btn-danger btn-small', type: 'button', text: '지우기',
            onclick: function () {
              closeOpen();
              open = App.el('tr', { class: 'expand' }, [App.el('td', { colspan: 6 }, [App.el('div', { class: 'row' }, [
                App.el('span', { text: course.name + ' 연수를 목록에서 지울까요? 올려 둔 이수증은 지워지지 않습니다.' }),
                App.el('button', {
                  class: 'btn btn-danger btn-small', type: 'button', text: '예, 지웁니다',
                  onclick: function () {
                    listError.set(''); listOk.set('');
                    App.api.call('admin.courses.delete', { name: course.name }).then(function (data) {
                      courses = data.courses;
                      drawTable();
                      drawForm(null);
                      listOk.set(course.name + ' 연수를 지웠습니다.');
                    }).catch(function (err) { listError.set(err.message); });
                  },
                }),
                App.el('button', { class: 'btn btn-small', type: 'button', text: '아니요', onclick: closeOpen }),
              ])])]);
              row.after(open);
            },
          }),
        ])]),
      ]);
      body.appendChild(row);
    });

    tableHolder.textContent = '';
    tableHolder.appendChild(App.el('table', { class: 't t-compact' }, [
      App.el('caption', { class: 'sr-only', text: '연수 목록' }),
      App.el('thead', {}, [App.el('tr', {}, ['연수', '대상 직종', '주기', '필요 시간', '찾는 낱말', '할 일'].map(function (h) { return App.el('th', { scope: 'col', text: h }); }))]),
      body,
    ]));
    if (!courses.length) tableHolder.appendChild(App.el('p', { class: 'empty', text: '연수가 없습니다.' }));
  }

  // course가 있으면 고치는 양식을 보이고, 없으면 양식을 닫는다.
  function drawForm(course) {
    if (!course) { formHolder.textContent = ''; return; }
    var editing = true;
    var name = App.field('ac-name', '연수 이름', { value: editing ? course.name : '', maxlength: 30, autocomplete: 'off' });
    var cycle = App.field('ac-cycle', '주기(년)', { type: 'number', min: 1, max: 10, step: 1, inputmode: 'numeric', value: editing ? course.cycleYears : 1, 'aria-describedby': 'ac-cycle-hint' });
    cycle.wrap.appendChild(App.el('p', { id: 'ac-cycle-hint', class: 'hint', text: '해마다 듣는 연수는 1, 3년에 한 번이면 3' }));
    var hours = App.field('ac-hours', '필요 시간', { type: 'number', min: 0, step: 'any', inputmode: 'decimal', value: editing && course.minutes !== null ? App.hoursText(course.minutes) : '', 'aria-describedby': 'ac-hours-hint' });
    hours.wrap.appendChild(App.el('p', { id: 'ac-hours-hint', class: 'hint', text: '시간 기준이 없으면 비워 둡니다. 적으면 주기 안에 받은 이수증의 시간을 더해서 봅니다.' }));
    var keywords = App.field('ac-keywords', '찾는 낱말', { value: editing ? course.keywords.join(', ') : '', autocomplete: 'off', 'aria-describedby': 'ac-keywords-hint' });
    keywords.wrap.appendChild(App.el('p', { id: 'ac-keywords-hint', class: 'hint', text: '이수증의 연수 이름에 이 낱말이 있으면 이 연수로 잇습니다. 쉼표로 여러 개를 적을 수 있고, 비우면 연수 이름으로 찾습니다.' }));

    var all = App.el('input', { id: 'ac-job-all', type: 'checkbox', class: 'check' });
    all.checked = !editing || course.jobs === '전체';
    var names = jobTypes.slice();
    if (editing && course.jobs !== '전체') course.jobs.forEach(function (j) { if (names.indexOf(j) === -1) names.push(j); });
    var boxes = names.map(function (job, i) {
      var box = App.el('input', { id: 'ac-job-' + i, type: 'checkbox', class: 'check', value: job });
      box.checked = editing && course.jobs !== '전체' && course.jobs.indexOf(job) !== -1;
      return box;
    });
    function sync() { boxes.forEach(function (b) { b.disabled = all.checked; if (all.checked) b.checked = false; }); }
    all.addEventListener('change', sync);
    sync();

    var pack = App.el('input', { id: 'ac-pack', type: 'checkbox', class: 'check' });
    pack.checked = editing && course.inPackage;
    var error = App.notice('error');
    var button = App.el('button', { class: 'btn btn-primary', type: 'submit', text: editing ? '고친 내용 반영' : '연수 넣기' });

    formHolder.textContent = '';
    formHolder.appendChild(App.el('form', {
      class: 'card pad stack', novalidate: true, 'aria-labelledby': 'ac-form-title',
      onsubmit: function (event) {
        event.preventDefault();
        error.set(''); listError.set(''); listOk.set('');
        button.disabled = true;
        var typed = name.input.value;
        App.api.call('admin.courses.save', {
          original: editing ? course.name : '',
          name: typed,
          jobs: all.checked ? '전체' : boxes.filter(function (b) { return b.checked; }).map(function (b) { return b.value; }),
          cycleYears: cycle.input.value,
          hours: hours.input.value,
          keywords: keywords.input.value,
          inPackage: pack.checked,
        }).then(function (data) {
          courses = data.courses;
          drawTable();
          drawForm(null);
          listOk.set(typed.trim() + (editing ? ' 연수를 고쳤습니다.' : ' 연수를 더했습니다.'));
        }).catch(function (err) { button.disabled = false; error.set(err.message); });
      },
    }, [
      App.el('h2', { id: 'ac-form-title', text: editing ? '연수 고치기' : '연수 더하기' }),
      error,
      App.el('div', { class: 'form-grid' }, [name.wrap, keywords.wrap]),
      App.el('div', { class: 'form-grid' }, [cycle.wrap, hours.wrap]),
      App.el('fieldset', { class: 'group' }, [
        App.el('legend', { text: '대상 직종' }),
        App.el('div', { class: 'check-grid' }, [App.el('label', { class: 'check-row', for: 'ac-job-all' }, [all, '전체'])].concat(boxes.map(function (box, i) {
          return App.el('label', { class: 'check-row', for: box.id }, [box, names[i]]);
        }))),
      ]),
      App.el('label', { class: 'check-row', for: 'ac-pack' }, [pack, '법정꾸러미에 들어 있는 연수']),
      App.el('div', { class: 'row end' }, [
        editing ? App.el('button', { class: 'btn', type: 'button', text: '그만두기', onclick: function () { drawForm(null); } }) : null,
        button,
      ]),
    ]));
  }

  App.render(App.shell('admin-courses', [
    header, topError,
    App.el('section', { class: 'stack-s' }, [listError, listOk, App.el('div', { class: 'card clip' }, [tableHolder])]),
    formHolder,
  ]));

  App.api.call('admin.courses.list').then(function (data) {
    if (!App.isCurrentPage('admin-courses')) return; // 답이 오기 전에 다른 화면으로 옮겼다
    jobTypes = data.jobTypes;
    courses = data.courses;
    drawTable();
    drawForm(null);
  }).catch(function (err) {
    if (err.code === 'AUTH') return; // api가 이미 로그인 화면을 띄웠다
    tableHolder.textContent = '';
    topError.set(err.message);
  });
};
