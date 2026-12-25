// Loan Book Check, the warning before editing a restructured loan, promises to
// pay, the phone's collection list, and a typed due date that is released when
// its instalment is paid (through the real loan form and payment screen).
const { chromium } = require('playwright');
const path = require('path');
const URL_ = 'file://' + path.resolve(__dirname, '..', 'index.html');
let fails = 0;
function chk(label, got, want) { const ok = JSON.stringify(got) === JSON.stringify(want); if (!ok) fails++; console.log((ok ? 'PASS  ' : 'FAIL  ') + label + (ok ? '' : '\n        got  ' + JSON.stringify(got) + '\n        want ' + JSON.stringify(want))); }
(async () => {
  const b = await chromium.launch(); let errs = [];
  let p = await b.newPage({ viewport: { width: 1400, height: 900 } }); p.on('pageerror', (e) => errs.push(String(e)));
  await p.goto(URL_, { waitUntil: 'load' }); await p.waitForTimeout(400);
  const helpers = () => { window.alert = () => {}; window.confirm = () => true; currentUser = { user: 'admin', name: 'Owner', role: 'admin' }; hideLock();
    window.mk = (o) => { const P = o.P || 100000, n = o.n || 12, t = calcLoanTotals(P, 2, n), d = repAddMonths(todayISO(), -(o.age || 1)); return Object.assign({ id: 'L' + o.k, name: 'Cust ' + o.k, acno: 'AC' + o.k, phone: '983900000' + o.k, addr: 'Lane ' + o.k, type: 'Personal', principal: P, rate: 2, tenure: n, tint: t.tint, tpay: t.tpay, emi: t.emi, disb: d, charges: [], payments: Array.from({ length: o.paid || 0 }, (_, i) => ({ date: repAddMonths(d, i + 1), amount: t.emi, mode: 'Cash', status: 'Cleared' })) }, o.x || {}); }; };
  await p.evaluate(helpers);

  let d = await p.evaluate(() => {
    const good = mk({ k: 1, age: 3, paid: 3 }), rs = mk({ k: 2, age: 5, paid: 4 });
    rs.paidBase = 4 * rs.emi; rs.baseOut = rs.tpay - rs.paidBase; rs.baseDate = todayISO(); rs.restructuredAt = todayISO();
    const rsBad = JSON.parse(JSON.stringify(rs)); rsBad.id = 'L3'; rsBad.acno = 'AC3'; rsBad.name = 'Cust 3'; rsBad.principal = 50000; rsBad.tpay = 62000;
    loans.splice(0, loans.length, good, rs, rsBad, mk({ k: 4, x: { interestOnly: true, rate: 0, tenure: 0 } }), mk({ k: 5, x: { tpay: 100000, tint: 0, emi: 8333 } }),
      mk({ k: 6, x: { payments: [{ date: todayISO(), amount: 500, mode: 'Cash', status: 'Cleared' }, { date: todayISO(), amount: 500, mode: 'Cash', status: 'Cleared' }] } }), mk({ k: 7, x: { phone: '' } }), mk({ k: 8, x: { rate: 0, tpay: 100000, tint: 0 } }));
    recomputeAll(); return bookCheck(loans).todo.map((x) => x.id + ':' + x.code).sort();
  });
  chk('book check: finds each kind, and nothing on the sound loans', d, ['L3:restructure', 'L4:no-interest', 'L5:total', 'L6:pay-twice', 'L7:phone', 'L8:emi']);
  d = await p.evaluate(() => { go('reports'); document.querySelector('#repseg button[data-r="check"]').click(); const n0 = document.querySelectorAll('.bk-row').length; bookMarkOk('L5', 'total'); const n1 = document.querySelectorAll('.bk-row').length; loans.find((l) => l.id === 'L5').tpay = 99990; const back = bookCheck(loans).todo.some((x) => x.id === 'L5' && x.code === 'total'); return [n0, n1, /1 item\(s\) you marked/.test(document.getElementById('repBody').textContent), back]; });
  chk('book check: "It’s correct" hides it until a figure changes', d, [6, 5, true, true]);

  d = await p.evaluate(async () => {
    const L = () => loans.find((l) => l.id === 'L2'), before = [L().tpay, L().emi]; const asked = []; window.confirm = (m) => { asked.push(m); return !/restructured/.test(m); };
    openLoan('L2'); $('m_remarks').value = 'note'; await saveLoan(); const plain = [asked.length, L().remarks];
    openLoan('L2'); $('m_principal').value = '60000'; recalc(); await saveLoan(); const stopped = [asked.filter((m) => /restructured/.test(m) && /Loan amount: 1,00,000 → 60,000/.test(m)).length, L().principal, document.getElementById('loanOverlay').classList.contains('show')];
    closeLoan(); window.confirm = () => true; return { plain, stopped, same: JSON.stringify(before) === JSON.stringify([L().tpay, L().emi]) };
  });
  chk('restructured loan: a plain save asks nothing', d.plain, [0, 'note']);
  chk('restructured loan: changing the amount asks, Cancel keeps the record and the form', [d.stopped, d.same], [[1, 100000, true], true]);

  d = await p.evaluate(async () => {
    const T = todayISO(), l = mk({ k: 1, age: 3, paid: 1 }); loans.splice(0, loans.length, l, mk({ k: 2, age: 3, paid: 3 })); recomputeAll(); const r = {}, arr = l.arrears;
    go('dash'); acToggle('overdue'); r.btn = document.querySelector('.ac-pr').textContent; document.querySelector('.ac-pr').click();
    r.pre = Number($('prom_amt').value) === arr; $('prom_date').value = addDaysISO(T, 4); $('prom_amt').value = '5000'; $('prom_note').value = 'salary'; promiseSave(l.id);
    const L = () => loans[0]; r.open = [promiseOf(L()).st, promiseOf(L()).left, L().arrears === arr]; r.tile = /Promised to pay/.test(document.getElementById('actionCentre').textContent);
    L().payments.push({ date: T, amount: 2000, mode: 'Cash', status: 'Cleared' }); recomputeAll(); r.part = promiseOf(L()).left;
    L().promises[0].date = addDaysISO(T, -1); r.missed = [promiseOf(L()).st, promiseList()[0].id === L().id];
    L().payments.push({ date: T, amount: 3000, mode: 'Cash', status: 'Cleared' }); recomputeAll(); r.kept = promiseOf(L());
    promiseSet(L().id, { date: T, amt: 100 }); r.today = promiseOf(L()).st; openLoan(L().id); await saveLoan(); r.survives = promiseOf(L()).st; promiseClear(L().id); r.off = promiseOf(L()); return r;
  });
  chk('promise: from the Action Centre, amount filled with what is overdue', [d.btn, d.pre, d.open, d.tile], ['Promise', true, ['open', 5000, true], true]);
  chk('promise: part-payment, missed, kept', [d.part, d.missed, d.kept], [3000, ['missed', true], null]);
  chk('promise: today, survives editing the loan, removed', [d.today, d.survives, d.off], ['today', 'today', null]);

  /* a typed due date */
  d = await p.evaluate(async () => {
    const T = todayISO(), one = async (io, plus, half) => {
      const l = mk({ k: 1, age: 2, paid: 1, x: io ? { interestOnly: true, tenure: 0, tint: 0, tpay: 100000, emi: 2000 } : {} }); l.disb = addDaysISO(l.disb, 6); l.payments[0].date = repAddMonths(l.disb, 1); if (io) l.payments[0].amount = 2000;
      loans.splice(0, loans.length, l); recomputeAll(); const emi = loans[0].emi, typed = addDaysISO(loans[0].due, plus); openLoan(l.id); $('m_due').value = typed; dueEdited(); await saveLoan(); const held = loans[0].due === typed;
      const pay = async (a) => { await new Promise((r) => setTimeout(r, 450)); renderPayTab(); $('payb_loan').value = l.id; $('payb_amt').value = a; $('payb_date').value = T; $('payb_mode').value = 'Cash'; $('payb_intonly').checked = !!io; recordPayTab(); };
      let mid = null; if (half) { await pay(Math.floor(emi / 2)); mid = loans[0].due === typed; } await pay(half ? emi - Math.floor(emi / 2) : emi);
      return [held, mid, loans[0].due === repAddMonths(l.disb, 3), loans[0].dueManual, 'dueFor' in loans[0]];
    };
    return [await one(false, 40), await one(true, 9), await one(true, 9, true)];
  });
  chk('typed due date, EMI loan: kept, then next month once paid (early)', d[0], [true, null, true, false, false]);
  chk('typed due date, interest-only: kept the first time it is typed, next month once paid', d[1], [true, null, true, false, false]);
  chk('typed due date: half the amount does not move it', d[2], [true, true, true, false, false]);
  await p.close();

  /* ---- phone ---- */
  const c = await b.newContext({ viewport: { width: 412, height: 880 }, isMobile: true, hasTouch: true }); p = await c.newPage(); p.on('pageerror', (e) => errs.push('phone ' + e));
  await p.addInitScript(() => { window.__ls = {}; window.Capacitor = { getPlatform: () => 'android', nativePromise: () => Promise.resolve({}), addListener: (a, e, cb) => { window.__ls[e] = cb; return { remove() {} }; } }; });
  await p.goto(URL_, { waitUntil: 'load' }); await p.waitForTimeout(500); await p.evaluate(helpers);
  d = await p.evaluate(async () => {
    const T = todayISO(), A = mk({ k: 1, age: 3, paid: 1 }), B = mk({ k: 2, age: 3, paid: 1 }), C = mk({ k: 3, age: 3, paid: 3 }), D = mk({ k: 4, age: 3, paid: 1 }); C.payments.pop();
    loans.splice(0, loans.length, A, B, C, D, mk({ k: 5, age: 3, paid: 3 })); recomputeAll(); promiseSet('L2', { date: addDaysISO(T, 5), amt: 1000 }); promiseSet('L4', { date: T, amt: 700 }); loans.find((l) => l.id === 'L4').promises[0].date = addDaysISO(T, -2); refreshActiveView();
    mobileNav('dash'); const home = [...document.querySelector('#mApp .m-card.m-list').querySelectorAll('.m-nm')].map((x) => x.textContent);
    document.querySelector('#mApp [data-a="collect"]').click(); const secs = [...document.querySelectorAll('#mApp .m-sec')].map((x) => x.textContent), wide = document.documentElement.scrollWidth <= innerWidth;
    const row = [...document.querySelectorAll('.m-col')].find((x) => /Cust 1/.test(x.textContent)); row.querySelector('[data-a="pay"]').click(); const amt = $('mPAmt').value; $('mPAmt').value = String(loans[0].arrears); document.querySelector('[data-a="paysave"]').click(); await new Promise((r) => setTimeout(r, 80));
    const left = [...document.querySelectorAll('.m-col .m-nm')].map((x) => x.textContent); const still = document.querySelector('#mApp .m-title').textContent;
    [...document.querySelectorAll('.m-col')].find((x) => /Cust 2/.test(x.textContent)).querySelector('[data-a="promise"]').click(); const dlg = document.getElementById('promOverlay').classList.contains('show'); try { document.getElementById('cloudSignIn').remove(); } catch (e) {} window.__ls.backButton(); await new Promise((r) => setTimeout(r, 120)); const shut = !document.getElementById('promOverlay').classList.contains('show');
    return { home, secs, wide, amt: Number(amt) > 0, left, still, dlg, shut };
  });
  chk('phone Home: missed promise first; one promised for later is not chased', d.home, ['Cust 4', 'Cust 1', 'Cust 3']);
  chk('phone collection list: groups', d.secs, ['Promise missed1', 'Overdue2', 'Promised for later1']);
  chk('phone collection list: fits, Paid records it and the row goes', [d.wide, d.amt, d.left, d.still], [true, true, ['Cust 4', 'Cust 3', 'Cust 2'], 'Collection list']);
  chk('phone: Promise opens, the back button closes it', [d.dlg, d.shut], [true, true]);
  chk('no JS errors', errs, []);
  await b.close(); console.log(fails ? '\n' + fails + ' CHECK(S) FAILED' : '\nALL BOOK-CHECK / PROMISE CHECKS PASS'); process.exitCode = fails ? 1 : 0;
})();
