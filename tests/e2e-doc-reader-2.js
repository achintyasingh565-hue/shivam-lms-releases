// Document reader, second set: the layouts that went wrong in 2.41 —
// statements whose narration sits ABOVE the date line (Axis), a branch code
// after the balance, ".07" balances, "_EMI_" narrations; salary slips with a
// bonus; Form 16 Part A / Part B; business ITRs (ITR-4, 44AD, a CA's
// computation); and the cross-checks between papers. All data is made up.
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const ROOT = path.join(__dirname, '..');
const _warn = console.warn; console.warn = () => {}; const _log = console.log;
console.log = (...a) => { if (String(a[0] || '').startsWith('Warning:')) return; _log(...a); };
const pdfjs = require(path.join(ROOT, 'src/vendor/pdfjs/pdf.min.js'));
pdfjs.GlobalWorkerOptions.workerSrc = path.join(ROOT, 'src/vendor/pdfjs/pdf.worker.min.js');
const { PDFDocument, StandardFonts } = require(path.join(ROOT, 'src/vendor/pdf-lib.js'));
const ctx = { console, JSON, Math, Number, String, Date, Object, Array, isFinite, RegExp, Promise, Uint8Array };
ctx.window = ctx; vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(ROOT, 'src/app/39-doc-reader.js'), 'utf8'), ctx);
const D = ctx;
let fails = 0;
function chk(label, got, want) {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) fails++;
  console.log((ok ? 'PASS  ' : 'FAIL  ') + label + (ok ? '' : '\n        got  ' + JSON.stringify(got) + '\n        want ' + JSON.stringify(want)));
}
const r2 = (x) => Math.round(x * 100) / 100;
const fx = (n) => (n < 1 ? String(n.toFixed(2)).replace(/^0/, '') : n.toFixed(2));   // ".07" like the bank prints it

/* six months of a salaried staff account, Axis style */
function axisLedger() {
  const t = []; let bal = 14679.41;
  const add = (date, desc, amt, dir) => { bal = r2(bal + (dir === 'cr' ? amt : -amt)); t.push({ date, desc, amt, dir, bal }); };
  const ms = ['2026-06', '2026-07', '2026-08', '2026-09', '2026-10', '2026-11'];
  ms.forEach((m, i) => {
    add(m + '-02', 'UPI/P2M/61580641' + i + '953/KIRANA STORE /Pay to/FEDERAL BANK', 640 + i * 11, 'dr');
    add(m + '-05', 'PPR005308386990_EMI_05-' + m.slice(5) + '-2026_RAVI KUMAR SINGH', 10136, 'dr');
    add(m + '-08', 'UPI/P2M/61610075554' + i + '/SBI Credit Card Bill /Sent u/YES BANK', 1500 + i * 250, 'dr');
    add(m + '-12', 'ATM-CASH-AXIS/CPCN05339/702' + i + '/LUCKNOW', 2000, 'dr');
    add(m + '-20', 'UPI/P2A/61702958277' + i + '/Mala Devi /Sent u/TriOTech', 30, 'dr');
    const sal = i >= 3 ? 43500 + 27580 : 44692;   // bonus in the last three months
    add(m + '-28', 'Salary for the month of ' + ['Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov'][i] + ' 26', sal, 'cr');
    add(m + '-29', 'UPI/P2M/63212781285' + i + '/SWAD DAIRY /Sent u/YES BANK LIMITED YBS', bal - 0.07, 'dr');   // leaves ₹0.07
  });
  return { txns: t, opening: 14679.41 };
}
async function axisPdf(L, opts) {
  opts = opts || {};
  const doc = await PDFDocument.create(); const font = await doc.embedFont(StandardFonts.Helvetica);
  let page, y;
  const T = (s, x) => page.drawText(s, { x, y, size: 8, font });
  const newPage = (first) => {
    page = doc.addPage([595, 842]); y = 800;
    if (first) {
      ['RAVI KUMAR SINGH', 'Joint Holder:- -', '3/18 VIRAT KHAND', 'LUCKNOW   Customer ID: 876449406', 'UTTAR PRADESH-INDIA   IFSC Code: UTIB0003980',
        'Registered Email ID: RAXXXX92@GMAIL.COM   PAN: ABCPS1234K', 'Scheme: SAVINGS BANK - STAFF   CKYC No: XXXXXXXXXX8789',
        'Statement of Axis Account No: 920010012345678 for the period (From: 01-06-2026 To: 30-11-2026)'].forEach((s) => { T(s, 40); y -= 12; });
      y -= 6;
    }
    [['Tran Date', 40], ['Chq No', 95], ['Particulars', 140], ['Debit', 360], ['Credit', 420], ['Balance', 480], ['Init. Br', 545]].forEach(([s, x]) => T(s, x));
    y -= 14;
    if (first) { T('OPENING BALANCE', 140); T(L.opening.toFixed(2), 480); y -= 12; }
  };
  newPage(true);
  L.txns.forEach((x) => {
    if (y < 70) newPage(false);
    const d = x.date.split('-').reverse().join('-');
    const a = x.desc.slice(0, 38), b = x.desc.slice(38);
    T(a, 140); y -= 10;                          // narration starts ABOVE the date line
    T(d, 40); if (b) T(b, 140);
    T(x.amt.toFixed(2), x.dir === 'dr' ? 360 : 420); T(fx(x.bal), 480); T(x.dir === 'cr' ? '063' : '3980', 545);
    y -= 12;
  });
  const sum = (dir) => r2(L.txns.filter((x) => x.dir === dir).reduce((s, x) => s + x.amt, 0));
  y -= 6; T('TRANSACTION TOTAL', 140); T((opts.badTotal ? sum('dr') + 1000 : sum('dr')).toFixed(2), 360); T(sum('cr').toFixed(2), 420); y -= 12;
  T('CLOSING BALANCE', 140); T(fx(L.txns[L.txns.length - 1].bal), 480);
  return doc.save();
}
async function lines(bytes) {
  const d = await pdfjs.getDocument({ data: new Uint8Array(bytes), isEvalSupported: false, disableFontFace: true, verbosity: 0 }).promise;
  const out = [];
  for (let i = 1; i <= d.numPages; i++) { const pg = await d.getPage(i); const tc = await pg.getTextContent(); out.push(...D.drItemsToLines(tc.items)); }
  return out;
}
const slip = (mon, bonus, net) => ['Generated on Dec 7 2026', 'ACME BANK LTD', 'PAYSLIP FOR THE MONTH OF ' + mon + ' - 2026',
  'EMPLOYEE NUMBER : 214001 BANK ACCOUNT : 920010012345678 STANDARD DAYS : 30',
  'NAME : RAVI KUMAR SINGH PF ACCOUNT : 214001 LOP DAYS : 0',
  'DESIGNATION : DEPUTY MANAGER JOINING DATE : 07-FEB-2020 REFUND DAYS : 0',
  'EARNINGS MONTHLY RATE CURRENT MONTH ARREARS TOTAL DEDUCTIONS TOTAL',
  'BASIC 14,186.00 14,186.00 0.00 14,186.00 EMPLOYEE P F 1,800.00',
  'HOUSE RENT ALLOWANCE 12,595.00 12,595.00 0.00 12,595.00 BROADBAND DED WALLET 1,000.00',
  'SPECIAL ALLOWANCE 4,129.00 4,129.00 0.00 4,129.00',
  'BONUS PERIODIC VPAY 0.00 ' + bonus.toLocaleString('en-IN') + '.00 0.00 ' + bonus.toLocaleString('en-IN') + '.00',
  'CONVEYANCE ALLOWANCE 15,582.00 15,582.00 0.00 15,582.00',
  'GROSS EARNINGS ' + (46492 + bonus).toLocaleString('en-IN') + '.00 GROSS DEDUCTIONS 2,800.00',
  'NET SALARY PAYABLE ' + net.toLocaleString('en-IN') + '.00', 'NET SALARY PAYABLE(IN WORDS) : ...',
  'INCOME TAX CALCULATION FOR THE FINANCIAL YEAR 2026 - 2027', 'BASIC 70,930.00 85,116.00 14,186.00 1,70,232.00'];
const f16A = ['FORM NO. 16', '[See rule 31(1)(a)]', 'PART A', 'Certificate under Section 203 of the Income-tax Act, 1961 for tax deducted at source on salary',
  'Name and address of the Employer/Specified Bank  Name and address of the Employee/Specified senior citizen', 'ACME BANK LIMITED', '6TH FLOOR, CORPORATE OFFICE,', 'MARG,', 'RAVI KUMAR SINGH',
  'MUMBAI - 400025', 'PAN of the Deductor  TAN of the Deductor  Employee', 'AAACU2414K  MUMU01693G  ABCPS1234K',
  'Room No. 900A  2025-26  01-Apr-2024  31-Mar-2025', 'Q1 QVSGVAVF 119748.00  0.00 0.00', 'Q4 QVYSRAIG 128550.00  0.00 0.00', 'Total (Rs.) 492735.00  0.00 0.00'];
const f16B = ['FORM NO. 16', 'PART B', 'Certificate under section 203 of the Income-tax Act, 1961',
  'Name and address of the Employer/Specified Bank  Name and address of the Employee', 'ACME BANK LIMITED', 'RAVI KUMAR SINGH',
  'Annexure - I', '1. Gross Salary  Rs. Rs.', '(a) Salary as per provisions contained in section 17(1)  492735.00', '(b) 0.00', '(d) Total 492735.00',
  '6.  Income chargeable under the head "Salaries" [(3+1(e)-5]  417735.00', '12.  Total taxable income (9-11)  417735.00', '21. Net tax payable (17-18-19-20)  0.00',
  'Certificate Number: FKNJLSA TAN of Employer: MUMU01693G PAN of Employee: ABCPS1234K Assessment Year: 2025-26'];

(async () => {
  // ---- 1. Axis layout
  const L = axisLedger();
  let ls = await lines(await axisPdf(L));
  chk('recognised as a bank statement', D.drClassify(ls), 'bank');
  let b = D.drParseBank(ls, { borrower: 'Ravi Kumar Singh', today: '2026-12-09' });
  chk('narration above the date: layout found', b.layout, 'above');
  chk('every entry, every balance adds up (".07" read, branch code ignored)', [b.txns.length, b.breaks], [L.txns.length, 0]);
  chk('matches its printed totals and closing balance', [b.totalsOk, b.closingOk], [true, true]);
  chk('bank from IFSC, holder from the first line, PAN, account type', [b.bank, b.holder, b.pan, b.accType], ['Axis Bank', 'RAVI KUMAR SINGH', 'ABCPS1234K', 'SAVINGS BANK - STAFF']);
  chk('"_EMI_" loan found: ₹10,136 on the 5th, 6 months', b.emis.map((e) => [e.amt, e.day, e.months]), [[10136, 5, 6]]);
  chk('salary every month', [b.salaryMonths, b.salaryList.map((x) => x.amt)], [6, [44692, 44692, 44692, 71080, 71080, 71080]]);
  chk('card bills seen, not counted as EMI', [b.cardPays, b.emiTotal], [6, 10136]);
  chk('low-balance days and month table', [b.monthly.length, b.lowDays > 0, b.monthly.every((m) => m.returns === 0)], [6, true, true]);
  chk('no edit warning on a genuine statement', b.warnings.some((w) => /edited|does not equal/.test(w.text)), false);
  const bad = D.drParseBank(await lines(await axisPdf(L, { badTotal: true })), {});
  chk('printed totals that do not match are caught', [bad.totalsOk, bad.warnings.some((w) => /does not equal the closing balance/.test(w.text))], [false, true]);

  // ---- 2. salary slips with a bonus: only fixed pay counts
  const s1 = D.drParseSalary(slip('SEPTEMBER', 27580, 71272)), s2 = D.drParseSalary(slip('OCTOBER', 0, 43692));
  chk('slip recognised', D.drClassify(slip('SEPTEMBER', 27580, 71272)), 'salary');
  chk('month, name, designation, joining date', [s1.month, s1.name, s1.designation, s1.doj], ['2026-09', 'RAVI KUMAR SINGH', 'DEPUTY MANAGER', '2020-02-07']);
  chk('bonus taken out: fixed net', [s1.net, s1.variable, s1.fixedNet, s2.fixedNet], [71272, 27580, 43692, 43692]);
  chk('earnings read, deduction column ignored', s1.components.map((c) => c.name), ['BASIC', 'HOUSE RENT ALLOWANCE', 'SPECIAL ALLOWANCE', 'BONUS PERIODIC VPAY', 'CONVEYANCE ALLOWANCE']);

  // ---- 3. Form 16
  chk('Form 16 recognised (not a bank statement)', [D.drClassify(f16A), D.drClassify(f16B)], ['form16', 'form16']);
  const a = D.drParseForm16(f16A), bb = D.drParseForm16(f16B);
  chk('Part A: year, employer, employee, PAN, salary paid', [a.part, a.ay, a.employer, a.name, a.pan, a.paid, a.monthly], ['A', '2025-26', 'ACME BANK LIMITED', 'RAVI KUMAR SINGH', 'ABCPS1234K', 492735, 41061]);
  chk('Part B: gross, salary income, taxable, tax', [bb.part, bb.gross, bb.salaryIncome, bb.taxable, bb.tax, bb.pan], ['B', 492735, 417735, 417735, 0, 'ABCPS1234K']);

  // ---- 4. ITRs: salaried acknowledgement, business ITR-4, CA computation
  const itrv = ['INDIAN INCOME TAX RETURN ACKNOWLEDGEMENT', '[Where the data of the Return of Income in Form ITR-1(SAHAJ), ITR-2, ITR-3, ITR-4(SUGAM), ITR-5, ITR-6, ITR-7 filed and verified]',
    'Assessment Year 2025-26', 'PAN AKXPS1234K', 'Name RAMESH KUMAR GUPTA', 'Status Individual  Form Number ITR-4', 'e-Filing Acknowledgement Number 512345678901234',
    'Current Year business loss, if any  1  0', 'Total Income  2  6,45,320', 'Net tax payable  5  21,466', 'Total tax, interest and Fee payable  7  21,466', 'Taxes Paid  8  21,470'];
  let it = D.drParseItr(itrv);
  chk('ITR-V: form number from "Form Number", not the list of forms', [D.drClassify(itrv), it.form, it.occ], ['itr', 'ITR-4', 'self']);
  chk('  income, tax, after-tax figure', [it.income, it.tax, it.assessable, it.name, it.pan], [645320, 21466, 623854, 'RAMESH KUMAR GUPTA', 'AKXPS1234K']);
  const itr4 = ['FORM ITR-4 SUGAM', 'INDIAN INCOME TAX RETURN', 'Assessment Year 2024-25', 'Name SURESH CHANDRA YADAV  PAN BQWPY5678L',
    'E8 Presumptive income u/s 44AD  5,20,000', 'E11 Gross Turnover or Gross Receipts  48,75,000', 'B4 Income from Other Sources  12,500',
    'B5 Gross Total Income (B1+B2+B3+B4)  5,32,500', 'C2 Total Income (B5 - C1)  3,82,500', 'D1 Tax payable on total income  0'];
  it = D.drParseItr(itr4);
  chk('ITR-4: 44AD business income, turnover, gross total income', [it.form, it.business, it.turnover, it.gti, it.income, it.assessable, it.occ], ['ITR-4', 520000, 4875000, 532500, 382500, 532500, 'self']);
  const comp = ['COMPUTATION OF TOTAL INCOME', 'NAME: MOHAN LAL TRADERS PROP. MOHAN LAL', 'PAN: ABCPL1234M   ASSESSMENT YEAR: 2025-26', 'Net Profit as per Profit & Loss A/c  7,82,400',
    'Add: Depreciation  45,000', 'Income from Business  8,27,400', 'Income from Other Sources  18,200', 'Gross Total Income  8,45,600', 'Total Income  6,95,600', 'Tax on Total Income  44,680'];
  it = D.drParseItr(comp);
  chk('CA computation: business income after depreciation, tax', [D.drClassify(comp), it.business, it.gti, it.tax, it.assessable, it.computation], ['itr', 827400, 845600, 44680, 800920, true]);

  // ---- 5. cross-checks between the papers
  const sl = (mon, ym, bonus, net) => ({ kind: 'salary', data: Object.assign(D.drParseSalary(slip(mon, bonus, net)), { month: ym }) });
  const reads = [{ kind: 'bank', data: b }, { kind: 'form16', data: a }, { kind: 'form16', data: bb },
    sl('SEPTEMBER', '2026-09', 27580, 71080), sl('OCTOBER', '2026-10', 27580, 71080), sl('NOVEMBER', '2026-11', 27580, 71080)];
  const found = D.drCombine(reads, { today: '2026-12-09', borrower: 'Ravi Kumar Singh' }), F = {};
  found.forEach((x) => { F[x.key] = x.value; });
  chk('fixed salary offered, bonus noted, years in job, existing EMI', [F.salary, (found.find((x) => x.key === 'salary') || {}).variable, F.vintage, F.emis], [43500, 27580, 6, 10136]);
  chk('Form 16 shown for information only', (found.find((x) => x.key === 'f16') || {}).info, true);
  const txt = found.checks.map((c) => c.lvl + ':' + c.text).join('\n');
  chk('slips match bank credits; Form 16 agrees; PAN same; statement genuine',
    [/ok:Salary slips match the salary credited in the bank \(3 of 3/.test(txt), /ok:Form 16 and salary slips agree/.test(txt), /ok:PAN ABCPS1234K is the same/.test(txt), /ok:Bank statement adds up/.test(txt)], [true, true, true, true]);
  const fake = D.drCombine([{ kind: 'bank', data: b }, sl('SEPTEMBER', '2026-09', 0, 60000)], { today: '2026-12-09' });
  chk('a slip that does not match the bank credit is flagged', fake.checks.some((c) => c.lvl === 'bad' && /2026-09 does not match the bank credit/.test(c.text)), true);
  const other = D.drCombine([{ kind: 'bank', data: b }, { kind: 'itr', data: D.drParseItr(itrv) }], {});
  chk('different PAN on the papers', other.checks.some((c) => c.lvl === 'bad' && /Different PAN/.test(c.text)), true);

  // ---- 6. small readers
  chk('".07" and "1,23,456.78 Dr"', [D.drAmounts('30.00 .07 3980'), D.drAmounts('x 1,23,456.78 Dr')], [[30, 0.07], [-123456.78]]);

  console.log(fails ? '\n' + fails + ' CHECK(S) FAILED' : '\nALL DOCUMENT-READER (2) CHECKS PASS');
  console.warn = _warn;
  process.exitCode = fails ? 1 : 0;
})().catch((e) => { _log('CRASH', e); process.exitCode = 1; });
