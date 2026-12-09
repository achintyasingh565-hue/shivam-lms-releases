// Letter to the customer after the appraisal: in-principle sanction letter and
// eligibility certificate. Figures on the flat model; no internal score.
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const APP = path.join(__dirname, '..', 'src', 'app');
let fails = 0;
function chk(label, got, want) {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) fails++;
  console.log((ok ? 'PASS  ' : 'FAIL  ') + label + (ok ? '' : '\n        got  ' + JSON.stringify(got) + '\n        want ' + JSON.stringify(want)));
}
const ctx = { console, JSON, Math, Number, String, Date, Object, Array, isFinite, RegExp,
  FIRM: () => ({ name: 'SHIVAM ENTERPRISES', address: 'Lucknow', phones: '9000000000' }),
  inrWords: (n) => (n === 190000 ? 'One Lakh Ninety Thousand Only' : 'Amount Only'), document: { getElementById: () => null } };
ctx.window = ctx; vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(APP, '45-customer-letter.js'), 'utf8'), ctx);
const o = { no: 'LTR/26-27/0007', date: '2026-12-09', name: 'Ravi Kumar Singh', reltype: 'son of', relname: 'Ram Singh', addr: 'Gomti Nagar, Lucknow', phone: '9876543210',
  acno: 'SE-2627-0040', type: 'Personal', principal: 190000, rate: 2, tenure: 24, deductions: 7600, due: '2027-01-10', docs: ['Bank statement — Axis Bank, 01-06-26 to 30-11-26', 'Salary slips — Sep 26, Oct 26, Nov 26'] };
const t = ctx.custTerms(o);
chk('flat model: EMI, interest, total, net disbursal', [t.emi, t.tint, t.tpay, t.net], [11717, 91200, 281200, 182400]);
let h = ctx.custLetterHTML('sanc', o);
chk('sanction letter: title, number, amount in words, terms', [/IN-PRINCIPLE SANCTION LETTER/.test(h), /LTR\/26-27\/0007/.test(h), /One Lakh Ninety Thousand Only/.test(h),
  /₹11,717<\/b> × 24/.test(h), /₹2,81,200/.test(h), /₹1,82,400/.test(h), /10th of every month/.test(h)], [true, true, true, true, true, true, true]);
chk('  papers listed, conditions, validity 30 days, acceptance', [/Salary slips — Sep 26/.test(h), /credit bureau \(CIBIL\)/.test(h), /08 January 2027/.test(h), /Accepted by the borrower/.test(h)], [true, true, true, true]);
chk('  no internal score, grade or banking analysis', /score|grade|FOIR|risk|Banking analysis/i.test(h), false);
chk('  clean', /undefined|NaN/.test(h), false);
h = ctx.custLetterHTML('cert', o);
chk('eligibility certificate: up to the amount, not a sanction', [/LOAN ELIGIBILITY CERTIFICATE/.test(h), /eligible for a personal loan/.test(h), /up to <b>₹1,90,000/.test(h), /not a sanction/.test(h), /Processing charge/.test(h)], [true, true, true, true, false]);
h = ctx.custLetterHTML('sanc', Object.assign({}, o, { interestOnly: true, tenure: 0, secured: true, propText: 'House, 12 Aliganj, Lucknow' }));
chk('interest-only and secured', [/Monthly interest of <b>₹3,800/.test(h), /Mortgage of House, 12 Aliganj/.test(h), /original property \/ title documents/.test(h)], [true, true, true]);
const appr = fs.readFileSync(path.join(APP, '38-appraisal.js'), 'utf8');
chk('appraisal screen: "Letter to customer", number from the letters series', /onclick="apprCustLetter\(\)"/.test(appr) && /docLtrIssue/.test(fs.readFileSync(path.join(APP, '45-customer-letter.js'), 'utf8')), true);
console.log(fails ? '\n' + fails + ' CHECK(S) FAILED' : '\nALL CUSTOMER-LETTER CHECKS PASS');
process.exitCode = fails ? 1 : 0;
