// Credit appraisal under bank norms: every figure below is worked by hand from
// BANK_POLICY in 38-appraisal.js (FOIR by income slab, ABB cover, LTV by
// property type, income-multiple ceiling, ITR haircut, age limits, risk cuts)
// and this book's flat-interest model EMI = P x (1/n + r).

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const SRC = fs.readFileSync(path.join(__dirname, '..', 'src', 'app', '38-appraisal.js'), 'utf8');

let fails = 0;
function chk(label, got, want) {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) fails++;
  console.log((ok ? 'PASS  ' : 'FAIL  ') + label + (ok ? '' : '\n        got  ' + JSON.stringify(got) + '\n        want ' + JSON.stringify(want)));
}
function world() {
  const ctx = { console, JSON, Math, Number, String, Date, Object, Array, isFinite, Infinity,
    localStorage: { getItem: () => null, setItem: () => {} },
    custKeyOf: (l) => 'ph:' + String(l.phone || '').replace(/\D/g, '') + '|nm:' + String(l.name || '').trim().toLowerCase(),
    inr: (n) => '₹' + Math.round(Number(n) || 0).toLocaleString('en-IN'),
    esc: (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])),
    fmtDate: (v) => { const [y, m, d] = String(v).split('-'); return d + '-' + m + '-' + y; },
    FIRM: () => ({ name: 'Shivam Enterprises', address: 'D-295, Indira Nagar, Lucknow' }),
    document: { getElementById: () => null }, loans: [] };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(SRC, ctx);
  return ctx;
}
const W = world();
const P = (r) => r.tiers.map((t) => t.principal);

// --- 0. FOIR slabs (salaried; business 5 points lower)
chk('FOIR ₹20,000 salaried', [0, 1, 2].map((t) => W.apprFoir(20000, false, t)), [40, 45, 50]);
chk('FOIR ₹40,000 salaried', [0, 1, 2].map((t) => W.apprFoir(40000, false, t)), [45, 50, 55]);
chk('FOIR ₹80,000 salaried', [0, 1, 2].map((t) => W.apprFoir(80000, false, t)), [50, 55, 60]);
chk('FOIR ₹1,50,000 salaried', [0, 1, 2].map((t) => W.apprFoir(150000, false, t)), [55, 60, 65]);
chk('FOIR ₹40,000 business', [0, 1, 2].map((t) => W.apprFoir(40000, true, t)), [40, 45, 50]);

// --- 1. salaried, secured, one return, good bureau
const base = { occ: 'salaried', salary: 32000, itr1: 410000, itr2: 365000, credits: 38500, abb: 14000, emis: 4500, bounces: 1,
  score: 760, overdue: false, secured: true, propValue: 1800000, propType: 'residential', titleOk: true, rate: 1.5, tenure: 24 };
let r = W.apprCompute(base);
chk('FOIR used 45 / 50 / 55%', r.tiers.map((t) => t.foir), [45, 50, 55]);
// salaried: banks go by FOIR; the bank balance is a conduct signal, not a cap
chk('safe / typical / stretch', P(r), [155000, 180000, 210000]);
chk('limited by income (balance does not cap a salaried borrower)', r.tiers.map((t) => t.limitBy), ['income', 'income', 'income']);
chk('EMIs on the flat model', r.tiers.map((t) => t.emi), [8783, 10200, 11900]);
chk('residential LTV 60 / 65 / 70%', r.tiers.map((t) => t.ltv), [60, 65, 70]);
// capacity 11 (all EMIs 46%) + bureau 20 + conduct 6+5 + proof 0+3 (typed, not verified) + job 4 + borrowing 7 + security 10
chk('risk score 11+20+11+3+4+7+10', r.score, 66);
chk('grade B, recommends typical', [r.grade, r.recommended], ['B', 180000]);
// papers verified against each other, salary seen 6 months: +8 +4 on income proof
r = W.apprCompute(Object.assign({}, base, { salaryMonths: 6, docChecks: [{ lvl: 'ok', text: 'Salary slips match' }, { lvl: 'ok', text: 'PAN same' }, { lvl: 'ok', text: 'Statement adds up' }] }));
chk('verified papers raise the score to grade A', [r.score, r.grade], [78, 'A']);

// --- 1b. business: the average balance still caps the EMI (banking surrogate)
r = W.apprCompute({ occ: 'self', itr1: 600000, credits: 60000, abb: 9000, rate: 2, tenure: 12 });
chk('business: balance covers 2 / 1.5 / 1x the EMI', [P(r), r.tiers.map((t) => t.limitBy)], [[40000, 55000, 85000], ['balance', 'balance', 'balance']]);

// --- 1c. credit cards: 5% of the outstanding is an EMI
r = W.apprCompute(Object.assign({}, base, { cardOut: 60000 }));
chk('₹60,000 card outstanding counts ₹3,000 a month', [r.cardObl, P(r)[1]], [3000, 135000]);   // (16,073 - 7,500) x 0.9 / 0.05667

// --- 1d. knock-outs from the papers
const ko = (o) => W.apprCompute(Object.assign({}, base, o));
chk('edited statement declines', [ko({ tamper: true }).grade, ko({ tamper: true }).recommended], ['D', 0]);
chk('3 betting payments decline', ko({ gambling: 3 }).knockouts.some((k) => /betting/.test(k)), true);
chk('different PAN declines', ko({ docChecks: [{ lvl: 'bad', text: 'Different PAN numbers on the papers: A, B.' }] }).grade, 'D');
chk('bonus not counted is explained', ko({ variable: 25000 }).flags.some((f) => /Bonus \/ variable pay/.test(f.text)), true);

// --- 2. knock-out: 3 returns and a score under 650
r = W.apprCompute(Object.assign({}, base, { bounces: 3, score: 620 }));
chk('knock-out forces grade D, nothing recommended', [r.grade, r.recommended], ['D', 0]);

// --- 3. business: ITR counted at 60 / 70 / 75%, FOIR 5 points lower, 4-5x ceiling
r = W.apprCompute({ occ: 'self', itr1: 600000, credits: 60000, rate: 2, tenure: 12 });
chk('incomes 30,000 / 35,000 / 37,500', r.tiers.map((t) => Math.round(t.income)), [30000, 35000, 37500]);
chk('business FOIR 40 / 45 / 50%', r.tiers.map((t) => t.foir), [40, 45, 50]);
chk('amounts', P(r), [115000, 150000, 180000]);
chk('ceilings 4 / 4.5 / 5x income', r.tiers.map((t) => Math.round(t.capMult)), [120000, 157500, 187500]);

// --- 4. unsecured salaried: 12 / 20 / 24x monthly income ceiling bites
r = W.apprCompute({ occ: 'salaried', salary: 100000, rate: 1, tenure: 60 });
chk('income-multiple ceiling', P(r), [1200000, 2000000, 2250000]);
chk('  limited by', r.tiers.map((t) => t.limitBy), ['income multiple', 'income multiple', 'income']);

// --- 5. property caps the loan; commercial 50 / 55 / 65%
r = W.apprCompute(Object.assign({}, base, { salary: 200000, itr1: 0, itr2: 0, credits: 0, abb: 0, emis: 0, propValue: 400000, propType: 'commercial' }));
chk('commercial LTV', r.tiers.map((t) => t.ltv), [50, 55, 65]);
chk('capped by property value', P(r), [200000, 220000, 260000]);
r = W.apprCompute(Object.assign({}, base, { salary: 200000, itr1: 0, itr2: 0, credits: 0, abb: 0, emis: 0, propValue: 400000, propType: 'plot' }));
chk('open plot 40 / 45 / 50%', P(r), [160000, 180000, 200000]);

// --- 6. unverified title: property not counted, income ceiling applies instead
r = W.apprCompute(Object.assign({}, base, { titleOk: false }));
chk('no LTV, multiple applies', [r.tiers[1].ltv, r.tiers[1].mult], [0, 20]);
chk('  flagged adverse', r.flags.some((f) => f.lvl === 'bad' && /title not verified/i.test(f.text)), true);

// --- 7. age limits: 60 salaried unsecured, 65 business, 70 against property
const age = (o) => W.apprCompute(Object.assign({ salary: 30000, rate: 2, tenure: 24, disb: '2026-12-01' }, o));
chk('salaried ending at 60 is fine', age({ occ: 'salaried', dob: '1968-12-01' }).knockouts.length, 0);
chk('salaried ending at 61 is declined', age({ occ: 'salaried', dob: '1967-11-01' }).grade, 'D');
chk('business ending at 61 is fine', age({ occ: 'self', itr1: 360000, salary: 0, dob: '1967-11-01' }).knockouts.length, 0);
chk('against verified property, 69 is fine', age({ occ: 'salaried', dob: '1959-11-01', secured: true, propValue: 1e6, titleOk: true }).knockouts.length, 0);
chk('under 21 is declined', age({ occ: 'salaried', dob: '2008-01-01' }).grade, 'D');

// --- 8. interest-only assessed over 24 months
r = W.apprCompute({ occ: 'salaried', salary: 30000, rate: 2, interestOnly: true });
chk('byaj principal and monthly interest', [r.tiers[1].principal, r.tiers[1].emi], [240000, 4800]);

// --- 9. income that never reaches the bank is not counted
r = W.apprCompute({ occ: 'salaried', salary: 50000, credits: 30000, rate: 1.5, tenure: 24 });
chk('income capped at bank credits', Math.round(r.tiers[1].income), 30000);

// --- 10. errors
chk('no income: not computed', W.apprCompute({ rate: 2, tenure: 12 }).ok, false);
chk('no tenure: not computed', W.apprCompute({ salary: 30000, rate: 2 }).ok, false);

// --- 11. record with us
const book = [
  { id: 'A', name: 'Ram Lal', phone: '9000000001', status: 'Closed', emi: 0, charges: [] },
  { id: 'B', name: 'Ram Lal', phone: '9000000001', status: 'Active', emi: 3000, arrears: 0, charges: [{ type: 'Cheque bounce', amount: 500 }] },
  { id: 'C', name: 'Someone Else', phone: '9000000002', status: 'Active', emi: 9999, charges: [] },
];
const past = W.apprPast(W.custKeyOf({ name: 'Ram Lal', phone: '9000000001' }), 'NEW', book);
chk('finds only this borrower', [past.loans, past.active, past.closed, past.activeEmi, past.bounces], [2, 1, 1, 3000, 1]);
r = W.apprCompute(base, null, past);
chk('  bounce with us costs 5 points', r.scoreParts.find((p) => p.k === 'Record with us').v, -5);

// --- 12. reading flags flow into the observations
r = W.apprCompute(Object.assign({}, base, { docFlags: [{ lvl: 'bad', text: 'Running balance does not add up on 2 lines.' }] }));
chk('statement warning shown', r.flags.some((f) => /does not add up/.test(f.text)), true);

// --- 13. random cases: ordered, finite, graded
let bad = 0;
for (let i = 0; i < 3000; i++) {
  const x = { occ: Math.random() < 0.5 ? 'self' : 'salaried', salary: Math.random() < 0.7 ? Math.round(Math.random() * 150000) : 0,
    itr1: Math.random() < 0.6 ? Math.round(Math.random() * 1800000) : 0, credits: Math.random() < 0.8 ? Math.round(Math.random() * 200000) : 0,
    abb: Math.random() < 0.7 ? Math.round(Math.random() * 90000) : 0, emis: Math.round(Math.random() * 30000), bounces: Math.floor(Math.random() * 5),
    score: Math.random() < 0.6 ? 300 + Math.floor(Math.random() * 600) : '', secured: Math.random() < 0.5, propValue: Math.round(Math.random() * 8e6),
    propType: ['residential', 'rented', 'commercial', 'industrial', 'plot'][i % 5], titleOk: Math.random() < 0.7, rate: 1 + Math.random() * 3,
    tenure: 6 + Math.floor(Math.random() * 54), interestOnly: Math.random() < 0.2, dob: Math.random() < 0.5 ? '19' + (50 + Math.floor(Math.random() * 50)) + '-06-15' : '', disb: '2026-12-01' };
  const y = W.apprCompute(x);
  if (!y.ok) continue;
  const p = P(y);
  if (!(p[0] <= p[1] && p[1] <= p[2]) || p.some((v) => !isFinite(v) || v < 0) || y.score < 0 || y.score > 100 || 'ABCD'.indexOf(y.grade) < 0) bad++;
  if (y.recommended && y.recommended !== p[y.recTier]) bad++;
}
chk('3,000 random cases', bad, 0);

// --- 14. the printed memo
const rec = { at: '2026-11-28T10:00:00Z', by: 'Achintya', inputs: base, terms: { rate: 1.5, tenure: 24, secured: true },
  policy: { foir: [45, 50, 55], ltv: [60, 65, 70], mult: [0, 0, 0] }, min: 110000, avg: 145000, max: 210000, emi: [6233, 8217, 11900],
  recommended: 145000, grade: 'A', score: 79, flags: ['warn:1 cheque / ECS return in 6 months.'], past: { loans: 0 } };
const html = W.apprMemoHTML(rec, { name: 'Ram Lal', acno: 'SE-2627-0016', phone: '9000000001', principal: 145000 });
chk('memo: recommendation, FOIR and LTV rows', /Recommended loan <b>₹1,45,000/.test(html) && /45%<\/td><td>50%<\/td><td>55%/.test(html) && /60%<\/td><td>65%<\/td><td>70%/.test(html), true);
chk('  marked internal, clean', /not to be given to the borrower/.test(html) && !/undefined|NaN/.test(html), true);

console.log(fails ? '\n' + fails + ' CHECK(S) FAILED' : '\nALL CREDIT-APPRAISAL CHECKS PASS');
process.exitCode = fails ? 1 : 0;
