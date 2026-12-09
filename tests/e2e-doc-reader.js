// Document reader: real PDFs are generated here (pdf-lib), read back with the
// vendored pdf.js exactly as the app does, and parsed by 39-doc-reader.js.
// Expected figures are worked out independently from the generated ledger.

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const ROOT = path.join(__dirname, '..');
const _warn = console.warn; console.warn = () => {}; const _log = console.log;
console.log = (...a) => { if (String(a[0] || '').startsWith('Warning:')) return; _log(...a); };
const pdfjs = require(path.join(ROOT, 'src/vendor/pdfjs/pdf.min.js'));
pdfjs.GlobalWorkerOptions.workerSrc = path.join(ROOT, 'src/vendor/pdfjs/pdf.worker.min.js');
const { PDFDocument, StandardFonts, rgb } = require(path.join(ROOT, 'src/vendor/pdf-lib.js'));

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
const f2 = (n) => n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

// ---------------- a 6-month savings-account ledger
function ledger() {
  const t = [], months = ['2026-06', '2026-07', '2026-08', '2026-09', '2026-10', '2026-11'];
  let bal = 12000;
  const add = (date, desc, amt, dir) => { bal = Math.round((bal + (dir === 'cr' ? amt : -amt)) * 100) / 100; t.push({ date, desc, amt, dir, bal }); };
  months.forEach((m, i) => {
    add(m + '-01', 'NEFT CR SALARY ACME INDUSTRIES PVT LTD', 32000, 'cr');
    add(m + '-03', 'UPI/DR/412345/GROCERY MART', 2350.5 + i * 137, 'dr');   // shopping varies month to month
    add(m + '-05', 'NACH DR BAJAJ FINANCE LTD EMI', 4500, 'dr');
    add(m + '-10', 'ATM WDL LUCKNOW', 5000, 'dr');
    if (i === 2) add(m + '-12', 'BY CASH DEPOSIT CDM', 6000, 'cr');
    add(m + '-14', 'UPI/DR/556677/ELECTRICITY', 1830, 'dr');
    if (i === 3) { add(m + '-18', 'ECS RTN INSUFFICIENT FUNDS HDFC LOAN', 2100, 'cr'); add(m + '-18', 'ECS DR HDFC LOAN', 2100, 'dr'); add(m + '-19', 'ECS RTN CHGS INCL GST', 590, 'dr'); }
    add(m + '-20', 'IMPS/DR/TRANSFER TO SELF OWN A/C', 3000, 'dr');
    add(m + '-24', 'POS PURCHASE BIG BAZAAR', 4120.75, 'dr');
    add(m + '-28', 'UPI/CR/998877/RENT FROM TENANT', 6500, 'cr');
  });
  return { txns: t, opening: 12000 };
}
// expected figures, worked independently
function expected(L) {
  const close = (iso) => { let v = L.opening; L.txns.forEach((x) => { if (x.date <= iso) v = x.bal; }); return v; };
  const ms = ['2026-06', '2026-07', '2026-08', '2026-09', '2026-10', '2026-11'];
  const s = [], fifth = [];
  ms.forEach((m) => [5, 15, 25].forEach((d) => { const v = close(m + '-' + String(d).padStart(2, '0')); s.push(v); if (d === 5) fifth.push(v); }));
  const cr = L.txns.filter((x) => x.dir === 'cr' && !/self|own a\/c/i.test(x.desc) && !/rtn/i.test(x.desc));
  return { abb: Math.round(s.reduce((a, x) => a + x, 0) / s.length), minBal: Math.round(Math.min(...fifth)),
           credits: Math.round(cr.reduce((a, x) => a + x.amt, 0) / 6) };
}

async function statementPdf(L, opts) {
  opts = opts || {};
  const doc = await PDFDocument.create(); const font = await doc.embedFont(StandardFonts.Helvetica); const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  let page, y;
  const newPage = (first) => {
    page = doc.addPage([595, 842]); y = 800;
    if (first) {
      page.drawText('State Bank of India', { x: 40, y, size: 14, font: bold }); y -= 18;
      page.drawText('Account Name : ' + (opts.holder || 'Mr. RAM LAL VERMA'), { x: 40, y, size: 9, font }); y -= 12;
      page.drawText('Account Number : 00000031234567890      Branch : Indira Nagar, Lucknow', { x: 40, y, size: 9, font }); y -= 12;
      page.drawText('Statement from 01-06-2026 to 30-11-2026', { x: 40, y, size: 9, font }); y -= 18;
    }
    [['Txn Date', 40], ['Description', 100], ['Debit', 330], ['Credit', 400], ['Balance', 480]].forEach(([s, x]) => page.drawText(s, { x, y, size: 8.5, font: bold }));
    y -= 14;
  };
  newPage(true);
  if (!opts.newestFirst) { page.drawText('Opening Balance', { x: 100, y, size: 8.5, font }); page.drawText(f2(L.opening), { x: 480, y, size: 8.5, font }); y -= 12; }
  const rows = opts.newestFirst ? L.txns.slice().reverse() : L.txns;
  const fmtD = (iso) => { const [yy, mm, dd] = iso.split('-'); return opts.newestFirst ? dd + '/' + mm + '/' + yy.slice(2) : dd + ' ' + ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'][+mm - 1] + ' ' + yy; };
  rows.forEach((x, i) => {
    if (y < 60) { page.drawText('Page ' + doc.getPageCount() + ' of 3', { x: 270, y: 30, size: 8, font }); newPage(false); }
    const bal = (opts.tamperAt === i) ? x.bal + 5000 : x.bal;
    page.drawText(fmtD(x.date), { x: 40, y, size: 8.5, font });
    const words = x.desc.length > 34 ? [x.desc.slice(0, 34), x.desc.slice(34)] : [x.desc];
    page.drawText(words[0], { x: 100, y, size: 8.5, font });
    page.drawText(f2(x.amt), { x: x.dir === 'dr' ? 330 : 400, y, size: 8.5, font });
    page.drawText(f2(bal), { x: 480, y, size: 8.5, font });
    y -= 11;
    if (words[1]) { page.drawText(words[1], { x: 100, y, size: 8.5, font }); y -= 11; }
  });
  const sumOf = (d) => Math.round(L.txns.filter((x) => x.dir === d).reduce((a, x) => a + x.amt, 0) * 100) / 100;
  y -= 6; page.drawText('Total', { x: 100, y, size: 8.5, font: bold }); page.drawText(f2(opts.badTotal ? sumOf('dr') + 1000 : sumOf('dr')), { x: 330, y, size: 8.5, font }); page.drawText(f2(sumOf('cr')), { x: 400, y, size: 8.5, font });
  y -= 12; page.drawText('Closing Balance  ' + f2(L.txns[L.txns.length - 1].bal), { x: 100, y, size: 8.5, font });
  return doc.save();
}
async function itrPdf(ay, income) {
  const doc = await PDFDocument.create(); const font = await doc.embedFont(StandardFonts.Helvetica); const p = doc.addPage([595, 842]);
  const L = ['INDIAN INCOME TAX RETURN ACKNOWLEDGEMENT', 'Assessment Year ' + ay, 'Name   RAM LAL VERMA', 'PAN   ABCDE1234F',
    'Acknowledgement Number  123456789012345', '1  Gross Total Income   1   ' + (income + 50000).toLocaleString('en-IN'),
    '2  Total Income   2   ' + income.toLocaleString('en-IN'), '3  Net tax payable   3   12,500'];
  L.forEach((s, i) => p.drawText(s, { x: 40, y: 790 - i * 18, size: 10, font }));
  return doc.save();
}
async function slipPdf(month, net) {
  const doc = await PDFDocument.create(); const font = await doc.embedFont(StandardFonts.Helvetica); const p = doc.addPage([595, 842]);
  const L = ['ACME INDUSTRIES PVT LTD', 'Pay Slip for the month of ' + month, 'Employee  Ram Lal Verma', 'Earnings          Deductions',
    'Basic  20,000      PF  1,800', 'HRA  8,000      Professional Tax  200', 'Special Allowance  6,000', 'Gross Earnings  34,000   Total Deductions  2,000',
    'Net Pay   ' + net.toLocaleString('en-IN'), 'Net Pay in words: Thirty Two Thousand Only'];
  L.forEach((s, i) => p.drawText(s, { x: 40, y: 790 - i * 18, size: 10, font }));
  return doc.save();
}
async function scanPdf() {
  const doc = await PDFDocument.create(); const p = doc.addPage([595, 842]);
  p.drawRectangle({ x: 40, y: 400, width: 500, height: 300, color: rgb(0.8, 0.8, 0.8) });
  return doc.save();
}
async function lines(bytes) {
  const d = await pdfjs.getDocument({ data: new Uint8Array(bytes), isEvalSupported: false, disableFontFace: true, verbosity: 0 }).promise;
  const out = [];
  for (let i = 1; i <= d.numPages; i++) { const pg = await d.getPage(i); const tc = await pg.getTextContent(); out.push(...D.drItemsToLines(tc.items)); }
  return out;
}

module.exports = { ledger, expected, statementPdf, itrPdf, slipPdf, scanPdf };
if (require.main === module) (async () => {
  const L = ledger(), E = expected(L);

  // 1. a normal statement, oldest first, "05 Jun 2026" dates, wrapped descriptions, 3 pages
  let ls = await lines(await statementPdf(L));
  chk('recognised as a bank statement', D.drClassify(ls), 'bank');
  let b = D.drParseBank(ls, { borrower: 'Ram Lal Verma', today: '2026-11-30' });
  chk('every transaction read', b.txns.length, L.txns.length);
  chk('running balance adds up on every line', b.breaks, 0);
  chk('bank and holder', [b.bank, /RAM LAL VERMA/i.test(b.holder)], ['State Bank of India', true]);
  chk('6 months', b.months, 6);
  chk('average balance (5th / 15th / 25th)', b.abb, E.abb);
  chk('lowest balance on the 5th', b.minBal, E.minBal);
  chk('credits per month, own-account and returns left out', b.credits, E.credits);
  chk('salary from credits', b.salary, 32000);
  chk('recurring NACH EMI found', b.emis.map((x) => x.amt), [4500]);
  chk('one ECS return counted once', b.bounces, 1);
  chk('no warnings on a clean statement', b.warnings.map((w) => w.text), []);

  // 2. an edited statement
  ls = await lines(await statementPdf(L, { tamperAt: 30 }));
  b = D.drParseBank(ls, { borrower: 'Ram Lal Verma', today: '2026-11-30' });
  chk('edited balance is caught', b.breaks > 0 && b.warnings.some((w) => w.lvl === 'bad' && /may have been edited/.test(w.text)), true);

  // 3. newest-first, dd/mm/yy dates
  ls = await lines(await statementPdf(L, { newestFirst: true }));
  b = D.drParseBank(ls, { borrower: 'Ram Lal Verma', today: '2026-11-30' });
  chk('newest-first statement put in order', [b.from, b.to], ['2026-06-01', '2026-11-28']);
  chk('  same average balance', b.abb, E.abb);
  chk('  same EMI and return', [b.emiTotal, b.bounces], [4500, 1]);

  // 4. someone else's statement
  ls = await lines(await statementPdf(L, { holder: 'Mr. SURESH KUMAR' }));
  b = D.drParseBank(ls, { borrower: 'Ram Lal Verma', today: '2026-11-30' });
  chk('holder mismatch flagged', b.warnings.some((w) => /does not match the borrower/.test(w.text)), true);

  // 5. ITR-V
  ls = await lines(await itrPdf('2026-27', 410000));
  chk('ITR recognised', D.drClassify(ls), 'itr');
  const it = D.drParseItr(ls);
  chk('total income (not gross) and year', [it.income, it.ay], [410000, '2026-27']);

  // 6. salary slip
  ls = await lines(await slipPdf('October 2026', 32000));
  chk('salary slip recognised', D.drClassify(ls), 'salary');
  const sl = D.drParseSalary(ls);
  chk('net pay and month', [sl.net, sl.month], [32000, '2026-10']);

  // 7. a scan has no text
  ls = await lines(await scanPdf());
  chk('scanned copy recognised as such', D.drClassify(ls), 'scanned');

  // 8. combining several papers into the figures to offer
  const results = [
    { kind: 'bank', data: D.drParseBank(await lines(await statementPdf(L)), { borrower: 'Ram Lal Verma', today: '2026-11-30' }) },
    { kind: 'itr', data: D.drParseItr(await lines(await itrPdf('2025-26', 365000))) },
    { kind: 'itr', data: D.drParseItr(await lines(await itrPdf('2026-27', 410000))) },
    { kind: 'salary', data: D.drParseSalary(await lines(await slipPdf('September 2026', 31000))) },
    { kind: 'salary', data: D.drParseSalary(await lines(await slipPdf('October 2026', 33000))) },
  ];
  const found = {}; D.drCombine(results).forEach((x) => { found[x.key] = x.value; });
  // banks count gross total income less tax: (income + 50,000) - 12,500
  chk('figures offered', found, { abb: E.abb, minBal: E.minBal, credits: E.credits, emis: 4500, bounces: 1, salary: 32000, itr1: 447500, itr2: 402500 });

  // 9. date and amount readers
  chk('dates', ['05 Jun 2026 x', '05/06/26 x', '05-06-2026 x', '2026-06-05 x', '5-Jun-26 x'].map((s) => (D.drLeadDate(s) || {}).iso),
    ['2026-06-05', '2026-06-05', '2026-06-05', '2026-06-05', '2026-06-05']);
  chk('amounts with Cr / Dr', D.drAmounts('NEFT 1,23,456.78 2,000.00 Dr'), [123456.78, -2000]);

  console.log(fails ? '\n' + fails + ' CHECK(S) FAILED' : '\nALL DOCUMENT-READER CHECKS PASS');
  console.warn = _warn;
  process.exitCode = fails ? 1 : 0;
})().catch((e) => { _log('CRASH', e); process.exitCode = 1; });
