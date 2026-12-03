// Bank statement import: Axis / ICICI statements (CSV and PDF) are read, every
// credit is matched to a borrower WITHOUT the loan number, nothing is recorded
// until confirmed, and an import can be undone exactly.
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const ROOT = path.join(__dirname, '..');
const APP = path.join(ROOT, 'src', 'app');
const _log = console.log; console.warn = () => {};
console.log = (...a) => { if (String(a[0] || '').startsWith('Warning:')) return; _log(...a); };

let fails = 0;
function chk(label, got, want) {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) fails++;
  _log((ok ? 'PASS  ' : 'FAIL  ') + label + (ok ? '' : '\n        got  ' + JSON.stringify(got) + '\n        want ' + JSON.stringify(want)));
}
function world(book) {
  const store = {};
  const ctx = { console, JSON, Math, Number, String, Date, Object, Array, isFinite, RegExp, Promise, Uint8Array,
    localStorage: { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: (k) => { delete store[k]; } },
    loans: book, recomputeLoan() {}, save() { ctx._saved++; }, logAudit(a, d) { ctx._audit.push(a + ': ' + d); }, toast() {}, snapBefore(r) { ctx._snap = r; },
    monthlyInterestOf: (l) => Math.round((Number(l.tint) || 0) / (Number(l.tenure) || 1)),
    inr: (n) => '₹' + Math.round(n).toLocaleString('en-IN'), esc: (s) => String(s), currentUser: { name: 'Achintya' }, _saved: 0, _audit: [] };
  ctx.window = ctx; vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(APP, '39-doc-reader.js'), 'utf8'), ctx);
  vm.runInContext(fs.readFileSync(path.join(APP, '41-bank-import.js'), 'utf8'), ctx);
  ctx._store = store;
  return ctx;
}
const book = () => [
  { id: 'A', name: 'Ramesh Kumar', acno: 'SE-2627-0006', phone: '9839125800', emi: 10200, tint: 44800, tenure: 24, status: 'Active', payments: [] },
  { id: 'B', name: 'Lallu Singh', acno: 'SE-2627-0004', phone: '9000000004', emi: 7000, tint: 24000, tenure: 12, status: 'Active', payments: [] },
  { id: 'C', name: 'Rajguru Tiwari', acno: 'SE-2627-0002', phone: '9000000002', emi: 12000, tint: 48000, tenure: 24, status: 'Active',
    payments: [{ pid: 'PCHQ', date: '2026-11-10', mode: 'Cheque', amount: 12000, cheque: '778812', status: 'Pending' }] },
  { id: 'D', name: 'Ram Lal', acno: 'SE-2627-0008', phone: '9000000008', emi: 5000, tint: 12000, tenure: 12, status: 'Active', payments: [] },
  { id: 'E', name: 'Ram Lal', acno: 'SE-2627-0009', phone: '9000000009', emi: 5000, tint: 12000, tenure: 12, status: 'Active', payments: [] },
  { id: 'F', name: 'Mohan Verma', acno: 'SE-2627-0010', phone: '9000000010', gname: 'Suresh Chandra', gphone: '9415000001', emi: 9000, tint: 36000, tenure: 24, status: 'Active', payments: [] },
  { id: 'G', name: 'Old Closed', acno: 'SE-2627-0001', phone: '9000000001', emi: 3000, status: 'Closed', payments: [] },
];

(async () => {
  let W = world(book());

  // ---- dates and CSV layouts
  chk('dates', ['05-11-2026', '05/11/26', '05-Nov-2026', '05 Nov 2026', '2026-11-05'].map(W.biDate), Array(5).fill('2026-11-05'));
  const axisCSV = [
    'Statement of Account,,,,,,', 'Account Name : SHIVAM ENTERPRISES,,,,,,', 'Axis Bank Ltd,,,,,,', '',
    'Tran Date,CHQNO,PARTICULARS,DR,CR,BAL,SOL',
    '01-11-2026,,OPENING BALANCE,,,"50,000.00",355',
    '05-11-2026,,UPI/P2A/433912087654/RAMESH KUMAR/Axis Bank/9839125800@ybl,,"10,200.00","60,200.00",355',
    '06-11-2026,,NEFT/SBINN52026110612345/LALLU SINGH/SBIN0001234,,"7,000.00","67,200.00",355',
    '07-11-2026,,IMPS/P2A/633812345678/SURESH C/9415000001,,"9,000.00","76,200.00",355',
    '08-11-2026,778812,CLG/CHQ 778812/BOB/RAJGURU TIWARI,,"12,000.00","88,200.00",355',
    '09-11-2026,,BY CASH DEPOSIT CDM LUCKNOW,,"15,000.00","1,03,200.00",355',
    '10-11-2026,,IMPS/P2A/633800000000/TO SELF OWN A/C,,"50,000.00","1,53,200.00",355',
    '11-11-2026,,UPI/P2A/433900000001/RAM LAL/HDFC/ramlal@okhdfc,,"5,000.00","1,58,200.00",355',
    '12-11-2026,,UPI/P2A/433900000002/RAMESH KUMAR/SBI/rk.home@oksbi,,"6,000.00","1,64,200.00",355',
    '13-11-2026,,UPI/P2A/433900000003/SUNITA DEVI/PNB/sunita@paytm,,"7,000.00","1,71,200.00",355',
    '14-11-2026,,NEFT/AXISP0000000/RENT PAID/TO LANDLORD,"20,000.00",,"1,51,200.00",355',
    '30-11-2026,,SB INT PD,,12.00,"1,51,212.00",355',
  ].join('\n');
  let tx = W.biFromTable(W.biParseCSV(axisCSV));
  chk('Axis CSV: every dated line read, opening balance has no amount', tx.length, 12);
  chk('  credits vs debits', [tx.filter((t) => t.cr > 0).length, tx.filter((t) => t.dr > 0).length], [10, 1]);
  chk('  cheque column', tx[4].chq, '778812');

  const iciciCSV = [
    'DETAILED STATEMENT', 'ICICI Bank', '',
    'S No.,Value Date,Transaction Date,Cheque Number,Transaction Remarks,Withdrawal Amount (INR ),Deposit Amount (INR ),Balance (INR )',
    '1,05/11/2026,05/11/2026,-,UPI/433912087700/Payment from Ph/LALLU SINGH/9000000004@ybl/YBL1234/,0.00,"7,000.00","27,000.00"',
    '2,06/11/2026,06/11/2026,-,MMT/IMPS/633812345699/MOHAN VERMA/HDFC Bank,0.00,"9,000.00","36,000.00"',
    '3,07/11/2026,07/11/2026,-,NEFT-SBINN52026110799999-RAJGURU TIWARI-SBIN0005678,0.00,"12,000.00","48,000.00"',
  ].join('\n');
  tx = W.biFromTable(W.biParseCSV(iciciCSV));
  chk('ICICI CSV: transaction date, remarks, deposit column', tx.map((t) => [t.date, t.cr]), [['2026-11-05', 7000], ['2026-11-06', 9000], ['2026-11-07', 12000]]);

  // ---- narrations
  const D = (s) => { const d = W.biDetails(s); return [d.mode, d.name, d.vpa, d.utr, d.phones.join(',')]; };
  chk('Axis UPI', D('UPI/P2A/433912087654/RAMESH KUMAR/Axis Bank/9839125800@ybl'), ['UPI', 'RAMESH KUMAR', '9839125800@ybl', '433912087654', '9839125800']);
  chk('ICICI UPI', D('UPI/433912087700/Payment from Ph/LALLU SINGH/9000000004@ybl/YBL1234/'), ['UPI', 'LALLU SINGH', '9000000004@ybl', '433912087700', '9000000004']);
  chk('Axis NEFT', D('NEFT/SBINN52026110612345/LALLU SINGH/SBIN0001234').slice(0, 2), ['NEFT', 'LALLU SINGH']);
  chk('ICICI NEFT', D('NEFT-SBINN52026110799999-RAJGURU TIWARI-SBIN0005678').slice(0, 2), ['NEFT', 'RAJGURU TIWARI']);
  chk('ICICI IMPS', D('MMT/IMPS/633812345699/MOHAN VERMA/HDFC Bank').slice(0, 2), ['IMPS', 'MOHAN VERMA']);
  chk('cheque number', W.biDetails('CLG/CHQ 778812/BOB/RAJGURU TIWARI').chq, '778812');

  // ---- matching (the loan number is never needed)
  W = world(book());
  const rows = W.biFromTable(W.biParseCSV(axisCSV)).filter((t) => t.cr > 0);
  const M = rows.map((t) => W.biMatch(t, W.loans, {}));
  const view = M.map((m) => [m.tx.date.slice(8), m.status, m.loanId, m.kind]);
  chk('UPI from the borrower\'s phone', view[0], ['05', 'matched', 'A', 'payment']);
  chk('NEFT: name + EMI', view[1], ['06', 'matched', 'B', 'payment']);
  chk('IMPS: guarantor\'s phone', view[2], ['07', 'matched', 'F', 'payment']);
  chk('cheque already in the app as Pending: reported, not changed unless ticked', view[3], ['08', 'exists', 'C', 'chequeClear']);
  chk('cash deposit: not matched', view[4].slice(0, 2), ['09', 'none']);
  chk('own-account transfer: skipped', view[5].slice(0, 2), ['10', 'skip']);
  chk('two "Ram Lal" loans with the same EMI: check, both offered', [view[6][1], M[6].choices], ['check', ['D', 'E']]);
  chk('name fits but amount does not: check', [view[7][1], view[7][2], /part payment/.test(M[7].reason)], ['check', 'A', true]);
  chk('unknown sender, amount equals one EMI: check only', [view[8][1], view[8][2]], ['check', 'B']);
  chk('bank interest: skipped', view[9][1], 'skip');
  chk('closed loans are never offered', M.some((m) => m.loanId === 'G' || m.choices.includes('G')), false);

  // remembered payer: the son's UPI ID linked once matches next time
  const m2 = W.biMatch(rows[7], W.loans, { 'vpa:rk.home@oksbi': 'A' });
  chk('remembered UPI ID: matched whatever the amount', [m2.status, m2.loanId, /Known payer/.test(m2.reason)], ['matched', 'A', true]);
  const nm = W.biMatch({ date: '2026-11-20', desc: 'NEFT/SBIN000/LALLU SINGH/SBIN0001234', cr: 3000 }, W.loans, { 'name:LALLU SINGH': 'B' });
  chk('remembered name only: amount must fit, else check', [nm.status, nm.loanId], ['check', 'B']);

  // ---- a payment for that borrower is already in the app: report only, never override
  W = world(book());
  W.loans[0].payments.push({ pid: 'HAND1', date: '2026-11-07', mode: 'Cash', amount: 10200, status: 'Cleared' });   // typed in by hand, 2 days later
  W.loans[1].payments.push({ pid: 'HAND2', date: '2026-11-28', mode: 'Online', amount: 3500, ref: '', status: 'Cleared' });   // same month, other amount
  const ex = W.biFromTable(W.biParseCSV(axisCSV)).filter((t) => t.cr > 0).map((t) => W.biMatch(t, W.loans, {}));
  chk('same borrower, same amount, different date: "Already has a payment"', [ex[0].status, ex[0].loanId, /In the app: ₹10,200 on .*Cash/.test(ex[0].reason)], ['exists', 'A', true]);
  chk('same borrower, payment already this month: reported too', [ex[1].status, ex[1].loanId, /₹3,500/.test(ex[1].reason)], ['exists', 'B', true]);
  const exact = W.biMatch({ date: '2026-11-07', desc: 'UPI/P2A/433999999999/RAMESH KUMAR/Axis/9839125800@ybl', cr: 10200 }, W.loans, {});
  chk('same date and amount: already recorded, skipped', exact.status, 'already');
  const untouched = JSON.stringify(W.loans.map((l) => l.payments));
  W.biRecord(ex.filter((m) => m.status === 'matched'), { files: ['x.csv'] });
  chk('recording the rest leaves the hand-typed payments exactly as they were',
    W.loans[0].payments.concat(W.loans[1].payments).filter((p) => /HAND/.test(p.pid)), JSON.parse(untouched)[0].concat(JSON.parse(untouched)[1]));
  chk('  and nothing was added to those two borrowers', [W.loans[0].payments.length, W.loans[1].payments.length], [1, 1]);

  // ---- record, then undo
  W = world(book());
  const all = W.biFromTable(W.biParseCSV(axisCSV)).filter((t) => t.cr > 0).map((t) => W.biMatch(t, W.loans, {}));
  all.forEach((m) => { m.use = m.status === 'matched'; m.remember = /Name and amount|Phone/.test(m.reason); });
  chk('nothing already in the app is ticked by default', all.filter((m) => m.use && (m.status === 'exists' || m.status === 'already')).length, 0);
  all[3].use = true;                                                     // owner ticks: mark the cheque cleared
  all[8].loanId = 'B'; all[8].use = true; all[8].remember = true;      // owner confirms Sunita pays for Lallu Singh
  all[4].loanId = 'D'; all[4].use = true;                               // owner assigns the cash deposit
  const imp = W.biRecord(all.filter((m) => m.use), { files: ['Axis_Nov.csv'] });
  const L = (id) => W.loans.find((l) => l.id === id);
  chk('restore point taken first', W._snap, 'Before bank statement import');
  chk('payments added', [L('A').payments.length, L('B').payments.length, L('F').payments.length, L('D').payments.length], [1, 2, 1, 1]);
  chk('recorded as the statement says', (({ date, mode, amount, ref, status }) => ({ date, mode, amount, ref, status }))(L('A').payments[0]),
    { date: '2026-11-05', mode: 'Online', amount: 10200, ref: '433912087654', status: 'Cleared' });
  chk('cash deposit recorded as cash', [L('D').payments[0].mode, L('D').payments[0].ref], ['Cash', 'Bank cash deposit']);
  chk('cheque marked cleared, not added twice', [L('C').payments.length, L('C').payments[0].status], [1, 'Cleared']);
  chk('payers remembered', Object.keys(JSON.parse(W._store.shivam_payers_v1)).sort(), ['name:LALLU SINGH', 'name:SURESH', 'vpa:9839125800@ybl', 'vpa:sunita@paytm']);
  chk('import kept in the history', [imp.added.length, imp.cleared.length], [5, 1]);

  // the same statement again: everything already recorded
  const again = W.biFromTable(W.biParseCSV(axisCSV)).filter((t) => t.cr > 0).map((t) => W.biMatch(t, W.loans, JSON.parse(W._store.shivam_payers_v1)));
  chk('importing the same statement twice records nothing new', again.filter((m) => m.status === 'matched').length, 0);

  // a payment typed by hand after the import must survive the undo
  L('A').payments.push({ pid: 'MANUAL', date: '2026-11-20', mode: 'Cash', amount: 500, status: 'Cleared' });
  const n = W.biUndo(imp.id);
  chk('undo reverses exactly the import', [n, L('A').payments.map((p) => p.pid), L('B').payments.length, L('D').payments.length, L('C').payments[0].status],
    [6, ['MANUAL'], 0, 0, 'Pending']);
  chk('undo is recorded and cannot run twice', [JSON.parse(W._store.shivam_bankimports_v1)[0].undone, W.biUndo(imp.id)], [true, 0]);
  chk('both steps in the audit log', W._audit.map((a) => a.split(':')[0]), ['Bank Statement Imported', 'Bank Import Undone']);

  // ---- PDF statements go through the same reader as the credit appraisal
  const pdfjs = require(path.join(ROOT, 'src/vendor/pdfjs/pdf.min.js'));
  pdfjs.GlobalWorkerOptions.workerSrc = path.join(ROOT, 'src/vendor/pdfjs/pdf.worker.min.js');
  const { PDFDocument, StandardFonts } = require(path.join(ROOT, 'src/vendor/pdf-lib.js'));
  const doc = await PDFDocument.create(); const font = await doc.embedFont(StandardFonts.Helvetica); const pg = doc.addPage([595, 842]);
  const lines = ['AXIS BANK', 'Statement of Account', 'Tran Date   Chq No   Particulars   Debit   Credit   Balance   Init.Br', 'OPENING BALANCE   50,000.00',
    '05-11-2026   UPI/P2A/433912087654/RAMESH KUMAR/Axis   10,200.00   60,200.00   355', 'Bank/9839125800@ybl',
    '06-11-2026   NEFT/SBINN52026110612345/LALLU SINGH   7,000.00   67,200.00   355', '14-11-2026   NEFT/AXISP0000000/RENT PAID   20,000.00   47,200.00   355'];
  lines.forEach((s, i) => pg.drawText(s, { x: 30, y: 800 - i * 16, size: 8.5, font }));
  const pd = await pdfjs.getDocument({ data: new Uint8Array(await doc.save()), isEvalSupported: false, verbosity: 0 }).promise;
  const tc = await (await pd.getPage(1)).getTextContent();
  W = world(book());
  const fromPdf = W.drParseBank(W.drItemsToLines(tc.items), {}).txns;
  const cr = fromPdf.filter((t) => t.dir === 'cr').map((t) => W.biMatch({ date: t.date, desc: t.desc, cr: t.amt, chq: '' }, W.loans, {}));
  chk('PDF: credits found, wrapped narration joined, matched', cr.map((m) => [m.amount, m.status, m.loanId, m.det.vpa]), [[10200, 'matched', 'A', '9839125800@ybl'], [7000, 'matched', 'B', '']]);

  _log(fails ? '\n' + fails + ' CHECK(S) FAILED' : '\nALL BANK-IMPORT CHECKS PASS');
  process.exitCode = fails ? 1 : 0;
})().catch((e) => { _log('CRASH', e); process.exitCode = 1; });
