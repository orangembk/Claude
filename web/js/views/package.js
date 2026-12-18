// 법정꾸러미 현황: 전 교직원의 이수 여부와 이수일만 보여 준다. 무엇을 보여 줄지는 서버가 정한다.
App.showPackage = function () {
  var me = App.state.user;
  var header = App.pageHeader('법정꾸러미 현황', '전 교직원의 법정꾸러미 이수 여부입니다. 이수증 파일과 자세한 내용은 본인만 볼 수 있습니다.');
  var error = App.notice('error');
  var body = App.el('div', { class: 'stack' }, [App.el('p', { class: 'sub', text: '불러오는 중입니다.' })]);
  App.render(App.shell('package', [header, error, body]));

  function draw(data) {
    var select = App.el('select', { id: 'pk-year', class: 'input narrow select' }, data.years.map(function (y) {
      return App.el('option', { value: y, text: y + data.period.label.replace(/^\d+/, '') });
    }));
    select.value = String(data.period.year);
    select.addEventListener('change', function () { load(select.value); });

    var target = data.rows.filter(function (r) { return r.state !== '해당 없음'; });
    var done = target.filter(function (r) { return r.state === '이수'; });

    body.textContent = '';
    body.appendChild(App.el('div', { class: 'row between' }, [
      App.el('div', { class: 'stack-s' }, [
        App.el('p', { class: 'summary', role: 'status', text: '대상 ' + target.length + '명 가운데 ' + done.length + '명 이수' }),
        data.public ? null : App.el('p', { class: 'hint', text: '지금은 관리자에게만 보입니다. 관리 화면의 설정에서 공개로 바꿀 수 있습니다.' }),
      ]),
      App.el('div', { class: 'row' }, [App.el('label', { for: 'pk-year', class: 'inline-label', text: '연도' }), select]),
    ]));
    body.appendChild(App.el('div', { class: 'card clip' }, [
      App.el('div', { class: 'table-wrap' }, [
        App.el('table', { class: 't t-compact' }, [
          App.el('caption', { class: 'sr-only', text: '법정꾸러미 이수 현황' }),
          App.el('thead', {}, [App.el('tr', {}, ['이름', '직종', '이수 여부', '이수일'].map(function (h) { return App.el('th', { scope: 'col', text: h }); }))]),
          App.el('tbody', {}, data.rows.map(function (row) {
            return App.el('tr', { 'data-id': row.id }, [
              App.el('th', { scope: 'row' }, [row.id, row.id === me.id ? App.el('span', { class: 'tag', text: '나' }) : null]),
              App.el('td', { text: row.jobType || '-' }),
              App.el('td', {}, [App.statePill(row.state)]),
              App.el('td', { text: row.date || '-' }),
            ]);
          })),
        ]),
      ]),
      data.rows.length ? null : App.el('p', { class: 'empty', text: '아직 계정이 발급된 교직원이 없습니다.' }),
    ]));
  }

  function load(year) {
    error.set('');
    return App.api.call('status.package', year ? { year: year } : {}).then(draw).catch(function (err) {
      if (err.code === 'AUTH') return; // api가 이미 로그인 화면을 띄웠다
      body.textContent = '';
      error.set(err.message);
    });
  }
  load();
};
