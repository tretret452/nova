(function () {
  'use strict';
  var input = $('#key');
  async function check() {
    var key = input.value.trim();
    $('#err').textContent = ''; $('#ok').hidden = true;
    if (!key) { $('#err').textContent = 'Enter your license key.'; return; }
    try {
      var info = await api('/api/license/info?key=' + encodeURIComponent(key));
      $('#pn').textContent = info.productName + (info.version ? ' v' + info.version : '');
      $('#dl').href = '/api/download?key=' + encodeURIComponent(key);
      $('#ok').hidden = false;
    } catch (e) { $('#err').textContent = e.message; }
  }
  $('#kf').addEventListener('submit', function (e) { e.preventDefault(); check(); });
  loadConfig().catch(function () {});
  var k = new URLSearchParams(location.search).get('key');
  if (k) { input.value = k; check(); }
})();
