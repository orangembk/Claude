// 화면 공통 도우미. 모든 화면은 App.el로만 요소를 만든다(사용자 값을 innerHTML에 넣지 않기 위해).
var App = {
  state: { user: null, settings: null, schoolName: '' },
};

// App.el('button', {class: 'btn', onclick: fn, type: 'button'}, ['글자', 다른요소])
App.el = function (tag, attrs, children) {
  var node = document.createElement(tag);
  Object.keys(attrs || {}).forEach(function (key) {
    var value = attrs[key];
    if (value === null || value === undefined || value === false) return;
    if (key.slice(0, 2) === 'on' && typeof value === 'function') node.addEventListener(key.slice(2), value);
    else if (key === 'class') node.className = value;
    else if (key === 'text') node.textContent = value;
    else node.setAttribute(key, value === true ? '' : String(value));
  });
  [].concat(children === undefined || children === null ? [] : children).forEach(function (child) {
    if (child === null || child === undefined || child === false) return;
    node.appendChild(typeof child === 'object' ? child : document.createTextNode(String(child)));
  });
  return node;
};

App.render = function (node) {
  var view = document.getElementById('view');
  view.textContent = '';
  view.appendChild(node);
};

// 라벨과 입력 한 묶음. 반환값의 input으로 값을 읽는다.
App.field = function (id, label, attrs) {
  var input = App.el('input', Object.assign({ id: id, class: 'input' }, attrs || {}));
  var wrap = App.el('div', { class: 'field' }, [App.el('label', { for: id, text: label }), input]);
  return { wrap: wrap, input: input };
};

// 오류·안내를 보여 주는 자리. set('문구')로 채우고 set('')으로 비운다.
App.notice = function (kind) {
  var node = App.el('div', { class: 'notice notice-' + (kind || 'error'), role: kind === 'ok' ? 'status' : 'alert', hidden: true });
  node.set = function (message) {
    node.textContent = message || '';
    node.hidden = !message;
  };
  return node;
};

App.isDemoAllowed = function (hostname) {
  return hostname === 'localhost' || hostname === '127.0.0.1';
};

App.message = function (title, body) {
  App.render(App.el('main', { class: 'center' }, [
    App.el('div', { class: 'card auth-card' }, [App.el('h1', { text: title }), App.el('p', { class: 'sub', text: body })]),
  ]));
};

// 지금 주소가 가리키는 화면인지. 느린 답이 뒤늦게 와서 다른 화면을 덮지 않게 화면들이 확인한다.
App.isCurrentPage = function (key) {
  return (location.hash.replace('#', '') || 'home') === key;
};

// 서버가 글자(base64)로 보낸 파일을 내려받게 한다.
App.download = function (fileName, base64, mimeType) {
  var binary = atob(base64);
  var bytes = new Uint8Array(binary.length);
  for (var i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  var url = URL.createObjectURL(new Blob([bytes], { type: mimeType || 'application/octet-stream' }));
  var link = App.el('a', { href: url, download: fileName });
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
};
