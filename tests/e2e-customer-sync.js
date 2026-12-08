// Saving a loan keeps the borrower's personal details in step on his other
// loans: blanks are filled, different values change only after a yes, nothing
// loan-specific is touched, and other people are never affected.
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const SRC = fs.readFileSync(path.join(__dirname, '..', 'src', 'app', '43-customer-sync.js'), 'utf8');
let fails = 0;
function chk(label, got, want) {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) fails++;
  console.log((ok ? 'PASS  ' : 'FAIL  ') + label + (ok ? '' : '\n        got  ' + JSON.stringify(got) + '\n        want ' + JSON.stringify(want)));
}
function world(book, answer) {
  const ctx = { JSON, String, Object, Array, Date, loans: book, asked: [], audit: [],
    confirm(m) { ctx.asked.push(m); return answer; }, logAudit(a, d) { ctx.audit.push(a + ': ' + d); }, toast() {}, save() {}, snapBefore() {},
    localStorage: { getItem: () => null, setItem() {} } };
  ctx.window = ctx; vm.createContext(ctx); vm.runInContext(SRC, ctx);
  return ctx;
}
const base = () => [
  { id: 'N', acno: 'SE-2627-0007', name: 'Mr. Ajeet Kumar Srivastava', phone: '9450000864', reltype: 'son of', relname: 'Ram Prakash Srivastava', addr: '45, Gomti Nagar, Lucknow',
    dob: '1980-04-02', occupation: 'Shopkeeper', ids: [{ t: 'Aadhaar', n: '1234' }], gname: 'Guarantor New', propdesc: 'House', principal: 100000, disb: '2026-11-20' },
  { id: 'O', acno: '16272', name: 'Ajeet Kumar Srivastava', phone: '+91 94500 00864', reltype: 'son of', relname: '', addr: '', gname: 'Guarantor Old', principal: 150000, status: 'Overdue', disb: '2025-01-08' },
  { id: 'C', acno: 'SE-16281', name: 'Mr. Ajeet Kumar Srivastava', phone: '9450000864', relname: 'Ram Prakash Srivastava', addr: '12, Old Address, Lucknow', status: 'Closed', disb: '2024-03-01' },
  { id: 'X', acno: '16244', name: 'Mr. Ajeet Kumar Srivastava', phone: '', relname: '', addr: 'Some old address', disb: '2023-01-01' },
  { id: 'W', acno: '16300', name: 'Mrs. Sunita Srivastava', phone: '9450000864', relname: '', addr: '' },          // his wife, same phone
  { id: 'D', acno: '16301', name: 'Ajeet Kumar Srivastava', phone: '9000000000', relname: '', addr: '' },          // another man, same name
];

// ---- saving the new loan: blanks filled, a different address asked about
let B = base(), W = world(B, true);
let msg = W.csOnSave(B[0]);
const L = (id) => B.find((x) => x.id === id);
chk('old loan 16272: father\'s name, address, DOB, occupation, IDs filled', [L('O').relname, L('O').addr, L('O').dob, L('O').occupation, L('O').ids.length], ['Ram Prakash Srivastava', '45, Gomti Nagar, Lucknow', '1980-04-02', 'Shopkeeper', 1]);
chk('a different address on the closed loan is asked about first', W.asked.length === 1 && /SE-16281 — Address: “12, Old Address, Lucknow” → “45, Gomti Nagar, Lucknow”/.test(W.asked[0]), true);
chk('  and updated after "OK"', L('C').addr, '45, Gomti Nagar, Lucknow');
chk('record with no phone, but two different men share this name: left alone', [L('X').relname, L('X').addr], ['', 'Some old address']);
chk('his wife (same phone, other name) untouched', [L('W').relname, L('W').addr], ['', '']);
chk('another man with the same name and a different phone untouched', [L('D').relname, L('D').addr], ['', '']);
chk('loan-specific details never copied', [L('O').gname, L('O').propdesc, L('O').principal], ['Guarantor Old', undefined, 150000]);
chk('saved message and audit entry', [/details copied to 2 other loans/.test(msg), /Customer Details Synced/.test(W.audit[0])], [true, true]);

// without the namesake, a phoneless record of his is filled (blanks only)
B = base().filter((x) => x.id !== 'D'); W = world(B, true); W.csOnSave(B[0]);
chk('record with no phone, name unique: blanks filled, existing value kept', [L('X').relname, L('X').addr], ['Ram Prakash Srivastava', 'Some old address']);
// a source with no phone gives nothing
B = base().filter((x) => x.id !== 'D'); B[3].relname = 'Wrong Father'; B[1].relname = ''; W = world(B, true); W.csOnSave(B[3]);
chk('a record with no phone never gives its details to others', L('O').relname, '');

// "Cancel" keeps the other loans' differing values
B = base(); W = world(B, false); W.csOnSave(B[0]);
chk('"Cancel": the closed loan keeps its old address, blanks still filled', [L('C').addr, L('O').addr], ['12, Old Address, Lucknow', '45, Gomti Nagar, Lucknow']);

// a blank on the loan being saved never erases what the others have
B = base(); B[0].addr = ''; W = world(B, true); W.csOnSave(B[0]);
chk('saving with a blank address erases nothing', L('C').addr, '12, Old Address, Lucknow');

// nothing to do -> no question, no message
B = base(); W = world(B, true); W.csOnSave(B[0]); W.asked = []; msg = W.csOnSave(B[0]);
chk('already in step: no question, no message', [W.asked.length, msg], [0, '']);

// ---- the one-time pass over the whole book: blanks only
B = base(); W = world(B, true);
const r = W.csFillAll(B);
chk('one-time pass fills blanks from the latest record of each customer', [L('O').relname, L('O').addr], ['Ram Prakash Srivastava', '45, Gomti Nagar, Lucknow']);
chk('  an ambiguous phoneless record is left alone', L('X').relname, '');
chk('  and never overwrites', [L('C').addr, L('X').addr], ['12, Old Address, Lucknow', 'Some old address']);
chk('  nor touches other people', [L('W').relname, L('D').relname], ['', '']);
chk('  reports what it did', r.loans >= 2 && r.fields >= 4, true);
chk('it runs only once (flag), with a restore point first', /shivam_custsync_v1/.test(SRC) && /snapBefore\('Before filling blank customer details'\)/.test(SRC), true);
chk('saveLoan calls it', /csOnSave\(rec\)/.test(fs.readFileSync(path.join(__dirname, '..', 'src', 'app', '07-loans-crud.js'), 'utf8')), true);

console.log(fails ? '\n' + fails + ' CHECK(S) FAILED' : '\nALL CUSTOMER-SYNC CHECKS PASS');
process.exitCode = fails ? 1 : 0;
