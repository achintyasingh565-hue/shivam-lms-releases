// Reported: saving the GST invoice as PDF offered the file name
// "Shivam Enterprises Loan Management System" instead of the customer.
// The Save-as-PDF dialog names the file after the APP window's title; documents
// printed from a frame must lend their own title to the window while printing.

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const APP = path.join(__dirname, '..', 'src', 'app');
const read = (f) => fs.readFileSync(path.join(APP, f), 'utf8');
function extract(src, name) {
  const i = src.indexOf('function ' + name + '(');
  if (i < 0) throw new Error('not found: ' + name);
  let b = src.indexOf('{', i), d = 0;
  for (let j = b; j < src.length; j++) { if (src[j] === '{') d++; else if (src[j] === '}' && --d === 0) return src.slice(i, j + 1); }
}
let fails = 0;
function chk(label, got, want) {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) fails++;
  console.log((ok ? 'PASS  ' : 'FAIL  ') + label + (ok ? '' : '\n        got  ' + JSON.stringify(got) + '\n        want ' + JSON.stringify(want)));
}

const r17 = read('17-restructure.js');
const timers = [];
const ctx = { String, document: { title: 'Shivam Enterprises Loan Management System' }, setTimeout: (f) => timers.push(f), window: {} };
vm.createContext(ctx);
vm.runInContext(['_docClean', '_docFileName', 'printFrameWin'].map((n) => extract(r17, n)).join('\n') + '\nthis.F=_docFileName; this.P=printFrameWin;', ctx);

// 1. printing a frame lends its title to the window, then gives it back
let seen = null;
const frame = { document: { title: 'Achintya_SE-2627-0015_Tax_Invoice_SE-26-27-0001' }, focus() {}, print() { seen = ctx.document.title; } };
ctx.P(frame);
chk('file is named after the document while printing', seen, 'Achintya_SE-2627-0015_Tax_Invoice_SE-26-27-0001');
timers.forEach((f) => f());
chk('app title comes back afterwards', ctx.document.title, 'Shivam Enterprises Loan Management System');

// 2. the GST invoice / credit note titles name the customer
const gst = read('37-gst-invoice.js');
chk('tax invoice title uses customer, A/C and invoice no.', /_docFileName\(p\.name, p\.acno, \(isCN \? 'Credit_Note_' : 'Tax_Invoice_'\)/.test(gst), true);
chk('  which comes out as', ctx.F('Achintya', 'SE-2627-0015', 'Tax_Invoice_' + 'SE/26-27/0001'.replace(/\//g, '-')), 'Achintya_SE-2627-0015_Tax_Invoice_SE-26-27-0001');

// 3. no document is printed from a frame without its own name any more
const offenders = fs.readdirSync(APP).filter((f) => f.endsWith('.js')).filter((f) => {
  const s = read(f);
  if (!/contentWindow\.print\(\)/.test(s)) return false;
  return !/document\.title\s*=/.test(s);   // printing directly is fine only where the file sets the title itself
});
chk('every frame print carries a file name', offenders, []);
chk('receipt, schedules, notices, Loan File, invoice and appraisal memo use the helper',
  ['08-certificate.js', '17-restructure.js', '18-docgen.js', '31-loan-file.js', '37-gst-invoice.js', '38-appraisal.js'].filter((f) => !/printFrameWin\(/.test(read(f))), []);

console.log(fails ? '\n' + fails + ' CHECK(S) FAILED' : '\nALL PRINT-FILENAME CHECKS PASS');
process.exitCode = fails ? 1 : 0;
