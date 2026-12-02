/* Shared helpers for every page. */
(function () {
  window.$ = function (s, r) { return (r || document).querySelector(s); };
  window.esc = function (s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; });
  };
  window.money = function (n) { return '৳' + Number(n || 0).toLocaleString('en-US'); };
  window.api = async function (path, opts) {
    opts = opts || {};
    var h = { 'Content-Type': 'application/json' };
    if (opts.admin) { try { var t = sessionStorage.getItem('store.admin'); if (t) h.Authorization = 'Bearer ' + t; } catch (e) {} }
    var r = await fetch(path, { method: opts.method || (opts.body ? 'POST' : 'GET'), headers: h, body: opts.body ? JSON.stringify(opts.body) : undefined });
    var j = {};
    try { j = await r.json(); } catch (e) {}
    if (!r.ok) { var err = new Error(j.error || 'Request failed'); err.status = r.status; throw err; }
    return j;
  };
  window.toast = function (msg) {
    var box = $('#toasts');
    if (!box) { box = document.createElement('div'); box.id = 'toasts'; box.className = 'toasts'; box.setAttribute('aria-live', 'polite'); document.body.appendChild(box); }
    var t = document.createElement('div'); t.className = 'toast'; t.textContent = msg; box.appendChild(t);
    setTimeout(function () { t.remove(); }, 2600);
  };
  window.copyText = function (text, label) {
    function fallback() { toast('Select the text and copy it'); }
    try { navigator.clipboard.writeText(text).then(function () { toast((label || 'Text') + ' copied'); }, fallback); } catch (e) { fallback(); }
  };
  window.loadConfig = async function () {
    var c = await api('/api/config');
    document.querySelectorAll('[data-brand]').forEach(function (e) { e.textContent = c.brand; });
    document.title = (document.title ? document.title + ' | ' : '') + c.brand;
    return c;
  };
})();
