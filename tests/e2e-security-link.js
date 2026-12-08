// One property securing two loans: when one closes, the No Dues Certificate and
// the acknowledgement say the papers are RETAINED for the loan still running,
// and the app finds that loan from the records.
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const APP = path.join(__dirname, '..', 'src', 'app');
const rd = (f) => fs.readFileSync(path.join(APP, f), 'utf8');
let fails = 0;
function chk(label, got, want) {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) fails++;
  console.log((ok ? 'PASS  ' : 'FAIL  ') + label + (ok ? '' : '\n        got  ' + JSON.stringify(got) + '\n        want ' + JSON.stringify(want)));
}
// a tiny document: just the elements the NOC code touches
function el(html) { return { innerHTML: html || '', textContent: '', value: '', style: {}, dataset: {}, setAttribute() {}, getAttribute() { return null; } }; }
function world(book) {
  const E = { loadLoan: el(), f_secured: el(), f_papers: el(), f_papersWrap: el(), f_papersHint: el(), f_ref: el(),
    c_secnote: el('ORIGINAL-CERT-NOTE'), r_secnote: el('ORIGINAL-ACK-NOTE'), c_t_secured: el(), r_t_secured: el() };
  const body = [el('first'), el('ORIGINAL-BODY')];
  const ctitle = el('NO DUES CERTIFICATE'), rtitle = el('ACKNOWLEDGEMENT RECEIPT'), rsub = el('( No Dues Certificate Issuance )'), rgot = el('No Dues Certificate');
  const rb0 = Object.assign(el('I, ... received the <b>No Dues Certificate</b>'), { querySelector: (q) => (q === 'b' ? rgot : null) });
  E.pageCert = Object.assign(el(), { querySelectorAll: (q) => (q === '.body-txt' ? body : []), querySelector: (q) => (q === '.doc-title' ? ctitle : null) });
  E.pageRcpt = Object.assign(el(), { querySelectorAll: (q) => (q === '.body-txt' ? [rb0] : []), querySelector: (q) => (q === '.doc-title' ? rtitle : (q === '.doc-sub' ? rsub : null)) });
  const ctx = { String, Object, Array, JSON, loans: book, esc: (s) => String(s == null ? '' : s),
    custKeyOf: (l) => 'ph:' + String(l.phone || '').replace(/\D/g, '') + '|nm:' + String(l.name || '').trim().toLowerCase(),
    document: { getElementById: (id) => E[id] || null, querySelectorAll: () => [] }, confirm: () => true };
  ctx.window = ctx; vm.createContext(ctx);
  vm.runInContext(rd('42-security-link.js'), ctx);
  ctx.E = E; ctx.body = body; ctx.T = { ctitle, rtitle, rsub, rgot };
  // the select: setting innerHTML defines its options; value must be one of them
  Object.defineProperty(E.f_papers, 'innerHTML', { set(v) { this._h = v; this.opts = (v.match(/value="([^"]*)"/g) || []).map((x) => x.slice(7, -1)); }, get() { return this._h; } });
  return ctx;
}
const house = { propdesc: 'House', propaddr: '12, Aliganj, Lucknow' };
const L = (o) => Object.assign({ status: 'Active', secured: true, phone: '9839125800', name: 'Ramesh Kumar', payments: [] }, o);

// ---- finding the running loan
let book = [L(Object.assign({ id: 'A', acno: 'SE-2627-0006', status: 'Closed' }, house)), L(Object.assign({ id: 'B', acno: 'SE-2627-0012' }, house)),
  L({ id: 'C', acno: 'SE-2627-0013', propdesc: 'Shop', propaddr: 'Hazratganj, Lucknow' }), L(Object.assign({ id: 'D', acno: 'SE-2627-0014', name: 'Someone Else', phone: '9000000000' }, house))];
let W = world(book);
chk('same borrower, same property, still running: found', W.secLinkedRunning(book[0], book).map((x) => x.acno), ['SE-2627-0012']);
chk('a different property of the same borrower is not "the same"', W.secLinkedRunning(book[0], book).some((x) => x.id === 'C'), false);
chk('another borrower at that address is not linked', W.secLinkedRunning(book[0], book).some((x) => x.id === 'D'), false);
book[1].status = 'Closed';
chk('when the other loan has closed too: nothing retained', W.secLinkedRunning(book[0], book).length, 0);

// explicit link from the Property tab, even with no address typed
book = [L({ id: 'A', acno: 'SE-2627-0006', status: 'Closed' }), L({ id: 'B', acno: 'SE-2627-0012', propSameAs: 'A' })];
chk('explicit "Same property as loan" link (new loan -> old)', world(book).secLinkedRunning(book[0], book).map((x) => x.acno), ['SE-2627-0012']);
book = [L({ id: 'A', acno: 'SE-2627-0006', status: 'Closed', propSameAs: 'B' }), L({ id: 'B', acno: 'SE-2627-0012' })];
chk('explicit link the other way round', world(book).secLinkedRunning(book[0], book).map((x) => x.acno), ['SE-2627-0012']);

// ---- the certificate wording
book = [L(Object.assign({ id: 'A', acno: 'SE-2627-0006', status: 'Closed' }, house)), L(Object.assign({ id: 'B', acno: 'SE-2627-0012' }, house))];
W = world(book);
W.E.loadLoan.value = 'A'; W.E.f_secured.value = 'yes';
W.secPapersRender(book[0]);
chk('NOC screen picks the running loan by itself', [W.E.f_papers.value, /SE-2627-0012/.test(W.E.f_papersHint.textContent)], ['B', true]);
chk('  and still offers "Returned to the borrower"', W.E.f_papers.opts[0], '');
W.secApplyNoc();
chk('certificate: retained for the running loan', /retained by Shivam Enterprises<\/b> as security for the borrower’s other running loan <b>A\/C SE-2627-0012/.test(W.E.c_secnote.innerHTML) && /House, 12, Aliganj, Lucknow/.test(W.E.c_secnote.innerHTML), true);
chk('  "mortgage released" sentence removed', [/released/.test(W.body[1].innerHTML), W.body[1].innerHTML.endsWith('against the said loan.')], [false, true]);
chk('acknowledgement: borrower has no objection to papers staying for that loan', /I have no objection to Shivam Enterprises retaining the original property \/ title documents as security for my loan A\/C SE-2627-0012/.test(W.E.r_secnote.innerHTML) && /loan A\/C SE-2627-0006 was secured/.test(W.E.r_secnote.innerHTML), true);
chk('  titles: NO DUES CERTIFICATE + ACKNOWLEDGEMENT & NO OBJECTION', [W.T.ctitle.innerHTML, W.T.rtitle.innerHTML, W.T.rsub.innerHTML], ['NO DUES CERTIFICATE', 'ACKNOWLEDGEMENT &amp; NO OBJECTION', '( No Dues Certificate · Retention of Property Papers )']);
chk('security row says so', [W.E.c_t_secured.textContent, W.E.r_t_secured.textContent], ['Secured — House, 12, Aliganj, Lucknow (papers retained for A/C SE-2627-0012)', 'Secured — papers retained for A/C SE-2627-0012']);

// choosing "Returned": NO DUES & NO OBJECTION, papers handed back
W.E.f_papers.value = ''; W.secApplyNoc();
chk('"Returned": No Dues & No Objection Certificate', [W.T.ctitle.innerHTML, W.T.rtitle.innerHTML, W.T.rgot.innerHTML], ['NO DUES &amp; NO OBJECTION CERTIFICATE', 'ACKNOWLEDGEMENT RECEIPT', 'No Dues &amp; No Objection Certificate']);
chk('  no objection to release of the mortgage, papers returned', /has no objection to the release of the said property from the mortgage<\/b> and to the cancellation of any charge/.test(W.E.c_secnote.innerHTML) && /handed back to me in full/.test(W.E.r_secnote.innerHTML) && W.body[1].innerHTML === 'ORIGINAL-BODY', true);
chk('  security rows', [W.E.c_t_secured.textContent, W.E.r_t_secured.textContent], ['Secured — House, 12, Aliganj, Lucknow (papers returned)', 'Secured — papers returned']);
// unsecured hides the control; plain No Dues Certificate
W.E.f_papers.value = 'B'; W.E.f_secured.value = 'no'; W.secApplyNoc();
chk('unsecured: control hidden, plain titles, notes untouched', [W.E.f_papersWrap.style.display, W.E.c_secnote.innerHTML, W.T.ctitle.innerHTML, W.T.rtitle.innerHTML], ['none', 'ORIGINAL-CERT-NOTE', 'NO DUES CERTIFICATE', 'ACKNOWLEDGEMENT RECEIPT']);
chk('  no mortgage sentence for an unsecured loan', W.body[1].innerHTML.endsWith('against the said loan.'), true);

// Hindi
W.E.f_secured.value = 'yes'; W.window._certLang = 'hi'; W.secApplyNoc();
chk('Hindi wording', /सुरक्षित रखे गए हैं/.test(W.E.c_secnote.innerHTML) && /खाता SE-2627-0012/.test(W.E.r_secnote.innerHTML) && /कोई आपत्ति नहीं/.test(W.E.r_secnote.innerHTML), true);
W.E.f_papers.value = ''; W.secApplyNoc();
chk('Hindi: अदेयता एवं अनापत्ति प्रमाण पत्र', [W.T.ctitle.innerHTML, /कोई आपत्ति नहीं/.test(W.E.c_secnote.innerHTML)], ['अदेयता एवं अनापत्ति प्रमाण पत्र', true]);
W.window._certLang = 'en';

// ---- the other running loan is offered even when its record is not marked secured
book = [L({ id: 'A', acno: '16272', secured: false }), L({ id: 'B', acno: 'SE-2627-0007', secured: false }), L({ id: 'C', acno: '16244', status: 'Closed' })];
W = world(book); W.secPapersRender(book[0]);
chk('borrower\'s other running loan offered (closed ones are not)', W.E.f_papers.opts, ['', 'B']);
chk('  default stays "Returned" when nothing links the property', W.E.f_papers.value, '');

// ---- wiring
const cert = rd('08-certificate.js');
chk('blank father\'s name / address filled from the same borrower\'s other loan', /if\(!l\.relname \|\| !l\.addr\)/.test(cert) && /custKeyOf\(o\)===_k/.test(cert), true);
chk('NOC refreshes the papers choice on load and applies it on every update', /secPapersRender\(l\)/.test(cert) && /secApplyNoc\(\)/.test(cert) && /secNocReset\(\)/.test(cert), true);
chk('loan saves its "same property" link', /propSameAs: \(\(\$\('m_propsame'\)/.test(rd('07-loans-crud.js')), true);
const tpl = fs.readFileSync(path.join(__dirname, '..', 'src', 'index.template.html'), 'utf8'), view = fs.readFileSync(path.join(__dirname, '..', 'src', 'views', 'certificates.html'), 'utf8');
chk('controls present (Property tab, NOC screen)', /id="m_propsame"/.test(tpl) && /id="f_papers"/.test(view), true);

console.log(fails ? '\n' + fails + ' CHECK(S) FAILED' : '\nALL SECURITY-LINK CHECKS PASS');
process.exitCode = fails ? 1 : 0;
