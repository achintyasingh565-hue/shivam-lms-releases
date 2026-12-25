  /* ===================== Android phone app =====================
     The phone app (mobile/, built on GitHub) runs this same front end inside an
     Android WebView. Everything below switches on ONLY there — on the Mac and
     Windows apps (and in a browser) this file does nothing at all.

     What changes on the phone:
       * Printing      – documents open Android's print screen (print to a
                         Wi-Fi printer or "Save as PDF").
       * Downloads     – CSV / backup / PDF files open the share sheet
                         (WhatsApp, Drive, Files, e-mail …).
       * Back button   – closes the open window first, then goes to the
                         Dashboard, then sends the app to the background.
       * Fingerprint   – the lock screen's Touch ID button works with the
                         phone's fingerprint / face unlock.
       * Administrator – only the Administrator account can sign in on the phone
                         (checked in tryUnlock, 13-security-lock.js).
       * Coming back   – returning to the app pulls the latest data at once and
                         locks it if it was away longer than the auto-lock time.
       * Bottom bar    – Home / Customers / Payments / Reports / More within thumb reach
                         (the screens behind it are in 48-mobile-ui.js).
       * Updates       – a new APK on GitHub Releases is offered once a day. */
  (function () {
    var CAP = window.Capacitor;
    var IS = false;
    try { IS = !!(CAP && typeof CAP.getPlatform === 'function' && CAP.getPlatform() === 'android' && typeof CAP.nativePromise === 'function'); } catch (e) { IS = false; }
    window.isAndroidApp = function () { return IS; };
    if (!IS) return;

    var APP_VER = '__APP_VERSION__';
    var RELEASES = 'https://api.github.com/repos/achintyasingh565-hue/shivam-lms-releases/releases/latest';
    function N(plugin, method, opts) { return CAP.nativePromise(plugin, method, opts || {}); }
    function T(msg, ms) { try { if (typeof toast === 'function') toast(msg, ms); } catch (e) {} }
    function $id(id) { return document.getElementById(id); }
    try { document.documentElement.classList.add('is-android'); document.documentElement.classList.remove('nv'); } catch (e) {}
    try { var ib = $id('installBtn'); if (ib) ib.style.display = 'none'; } catch (e) {}

    /* ---------------- printing ---------------- */
    var _printing = false;
    function _afterPrint() { try { window.dispatchEvent(new Event('afterprint')); } catch (e) {} }
    window.print = function () {
      if (_printing) return;
      _printing = true;
      var name = String(document.title || 'Document');
      N('Printer', 'printWebView', { name: name })
        .catch(function () { T('Could not open the print screen'); })
        .then(function () { _printing = false; _afterPrint(); });
    };
    function _toDataUrl(url) {
      return fetch(url).then(function (r) { return r.blob(); }).then(function (b) {
        return new Promise(function (res) { var fr = new FileReader(); fr.onload = function () { res(String(fr.result || '')); }; fr.onerror = function () { res(''); }; fr.readAsDataURL(b); });
      }).catch(function () { return ''; });
    }
    /* the print engine draws the document in a separate, empty view: pictures
       that point at this app (or at a blob) must travel inside the HTML */
    function _selfContained(doc) {
      var root = doc.documentElement.cloneNode(true), jobs = [];
      Array.prototype.forEach.call(root.querySelectorAll('img[src]'), function (img) {
        var src = img.getAttribute('src') || '';
        if (/^data:/i.test(src)) return;
        var abs; try { abs = new URL(src, doc.baseURI || location.href).href; } catch (e) { return; }
        jobs.push(_toDataUrl(abs).then(function (d) { if (d) img.setAttribute('src', d); }));
      });
      Array.prototype.forEach.call(root.querySelectorAll('link[rel="stylesheet"][href]'), function (ln) {
        var abs; try { abs = new URL(ln.getAttribute('href'), doc.baseURI || location.href).href; } catch (e) { return; }
        jobs.push(fetch(abs).then(function (r) { return r.text(); }).then(function (css) { var st = doc.createElement('style'); st.textContent = css; ln.parentNode.replaceChild(st, ln); }).catch(function () {}));
      });
      return Promise.all(jobs).then(function () { return '<!DOCTYPE html>\n' + root.outerHTML; });
    }
    /* used by printFrameWin and the letterhead / welcome-letter prints */
    window.nativePrintFrame = function (w) {
      var doc = null; try { doc = w && w.document; } catch (e) { doc = null; }
      if (!doc || !doc.documentElement) return false;
      var name = String(doc.title || document.title || 'Document');
      _selfContained(doc).then(function (html) { return N('Printer', 'printHtml', { html: html, name: name }); })
        .catch(function () { T('Could not open the print screen'); });
      return true;
    };

    /* ---------------- downloads -> share sheet ---------------- */
    var _blobs = {};
    var _mk = URL.createObjectURL, _rv = URL.revokeObjectURL;
    URL.createObjectURL = function (o) { var u = _mk.call(URL, o); try { if (o instanceof Blob) _blobs[u] = o; } catch (e) {} return u; };
    URL.revokeObjectURL = function (u) { setTimeout(function () { delete _blobs[u]; try { _rv.call(URL, u); } catch (e) {} }, 60000); };
    function _b64(blob) {
      return new Promise(function (res, rej) { var fr = new FileReader(); fr.onload = function () { var s = String(fr.result || ''); res(s.slice(s.indexOf(',') + 1)); }; fr.onerror = rej; fr.readAsDataURL(blob); });
    }
    function _safeName(n) { n = String(n || 'Shivam_File').replace(/[\\/:*?"<>|]+/g, '_').trim(); return n || 'Shivam_File'; }
    window.nativeShareFile = function (name, blob) {
      name = _safeName(name);
      return _b64(blob).then(function (data) {
        return N('Filesystem', 'writeFile', { path: 'exports/' + name, data: data, directory: 'CACHE', recursive: true });
      }).then(function (r) {
        return N('Share', 'share', { title: name, files: [r.uri], dialogTitle: 'Save or send ' + name });
      }).catch(function (e) {
        var m = String((e && e.message) || e || '');
        if (!/cancel/i.test(m)) T('Could not share the file');
      });
    };
    var _click = window.HTMLAnchorElement.prototype.click;
    window.HTMLAnchorElement.prototype.click = function () {
      var href = this.getAttribute('href') || '', name = this.getAttribute('download');
      if (name != null && /^(blob:|data:)/i.test(href)) {
        var b = _blobs[href];
        (b ? Promise.resolve(b) : fetch(href).then(function (r) { return r.blob(); }))
          .then(function (blob) { return window.nativeShareFile(name || 'Shivam_File', blob); })
          .catch(function () { T('Could not save the file'); });
        return;
      }
      return _click.apply(this, arguments);
    };
    /* ---------------- links to WhatsApp / SMS / phone ---------------- */
    /* hand a link to Android (WhatsApp, Messages, Phone, the browser) */
    window.nativeOpenExternal = function (u) { try { location.href = u; } catch (e) {} };
    var _open = window.open;
    window.open = function (url) {
      var u = String(url || '');
      u = u.replace(/^sms:([^?&]*)&body=/i, 'sms:$1?body=');           // Android wants ?body=
      if (/^(https?:|sms:|tel:|mailto:|whatsapp:|intent:|upi:)/i.test(u) && u.indexOf(location.origin) !== 0) {
        window.nativeOpenExternal(u);
        return null;
      }
      return _open.apply(window, arguments);
    };

    /* ---------------- fingerprint (the lock screen's Touch ID path) ---------------- */
    var _bioOk = null;
    window.electronAPI = window.electronAPI || {
      canTouchID: function () {
        if (_bioOk != null) return Promise.resolve(_bioOk);
        return N('NativeBiometric', 'isAvailable', {}).then(function (r) { _bioOk = !!(r && r.isAvailable); return _bioOk; }).catch(function () { _bioOk = false; return false; });
      },
      touchID: function () {
        return N('NativeBiometric', 'verifyIdentity', { reason: 'Unlock Shivam LMS', title: 'Unlock Shivam LMS', subtitle: 'Use your fingerprint or face', negativeButtonText: 'Use password' })
          .then(function () { return true; }).catch(function () { return false; });
      }
    };
    function _bioWords() {
      try {
        var tb = $id('touchBtn'); if (tb) Array.prototype.forEach.call(tb.childNodes, function (n) { if (n.nodeType === 3 && /Touch ID/.test(n.nodeValue)) n.nodeValue = n.nodeValue.replace('Use Touch ID', 'Use fingerprint'); });
        var tr = $id('touchRow'); if (tr) Array.prototype.forEach.call(tr.querySelectorAll('label'), function (lb) { Array.prototype.forEach.call(lb.childNodes, function (n) { if (n.nodeType === 3 && /Touch ID/.test(n.nodeValue)) n.nodeValue = ' Allow fingerprint unlock (this phone)'; }); });
      } catch (e) {}
    }
    _bioWords();
    /* ---------------- back button ---------------- */
    function _vis(el) { if (!el) return false; var s = getComputedStyle(el); if (s.display === 'none' || s.visibility === 'hidden') return false; var r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; }
    function _topSheet() {
      var list = [];
      Array.prototype.forEach.call(document.querySelectorAll('.overlay.show, .reg-overlay, #bulkOverlay, #payRegOverlay, #chgRegOverlay, #blOverlay'), function (el) { if (_vis(el)) list.push(el); });
      Array.prototype.forEach.call(document.body.children, function (el) {
        if (list.indexOf(el) >= 0 || el.id === 'lockScreen' || el.id === 'cloudSignIn' || el.id === 'seBottomBar' || el.id === 'mApp' || el.id === 'mSheet' || el.classList.contains('app') || el.classList.contains('toast')) return;
        var s = getComputedStyle(el); if (s.position !== 'fixed' || !_vis(el)) return;
        var r = el.getBoundingClientRect(); if (r.width >= window.innerWidth * 0.9 && r.height >= window.innerHeight * 0.9) list.push(el);
      });
      if (!list.length) return null;
      list.sort(function (a, b) { return (parseInt(getComputedStyle(a).zIndex, 10) || 0) - (parseInt(getComputedStyle(b).zIndex, 10) || 0); });
      return list[list.length - 1];
    }
    function _closeBtn(el) {
      var c = el.querySelector('[aria-label="Close" i], .modal-close, .close, .x-btn, [onclick*="close" i]');
      if (c) return c;
      var btns = el.querySelectorAll('button, a'); for (var i = 0; i < btns.length; i++) { var t = (btns[i].textContent || '').trim(); if (/^(×|✕|✖|close|cancel|back|done)$/i.test(t)) return btns[i]; }
      return null;
    }
    function _back() {
      var ls = $id('lockScreen'); if (ls && ls.classList.contains('show')) { N('App', 'minimizeApp').catch(function () {}); return; }
      var cs = $id('cloudSignIn'); if (cs && _vis(cs)) { N('App', 'minimizeApp').catch(function () {}); return; }
      var app = document.querySelector('.app'); if (app && app.classList.contains('nav-open')) { app.classList.remove('nav-open'); return; }
      var ms = $id('mSheet'); if (ms && ms.classList.contains('show') && typeof window.mobileCloseSheet === 'function') { window.mobileCloseSheet(); return; }
      var top = _topSheet();
      if (top) {
        try { document.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); } catch (e) {}
        setTimeout(function () {
          if (!_vis(top)) return;
          var b = _closeBtn(top); if (b) { b.click(); return; }
          if (top.classList.contains('overlay')) top.classList.remove('show'); else if (top.parentNode) top.parentNode.removeChild(top);
        }, 60);
        return;
      }
      if (typeof window.mobileBack === 'function' && window.mobileBack()) return;   /* phone screens */
      var act = document.querySelector('.section.active'), sec = act && act.id ? act.id.replace(/^sec-/, '') : 'dash';
      if (sec !== 'dash' && typeof go === 'function' && typeof window.mobileBack !== 'function') { go('dash'); return; }
      N('App', 'minimizeApp').catch(function () {});
    }
    try { CAP.addListener('App', 'backButton', function () { try { _back(); } catch (e) {} }); } catch (e) {}

    /* ---------------- coming back to the app ---------------- */
    try {
      CAP.addListener('App', 'resume', function () {
        try {
          var c = (typeof autoLockCfg === 'function') ? autoLockCfg() : { mins: 10 };
          if (c.mins && typeof isLocked === 'function' && isLocked() && typeof lockNow === 'function') {
            var cu = null; try { cu = currentUser; } catch (e) {}
            if (cu && Date.now() - (window._lastActivity || 0) > c.mins * 60000) { try { logAudit('Auto-Locked', 'phone app was in the background'); } catch (e) {} lockNow(); }
          }
        } catch (e) {}
        try { if (typeof cloudPullNow === 'function') cloudPullNow(); } catch (e) {}
        try { if (typeof kvSyncNow === 'function') kvSyncNow(); } catch (e) {}
        _checkUpdate(false);
      });
    } catch (e) {}

    /* ---------------- bottom bar ---------------- */
    var TABS = [
      { sec: 'dash', label: 'Home', ic: '<path d="M3 11l9-7 9 7"/><path d="M5 10v10h14V10"/>' },
      { sec: 'cust', label: 'Customers', ic: '<circle cx="9" cy="8" r="3.2"/><path d="M3.5 20c.6-3.4 2.9-5.2 5.5-5.2s4.9 1.8 5.5 5.2"/><path d="M16 5.5a3 3 0 0 1 0 5.6M18 14.6c1.6.7 2.6 2.4 2.9 5.4"/>' },
      { sec: 'pay', label: 'Payments', ic: '<rect x="3" y="6" width="18" height="13" rx="2"/><path d="M3 10h18M7 15h4"/>' },
      { sec: 'reports', label: 'Reports', ic: '<path d="M5 20V10M12 20V4M19 20v-7"/>' },
      { sec: '_menu', label: 'More', ic: '<path d="M4 7h16M4 12h16M4 17h16"/>' }
    ];
    function _bar() {
      if ($id('seBottomBar')) return;
      var nav = document.createElement('nav'); nav.id = 'seBottomBar'; nav.setAttribute('aria-label', 'Main');
      nav.innerHTML = TABS.map(function (t) {
        return '<button type="button" data-sec="' + t.sec + '"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' + t.ic + '</svg><span>' + t.label + '</span></button>';
      }).join('');
      nav.addEventListener('click', function (e) {
        var b = e.target.closest('button'); if (!b) return;
        var s = b.getAttribute('data-sec');
        if (typeof window.mobileNav === 'function') { var ap = document.querySelector('.app'); if (ap) ap.classList.remove('nav-open'); window.mobileNav(s); return; }   /* phone screens (48-mobile-ui.js) */
        if (s === '_menu') { if (typeof toggleSidebar === 'function') toggleSidebar(); return; }
        var app = document.querySelector('.app'); if (app) app.classList.remove('nav-open');
        if (typeof go === 'function') go(s);
      });
      document.body.appendChild(nav);
      _mark();
      try {
        var mo = new MutationObserver(_mark);
        Array.prototype.forEach.call(document.querySelectorAll('.section'), function (s) { mo.observe(s, { attributes: true, attributeFilter: ['class'] }); });
      } catch (e) {}
    }
    function _mark() {
      var act = document.querySelector('.section.active'), sec = act && act.id ? act.id.replace(/^sec-/, '') : '';
      if (typeof window.mobileCurrentTab === 'function') sec = window.mobileCurrentTab();
      Array.prototype.forEach.call(document.querySelectorAll('#seBottomBar button'), function (b) { b.classList.toggle('on', b.getAttribute('data-sec') === sec); });
    }
    /* keyboard up: give the screen to the form */
    document.addEventListener('focusin', function (e) { var t = e.target; if (t && /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) && !/^(checkbox|radio|button|submit|file|date|month)$/i.test(t.type || '')) document.documentElement.classList.add('kb-open'); });
    document.addEventListener('focusout', function () { setTimeout(function () { var a = document.activeElement; if (!a || !/^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)) document.documentElement.classList.remove('kb-open'); }, 120); });

    /* ---------------- new version on GitHub ---------------- */
    function _newer(a, b) { var x = String(a).replace(/^v/, '').split('.'), y = String(b).replace(/^v/, '').split('.'); for (var i = 0; i < 3; i++) { var d = (parseInt(x[i], 10) || 0) - (parseInt(y[i], 10) || 0); if (d) return d > 0; } return false; }
    function _checkUpdate(force) {
      var KEY = 'shivam_apkcheck_v1', st = {};
      try { st = JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch (e) { st = {}; }
      if (!force && st.at && Date.now() - st.at < 12 * 3600000) { if (st.ver && _newer(st.ver, APP_VER) && st.url && st.skip !== st.ver) _offer(st.ver, st.url); return; }
      fetch(RELEASES, { headers: { 'Accept': 'application/vnd.github+json' } }).then(function (r) { return r.ok ? r.json() : null; }).then(function (j) {
        if (!j || !j.tag_name) return;
        var a = (j.assets || []).filter(function (x) { return /\.apk$/i.test(x.name || ''); })[0];
        st.at = Date.now(); st.ver = String(j.tag_name).replace(/^v/, ''); st.url = a ? a.browser_download_url : '';
        try { localStorage.setItem(KEY, JSON.stringify(st)); } catch (e) {}
        if (st.url && _newer(st.ver, APP_VER) && st.skip !== st.ver) _offer(st.ver, st.url);
      }).catch(function () {});
    }
    function _offer(ver, url) {
      if ($id('seApkUpd')) return;
      var d = document.createElement('div'); d.id = 'seApkUpd';
      d.innerHTML = '<span>Version ' + String(ver).replace(/[^\d.]/g, '') + ' of the app is ready.</span><button type="button" data-a="get">Download</button><button type="button" data-a="later" aria-label="Later">\u2715</button>';
      d.addEventListener('click', function (e) {
        var b = e.target.closest('button'); if (!b) return;
        if (b.getAttribute('data-a') === 'get') { window.nativeOpenExternal(url); T('Downloading \u2014 open the file when it finishes and tap Install', 6000); }
        else { try { var st = JSON.parse(localStorage.getItem('shivam_apkcheck_v1') || '{}') || {}; st.skip = ver; localStorage.setItem('shivam_apkcheck_v1', JSON.stringify(st)); } catch (x) {} }
        d.parentNode && d.parentNode.removeChild(d);
      });
      document.body.appendChild(d);
    }
    window.checkAndroidUpdate = function () { _checkUpdate(true); };

    function _boot() {
      _bar(); _bioWords();
      try { var ls = $id('lockScreen'); if (ls && ls.classList.contains('show') && typeof maybeTouch === 'function') maybeTouch(); } catch (e) {}
      setTimeout(function () { _checkUpdate(false); }, 8000);
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', _boot); else _boot();
  })();
