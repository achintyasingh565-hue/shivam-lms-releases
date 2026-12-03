// Every printed document: one clean sans font with even figures (firm name in
// serif), A4 pages, and nothing that pushes a one-page document onto a second
// sheet. Reported: fonts "messed up" in all documents; the payment receipt's
// footer corner spilled onto an extra page.
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const APP = path.join(__dirname, '..', 'src', 'app');
const rd = (f) => fs.readFileSync(path.join(APP, f), 'utf8');
function ex(s, n) { const i = s.indexOf('function ' + n + '('); let b = s.indexOf('{', i), d = 0; for (let j = b; j < s.length; j++) { if (s[j] === '{') d++; else if (s[j] === '}' && --d === 0) return s.slice(i, j + 1); } }
let fails = 0;
function chk(label, got, want) {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) fails++;
  console.log((ok ? 'PASS  ' : 'FAIL  ') + label + (ok ? '' : '\n        got  ' + JSON.stringify(got) + '\n        want ' + JSON.stringify(want)));
}
const H = rd('02-helpers-nav.js');
const ctx = { String, esc: (s) => String(s), FIRM: () => ({ name: 'SHIVAM ENTERPRISES' }) };
vm.createContext(ctx);
vm.runInContext(['docBrandCSS', '_docCornerSVG', 'docBrandHTML'].map((n) => ex(H, n)).join('\n') + ';this.C=docBrandCSS;this.B=docBrandHTML;', ctx);
const css = ctx.C(), html = ctx.B(true);
chk('A4 page', /@page\{size:A4;\}/.test(css), true);
chk('no min-height / viewport height on the page body', /min-height|100vh|9\dvh|29\dmm/.test(css), false);
chk('body text: clean sans with even figures', /body\{font-family:-apple-system[^}]*sans-serif !important;font-variant-numeric:lining-nums tabular-nums;\}/.test(css), true);
chk('no serif body text any more', /body\{font-family:Georgia/.test(css), false);
chk('titles and tables in the same sans', /h1,h2,h3,table,table td,table th\{font-family:-apple-system/.test(css), true);
chk('firm name keeps the serif', /\.name\{font-family:Georgia/.test(css), true);
chk('one corner (top-left) only — nothing anchored to the page bottom', [(html.match(/doc-corner/g) || []).length, /doc-corner br/.test(html)], [1, false]);
chk('watermark still there', /doc-wm/.test(html), true);

// documents with their own stylesheet
chk('Loan File body text in sans', /body\{font-family:-apple-system[^;]*sans-serif;font-variant-numeric:lining-nums/.test(rd('31-loan-file.js')), true);
chk('letters (letterhead) body text in sans', /body\{font-family:-apple-system[^;]*sans-serif;font-variant-numeric:lining-nums/.test(rd('28-letterhead.js')), true);
const base = fs.readFileSync(path.join(__dirname, '..', 'src', 'styles', '01-base.css'), 'utf8');
chk('certificates / agreements (.adoc, .body-txt) in sans', ['.adoc{', '.body-txt{'].every((k) => { const i = base.indexOf(k); const r = base.slice(i, base.indexOf('}', i)); return /sans-serif/.test(r) && !/Georgia/.test(r); }), true);

console.log(fails ? '\n' + fails + ' CHECK(S) FAILED' : '\nALL FONT / PAGE CHECKS PASS');
process.exitCode = fails ? 1 : 0;
