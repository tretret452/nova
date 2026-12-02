(function () {
  'use strict';
  var tab = 'orders', products = [], orders = [], files = [], pendingImage = '', armed = '';
  function authed() { try { return !!sessionStorage.getItem('store.admin'); } catch (e) { return false; } }
  function fmt(t) { try { return new Date(t).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' }); } catch (e) { return ''; } }
  var LABEL = { pending_payment: 'Unpaid', awaiting_review: 'Check payment', paid: 'Paid', failed: 'Failed', rejected: 'Rejected' };

  function loginView(msg) {
    $('#app').innerHTML = '<div class="page"><form class="panel stack" id="lg" novalidate><h1>Admin sign in</h1><div class="field"><label for="pw">Password</label><input class="input" id="pw" type="password" autocomplete="current-password" autofocus></div><div class="err" role="alert">' + esc(msg || '') + '</div><button class="btn" type="submit">Sign in</button><a class="hint" href="/">Back to the store</a></form></div>';
    $('#lg').addEventListener('submit', async function (e) {
      e.preventDefault();
      try { var r = await api('/api/admin/login', { body: { password: $('#pw').value } }); sessionStorage.setItem('store.admin', r.token); refresh(); }
      catch (er) { loginView(er.message); }
    });
  }
  async function refresh() {
    try {
      var r = await Promise.all([api('/api/admin/products', { admin: true }), api('/api/admin/orders', { admin: true }), api('/api/admin/files', { admin: true })]);
      products = r[0]; orders = r[1]; files = r[2]; render();
    } catch (e) { if (e.status === 401) { try { sessionStorage.removeItem('store.admin'); } catch (x) {} loginView(authed() ? '' : 'Please sign in.'); } else toast(e.message); }
  }
  function render() {
    var review = orders.filter(function (o) { return o.status === 'awaiting_review'; }).length;
    var paid = orders.filter(function (o) { return o.status === 'paid'; });
    var h = '<div class="admin-bar"><h1>Admin</h1><div class="acts"><a class="btn ghost small" href="/">View store</a><button class="btn ghost small" data-act="refresh">Refresh</button><button class="btn ghost small" data-act="logout">Sign out</button></div></div>' +
      '<p class="hint" style="margin-bottom:1rem">' + products.length + ' products &middot; ' + paid.length + ' paid orders &middot; ' + money(paid.reduce(function (a, o) { return a + o.amount; }, 0)) + ' sales</p>' +
      '<div class="tabs" role="tablist">' + ['orders', 'products', 'backup'].map(function (t) { return '<button class="tab" role="tab" data-tab="' + t + '" aria-selected="' + (t === tab) + '">' + t.charAt(0).toUpperCase() + t.slice(1) + (t === 'orders' && review ? ' (' + review + ')' : '') + '</button>'; }).join('') + '</div>';
    h += tab === 'orders' ? ordersView() : tab === 'products' ? productsView() : backupView();
    $('#app').innerHTML = h;
  }
  function ordersView() {
    if (!orders.length) return '<div class="apanel"><p class="hint">No orders yet.</p></div>';
    return '<div class="apanel">' + orders.map(function (o) {
      var c = o.customer || {}, p = o.payment || {};
      return '<div class="order"><div class="meta"><b>' + esc(o.id) + '</b> <span class="pill ' + esc(o.status) + '">' + esc(LABEL[o.status] || o.status) + '</span> <span class="hint">' + fmt(o.created) + '</span>' +
        '<div style="margin-top:.3rem">' + esc(o.productName) + ' &middot; <b>' + money(o.amount) + '</b></div><div class="hint">' + esc(c.name) + ' &middot; ' + esc(c.email) + (c.phone ? ' &middot; ' + esc(c.phone) : '') + '</div>' +
        (p.method ? '<div class="hint">' + esc(p.method) + (p.from ? ' from ' + esc(p.from) : '') + (p.trx ? ' &middot; TrxID <b>' + esc(p.trx) + '</b>' : '') + '</div>' : '') +
        (o.licenses && o.licenses.length ? o.licenses.map(function (l) { return '<div style="margin-top:.4rem"><span class="key" style="font-size:.95rem">' + esc(l.key) + '</span> <span class="pill ' + esc(l.status) + '">' + esc(l.status) + '</span> <span class="hint">' + l.activations + ' activations</span> <button class="btn ghost small" data-act="' + (l.status === 'active' ? 'revoke' : 'restore') + '" data-id="' + esc(l.key) + '">' + (l.status === 'active' ? 'Revoke' : 'Restore') + '</button></div>'; }).join('') : '') +
        '</div><div class="side">' +
        (o.status !== 'paid' ? '<button class="btn small" data-act="approve" data-id="' + esc(o.id) + '">Approve and issue key</button>' : '') +
        (o.status !== 'paid' && o.status !== 'rejected' ? '<button class="btn ghost small" data-act="reject" data-id="' + esc(o.id) + '">Reject</button>' : '') +
        '<button class="btn danger small" data-act="del-order" data-id="' + esc(o.id) + '">' + (armed === o.id ? 'Confirm delete' : 'Delete') + '</button></div></div>';
    }).join('') + '</div>';
  }
  function productsView() {
    var rows = products.map(function (p) {
      return '<tr><td><img class="mini" src="' + esc(p.image || '') + '" alt=""></td><td><b>' + esc(p.name) + '</b><div class="hint">' + esc(p.category) + (p.version ? ' &middot; v' + esc(p.version) : '') + '</div></td><td>' + money(p.price) + '</td><td>' + (p.active ? '<span class="pill active">Live</span>' : '<span class="pill revoked">Hidden</span>') + '</td><td class="hint">' + (p.file ? 'File: ' + esc(p.file) : p.deliveryUrl ? 'URL set' : '<span style="color:var(--warn)">No download</span>') + '</td>' +
        '<td><div class="acts"><button class="btn ghost small" data-act="edit" data-id="' + esc(p.id) + '">Edit</button><button class="btn danger small" data-act="del-product" data-id="' + esc(p.id) + '">' + (armed === p.id ? 'Confirm delete' : 'Delete') + '</button></div></td></tr>';
    }).join('');
    return '<div class="apanel"><div style="display:flex;justify-content:space-between;gap:1rem;margin-bottom:.8rem;flex-wrap:wrap"><h2 style="font-size:1.2rem">Products</h2><button class="btn small" data-act="new">+ Add product</button></div><div class="scroll-x"><table><thead><tr><th></th><th>Name</th><th>Price</th><th>Status</th><th>Download</th><th></th></tr></thead><tbody>' + (rows || '<tr><td colspan="6" class="hint">No products yet.</td></tr>') + '</tbody></table></div></div>';
  }
  function backupView() {
    return '<div class="apanel stack"><h2 style="font-size:1.2rem">Backup</h2><p class="hint">Free hosts can erase files when they restart. Download a backup after every few sales and restore it here if data is ever lost.</p><div class="acts"><button class="btn small" data-act="backup">Download backup</button><label class="btn ghost small" for="restore" style="cursor:pointer">Restore from file</label><input id="restore" type="file" accept=".json,application/json" hidden></div></div>';
  }
  function openModal(html) { $('#modalBox').innerHTML = '<button class="x" data-close aria-label="Close">✕</button>' + html; $('#overlay').hidden = false; document.body.classList.add('lock'); }
  function closeModal() { $('#overlay').hidden = true; $('#modalBox').innerHTML = ''; document.body.classList.remove('lock'); }
  function productForm(id) {
    var p = products.filter(function (x) { return x.id === id; })[0] || { active: true, maxActivations: 2, category: 'Software' }; pendingImage = '';
    openModal('<form class="stack" id="pf" data-id="' + esc(id || '') + '" novalidate><h2>' + (id ? 'Edit product' : 'Add product') + '</h2>' +
      '<div class="field"><label for="f-name">Name</label><input class="input" id="f-name" value="' + esc(p.name || '') + '"></div>' +
      '<div class="grid2"><div class="field"><label for="f-price">Price (৳, 0 for free)</label><input class="input" id="f-price" type="number" min="0" step="1" value="' + esc(p.price == null ? '' : p.price) + '"></div><div class="field"><label for="f-ver">Version</label><input class="input" id="f-ver" placeholder="1.0.0" value="' + esc(p.version || '') + '"></div></div>' +
      '<div class="grid2"><div class="field"><label for="f-cat">Category</label><input class="input" id="f-cat" value="' + esc(p.category || '') + '"></div><div class="field"><label for="f-max">Devices per key</label><input class="input" id="f-max" type="number" min="1" max="50" value="' + esc(p.maxActivations || 2) + '"></div></div>' +
      '<div class="field"><label for="f-desc">Description</label><textarea class="input" id="f-desc">' + esc(p.description || '') + '</textarea></div>' +
      '<div class="field"><label for="f-url">Download URL (https)</label><input class="input" id="f-url" placeholder="https://github.com/you/app/releases/download/v1/app.zip" value="' + esc(p.deliveryUrl || '') + '"><span class="hint">Buyers never see this link. The server fetches the file for them after the key is checked.</span></div>' +
      '<div class="field"><label for="f-file">Or a file on the server</label><input class="input" id="f-file" list="fl" placeholder="app.zip" value="' + esc(p.file || '') + '"><datalist id="fl">' + files.map(function (f) { return '<option value="' + esc(f) + '">'; }).join('') + '</datalist><span class="hint">Files placed in the private-files folder on the server.</span></div>' +
      '<div class="field"><label for="f-img">Image URL (https)</label><input class="input" id="f-img" value="' + esc(p.image && p.image.indexOf('data:') !== 0 ? p.image : '') + '"></div>' +
      '<div class="field"><label for="f-imgfile">Or upload an image</label><input class="input" id="f-imgfile" type="file" accept="image/*"></div>' +
      '<label style="display:flex;gap:.6rem;align-items:center"><input type="checkbox" id="f-active"' + (p.active !== false ? ' checked' : '') + '> Show in the store</label>' +
      '<div class="err" id="pfErr" role="alert"></div><div class="acts"><button class="btn" type="submit">Save product</button><button type="button" class="btn ghost" data-close>Cancel</button></div></form>');
  }
  function resize(file) {
    var fr = new FileReader();
    fr.onload = function () { var im = new Image(); im.onload = function () { var r = Math.min(1, 900 / Math.max(im.width, im.height)), c = document.createElement('canvas'); c.width = Math.round(im.width * r); c.height = Math.round(im.height * r); c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); pendingImage = c.toDataURL('image/jpeg', .82); toast('Image ready'); }; im.src = fr.result; };
    fr.readAsDataURL(file);
  }
  async function act(a, id) {
    try {
      if (a === 'refresh') return refresh();
      if (a === 'logout') { sessionStorage.removeItem('store.admin'); return loginView(''); }
      if (a === 'new') return productForm('');
      if (a === 'edit') return productForm(id);
      if (a === 'approve') { await api('/api/admin/orders/' + id + '/approve', { admin: true, method: 'POST', body: {} }); toast('Approved. License key issued.'); }
      if (a === 'reject') { await api('/api/admin/orders/' + id + '/reject', { admin: true, method: 'POST', body: {} }); toast('Order rejected'); }
      if (a === 'revoke' || a === 'restore') { await api('/api/admin/licenses/' + id + '/' + a, { admin: true, method: 'POST', body: {} }); toast('License ' + a + 'd'); }
      if (a === 'del-order' || a === 'del-product') {
        if (armed !== id) { armed = id; render(); setTimeout(function () { if (armed === id) { armed = ''; render(); } }, 4000); return; }
        armed = ''; await api('/api/admin/' + (a === 'del-order' ? 'orders/' : 'products/') + id, { admin: true, method: 'DELETE' }); toast('Deleted');
      }
      if (a === 'backup') {
        var data = await api('/api/admin/backup', { admin: true }), blob = new Blob([JSON.stringify(data)], { type: 'application/json' }), link = document.createElement('a');
        link.href = URL.createObjectURL(blob); link.download = 'store-backup-' + new Date().toISOString().slice(0, 10) + '.json'; document.body.appendChild(link); link.click(); link.remove(); return;
      }
      refresh();
    } catch (e) { toast(e.message); if (e.status === 401) loginView('Please sign in again.'); }
  }
  document.addEventListener('click', function (e) {
    var t = e.target;
    if (t.id === 'overlay' || t.closest('[data-close]')) return closeModal();
    var tb = t.closest('[data-tab]'); if (tb) { tab = tb.getAttribute('data-tab'); armed = ''; return render(); }
    var b = t.closest('[data-act]'); if (b) act(b.getAttribute('data-act'), b.getAttribute('data-id'));
  });
  document.addEventListener('change', function (e) {
    if (e.target.id === 'f-imgfile' && e.target.files[0]) resize(e.target.files[0]);
    if (e.target.id === 'restore' && e.target.files[0]) {
      var fr = new FileReader();
      fr.onload = async function () { try { await api('/api/admin/restore', { admin: true, body: JSON.parse(fr.result) }); toast('Backup restored'); refresh(); } catch (er) { toast(er.message || 'Could not restore that file'); } };
      fr.readAsText(e.target.files[0]);
    }
  });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !$('#overlay').hidden) closeModal(); });
  document.addEventListener('submit', async function (e) {
    if (e.target.id !== 'pf') return;
    e.preventDefault();
    var id = e.target.getAttribute('data-id'), g = function (x) { return $('#' + x).value.trim(); };
    var body = { name: g('f-name'), price: g('f-price'), version: g('f-ver'), category: g('f-cat'), maxActivations: g('f-max'), description: $('#f-desc').value, deliveryUrl: g('f-url'), file: g('f-file'), image: pendingImage || g('f-img'), active: $('#f-active').checked };
    if (!pendingImage && !g('f-img') && id) { var old = products.filter(function (x) { return x.id === id; })[0]; if (old && old.image && old.image.indexOf('data:') === 0) body.image = old.image; }
    try {
      await api(id ? '/api/admin/products/' + id : '/api/admin/products', { admin: true, method: id ? 'PUT' : 'POST', body: body });
      closeModal(); toast('Product saved'); refresh();
    } catch (er) { $('#pfErr').textContent = er.message; }
  });
  if (authed()) refresh(); else loginView('');
})();
