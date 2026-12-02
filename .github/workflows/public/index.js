(function () {
  'use strict';
  var cfg = {}, products = [], reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  var ICON = {
    play: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M7 4.5v15l13-7.5z"/></svg>',
    pause: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M6 4h4v16H6zM14 4h4v16h-4z"/></svg>',
    vol: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 5 6 9H3v6h3l5 4z"/><path d="M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13"/></svg>',
    mute: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 5 6 9H3v6h3l5 4z"/><path d="m16 9 5 6M21 9l-5 6"/></svg>'
  };

  /* ---- hero: video if configured, animated aurora canvas otherwise ---- */
  var aurora = { run: true, raf: 0, t: 0, w: 1, h: 1, visible: true, dots: [] };
  function auroraInit() {
    var c = $('#heroCanvas'), ctx = c.getContext('2d');
    for (var i = 0; i < 46; i++) aurora.dots.push({ x: Math.random(), y: Math.random(), r: Math.random() * 1.6 + .4, s: Math.random() * .0004 + .0001, p: Math.random() * 6.28 });
    function resize() {
      var dpr = Math.min(window.devicePixelRatio || 1, 1.5), r = c.parentNode.getBoundingClientRect();
      aurora.w = Math.max(1, r.width); aurora.h = Math.max(1, r.height);
      c.width = aurora.w * dpr; c.height = aurora.h * dpr; ctx.setTransform(dpr, 0, 0, dpr, 0, 0); draw();
    }
    function draw() {
      var w = aurora.w, h = aurora.h, t = aurora.t, m = Math.max(w, h);
      ctx.globalCompositeOperation = 'source-over'; ctx.fillStyle = '#05030a'; ctx.fillRect(0, 0, w, h);
      ctx.globalCompositeOperation = 'lighter';
      var B = [[.25, .35, .55, '124,58,237', .0006], [.7, .3, .5, '168,85,247', .0008], [.5, .8, .6, '91,33,182', .0005], [.85, .75, .4, '201,160,255', .0009], [.1, .85, .4, '139,92,246', .0007]];
      B.forEach(function (b, i) {
        var cx = (b[0] + Math.sin(t * b[4] + i) * .18) * w, cy = (b[1] + Math.cos(t * b[4] * 1.3 + i * 2) * .18) * h, r = b[2] * m * .75;
        var g = ctx.createRadialGradient(cx, cy, 0, cx, cy, r); g.addColorStop(0, 'rgba(' + b[3] + ',.55)'); g.addColorStop(1, 'rgba(' + b[3] + ',0)');
        ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
      });
      ctx.strokeStyle = 'rgba(201,160,255,.10)'; ctx.lineWidth = 1;
      for (var k = 0; k < 14; k++) { ctx.beginPath(); for (var px = 0; px <= w; px += 24) { var py = h * (.2 + k * .055) + Math.sin(px * .006 + t * .0008 + k * .5) * (18 + k * 2.2); px ? ctx.lineTo(px, py) : ctx.moveTo(px, py); } ctx.stroke(); }
      aurora.dots.forEach(function (o) { var yy = ((o.y - t * o.s) % 1 + 1) % 1; ctx.fillStyle = 'rgba(233,213,255,' + (.35 + .4 * Math.sin(t * .002 + o.p)) + ')'; ctx.beginPath(); ctx.arc(o.x * w, yy * h, o.r, 0, 6.283); ctx.fill(); });
    }
    aurora.kick = function () {
      cancelAnimationFrame(aurora.raf);
      if (aurora.run && aurora.visible && !document.hidden && !reduce) aurora.raf = requestAnimationFrame(function loop() { aurora.t += 16; draw(); if (aurora.run && aurora.visible && !document.hidden) aurora.raf = requestAnimationFrame(loop); });
    };
    if (window.ResizeObserver) new ResizeObserver(resize).observe(c.parentNode); else window.addEventListener('resize', resize);
    if (window.IntersectionObserver) new IntersectionObserver(function (e) { aurora.visible = e[0].isIntersecting; aurora.kick(); }).observe(c.parentNode);
    document.addEventListener('visibilitychange', aurora.kick);
    resize(); aurora.kick();
  }
  var mode = 'canvas';
  function syncCtl() {
    var v = $('#heroVideo'), playing = mode === 'video' ? !v.paused : aurora.run;
    $('#btnPlay').innerHTML = playing ? ICON.pause : ICON.play; $('#btnPlay').setAttribute('aria-label', playing ? 'Pause background' : 'Play background');
    $('#btnMute').disabled = mode !== 'video'; $('#btnMute').innerHTML = (mode === 'video' && !v.muted) ? ICON.vol : ICON.mute;
  }
  function heroSetup() {
    var v = $('#heroVideo'), src = cfg.heroVideo;
    if (src && /^https?:\/\//i.test(src)) {
      v.onloadeddata = function () { mode = 'video'; v.hidden = false; aurora.run = false; aurora.kick(); var p = v.play(); if (p && p.catch) p.catch(function () {}); syncCtl(); };
      v.onerror = function () { mode = 'canvas'; v.hidden = true; aurora.run = true; aurora.kick(); syncCtl(); };
      v.src = src;
    }
    $('#btnPlay').addEventListener('click', function () {
      if (mode === 'video') { if (v.paused) { var p = v.play(); if (p && p.catch) p.catch(function () {}); } else v.pause(); } else { aurora.run = !aurora.run; aurora.kick(); }
      setTimeout(syncCtl, 60);
    });
    $('#btnMute').addEventListener('click', function () { if (mode === 'video') { v.muted = !v.muted; syncCtl(); } });
    v.addEventListener('play', syncCtl); v.addEventListener('pause', syncCtl);
    syncCtl();
  }

  /* ---- products ---- */
  function art(p) {
    var h = 0, s = p.id + p.name; for (var i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; h = Math.abs(h);
    var hue = 255 + (h % 70), ch = (p.name || '?').charAt(0).toUpperCase();
    var svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 250"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="hsl(' + hue + ',55%,14%)"/><stop offset="1" stop-color="hsl(' + (hue + 30) + ',60%,7%)"/></linearGradient><radialGradient id="r"><stop offset="0" stop-color="hsl(' + hue + ',90%,65%)" stop-opacity=".95"/><stop offset="1" stop-color="hsl(' + hue + ',90%,50%)" stop-opacity="0"/></radialGradient></defs><rect width="400" height="250" fill="url(#g)"/><circle cx="' + (150 + h % 100) + '" cy="120" r="120" fill="url(#r)" opacity=".55"/><circle cx="200" cy="125" r="56" fill="none" stroke="hsl(' + hue + ',95%,72%)" stroke-width="3"/><text x="200" y="146" text-anchor="middle" font-family="Arial,sans-serif" font-size="58" font-weight="700" fill="#fff">' + esc(ch) + '</text></svg>';
    return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  }
  function imgOf(p) { return p.image || art(p); }
  function renderGrid() {
    var q = $('#q').value.trim().toLowerCase();
    var list = products.filter(function (p) { return !q || (p.name + ' ' + p.category + ' ' + p.description).toLowerCase().indexOf(q) >= 0; });
    if (!list.length) { $('#grid').innerHTML = '<div class="empty">' + (products.length ? 'No products match your search.' : 'No products yet. Add one from the admin dashboard.') + '</div>'; return; }
    $('#grid').innerHTML = list.map(function (p) {
      return '<article class="card" data-id="' + esc(p.id) + '" tabindex="0" role="button" aria-label="View ' + esc(p.name) + '"><div class="thumb"><img src="' + esc(imgOf(p)) + '" alt="" loading="lazy"></div>' +
        '<div class="cbody"><span class="cat">' + esc(p.category) + (p.version ? ' &middot; v' + esc(p.version) : '') + '</span><h3>' + esc(p.name) + '</h3><p class="d">' + esc(p.description) + '</p>' +
        '<div class="crow"><span class="price">' + (p.price ? money(p.price) : 'Free') + '</span><span class="btn small">Buy</span></div></div></article>';
    }).join('');
  }

  /* ---- modals ---- */
  function openModal(html, wide) {
    var box = $('#modalBox'); box.className = 'modal' + (wide ? ' wide' : '');
    box.innerHTML = '<button class="x" data-close aria-label="Close">✕</button>' + html;
    $('#overlay').hidden = false; document.body.classList.add('lock');
    setTimeout(function () { var f = box.querySelector('input,textarea,.btn'); if (f) f.focus(); }, 40);
  }
  function closeModal() { $('#overlay').hidden = true; $('#modalBox').innerHTML = ''; document.body.classList.remove('lock'); }
  function find(id) { return products.filter(function (p) { return p.id === id; })[0]; }

  function openProduct(id) {
    var p = find(id); if (!p) return;
    openModal('<img class="pm-img" src="' + esc(imgOf(p)) + '" alt=""><span class="cat">' + esc(p.category) + (p.version ? ' &middot; v' + esc(p.version) : '') + '</span><h2 style="margin-top:.3rem">' + esc(p.name) + '</h2>' +
      '<p class="desc">' + esc(p.description) + '</p><div style="display:flex;align-items:center;justify-content:space-between;gap:1rem;margin-top:1.2rem;flex-wrap:wrap"><span class="price" style="font-size:1.6rem">' + (p.price ? money(p.price) : 'Free') + '</span><button class="btn" data-buy="' + esc(p.id) + '">Buy now</button></div>' +
      '<p class="hint" style="margin-top:.8rem">You get a license key and a download link as soon as your payment is confirmed.</p>');
  }
  function openCheckout(id) {
    var p = find(id); if (!p) return;
    openModal('<form class="stack" id="coForm" data-id="' + esc(p.id) + '" novalidate><h2>Checkout</h2><p class="hint">' + esc(p.name) + ' &middot; <b>' + (p.price ? money(p.price) : 'Free') + '</b></p>' +
      '<div class="field"><label for="co-name">Full name</label><input class="input" id="co-name" autocomplete="name" required></div>' +
      '<div class="field"><label for="co-email">Email</label><input class="input" id="co-email" type="email" autocomplete="email" required></div>' +
      '<div class="field"><label for="co-phone">Phone (optional)</label><input class="input" id="co-phone" type="tel" autocomplete="tel"></div>' +
      '<div class="err" id="coErr" role="alert"></div><button class="btn" type="submit">Continue to payment</button></form>');
  }
  function openPayment(order, p) {
    if (order.status === 'paid') { location.href = '/order.html?id=' + encodeURIComponent(order.id) + '&token=' + order.token; return; }
    var base = '<h2>Pay ' + money(order.amount) + '</h2><p class="hint">Order <b>' + esc(order.id) + '</b></p>';
    if (cfg.paymentMode === 'bkash') {
      openModal(base + '<p style="margin:.8rem 0 1.2rem">You will be taken to bKash to complete the payment. Your key appears here automatically once it succeeds.</p><div class="err" id="payErr" role="alert"></div><button class="btn" id="bkGo" data-id="' + esc(order.id) + '" data-token="' + order.token + '">Pay with bKash</button>');
      return;
    }
    openModal('<form class="stack" id="payForm" data-id="' + esc(order.id) + '" data-token="' + order.token + '" novalidate>' + base +
      '<div class="bk"><div><b>Pay with bKash</b><ol><li>Open the bKash app and choose <b>' + esc(cfg.bkashType) + '</b>.</li>' +
      '<li>Send exactly <b>' + money(order.amount) + '</b> to <span class="bk-num">' + esc(cfg.bkashNumber) + '</span> <button type="button" class="btn ghost small" id="cpNum">Copy number</button></li>' +
      '<li>Enter the number you paid from and the TrxID from the bKash SMS.</li></ol></div></div>' +
      '<div class="grid2"><div class="field"><label for="py-from">Your bKash number</label><input class="input" id="py-from" type="tel" placeholder="01XXXXXXXXX" autocomplete="off"></div>' +
      '<div class="field"><label for="py-trx">TrxID</label><input class="input" id="py-trx" placeholder="e.g. 9A7B6C5D4E" autocomplete="off" style="text-transform:uppercase"></div></div>' +
      '<div class="err" id="payErr" role="alert"></div><button class="btn" type="submit">I have paid</button><p class="hint">Save your order link. After we confirm your payment, your license key shows on that page.</p></form>');
  }

  document.addEventListener('click', function (e) {
    var t = e.target;
    if (t.id === 'overlay' || t.closest('[data-close]')) return closeModal();
    var card = t.closest('.card'); if (card) return openProduct(card.getAttribute('data-id'));
    var buy = t.closest('[data-buy]'); if (buy) return openCheckout(buy.getAttribute('data-buy'));
    if (t.id === 'cpNum') return copyText(cfg.bkashNumber, 'Number');
    if (t.id === 'bkGo') {
      t.disabled = true;
      api('/api/orders/' + t.getAttribute('data-id') + '/bkash-create', { body: { token: t.getAttribute('data-token') } })
        .then(function (r) { location.href = r.bkashURL; })
        .catch(function (er) { $('#payErr').textContent = er.message; t.disabled = false; });
    }
  });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && !$('#overlay').hidden) closeModal();
    if ((e.key === 'Enter' || e.key === ' ') && e.target.classList && e.target.classList.contains('card')) { e.preventDefault(); openProduct(e.target.getAttribute('data-id')); }
  });
  document.addEventListener('input', function (e) { if (e.target.id === 'q') renderGrid(); });
  document.addEventListener('submit', function (e) {
    e.preventDefault();
    var f = e.target, btn = f.querySelector('button[type=submit]');
    if (f.id === 'coForm') {
      var p = find(f.getAttribute('data-id'));
      btn.disabled = true;
      api('/api/orders', { body: { productId: p.id, customer: { name: $('#co-name').value, email: $('#co-email').value, phone: $('#co-phone').value } } })
        .then(function (o) { try { localStorage.setItem('store.lastOrder', JSON.stringify({ id: o.id, token: o.token })); } catch (x) {} openPayment(o, p); })
        .catch(function (er) { $('#coErr').textContent = er.message; btn.disabled = false; });
    } else if (f.id === 'payForm') {
      btn.disabled = true;
      var id = f.getAttribute('data-id'), token = f.getAttribute('data-token');
      api('/api/orders/' + id + '/manual-payment', { body: { token: token, from: $('#py-from').value, trx: $('#py-trx').value } })
        .then(function () { location.href = '/order.html?id=' + encodeURIComponent(id) + '&token=' + token; })
        .catch(function (er) { $('#payErr').textContent = er.message; btn.disabled = false; });
    }
  });

  (async function init() {
    auroraInit();
    try { cfg = await loadConfig(); } catch (e) { cfg = {}; }
    heroSetup();
    try { products = await api('/api/products'); } catch (e) { products = []; }
    renderGrid();
  })();
})();
