App.showHome = function () {
  App.render(App.el('main', { class: 'center' }, [App.el('h1', { text: '내 할 일' })]));
};
