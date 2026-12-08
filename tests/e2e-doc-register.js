// Document reference numbers (NOC / RCP / LTR), the No Dues tracking, and the
// UPI / NEFT / RTGS / IMPS split of online payments.
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const ROOT = path.join(__dirname, '..');
const APP = path.join(ROOT, 'src', 'app');
const rd = (f) => fs.readFileSync(path.join(APP, f), 'utf8');
let fails = 0;
function chk(label, got, want) {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) fails++;
  console.log((ok ? 'PASS  ' : 'FAIL  ') + label + (ok ? '' : '\n        got  ' + JSON.stringify(got) + '\n        want ' + JSON.stringify(want)));
}
function el(v) { return { value: v || '', innerHTML: '', textContent: '', style: {}, dataset: {} }; }
function world(book, today) {
  const store = {};
  const E = { loadLoan: el(), f_date: el(today), f_name: el(), f_ref: el(), f_secured: el('no'), f_papers: el(), f_certno: el(), f_nocTrack: el() };
  const ctx = {
    String, Object, Array, JSON, Number, Math, Date, parseInt, RegExp,
    loans: book, saves: 0, audits: [],
    todayISO: () => today, fmtDate: (s) => s ? s.split('-').reverse().join('-') : '',
    esc: (s) => String(s == null ? '' : s), save() { ctx.saves++; }, logAudit(a, b) { ctx.audits.push(a + ': ' + b); },
    toast() {}, confirm: () => true, recycleLoad: () => [],
    localStorage: { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: (k) => { delete store[k]; } },
    document: { getElementById: (id) => E[id] || null }
  };
  ctx.window = ctx; vm.createContext(ctx);
  vm.runInContext(rd('44-doc-register.js'), ctx);
  ctx.E = E; ctx.store = store;
  return ctx;
}
const pidAt = (ms) => 'P' + ms.toString(36) + 'abc123';

// ---- financial year and the series
let W = world([], '2026-12-08');
chk('financial year runs April to March', [W.docFy('2026-12-08'), W.docFy('2027-03-31'), W.docFy('2027-04-01'), W.docFy('2026-03-31')], ['26-27', '26-27', '27-28', '25-26']);
chk('first numbers of each series', [W.docNextNo('NOC', '2026-12-08'), W.docNextNo('NOC', '2026-12-08'), W.docNextNo('RCP', '2026-12-08'), W.docNextNo('LTR', '2026-12-08')],
  ['NOC/26-27/0001', 'NOC/26-27/0002', 'RCP/26-27/0001', 'LTR/26-27/0001']);
chk('new year starts again at 0001', W.docNextNo('NOC', '2027-04-02'), 'NOC/27-28/0001');
chk('peek does not take a number', [W.docPeekNo('LTR', '2026-12-08'), W.docPeekNo('LTR', '2026-12-08'), W.docNextNo('LTR', '2026-12-08')], ['LTR/26-27/0002', 'LTR/26-27/0002', 'LTR/26-27/0002']);
// numbers already on loans (issued on the other computer) are never reused
W = world([{ id: 'X', noc: { no: 'NOC/26-27/0007' }, payments: [{ rcpNo: 'RCP/26-27/0011' }] }], '2026-12-08');
chk('numbers on synced loans are respected', [W.docNextNo('NOC', '2026-12-08'), W.docNextNo('RCP', '2026-12-08')], ['NOC/26-27/0008', 'RCP/26-27/0012']);

// ---- register: reprint keeps the number
W = world([], '2026-12-08');
const a1 = W.docRegIssue({ type: 'LTR', key: 'bl:1', title: 'Letter' }), a2 = W.docRegIssue({ type: 'LTR', key: 'bl:1', title: 'Letter' }), a3 = W.docRegIssue({ type: 'LTR', key: 'bl:2', title: 'Letter' });
chk('reprint keeps its number and is counted', [a1.no, a2.no, a2.prints, a3.no], ['LTR/26-27/0001', 'LTR/26-27/0001', 2, 'LTR/26-27/0002']);
chk('restoring a backup adds, never drops', [W.docRegMerge([{ no: 'LTR/26-27/0001', type: 'LTR', prints: 5 }, { no: 'LTR/26-27/0009', type: 'LTR' }]), W.docRegLoad().length, W.docRegLoad()[0].prints], [1, 3, 5]);
chk('next number after a restored one', W.docNextNo('LTR', '2026-12-08'), 'LTR/26-27/0010');
// a notice / letter shows the number it will get, and gets exactly that
W = world([], '2026-12-08');
const shown = W.docLtrFor('dn:16272|demand|2026-12-08', '2026-12-08');
const got = W.docLtrIssue({ key: 'dn:16272|demand|2026-12-08', date: '2026-12-08', title: 'Demand notice' });
chk('notice: shown number = issued number; reprint keeps it', [shown, got.no, W.docLtrFor('dn:16272|demand|2026-12-08', '2026-12-08'), W.docIsLtr(got.no)], ['LTR/26-27/0001', 'LTR/26-27/0001', 'LTR/26-27/0001', true]);

// ---- online payment channel
chk('channel from the payment', [W.payChannel({ mode: 'Online', via: 'NEFT' }), W.payChannel({ mode: 'Online', ref: 'UPI' }), W.payChannel({ mode: 'Online', ref: '612345678901' }), W.payChannel({ mode: 'Cash' }), W.payChannel({ mode: 'Cheque' })],
  ['NEFT', 'UPI', 'Online', 'Cash', 'Cheque']);
chk('receipt mode text', [W.payModeText({ mode: 'Online', via: 'RTGS' }), W.payModeText({ mode: 'Online' }), W.payModeText({ mode: 'Cash' })], ['Online (RTGS)', 'Online', 'Cash']);

// ---- payment receipts
const newP = { pid: pidAt(Date.UTC(2026, 11, 9)), date: '2026-12-09', amount: 5000, mode: 'Online', via: 'UPI' };
const oldP = { pid: pidAt(Date.UTC(2026, 5, 1)), date: '2026-06-01', amount: 5000, mode: 'Cash' };
const noPid = { date: '2025-06-01', amount: 100, mode: 'Cash' };
const loan = { id: 'L1', acno: '16272', name: 'Ajeet', payments: [oldP, noPid, newP] };
W = world([loan], '2026-12-09');
chk('older payments keep their old receipt number', [W.docRcpNo(loan, oldP, 0), W.docRcpNo(loan, noPid, 1), W.docRcpEligible(oldP)], ['RCP/16272/1', 'RCP/16272/2', false]);
chk('new payment shows the next RCP number before printing', W.docRcpNo(loan, newP, 2), 'RCP/26-27/0001');
const r1 = W.docRcpIssue(loan, newP), r2 = W.docRcpIssue(loan, newP);
chk('printing gives it the number, kept on the payment; reprint keeps it', [r1, r2, newP.rcpNo, W.docRegLoad().length, W.docRegLoad()[0].prints], ['RCP/26-27/0001', 'RCP/26-27/0001', 'RCP/26-27/0001', 1, 2]);
chk('an old payment printed now is not numbered in the new series', W.docRcpIssue(loan, oldP), '');

// ---- No Dues Certificate
const L = (o) => Object.assign({ status: 'Closed', name: 'Ajeet Kumar', payments: [] }, o);
const book = [L({ id: 'A', acno: '16272', secured: true }), L({ id: 'B', acno: 'SE-2627-0007', status: 'Active', secured: true })];
W = world(book, '2026-12-08');
W.E.loadLoan.value = 'A'; W.E.f_secured.value = 'yes';
chk('before printing: the next number, marked as not yet given', [W.docNocCurrent().no, W.docNocCurrent().issued], ['NOC/26-27/0001', false]);
let e = W.docNocIssue();
chk('printing gives the certificate its number, kept on the loan', [e.no, book[0].noc.no, book[0].noc.kind, book[0].noc.papers, book[0].noc.date], ['NOC/26-27/0001', 'NOC/26-27/0001', 'returned', 'returned', '2026-12-08']);
chk('  title: No Dues & No Objection', book[0].noc.title, 'No Dues & No Objection Certificate');
W.E.f_papers.value = 'B';
e = W.docNocIssue();
chk('reprint (papers now retained) keeps the number', [e.no, book[0].noc.prints, book[0].noc.papers, book[0].noc.retainedFor], ['NOC/26-27/0001', 2, 'retained', 'SE-2627-0007']);
W.docNocTrack();
chk('NOC screen: number + acknowledgement pending', [W.E.f_certno.value, /Acknowledgement pending/.test(W.E.f_nocTrack.innerHTML)], ['NOC/26-27/0001', true]);
W.docNocAck();
chk('"Acknowledgement received" is recorded', [book[0].noc.ackAt, /Acknowledgement received 08-12-2026/.test(W.E.f_nocTrack.innerHTML), W.docRegLoad()[0].ackAt], ['2026-12-08', true, '2026-12-08']);
W.docNocAck(true);
chk('  and can be undone', [book[0].noc.ackAt, W.docRegLoad()[0].ackAt || ''], [undefined, '']);
// unsecured, another borrower
W.E.loadLoan.value = ''; W.E.f_secured.value = 'no'; W.E.f_name.value = 'Walk-in'; W.E.f_ref.value = '99';
const m1 = W.docNocIssue(), m2 = W.docNocIssue();
chk('a certificate typed by hand also gets a number, kept on reprint', [m1.no, m2.no, m1.title], ['NOC/26-27/0002', 'NOC/26-27/0002', 'No Dues Certificate']);

// ---- Documents issued register
W.docLtrIssue({ key: 'bl:x', title: 'Letter' });
const D = W.repDocsData();
chk('register lists the year’s documents with pending acknowledgements', [D.fy, D.rows.map((r) => r.no), D.pend], ['26-27', ['LTR/26-27/0001', 'NOC/26-27/0001', 'NOC/26-27/0002'], 2]);

// ---- wiring
const cert = rd('08-certificate.js'), lh = rd('28-letterhead.js'), dn = rd('17-restructure.js');
chk('printCert numbers the certificate before printing', /docNocIssue\(\)[\s\S]{0,200}logAudit\('Document Printed'/.test(cert), true);
chk('both pages show the certificate number; loan A/C stays in the text', /\$\('c_ref'\)\.textContent=certNo/.test(cert) && /\$\('r_ref'\)\.textContent=certNo/.test(cert) && /\$\('c_ref2'\)\.textContent=ref/.test(cert) && /\$\('r_t_ref'\)\.textContent=certNo/.test(cert), true);
chk('NOC mode of payment taken from the final payment (UPI/NEFT/RTGS/IMPS)', /payChannel\(_last\)/.test(cert), true);
chk('receipt numbered at print, older ones unchanged', /docRcpIssue\(l, l\.payments\[idx\]\)/.test(cert) && /docRcpNo\(l, p, idx\)/.test(cert), true);
chk('payment forms save UPI / NEFT / RTGS / IMPS', /p\.via=\$\('payb_via'\)\.value/.test(cert) && /p\.via=\$\('pay_via'\)\.value/.test(rd('07-loans-crud.js')) && /p\.via = d\.mode/.test(rd('41-bank-import.js')), true);
chk('letterhead: LTR number at print', /docLtrIssue\(\{ date: dateISO, key: 'bl:'/.test(lh), true);
chk('default notice: LTR number, shown = printed', /docLtrIssue\(\{ date:d\.today, key:_dnKey\(d\)/.test(dn) && /var ref=_dnRef\(d\);/.test(dn), true);
chk('register in the backup and the cloud snapshot', /docreg:\(typeof docRegLoad/.test(rd('15-init-errors.js')) && /docRegMerge\(extras\.docreg\)/.test(rd('14-pwa-backup.js')) && /_payload\.docreg = docRegLoad\(\)/.test(rd('20-cloud-sync.js')) && /docRegMerge\(_d\.docreg\)/.test(rd('20-cloud-sync.js')), true);
chk('Reports → Documents Issued', /docs:\(typeof repDocs==='function'/.test(rd('02-helpers-nav.js')) && /data-r="docs"/.test(fs.readFileSync(path.join(ROOT, 'src', 'views', 'reports.html'), 'utf8')), true);
const view = fs.readFileSync(path.join(ROOT, 'src', 'views', 'certificates.html'), 'utf8');
chk('NOC screen: certificate number, tracking, UPI/NEFT/RTGS/IMPS, Loan A/C label', /id="f_certno"/.test(view) && /id="f_nocTrack"/.test(view) && /<option value="RTGS">RTGS<\/option>/.test(view) && /<label>Loan A\/C No\.<\/label><input id="f_ref"/.test(view), true);
chk('acknowledgement table: Certificate Ref. No. / Certificate Date; Loan A/C row on the certificate', /Certificate Ref\. No\./.test(view) && /Certificate Date/.test(view) && /id="c_t_acno"/.test(view), true);

console.log(fails ? '\n' + fails + ' CHECK(S) FAILED' : '\nALL DOCUMENT-NUMBER CHECKS PASS');
process.exitCode = fails ? 1 : 0;
