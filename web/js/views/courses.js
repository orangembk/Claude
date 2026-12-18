// 연수 현황: 법정꾸러미 밖 연수의 전 교직원 이수 여부·이수일·더한 시간. 무엇을 보여 줄지는 서버가 정한다.
// 분을 시간으로. 15시간, 1.5시간처럼 적는다.
App.hoursText = function (minutes) {
  return String(Math.round(minutes / 6) / 10);
};
// '10/15시간'처럼, 더한 시간과 필요한 시간.
App.sumText = function (total, need) {
  return App.hoursText(total) + '/' + App.hoursText(need) + '시간';
};

App.showCourses = function () {
  var me = App.state.user;
  var header = App.pageHeader('연수 현황', '법정꾸러미 밖 연수의 전 교직원 이수 여부입니다. 이수증 파일과 자세한 내용은 본인만 볼 수 있습니다.');
  var error = App.notice('error');
  var body = App.el('div', { class: 'stack' }, [App.el('p', { class: 'sub', text: '불러오는 중입니다.' })]);
  App.render(App.shell('courses', [header, error, body]));

  function needText(course) {
    if (course.minutes === null) return course.cycleYears > 1 ? course.cycleYears + '년에 한 번' : '해마다';
    return (course.cycleYears > 1 ? course.cycleYears + '년 안에 ' : '해마다 ') + App.hoursText(course.minutes) + '시간';
  }
  function cell(course, c) {
    var detail = [c.date, c.total !== null && course.minutes !== null ? App.sumText(c.total, course.minutes) : ''].filter(Boolean).join(' · ');
    return App.el('td', { 'data-course': course.name }, [
      App.statePill(c.state),
      detail ? App.el('div', { class: 'hint cell-sub', text: detail }) : null,
    ]);
  }

  function draw(data) {
    var select = App.el('select', { id: 'cs-year', class: 'input narrow select' }, data.years.map(function (y) {
      return App.el('option', { value: y, text: y + data.period.label.replace(/^\d+/, '') });
    }));
    select.value = String(data.period.year);
    select.addEventListener('change', function () { load(select.value); });

    body.textContent = '';
    body.appendChild(App.el('div', { class: 'row between' }, [
      App.el('div', { class: 'stack-s' }, [
        App.el('p', { class: 'hint', text: '시간 기준이 있는 연수는 주기 안에 받은 이수증의 시간을 더해서 봅니다.' }),
        data.public ? null : App.el('p', { class: 'hint', text: '지금은 관리자에게만 보입니다. 관리 화면의 설정에서 공개로 바꿀 수 있습니다.' }),
      ]),
      App.el('div', { class: 'row' }, [App.el('label', { for: 'cs-year', class: 'inline-label', text: '연도' }), select]),
    ]));
    if (!data.courses.length) {
      body.appendChild(App.el('div', { class: 'card empty' }, [
        App.el('p', { text: '법정꾸러미 밖의 연수가 아직 없습니다.' }),
        App.el('p', { class: 'hint', text: me.isAdmin ? '관리 · 연수 목록에서 연수를 더하면 여기에 보입니다.' : '관리자가 연수 목록에 연수를 더하면 여기에 보입니다.' }),
      ]));
      return;
    }
    body.appendChild(App.el('div', { class: 'card clip' }, [
      App.el('div', { class: 'table-wrap' }, [
        App.el('table', { class: 't t-compact' }, [
          App.el('caption', { class: 'sr-only', text: '법정꾸러미 밖 연수 이수 현황' }),
          App.el('thead', {}, [App.el('tr', {}, [
            App.el('th', { scope: 'col', text: '이름' }),
            App.el('th', { scope: 'col', text: '직종' }),
          ].concat(data.courses.map(function (course) {
            return App.el('th', { scope: 'col' }, [course.name, App.el('div', { class: 'hint cell-sub', text: needText(course) })]);
          })))]),
          App.el('tbody', {}, data.rows.map(function (row) {
            return App.el('tr', { 'data-id': row.id }, [
              App.el('th', { scope: 'row' }, [row.id, row.id === me.id ? App.el('span', { class: 'tag', text: '나' }) : null]),
              App.el('td', { text: row.jobType || '-' }),
            ].concat(row.cells.map(function (c, i) { return cell(data.courses[i], c); })));
          })),
        ]),
      ]),
      data.rows.length ? null : App.el('p', { class: 'empty', text: '아직 계정이 발급된 교직원이 없습니다.' }),
    ]));
  }

  function load(year) {
    error.set('');
    return App.api.call('status.courses', year ? { year: year } : {}).then(function (data) {
      if (!App.isCurrentPage('courses')) return; // 답이 오기 전에 다른 화면으로 옮겼다
      draw(data);
    }).catch(function (err) {
      if (err.code === 'AUTH') return; // api가 이미 로그인 화면을 띄웠다
      body.textContent = '';
      error.set(err.message);
    });
  }
  load();
};
