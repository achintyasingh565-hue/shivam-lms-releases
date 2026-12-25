// Byaj (interest-only) loan with part of the principal returned: the monthly
// interest must follow the principal still owed. ₹2,00,000 @ 2% with ₹1,50,000
// returned is ₹1,000 a month, not ₹4,000 — and paying ₹1,000 keeps the loan
// current (not Overdue, no reminder as overdue). A loan with no principal
// returned behaves exactly as before. EMI loans are unchanged.
const { chromium } = require('playwright');
const path = require('path');
let fails = 0;
function chk(label, got, want) {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) fails++;
  console.log((ok ? 'PASS  ' : 'FAIL  ') + label + (ok ? '' : '\n        got  ' + JSON.stringify(got) + '\n        want ' + JSON.stringify(want)));
}
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage();
  const errs = []; p.on('pageerror', (e) => errs.push(String(e)));
  await p.goto('file://' + path.resolve(__dirname, '..', 'index.html'), { waitUntil: 'load' });
  await p.waitForTimeout(400);
  const r = await p.evaluate(() => {
    const T = todayISO(), d0 = repAddMonths(T, -2), out = {};
    const byaj = (pays) => ({ id: 'B' + Math.random(), name: 'Byaj', acno: 'X', phone: '9839000001', interestOnly: true, principal: 200000, rate: 2, tenure: 12, disb: d0, payments: pays, charges: [] });
    /* the reported case: principal returned in month 1, then ₹4,000 and ₹1,000 */
    const A = byaj([{ date: addDaysISO(d0, 10), amount: 150000, status: 'Cleared', kind: 'principal' }, { date: addDaysISO(repAddMonths(d0, 1), -1), amount: 4000, status: 'Cleared' }, { date: T, amount: 1000, status: 'Cleared' }]);
    recomputeLoan(A);
    out.A = [A.emi, A.outstanding, A.arrears, autoStatus(A), A.due === repAddMonths(d0, 3), monthlyInterestOf(A), overdueMonthlyInterest(A)];
    /* the same loan before the ₹1,000 came in: ₹1,000 overdue (not ₹4,000) */
    const A2 = byaj(A.payments.slice(0, 2)); recomputeLoan(A2);
    out.A2 = [A2.arrears, autoStatus(A2)];
    /* no principal returned: exactly the old arithmetic */
    const B = byaj([{ date: repAddMonths(d0, 1), amount: 4000, status: 'Cleared' }]); recomputeLoan(B);
    out.B = [B.emi, B.arrears, autoStatus(B), B.due === repAddMonths(d0, 2)];
    /* principal returned part-way through month 2: month 2 is still on the full principal */
    const C = byaj([{ date: repAddMonths(d0, 1), amount: 4000, status: 'Cleared' }, { date: addDaysISO(repAddMonths(d0, 1), 5), amount: 150000, status: 'Cleared', kind: 'principal' }, { date: T, amount: 1000, status: 'Cleared' }]);
    recomputeLoan(C);
    out.C = [C.emi, C.arrears, autoStatus(C)];
    /* all the principal back: closed, interest stops */
    const D = byaj([{ date: repAddMonths(d0, 1), amount: 4000, status: 'Cleared' }, { date: repAddMonths(d0, 1), amount: 200000, status: 'Cleared', kind: 'principal' }]);
    recomputeLoan(D);
    out.D = [D.outstanding, D.arrears, D.status];
    /* the reminders list treats the reported case as current, not overdue */
    loans.splice(0, loans.length, A); recomputeAll();
    const x = Object.assign({}, A, { _st: autoStatus(A) });
    out.rem = [x._st, x.due > T];
    /* the No Dues guard expects interest on the principal still owed */
    if (typeof dueToDate === 'function') { const u = dueToDate(A); out.guard = [u.emiExpected, u.received]; }
    /* the same loan with its Next Due Date typed by hand (how it was recorded):
       once that month is paid the date must move on, or Reminders keeps listing it */
    const H = Object.assign(byaj(A.payments.map((x) => Object.assign({}, x))), { due: T, dueManual: true }); recomputeLoan(H);
    out.H = [H.arrears, H.due === repAddMonths(d0, 3), H.dueManual];
    const H2 = Object.assign(byaj(A.payments.slice(0, 2)), { due: T, dueManual: true }); recomputeLoan(H2);
    out.H2 = [H2.due === T, H2.dueManual];                                   // not paid: the typed date stays
    const H3 = Object.assign(byaj(A.payments.slice(0, 2)), { due: addDaysISO(T, 5), dueManual: true }); recomputeLoan(H3);
    out.H3 = [H3.arrears, autoStatus(H3), H3.dueManual];                     // given 5 more days: not overdue yet
    /* schedules: interest by month + the principal returned, never "EMIs" */
    const S = byajSchedule(A);
    out.S = [S.rows.map((r) => r.prin ? 'P' + r.amt : r.amt + r.st).join(' '), S.left, S.dueSum, S.got];
    out.SD = [repScheduleData(A).n, repScheduleData(A).rows.every((r) => !r.i)];
    openSchedule(A.id); const ov = document.getElementById('schedOverlay').innerText; out.ov = [/Principal returned/.test(ov), /200000|× \d+ months|EMIs/.test(ov)];
    const back50 = byaj([]); back50.principal = 100000; recomputeLoan(back50); out.rows50 = byajSchedule(back50).rows.length;
    /* EMI loan part-paid on a later month: the forecast ends at nil */
    const G = { id: 'G', name: 'G', principal: 34800, rate: 0, tenure: 10, tint: 0, tpay: 34800, emi: 3480, disb: repAddMonths(T, -3), payments: [{ date: repAddMonths(T, -2), amount: 3360, status: 'Cleared' }, { date: repAddMonths(T, -1), amount: 3600, status: 'Cleared' }], charges: [] };
    recomputeLoan(G); const gr = repScheduleData(G).rows.filter((r) => r.projected); out.G = gr[gr.length - 1].projBal;
    /* EMI loans: a lump sum ahead and a hand-set EMI still work as before */
    const t = calcLoanTotals(100000, 2, 12), d4 = repAddMonths(T, -4);
    const E = { id: 'E', principal: 100000, rate: 2, tenure: 12, tint: t.tint, tpay: t.tpay, emi: t.emi, disb: d4, payments: [{ date: repAddMonths(d4, 1), amount: 10333, status: 'Cleared' }, { date: repAddMonths(d4, 2), amount: 40000, status: 'Cleared' }], charges: [] };
    recomputeLoan(E);
    const F = Object.assign({}, E, { id: 'F', emi: 8000, payments: [1, 2, 3, 4].map((k) => ({ date: repAddMonths(d4, k), amount: 8000, status: 'Cleared' })) });
    recomputeLoan(F);
    out.E = [E.emi, E.arrears, autoStatus(E)]; out.F = [F.emi, F.arrears, autoStatus(F)];
    return out;
  });
  chk('reported case: interest ₹1,000 on the ₹50,000 still owed, not Overdue, next due moves on', r.A, [1000, 50000, 0, 'Active', true, 1000, 1000]);
  chk('before the ₹1,000 arrived: ₹1,000 overdue (was ₹4,000)', r.A2, [1000, 'Overdue']);
  chk('no principal returned: unchanged (₹4,000 a month)', r.B, [4000, 4000, 'Overdue', true]);
  chk('principal returned mid-month: that month still on the full principal', r.C, [1000, 3000, 'Overdue']);
  chk('principal fully back: closed', r.D, [0, 0, 'Closed']);
  chk('reminders: current, next due ahead', r.rem, ['Active', true]);
  chk('typed due date: paid on the day → moves to the next month', r.H, [0, true, false]);
  chk('typed due date: unpaid → stays', r.H2, [true, true]);
  chk('typed due date still ahead → not overdue yet', r.H3, [0, 'Active', true]);
  chk('byaj schedule rows', r.S, ['P150000 4000Paid 1000Paid 1000Upcoming 1000Upcoming 1000Upcoming', 50000, 5000, 5000]);
  chk('byaj schedule: no instalments even with a tenure typed', r.SD, [0, true]);
  chk('schedule window: principal return shown, no "EMIs × months"', r.ov, [true, false]);
  chk('byaj schedule: 2 months due + 3 ahead (was 50 rows)', r.rows50, 5);
  chk('EMI schedule forecast ends at nil after part-payments', r.G, 0);
  if (r.guard) chk('No Dues guard: interest expected on the principal still owed', r.guard, [5000, 5000]);
  chk('EMI loan: lump sum ahead is not overdue', r.E, [10333, 0, 'Active']);
  chk('EMI loan: a hand-set EMI is kept', r.F, [8000, 0, 'Active']);
  chk('no JS errors', errs, []);
  await b.close();
  console.log(fails ? '\n' + fails + ' CHECK(S) FAILED' : '\nALL BYAJ PART-PRINCIPAL CHECKS PASS');
  process.exitCode = fails ? 1 : 0;
})();
