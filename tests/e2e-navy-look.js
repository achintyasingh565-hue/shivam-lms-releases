// v3: the Navy look. What must hold: it can never reach a printed page, the
// figures it shows are the app's own, "after this payment" tells the truth,
// nothing that could be done before is missing, customer lists go by name, and
// the phone app never gets the computer look.
const { chromium } = require('playwright');
const path = require('path'), fs = require('fs');
const root = path.join(__dirname, '..'), URL_ = 'file://' + path.join(root, 'index.html');
let fails = 0;
function chk(label, got, want) { const ok = JSON.stringify(got) === JSON.stringify(want); if (!ok) fails++; console.log((ok ? 'PASS  ' : 'FAIL  ') + label + (ok ? '' : '\n        got  ' + JSON.stringify(got) + '\n        want ' + JSON.stringify(want))); }

const css = fs.readFileSync(path.join(root, 'src/styles/11-navy.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').trim();
let depth = 0, end = -1; for (let i = 0; i < css.length; i++) { if (css[i] === '{') depth++; else if (css[i] === '}' && --depth === 0) { end = i; break; } }
chk('the whole stylesheet is inside one @media screen', [/^@media screen\{/.test(css), end], [true, css.length - 1]);
chk('and its link says media="screen"', /<link id="navyLook"[^>]*media="screen"/.test(fs.readFileSync(path.join(root, 'index.html'), 'utf8')), true);

const helpers = () => { window.alert = () => {}; window.confirm = () => true; currentUser = { user: 'admin', name: 'Owner', role: 'admin' }; hideLock(); document.querySelectorAll('#cloudSignIn').forEach((x) => x.remove());
  window.mk = (o) => { const P = o.P || 100000, n = o.n || 12, t = calcLoanTotals(P, 2, n), T = todayISO(), d = repAddMonths(addDaysISO(T, -3), -(o.age || 1)); const l = Object.assign({ id: 'L' + o.k, name: 'Cust ' + o.k, acno: 'AC' + o.k, phone: '90000000' + String(10 + o.k), addr: 'Lucknow', type: 'Personal', principal: P, rate: 2, tenure: n, disb: d, due: repAddMonths(d, 1), status: 'Active', payments: [], charges: [] }, t, o.io ? { interestOnly: true, tenure: 0, tint: 0, tpay: P, emi: P * 0.02 } : {}, o.x || {}); for (let i = 1; i <= (o.paid || 0); i++) l.payments.push({ date: repAddMonths(d, i), amount: l.emi, mode: 'Cash', status: 'Cleared' }); return l; }; };

(async () => {
  const b = await chromium.launch(); const errs = [];
  let p = await b.newPage({ viewport: { width: 1440, height: 900 } }); p.on('pageerror', (e) => errs.push(String(e)));
  await p.goto(URL_, { waitUntil: 'load' }); await p.waitForTimeout(400); await p.evaluate(helpers);

  /* ---- customer lists go by name ---- */
  let d = await p.evaluate(() => {
    const names = ['Mrs. Zara Khan', 'Mr. Bina Rai', 'M/S Om Traders', 'Mrs.Asha Devi', 'Chetan', 'Mr. Dev Pal', 'Shri Farid', 'Mrunal Shah'];
    loans.splice(0, loans.length, ...names.map((n, i) => mk({ k: i + 1, age: 4, paid: i % 5, x: { name: n } }))); recomputeAll();
    const want = ['Asha Devi', 'Bina Rai', 'Chetan', 'Dev Pal', 'Farid', 'Mrunal Shah', 'Om Traders', 'Zara Khan'], out = {};
    const read = (id) => [...document.getElementById(id).options].filter((o) => o.value).map((o) => o.textContent.replace(/\s*(\(|—|·).*$/, ''));
    go('pay'); out.payb_loan = read('payb_loan'); out.chg_loan = read('chg_loan'); openBulkEntry(); out.bulk = read('bulk_loan'); closeBulkEntry();
    go('cert'); out.loadLoan = read('loadLoan'); go('proposal'); out.loadProp = read('loadProp'); go('hpfile'); out.fileLoad = read('fileLoad'); go('defaults'); out.defPick = read('defPick'); go('loanfile'); out.nvLf = read('nvLf');
    go('reports'); setReportView('statement'); out.stLoan = read('stLoan'); setReportView('schedule'); out.scLoan = read('scLoan');
    const bad = Object.keys(out).filter((k) => JSON.stringify(out[k]) !== JSON.stringify(want)); go('cust');
    return { n: Object.keys(out).length, bad: bad.map((k) => k + ':' + out[k].join()), list: [...document.querySelectorAll('#custBody .nm')].map((x) => plainName(x.textContent.replace(/^\d+/, ''))).join() === want.join(), kept: loans[0].name };
  });
  chk('every customer dropdown is in name order (Mr. / Mrs. / M/S ignored)', [d.n, d.bad], [10, []]);
  chk('the customer list too; the title stays on the record', [d.list, d.kept], [true, 'Mrs. Zara Khan']);

  /* ---- "after this payment" = what recording it really does ---- */
  d = await p.evaluate(async () => {
    const kinds = [['on time EMI', { k: 1, age: 3, paid: 3 }, 1], ['all overdue', { k: 2, age: 6, paid: 3 }, 'od'], ['part of an EMI', { k: 3, age: 4, paid: 2 }, 0.4], ['two EMIs', { k: 4, age: 2, paid: 2 }, 2], ['interest only', { k: 5, age: 4, paid: 2 }, 'int'], ['byaj month', { k: 6, age: 4, paid: 2, io: true }, 1], ['byaj principal', { k: 7, age: 4, paid: 4, io: true }, 'prin'], ['pending cheque', { k: 8, age: 4, paid: 2 }, 'chq'], ['last payment', { k: 9, age: 12, paid: 11 }, 'all'], ['with charges', { k: 10, age: 5, paid: 2, x: { charges: [{ date: todayISO(), type: 'Late fee', amount: 500 }] } }, 1]];
    const bad = [];
    for (const [t, o, a] of kinds) {
      const l = mk(o); loans.splice(0, loans.length, l); recomputeAll(); const e = LK.emiOf(l), was = JSON.stringify(l);
      const p = { date: todayISO(), mode: a === 'chq' ? 'Cheque' : 'Cash', status: a === 'chq' ? 'Pending' : 'Cleared', amount: a === 'od' ? LK.overdueNow(l) : a === 'int' ? monthlyInterestOf(l) : a === 'prin' ? 40000 : a === 'all' ? l.outstanding : a === 'chq' ? e : Math.round(e * a) };
      if (a === 'int') { p.intOnly = true; p.type = 'Interest'; } if (a === 'prin') p.kind = 'principal';
      const r = LK.afterPay(l, p); if (JSON.stringify(l) !== was) bad.push(t + ': changed the loan');
      go('pay'); await new Promise((z) => setTimeout(z, 430)); $('payb_loan').value = l.id; payLoanPicked(); $('payb_amt').value = p.amount; $('payb_date').value = p.date; $('payb_mode').value = p.mode; $('payb_status').value = p.status; $('payb_intonly').checked = a === 'int'; $('payb_principal').checked = a === 'prin'; recordPayTab();
      const n = loans[0]; if (n.payments.length !== (o.paid || 0) + 1) bad.push(t + ': not recorded'); const now = { due: n.due || '', out: Number(n.outstanding), late: LK.overdueNow(n), st: autoStatus(n) }; if (JSON.stringify(now) !== JSON.stringify(r.to)) bad.push(t + ' ' + JSON.stringify([r.to, now]));
    }
    return bad;
  });
  chk('“after this payment” matches the ledger once saved, in 10 kinds of payment', d, []);

  /* ---- Home shows the dashboard's own figures; the side panel records a payment ---- */
  d = await p.evaluate(async () => {
    loans.splice(0, loans.length, mk({ k: 1, age: 5, paid: 2 }), mk({ k: 2, age: 3, paid: 3 }), mk({ k: 3, age: 4, paid: 4, io: true }), mk({ k: 4, n: 3, age: 3, paid: 3 })); recomputeAll(); go('dash');
    const st = [...document.querySelectorAll('#nvHome .nv-stat')].map((x) => x.textContent), K = {}; document.querySelectorAll('#kpiRow .kpi').forEach((k) => { K[k.querySelector('.k-lbl').textContent] = k.querySelector('.k-val').textContent; });
    const same = [st[1].indexOf(K['Overdue Amount']) >= 0, st[3].indexOf(K['Portfolio Value']) >= 0];
    document.querySelector('#nvHome [data-nv="pay"][data-id="L1"]').click(); const inPanel = !!document.querySelector('.nv-draw.show #payb_amt'), amt = Number($('payb_amt').value), od = LK.overdueNow(loans[0]);
    await new Promise((r) => setTimeout(r, 450)); document.querySelector('[data-nv="mode"][data-id="NEFT"]').click(); document.querySelector('.nv-draw .pay-actions .btn-primary').click();
    const x = loans[0].payments[loans[0].payments.length - 1];
    return { same, inPanel, amt: amt === od && od > 0, saved: [x.mode, x.via, x.amount === amt], shut: !document.querySelector('.nv-draw.show'), back: !!document.querySelector('#sec-pay #payb_amt'), gone: !document.querySelector('#nvHome [data-nv="pay"][data-id="L1"]') };
  });
  chk('Home: overdue and outstanding are the dashboard’s own figures', d.same, [true, true]);
  chk('Record payment from Home: filled in, saved the usual way, list updates', [d.inPanel, d.amt, d.saved, d.shut, d.back, d.gone], [true, true, ['Online', 'NEFT', true], true, true, true]);

  /* ---- nothing left behind ---- */
  d = await p.evaluate(() => {
    const miss = []; const has = (t, v) => { if (!v) miss.push(t); };
    ['globalSearch', 'cloudStatus', 'themeBtn', 'notifPop', 'lockTopBtn', 'pfName', 'recycleBtn', 'custCount', 'payb_rapid', 'payb_principal', 'chgScope', 'lateFeeRate', 'lateGraceDays', 'ovdIntRate', 'ovdFromDate', 'chg_type', 'payRegOverlay', 'chgRegOverlay', 'bulkOverlay', 'dnParties', 'autoRemToggles', 'safetyNudge'].forEach((i) => has('#' + i, document.getElementById(i)));
    has('14 reports', document.querySelectorAll('#repseg button[data-r]').length === 14); has('6 settings tabs', document.querySelectorAll('#admSeg button').length === 6);
    ['dash', 'cust', 'pay', 'messages', 'cert', 'defaults', 'loanfile', 'reports', 'backup'].forEach((s) => { go(s); has('page ' + s, document.getElementById('sec-' + s).classList.contains('active') && document.querySelector('#nav a.active').dataset.sec === s); });
    acOpenBorrower('L1'); const card = document.querySelector('.nv-loan[data-loan="L1"]'), acts = [...card.querySelectorAll('[data-nv]')].map((x) => x.dataset.nv);
    ['pay', 'sched', 'stmt', 'promise', 'lfile', 'welcome', 'cert', 'notice', 'restr', 'charge', 'edit', 'del'].forEach((a) => { if (a === 'notice' && !LK.overdueNow(loans.find((l) => l.id === 'L1'))) return; has('loan action ' + a, acts.indexOf(a) >= 0); });
    ['loans', 'pay', 'papers', 'msg', 'prof'].forEach((t) => { document.querySelector('#custDetail [data-nv="ctab"][data-id="' + t + '"]').click(); has('tab ' + t, document.querySelector('.nv-pane[data-p="' + t + '"]').offsetHeight > 0); });
    has('vault upload', document.getElementById('vaultFile')); return miss;
  });
  chk('every earlier page, report, setting and loan action is still there', d, []);
  d = await p.evaluate(async () => { go('loanfile'); $('nvLf').value = 'L2'; $('nvLf').dispatchEvent(new Event('change')); const h = $('nvLfFrame').srcdoc; openLoanFile('L2'); const same = document.getElementById('lfFrame').srcdoc === h && h.length > 5000; closeLoanFile(); go('defaults'); defPickBorrower('L2'); return [same, /Cust 2/.test($('nvNotice').srcdoc)]; });
  chk('Loan file page shows the very booklet that prints; the notice shows beside its form', d, [true, true]);

  /* ---- papers: the look cannot reach them ---- */
  await p.evaluate(() => { certFromLoan('L4'); }); await p.waitForTimeout(400);
  d = await p.evaluate(() => { const c = document.querySelector('#sec-cert .preview-col'); return [c.offsetWidth > 300, [...document.querySelectorAll('.page,.adoc,.cover-page,.pform')].filter((x) => x.style.zoom).length]; });
  chk('the paper beside the form is scaled by its column, never marked itself', d, [true, 0]);
  await p.emulateMedia({ media: 'print' });
  d = await p.evaluate(() => {
    document.body.classList.add('printing-cert');
    const read = () => [...document.querySelectorAll('#sec-cert *, body, .app, .main, .content')].map((e) => { const s = getComputedStyle(e); return Array.prototype.map.call(s, (k) => s.getPropertyValue(k)).join('|'); });
    const on = read(); document.getElementById('navyLook').disabled = true; const off = read(); document.getElementById('navyLook').disabled = false; document.body.classList.remove('printing-cert');
    return [on.length > 50, on.filter((x, i) => x !== off[i]).length];
  });
  chk('in print, not one element differs with the look on or off', d, [true, 0]);
  await p.emulateMedia({ media: null }); await p.waitForFunction(() => { return getComputedStyle(document.documentElement).getPropertyValue('--nside').trim() !== ''; }); await p.waitForTimeout(200);

  /* ---- staff see no more than before ---- */
  d = await p.evaluate(() => { document.body.setAttribute('data-role', 'staff'); acOpenBorrower('L1'); const v = [...document.querySelectorAll('[data-nv="new"],[data-nv="edit"],[data-nv="restr"],[data-nv="del"]')].filter((x) => getComputedStyle(x).display !== 'none').map((x) => x.dataset.nv + ':' + document.body.dataset.role); document.body.setAttribute('data-role', 'admin'); return v; });
  chk('staff: new loan, edit, restructure and delete stay hidden', d, []);
  await p.close();

  /* ---- the phone ---- */
  const c = await b.newContext({ viewport: { width: 412, height: 880 }, isMobile: true, hasTouch: true }); p = await c.newPage(); p.on('pageerror', (e) => errs.push('phone ' + e));
  await p.addInitScript(() => { window.Capacitor = { getPlatform: () => 'android', nativePromise: () => Promise.resolve({}), addListener: () => ({ remove() {} }) }; });
  await p.goto(URL_, { waitUntil: 'load' }); await p.waitForTimeout(500); await p.evaluate(helpers);
  d = await p.evaluate(() => {
    loans.splice(0, loans.length, mk({ k: 1, age: 5, paid: 2 }), mk({ k: 2, age: 3, paid: 3 })); recomputeAll(); mobileNav('dash');
    const r = { nv: document.documentElement.classList.contains('nv') || !!document.querySelector('.nv-head'), chart: document.querySelectorAll('#mApp .lk-bar').length, ages: document.querySelectorAll('#mApp .lk-ages > div').length };
    mobileNav('cust'); document.querySelector('#mList .m-li').click(); r.box = document.querySelectorAll('.m-lc .lk-emis span').length; document.querySelector('.m-lc').click(); document.querySelector('.m-btn[data-a="pay"]').click(); r.aft = /Next due/.test($('mPAft').textContent); r.wide = document.documentElement.scrollWidth; return r;
  });
  chk('phone: its own screens, with the chart, ages, EMI boxes and “after this payment”', d, { nv: false, chart: 6, ages: 4, box: 12, aft: true, wide: 412 });
  chk('no JS errors', errs, []);
  await b.close(); console.log(fails ? '\n' + fails + ' CHECK(S) FAILED' : '\nALL NAVY-LOOK CHECKS PASS'); process.exitCode = fails ? 1 : 0;
})();
