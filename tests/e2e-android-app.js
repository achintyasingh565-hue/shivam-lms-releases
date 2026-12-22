// The Android phone app: the same index.html inside a WebView, with
// window.Capacitor present. Here Capacitor is a stand-in that records every
// native call. Checks the desktop is untouched, then on "Android": printing,
// downloads -> share sheet, WhatsApp / SMS links, back button, fingerprint,
// Administrator-only sign-in, bottom bar, update offer.
const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');
const { execFileSync } = require('child_process');
const URL_ = 'file://' + path.resolve(__dirname, '..', 'index.html');
const WWW = fs.mkdtempSync(path.join(require('os').tmpdir(), 'shivam-www-'));
const APP_URL = 'https://localhost/index.html';
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.json': 'application/json', '.mjs': 'text/javascript' };
let fails = 0;
function chk(label, got, want) {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) fails++;
  console.log((ok ? 'PASS  ' : 'FAIL  ') + label + (ok ? '' : '\n        got  ' + JSON.stringify(got) + '\n        want ' + JSON.stringify(want)));
}
const STUB = () => {
  window.__calls = []; window.__ls = {};
  window.Capacitor = {
    getPlatform: () => 'android', isNativePlatform: () => true,
    nativePromise: (p, m, o) => {
      window.__calls.push([p, m, o]);
      if (p === 'NativeBiometric' && m === 'isAvailable') return Promise.resolve({ isAvailable: true });
      if (p === 'NativeBiometric' && m === 'verifyIdentity') return window.__bioFail ? Promise.reject(new Error('no')) : Promise.resolve({});
      if (p === 'Filesystem' && m === 'writeFile') return Promise.resolve({ uri: 'file:///cache/' + o.path });
      return Promise.resolve({});
    },
    addListener: (p, e, cb) => { (window.__ls[p + ':' + e] = window.__ls[p + ':' + e] || []).push(cb); return { remove() {} }; }
  };
};

(async () => {
  const b = await chromium.launch();

  /* ---- desktop: nothing changes ---- */
  let p = await b.newPage({ viewport: { width: 1400, height: 900 } });
  let errs = []; p.on('pageerror', (e) => errs.push(String(e)));
  await p.goto(URL_, { waitUntil: 'load' }); await p.waitForTimeout(600);
  let d = await p.evaluate(() => ({
    android: window.isAndroidApp(), cls: document.documentElement.classList.contains('is-android'),
    bar: !!document.getElementById('seBottomBar'), npf: typeof window.nativePrintFrame, api: typeof window.electronAPI,
    printNative: /\[native code\]/.test(String(window.print))
  }));
  chk('desktop: not Android, no bar, no shims, print untouched', d, { android: false, cls: false, bar: false, npf: 'undefined', api: 'undefined', printNative: true });
  chk('desktop: no JS errors', errs, []);
  await p.close();

  /* ---- Android ---- */
  const ctx = await b.newContext({ viewport: { width: 412, height: 880 }, deviceScaleFactor: 2.625, isMobile: true, hasTouch: true });
  execFileSync(process.execPath, [path.resolve(__dirname, '..', 'mobile', 'prepare-web.js'), '--out', WWW], { stdio: 'ignore' });
  chk('android copy: CSP lets the phone read its own files and GitHub releases', /<meta http-equiv="Content-Security-Policy" content="[^"]*connect-src [^;"]*'self' blob: data: https:\/\/api\.github\.com/.test(fs.readFileSync(path.join(WWW, 'index.html'), 'utf8')), true);
  await ctx.route('https://localhost/**', (r) => {
    const f = path.join(WWW, decodeURIComponent(new URL(r.request().url()).pathname));
    if (!f.startsWith(WWW) || !fs.existsSync(f)) return r.fulfill({ status: 404, body: '' });
    r.fulfill({ status: 200, contentType: MIME[path.extname(f)] || 'application/octet-stream', body: fs.readFileSync(f) });
  });
  p = await ctx.newPage(); errs = []; p.on('pageerror', (e) => errs.push(String(e)));
  await p.addInitScript(STUB);
  await p.goto(APP_URL, { waitUntil: 'load' }); await p.waitForTimeout(800);

  d = await p.evaluate(() => ({
    android: window.isAndroidApp(), cls: document.documentElement.classList.contains('is-android'),
    bar: [...document.querySelectorAll('#seBottomBar button')].map((x) => x.textContent),
    listeners: Object.keys(window.__ls).sort(),
    touchBtn: document.getElementById('touchBtn') ? document.getElementById('touchBtn').textContent.trim() : '',
    touchRow: document.getElementById('touchRow') ? document.getElementById('touchRow').textContent.trim() : ''
  }));
  chk('android: detected, bottom bar Home/Customers/Payments/Reports/More', [d.android, d.cls, d.bar], [true, true, ['Home', 'Customers', 'Payments', 'Reports', 'More']]);
  chk('android: back button + resume listeners', d.listeners, ['App:backButton', 'App:resume']);
  chk('android: fingerprint wording', [d.touchBtn, d.touchRow], ['Use fingerprint', 'Allow fingerprint unlock (this phone)']);

  /* Administrator only: a staff account is refused on the phone */
  d = await p.evaluate(async () => {
    const h = await makeHash('pass1234');
    saveUsers([{ user: 'admin', name: 'Owner', role: 'admin', hash: h }, { user: 'ram', name: 'Ram', role: 'staff', hash: h }]);
    setAuthMode('login'); showLock();
    document.getElementById('lockUser').value = 'ram'; document.getElementById('lockPass').value = 'pass1234';
    await tryUnlock();
    const staff = [document.getElementById('lockScreen').classList.contains('show'), document.getElementById('lockErr').textContent, currentUser ? currentUser.user : null];
    document.getElementById('lockUser').value = 'admin'; document.getElementById('lockPass').value = 'pass1234';
    await tryUnlock();
    const admin = [document.getElementById('lockScreen').classList.contains('show'), currentUser ? currentUser.user : null, document.body.classList.contains('unlocked')];
    return { staff, admin };
  });
  chk('android: staff refused', d.staff, [true, 'The phone app is for the Administrator only.', null]);
  chk('android: admin signs in', d.admin, [false, 'admin', true]);
  try { await p.evaluate(() => { const c = document.getElementById('cloudSignIn'); if (c) c.remove(); }); } catch (e) {}

  /* fingerprint unlock through the Touch ID path */
  d = await p.evaluate(async () => {
    const c = lockCfg() || {}; c.touch = true; saveLockCfg(c);
    lockNow(); await new Promise((r) => setTimeout(r, 50));
    const ok1 = await window.electronAPI.canTouchID();
    await touchUnlock();
    return [ok1, document.getElementById('lockScreen').classList.contains('show'), currentUser && currentUser.role, window.__calls.some((x) => x[0] === 'NativeBiometric' && x[1] === 'verifyIdentity')];
  });
  chk('android: fingerprint unlocks as the Administrator', d, [true, false, 'admin', true]);

  /* printing: main window and a document frame */
  d = await p.evaluate(async () => {
    window.__calls.length = 0;
    let after = 0; window.addEventListener('afterprint', () => after++);
    document.title = 'Ravi_SE-0040_Receipt'; window.print();
    await new Promise((r) => setTimeout(r, 30));
    const f = document.createElement('iframe'); document.body.appendChild(f);
    f.contentDocument.open(); f.contentDocument.write('<html><head><title>Invoice SE/26-27/0004</title></head><body><img src="src/assets/emblem.png"><p>Tax invoice</p></body></html>'); f.contentDocument.close();
    printFrameWin(f.contentWindow);
    await new Promise((r) => setTimeout(r, 400));
    const pw = window.__calls.find((x) => x[1] === 'printWebView'), ph = window.__calls.find((x) => x[1] === 'printHtml');
    return [pw && pw[2].name, after, ph && ph[2].name, ph && /Tax invoice/.test(ph[2].html), ph && /<img src="data:image\/png;base64,/.test(ph[2].html)];
  });
  chk('android: print -> Android print screen (page + frame, picture inlined)', d, ['Ravi_SE-0040_Receipt', 1, 'Invoice SE/26-27/0004', true, true]);

  /* downloads: a CSV export goes to the share sheet */
  d = await p.evaluate(async () => {
    window.__calls.length = 0;
    const blob = new Blob(['a,b\n1,2'], { type: 'text/csv' });
    const u = URL.createObjectURL(blob); const a = document.createElement('a'); a.href = u; a.download = 'Shivam_Report.csv'; a.click(); URL.revokeObjectURL(u);
    await new Promise((r) => setTimeout(r, 300));
    const w = window.__calls.find((x) => x[0] === 'Filesystem'), s = window.__calls.find((x) => x[0] === 'Share');
    return [w && w[2].path, w && atob(w[2].data), w && w[2].directory, s && s[2].files[0]];
  });
  chk('android: download -> file + share sheet', d, ['exports/Shivam_Report.csv', 'a,b\n1,2', 'CACHE', 'file:///cache/exports/Shivam_Report.csv']);

  /* WhatsApp / SMS links leave the app */
  d = await p.evaluate(() => {
    const got = []; window.nativeOpenExternal = (u) => got.push(u);
    window.open('https://wa.me/919838100001?text=Hi', '_blank');
    window.open('sms:+919838100001&body=Hello', '_blank');
    return got;
  });
  chk('android: wa.me / sms open outside the app (sms uses ?body=)', d, ['https://wa.me/919838100001?text=Hi', 'sms:+919838100001?body=Hello']);

  /* back button: closes the open sheet, then goes Home, then minimises */
  d = await p.evaluate(async () => {
    const back = () => window.__ls['App:backButton'][0]();
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    window.__calls.length = 0;
    go('pay'); openLoan(); await wait(50);
    const open1 = document.getElementById('loanOverlay').classList.contains('show');
    back(); await wait(150);
    const closed = !document.getElementById('loanOverlay').classList.contains('show');
    const secAfterClose = document.querySelector('.section.active').id;
    back(); await wait(50);
    const home = document.documentElement.classList.contains('m-on') && /^Good/.test(document.querySelector('#mApp .m-title').textContent);
    back(); await wait(50);
    return [open1, closed, secAfterClose, home, window.__calls.some((x) => x[1] === 'minimizeApp')];
  });
  chk('android: back closes the form -> phone Home -> minimise', d, [true, true, 'sec-pay', true, true]);

  /* bottom bar navigates and marks the current tab */
  d = await p.evaluate(async () => {
    document.querySelector('#seBottomBar button[data-sec="reports"]').click(); await new Promise((r) => setTimeout(r, 60));
    return [document.querySelector('.section.active').id, document.querySelector('#seBottomBar button.on').getAttribute('data-sec')];
  });
  chk('android: bottom bar -> Reports', d, ['sec-reports', 'reports']);

  /* update offer from GitHub Releases */
  await ctx.route('https://api.github.com/**', (r) => r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ tag_name: 'v99.0.0', assets: [{ name: 'Shivam-Enterprises-LMS-99.0.0.apk', browser_download_url: 'https://github.com/x/y.apk' }] }) }));
  d = await p.evaluate(async () => { checkAndroidUpdate(); await new Promise((r) => setTimeout(r, 400)); const e = document.getElementById('seApkUpd'); return e ? e.textContent : ''; });
  chk('android: newer APK offered', /Version 99\.0\.0 of the app is ready\./.test(d), true);

  chk('android: no JS errors', errs, []);
  await b.close();
  console.log(fails ? '\n' + fails + ' CHECK(S) FAILED' : '\nALL ANDROID-APP CHECKS PASS');
  process.exitCode = fails ? 1 : 0;
})();
