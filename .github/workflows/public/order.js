(function () {
  'use strict';
  var q = new URLSearchParams(location.search), id = q.get('id') || '', token = q.get('token') || '', trx = q.get('trx') || '', timer = 0;
  if (!id) { try { var last = JSON.parse(localStorage.getItem('store.lastOrder') || 'null'); if (last) { id = last.id; token = last.token; } } catch (e) {} }
  var LABEL = { pending_payment: 'Waiting for payment', awaiting_review: 'Payment received, being checked', paid: 'Paid', failed: 'Payment failed', rejected: 'Payment not found' };

  function lookupForm(msg) {
    $('#box').innerHTML = '<h1>Find your order</h1><p class="hint" style="margin-bottom:1rem">Enter your order number and the bKash TrxID you used to pay.</p>' +
      '<form class="stack" id="lk" novalidate><div class="field"><label for="lk-id">Order number</label><input class="input" id="lk-id" placeholder="NV-1001" value="' + esc(id) + '"></div>' +
      '<div class="field"><label for="lk-trx">TrxID</label><input class="input" id="lk-trx" style="text-transform:uppercase"></div><div class="err" role="alert">' + esc(msg || '') + '</div><button class="btn" type="submit">Find order</button></form>';
    $('#lk').addEventListener('submit', function (e) { e.preventDefault(); id = $('#lk-id').value.trim().toUpperCase(); trx = $('#lk-trx').value.trim(); token = ''; load(); });
  }
  function render(o) {
    var h = '<div style="display:flex;justify-content:space-between;gap:1rem;align-items:start;flex-wrap:wrap"><div><h1>' + esc(o.productName) + '</h1><p class="hint">Order ' + esc(o.id) + ' &middot; ' + money(o.amount) + '</p></div><span class="pill ' + esc(o.status) + '">' + esc(LABEL[o.status] || o.status) + '</span></div><div class="stack" style="margin-top:1.2rem">';
    if (o.status === 'paid') {
      h += '<p>Thank you! Your license key:</p>' + o.licenseKeys.map(function (k) { return '<div class="keybox"><span class="key">' + esc(k) + '</span><button class="btn ghost small" data-copy="' + esc(k) + '">Copy key</button></div>'; }).join('') +
        '<a class="btn" href="/download.html?key=' + encodeURIComponent(o.licenseKeys[0]) + '">Go to download page</a><p class="hint">Save this page or write the key down. You can always return here with your order number and TrxID.</p>';
    } else if (o.status === 'awaiting_review') {
      h += '<p>We received your payment details and are checking them against our bKash account. This page updates by itself, so you can keep it open.</p>';
    } else if (o.status === 'pending_payment') {
      h += '<p>We have not received a payment for this order yet. If you just paid, this page will update in a few seconds.</p><a class="btn" href="/">Back to store</a>';
    } else {
      h += '<p>' + esc(o.note || 'Something went wrong with this payment.') + '</p><a class="btn" href="/">Back to store</a>';
    }
    $('#box').innerHTML = h + '</div>';
  }
  async function load() {
    clearTimeout(timer);
    try {
      var p = '/api/orders/' + encodeURIComponent(id) + '?' + (token ? 'token=' + encodeURIComponent(token) : 'trx=' + encodeURIComponent(trx));
      var o = await api(p); render(o);
      if (o.status === 'pending_payment' || o.status === 'awaiting_review') timer = setTimeout(load, 5000);
    } catch (e) { lookupForm(id ? e.message : ''); }
  }
  document.addEventListener('click', function (e) { var c = e.target.closest('[data-copy]'); if (c) copyText(c.getAttribute('data-copy'), 'Key'); });
  loadConfig().catch(function () {});
  if (id && (token || trx)) load(); else lookupForm('');
})();
