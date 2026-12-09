// Bank details on the GST tax invoice and the payment receipt: the firm's Axis
// current account from Firm Details, built by 40-bank-details.js.
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const ROOT = path.join(__dirname, '..');
const APP = path.join(ROOT, 'src', 'app');
const src = (f) => fs.readFileSync(path.join(APP, f), 'utf8');
let fails = 0;
function chk(label, got, want) {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) fails++;
  console.log((ok ? 'PASS  ' : 'FAIL  ') + label + (ok ? '' : '\n        got  ' + JSON.stringify(got) + '\n        want ' + JSON.stringify(want)));
}
function world(firm) {
  const ctx = { String, Number, Math, JSON, Object, Array,
    esc: (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])),
    FIRM: () => firm };
  ctx.window = ctx; vm.createContext(ctx);
  vm.runInContext(src('40-bank-details.js'), ctx);
  return ctx;
}
const helpers = src('02-helpers-nav.js'), def = {};
['bankName', 'bankBranch', 'bankAcName', 'bankAcno', 'bankIfsc', 'bankAcType', 'bankUpi'].forEach((k) => { const m = helpers.match(new RegExp(k + ":\\s*'([^']*)'")); def[k] = m && m[1]; });
chk('Firm Details defaults: the Axis current account', def, { bankName: 'Axis Bank', bankBranch: 'Indira Nagar, Lucknow', bankAcName: 'SHIVAM ENTERPRISES',
  bankAcno: '926020030149552', bankIfsc: 'UTIB0000355', bankAcType: 'Current', bankUpi: 'achintyasingh565-10@okaxis' });

const W = world(Object.assign({ name: 'SHIVAM ENTERPRISES' }, def));
let h = W.bankBoxHTML({ acno: 'SE-2627-0015', what: 'emi' });
chk('the agreed line', /Please pay your EMIs to the following account, quoting your loan A\/C no\. <b>SE-2627-0015<\/b>\./.test(h), true);
chk('account name, type, bank, IFSC, account no., UPI', ['SHIVAM ENTERPRISES', 'Current', 'Axis Bank, Indira Nagar, Lucknow', 'UTIB0000355', '926020030149552', 'achintyasingh565-10@okaxis'].every((x) => h.includes(x)), true);
// a saved copy (this device or the cloud) that still has the old UPI ID shows the new one
{
  const store = { shivam_firm_v1: JSON.stringify({ name: 'SHIVAM ENTERPRISES', bankUpi: 'shivamenterprises002@axisbank', bankAcno: '926020030149552' }) };
  const c = { console, JSON, Object, Array, String, Number, Math, Date, isFinite, localStorage: { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = v; }, removeItem: () => {} },
    document: { getElementById: () => null, querySelectorAll: () => [] } };
  c.window = c; vm.createContext(c);
  // just the defaults and FIRM() — the rest of the file needs the page
  const def0 = helpers.slice(helpers.indexOf('const FIRM_DEFAULT'), helpers.indexOf('};', helpers.indexOf('const FIRM_DEFAULT')) + 2);
  const fi = helpers.indexOf('function FIRM()'), fe = helpers.indexOf('return FIRM_DEFAULT;', fi);
  vm.runInContext(def0.replace('const FIRM_DEFAULT', 'var FIRM_DEFAULT') + '\n' + helpers.slice(fi, helpers.indexOf('}', fe) + 1), c);
  chk('old saved UPI ID replaced by the new one', typeof c.FIRM === 'function' ? c.FIRM().bankUpi : 'FIRM missing', 'achintyasingh565-10@okaxis');
}
chk('no QR code', /<svg|qrcode/i.test(h), false);
chk('clean sans font with even figures', /font-family:-apple-system[^"]*sans-serif;font-variant-numeric:lining-nums tabular-nums/.test(h), true);
chk('interest-only wording', /Please pay your monthly interest/.test(W.bankBoxHTML({ acno: 'X', what: 'interest' })), true);
chk('no account number: no box', world(Object.assign({}, def, { bankAcno: ' ' })).bankBoxHTML({ acno: 'X' }), '');
chk('no UPI ID: the line is left out', /UPI ID/.test(world(Object.assign({}, def, { bankUpi: '' })).bankBoxHTML({ acno: 'X' })), false);

const gst = src('37-gst-invoice.js'), rc = src('08-certificate.js');
chk('GST invoice carries it (not credit notes)', /This credit note cancels[\s\S]{0,900}bankBoxHTML\(\{ acno: p\.acno/.test(gst), true);
chk('receipt carries it while a balance is owed', /bal>0\)\?bankBoxHTML\(\{acno:l\.acno/.test(rc), true);
chk('receipt adds the next EMI and the amount in words', /_rcNextRow\(l, idx, bal\)/.test(rc) && /Amount in words: Rupees/.test(rc), true);
chk('receipt uses the shared document styling (clean font)', /docBrandCSS\(\)/.test(rc), true);
chk('not added to notices or the welcome letter', /bankBoxHTML/.test(src('17-restructure.js') + src('26-welcome-letter.js')), false);
const fd = src('24-firm-details.js');
chk('Firm Details shows and saves the bank fields', ['firm_bankName', 'firm_bankBranch', 'firm_bankAcName', 'firm_bankAcType', 'firm_bankAcno', 'firm_bankIfsc', 'firm_bankUpi'].every((x) => fd.split(x).length >= 3), true);

// next-EMI line only on the latest receipt of a running loan
function ex(s, n) { const i = s.indexOf('function ' + n + '('); let b = s.indexOf('{', i), d = 0; for (let j = b; j < s.length; j++) { if (s[j] === '{') d++; else if (s[j] === '}' && --d === 0) return s.slice(i, j + 1); } }
const c = { String, Number, inr: (n) => '₹' + Math.round(n).toLocaleString('en-IN'), fmtDate: (v) => v.split('-').reverse().join('-'), Array };
vm.createContext(c); vm.runInContext(ex(rc, '_rcNextRow') + ';this.N=_rcNextRow;', c);
const L = { emi: 10200, due: '2027-01-05', status: 'Active', payments: [{ date: '2026-11-05' }, { date: '2026-12-05' }] };
chk('latest receipt: next EMI shown', /₹10,200 due on <b>05-01-2027<\/b>/.test(c.N(L, 1, 214200)), true);
chk('older receipt: not shown', c.N(L, 0, 224400), '');
chk('loan cleared: not shown', c.N(L, 1, 0), '');

console.log(fails ? '\n' + fails + ' CHECK(S) FAILED' : '\nALL BANK-DETAILS CHECKS PASS');
process.exitCode = fails ? 1 : 0;
