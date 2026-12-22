// Phone screens (Android app): Home, Customers, one customer, one loan,
// Payments, the record-payment sheet, the loan form as steps, More, back
// button. Every save goes through the app's own functions — checked here by
// comparing with the same payment recorded through the Payments tab.
// Also checks the computer app is untouched.
const { chromium } = require('playwright');
const path = require('path');
const URL_ = 'file://' + path.resolve(__dirname, '..', 'index.html');
let fails = 0;
function chk(label, got, want) {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) fails++;
  console.log((ok ? 'PASS  ' : 'FAIL  ') + label + (ok ? '' : '\n        got  ' + JSON.stringify(got) + '\n        want ' + JSON.stringify(want)));
}
const SEED = () => {
  const T = todayISO();
  const mk = (id, name, acno, P, age, paid, extra) => {
    const n = 12, r = 2.5, tint = Math.round(P * r / 100 * n), tpay = P + tint, emi = Math.round(tpay / n), disb = repAddMonths(T, -age);
    const payments = []; for (let k = 1; k <= paid; k++) payments.push({ pid: id + k, date: repAddMonths(disb, k), mode: 'Cash', amount: emi, status: 'Cleared' });
    return Object.assign({ id, name, acno, phone: '98390000' + id.slice(-2), addr: 'Gomti Nagar, Lucknow', principal: P, rate: r, tenure: n, tint, tpay, emi, disb, payments, charges: [], status: 'Active', type: 'Personal' }, extra || {});
  };
  loans.splice(0, loans.length,
    mk('L01', 'Mohd. Irfan', 'SE-2627-0014', 150000, 5, 2),
    mk('L02', 'Sita Devi', 'SE-2627-0013', 100000, 2, 2),
    mk('L03', 'Vikash Kumar Singh', 'SE-2627-0011', 75000, 6, 6, { phone: '9839000003', gname: 'Anil Singh', gphone: '9839022211' }),
    mk('L04', 'Vikash Kumar Singh', 'SE-2627-0019', 75000, 3, 3, { phone: '9839000003' }),
    mk('L05', 'Ajeet Kumar Srivastava', '16272', 60000, 14, 12));
  recomputeAll();
};

(async () => {
  const b = await chromium.launch();

  /* ---- computer: nothing of this exists ---- */
  let p = await b.newPage({ viewport: { width: 1400, height: 900 } });
  let errs = []; p.on('pageerror', (e) => errs.push(String(e)));
  await p.goto(URL_, { waitUntil: 'load' }); await p.waitForTimeout(500);
  let d = await p.evaluate(() => [!!document.getElementById('mApp'), document.documentElement.classList.contains('m-on'), mobileUiOn(), typeof window.mobileNav, getComputedStyle(document.querySelector('.app')).display !== 'none', !!document.getElementById('mStepNext')]);
  chk('computer: no phone screens, desktop app shown, loan form unchanged', d, [false, false, false, 'undefined', true, false]);
  chk('computer: no JS errors', errs, []);
  await p.close();

  /* ---- phone ---- */
  const ctx = await b.newContext({ viewport: { width: 412, height: 880 }, isMobile: true, hasTouch: true });
  p = await ctx.newPage(); errs = []; p.on('pageerror', (e) => errs.push(String(e)));
  await p.addInitScript(() => { window.__calls = []; window.__ls = {}; window.Capacitor = { getPlatform: () => 'android', nativePromise: (a, m, o) => { window.__calls.push([a, m, o]); return Promise.resolve({}); }, addListener: (pl, e, cb) => { (window.__ls[pl + ':' + e] = window.__ls[pl + ':' + e] || []).push(cb); return { remove() {} }; } }; });
  await p.goto(URL_, { waitUntil: 'load' }); await p.waitForTimeout(600);
  await p.evaluate((seed) => { window.confirm = () => true; window.alert = () => {}; currentUser = { user: 'admin', name: 'Owner', role: 'admin' }; hideLock(); applyRole(); try { document.getElementById('cloudSignIn').remove(); } catch (e) {} eval('(' + seed + ')')(); refreshActiveView(); }, SEED.toString());

  d = await p.evaluate(() => ({
    on: document.documentElement.classList.contains('m-on'), appHidden: getComputedStyle(document.querySelector('.app')).display === 'none',
    title: document.querySelector('#mApp .m-title').textContent, tiles: [...document.querySelectorAll('#mApp .m-tile .l')].map((x) => x.textContent),
    att: [...document.querySelectorAll('#mApp .m-list .m-li .m-nm')].map((x) => x.textContent), bar: [...document.querySelectorAll('#seBottomBar button')].map((x) => x.textContent), barOn: document.querySelector('#seBottomBar button.on').getAttribute('data-sec')
  }));
  chk('home: phone screen on, computer layout hidden', [d.on, d.appHidden, /^Good (morning|afternoon|evening)$/.test(d.title)], [true, true, true]);
  chk('home: four tiles', d.tiles, ['Overdue', 'Due this week', 'Cheques to present', 'Charges to apply']);
  chk('home: overdue borrowers listed', d.att.indexOf('Mohd. Irfan') >= 0, true);
  chk('bottom bar', [d.bar, d.barOn], [['Home', 'Customers', 'Payments', 'Reports', 'More'], 'dash']);

  /* customers: one list, overdue first, search, filter */
  d = await p.evaluate(async () => {
    document.querySelector('#seBottomBar button[data-sec="cust"]').click();
    const names = () => [...document.querySelectorAll('#mList .m-li .m-nm')].map((x) => x.textContent);
    const r = { all: names(), pills: [...document.querySelectorAll('#mList .m-pill')].map((x) => x.textContent) };
    const q = document.getElementById('mQ'); q.value = 'vikash'; q.dispatchEvent(new Event('input', { bubbles: true }));
    r.search = names(); q.value = ''; q.dispatchEvent(new Event('input', { bubbles: true }));
    document.querySelector('#mApp .m-chip[data-f="closed"]').click(); r.closed = names();
    document.querySelector('#mApp .m-chip[data-f="all"]').click();
    return r;
  });
  chk('customers: one row per customer, overdue first', [d.all.length, d.all[0], d.pills[0].indexOf('Overdue') === 0], [4, 'Mohd. Irfan', true]);
  chk('customers: search and Closed filter', [d.search, d.closed], [['Vikash Kumar Singh'], ['Ajeet Kumar Srivastava']]);

  /* one customer → one loan */
  d = await p.evaluate(() => {
    const row = [...document.querySelectorAll('#mList .m-li')].find((x) => /Vikash/.test(x.textContent)); row.click();
    const r = { name: document.querySelector('.m-phead .nm').textContent, loans: [...document.querySelectorAll('.m-lc .ac')].map((x) => x.textContent), out: document.querySelector('.m-strip b').textContent,
      prog: document.querySelector('.m-lc[data-id="L03"] .pbt span').textContent, guar: /Anil Singh/.test(document.getElementById('mScr').textContent) };
    document.querySelector('.m-lc[data-id="L03"]').click();
    r.loanTitle = document.querySelector('#mApp .m-title').textContent; r.big = document.querySelector('.m-big').textContent;
    r.btn = !!document.querySelector('.m-btn[data-a="pay"]');
    return r;
  });
  chk('customer: both loans, total outstanding, EMIs paid, guarantor', [d.name, d.loans.sort(), d.out, d.prog, d.guar], ['Vikash Kumar Singh', ['SE-2627-0011', 'SE-2627-0019'], '₹1,21,875', '6 of 12 EMIs paid', true]);
  chk('loan: A/C, amount left, Record payment', [d.loanTitle, d.big, d.btn], ['SE-2627-0011', '₹48,750', true]);

  /* record a payment through the sheet (UPI) — saved by recordPayTab */
  d = await p.evaluate(async () => {
    const l = loans.find((x) => x.id === 'L03'), n0 = l.payments.length;
    document.querySelector('.m-btn[data-a="pay"]').click();
    const amt0 = document.getElementById('mPAmt').value;
    document.querySelector('#mPMode span[data-m="UPI"]').click();
    document.getElementById('mPRef').value = 'UTR998877';
    document.querySelector('[data-a="paysave"]').click();
    await new Promise((r) => setTimeout(r, 100));
    const p = l.payments[l.payments.length - 1];
    return { amt0, added: l.payments.length - n0, p: [p.amount, p.mode, p.via, p.ref, p.status, !!p.pid], out: l.outstanding, sheet: document.getElementById('mSheet').classList.contains('show'), big: document.querySelector('.m-big').textContent };
  });
  chk('pay sheet: EMI filled in', d.amt0, '8125');
  chk('pay sheet: saved like the Payments tab (Online · UPI · ref)', [d.added, d.p], [1, [8125, 'Online', 'UPI', 'UTR998877', 'Cleared', true]]);
  chk('pay sheet: closes, loan screen shows the new balance', [d.sheet, d.out, d.big], [false, 40625, '₹40,625']);

  /* interest-only chip */
  await p.waitForTimeout(500);   // recordPayTab's own double-tap guard
  d = await p.evaluate(async () => {
    const l = loans.find((x) => x.id === 'L02'), n0 = l.payments.length;
    mobileNav('cust'); [...document.querySelectorAll('#mList .m-li')].find((x) => /Sita/.test(x.textContent)).click(); document.querySelector('.m-lc').click();
    document.querySelector('.m-btn[data-a="pay"]').click();
    document.querySelector('#mPKind span[data-k="int"]').click();
    const v = document.getElementById('mPAmt').value;
    document.querySelector('[data-a="paysave"]').click(); await new Promise((r) => setTimeout(r, 80));
    const p = l.payments[l.payments.length - 1];
    return [v, l.payments.length - n0, !!p.intOnly, p.type];
  });
  chk('pay sheet: interest-only payment tagged like the Payments tab', d, ['2500', 1, true, 'Interest']);

  /* back button: loan → customer → list → home → minimise */
  d = await p.evaluate(() => {
    const back = () => { try { document.getElementById('cloudSignIn').remove(); } catch (e) {} window.__ls['App:backButton'][0](); };   // the cloud sign-in card (no session in tests) would take the back press
    const where = () => (document.querySelector('.m-phead') ? 'customer' : (document.getElementById('mList') ? 'list' : (document.querySelector('.m-big') ? 'loan' : document.querySelector('#mApp .m-title').textContent)));
    const r = [where()]; back(); r.push(where()); back(); r.push(where()); back(); r.push(/^Good/.test(where()) ? 'home' : where());
    window.__calls.length = 0; back(); r.push(window.__calls.some((x) => x[1] === 'minimizeApp'));
    return r;
  });
  chk('back: loan → customer → list → home → minimise', d, ['loan', 'customer', 'list', 'home', true]);

  /* the loan form as steps, saved by saveLoan */
  d = await p.evaluate(async () => {
    const n0 = loans.length;
    document.querySelector('#mApp [data-a="newloan"]').click();
    await new Promise((r1) => setTimeout(r1, 30));
    const r = { open: document.getElementById('loanOverlay').classList.contains('show'), step1: document.querySelector('#loanTabs .loan-tab.active').getAttribute('data-ltab'), back: getComputedStyle(document.getElementById('mStepBack')).visibility };
    const set = (id, v) => { const e = document.getElementById(id); e.value = v; e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); };
    set('m_name', 'Test Phone Borrower'); set('m_phone', '9839011111'); set('m_addr', 'Aliganj, Lucknow');
    document.getElementById('mStepNext').click();
    r.step2 = document.querySelector('#loanTabs .loan-tab.active').getAttribute('data-ltab');
    set('m_principal', '120000'); set('m_rate', '2'); set('m_tenure', '12');
    try { recalc(); } catch (e) {}
    r.emi = document.getElementById('sum_emi').textContent;
    await saveLoan(); await new Promise((r2) => setTimeout(r2, 200));
    const nl = loans.find((x) => x.name === 'Test Phone Borrower');
    r.saved = [loans.length - n0, nl && nl.tint, nl && nl.tpay, nl && nl.emi];
    r.closed = !document.getElementById('loanOverlay').classList.contains('show');
    return r;
  });
  chk('loan form: opens as steps, Back hidden on step 1, Next goes to Loan Terms', [d.open, d.step1, d.back, d.step2], [true, 'borrower', 'hidden', 'terms']);
  chk('loan form: saved by the existing form (flat: 1,20,000 × 2% × 12)', [d.emi, d.saved, d.closed], ['₹12,400', [1, 28800, 148800, 12400], true]);

  /* More → a computer screen, Home brings the phone screens back */
  d = await p.evaluate(async () => {
    const tick = () => new Promise((r1) => setTimeout(r1, 30));
    document.querySelector('#seBottomBar button[data-sec="_menu"]').click();
    const items = [...document.querySelectorAll('#mSheet .m-li .m-nm')].map((x) => x.textContent);
    document.querySelector('#mSheet .m-li[data-s="defaults"]').click();
    const desk = [document.documentElement.classList.contains('m-on'), document.querySelector('.section.active').id, getComputedStyle(document.querySelector('.app')).display !== 'none', document.querySelector('#seBottomBar button.on').getAttribute('data-sec')];
    try { document.getElementById('cloudSignIn').remove(); } catch (e) {}
    window.__ls['App:backButton'][0]();
    const back = [document.documentElement.classList.contains('m-on')];
    certFromLoan('L03'); await tick();
    const cert = [document.documentElement.classList.contains('m-on'), document.querySelector('.section.active').id];
    document.querySelector('#seBottomBar button[data-sec="dash"]').click();
    return { items, desk, back, cert, home: document.documentElement.classList.contains('m-on') };
  });
  chk('more: lists the other screens', d.items.indexOf('Default notices') >= 0 && d.items.indexOf('Administration') >= 0, true);
  chk('more → Default notices shows the computer screen', d.desk, [false, 'sec-defaults', true, '_menu']);
  chk('back from a computer screen returns to the phone screens', d.back, [true]);
  chk('No dues certificate (from a loan) opens its screen', d.cert, [false, 'sec-cert']);
  chk('Home brings the phone screens back', d.home, true);

  /* a change from the other device redraws the open screen */
  d = await p.evaluate(() => {
    mobileNav('cust');
    loans.find((x) => x.id === 'L01').name = 'Mohd. Irfan Khan'; recomputeAll(); refreshActiveView();
    return [...document.querySelectorAll('#mList .m-nm')].map((x) => x.textContent).indexOf('Mohd. Irfan Khan') >= 0;
  });
  chk('sync: list redrawn after a change', d, true);

  /* a hidden toast must not swallow taps on the bottom bar */
  d = await p.evaluate(async () => {
    toast('Payment recorded for a borrower with a fairly long name — check'); await new Promise((r) => setTimeout(r, 4200));
    return ['cust', 'pay', 'reports'].map((s) => { const b = document.querySelector('#seBottomBar button[data-sec="' + s + '"]'), r = b.getBoundingClientRect(); const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return !!(hit && b.contains(hit)); });
  });
  chk('bottom bar: Customers / Payments / Reports receive taps after a toast', d, [true, true, true]);

  /* the lock screen fits the phone: one column, Show inside the password box */
  d = await p.evaluate(() => {
    showLock(); const cs = document.getElementById('cloudSignIn'); if (cs) cs.remove();
    const f = document.getElementById('lockPass').closest('.auth-field').getBoundingClientRect(), e = document.getElementById('pwToggle').getBoundingClientRect();
    const card = document.getElementById('authCard').getBoundingClientRect();
    const r = [e.right <= f.right + 0.5, Math.round(card.width) === window.innerWidth, getComputedStyle(document.querySelector('#lockScreen .auth-mark')).display];
    hideLock(); return r;
  });
  chk('lock screen: Show inside the box, full-width card, no second logo', d, [true, true, 'none']);

  /* printing the screens never prints the phone layout */
  await p.emulateMedia({ media: 'print' });
  d = await p.evaluate(() => [getComputedStyle(document.getElementById('mApp')).display, getComputedStyle(document.getElementById('seBottomBar')).display]);
  chk('print: phone screens and bar hidden', d, ['none', 'none']);
  await p.emulateMedia({ media: 'screen' });

  chk('phone: no JS errors', errs, []);
  await b.close();
  console.log(fails ? '\n' + fails + ' CHECK(S) FAILED' : '\nALL PHONE-SCREEN CHECKS PASS');
  process.exitCode = fails ? 1 : 0;
})();
