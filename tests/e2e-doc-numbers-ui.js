// In the real app: the No Dues screen numbers the certificate (NOC/YY-YY/NNNN)
// at print, shows the three titles, records the acknowledgement, takes the
// mode (UPI / NEFT / RTGS / IMPS) from the final payment; receipts and the
// letterhead get their own numbers; Reports → Documents Issued lists them.
const { chromium } = require('playwright');
const path = require('path');

(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1400, height: 1000 } });
  const errs = []; p.on('pageerror', (e) => errs.push(String(e)));
  await p.goto('file://' + path.resolve(__dirname, '..', 'index.html'), { waitUntil: 'load' });
  await p.waitForTimeout(500);
  const out = await p.evaluate(() => {
    const $ = (id) => document.getElementById(id);
    window.print = () => {}; window.confirm = () => true; window.alert = () => {};
    const pid = 'P' + Date.UTC(2026, 11, 9).toString(36) + 'abc123';
    const base = { name: 'Ajeet Kumar Srivastava', phone: '9838100001', reltype: 'son of', relname: 'Vijay Kumar Srivastava', addr: '45, Gomti Nagar, Lucknow',
      type: 'Personal', principal: 150000, deductions: 0, rate: 2, tenure: 12, disb: '2026-01-05', propdesc: 'House', propaddr: '12, Aliganj, Lucknow' };
    const A = Object.assign({ id: 'A', acno: '16272', secured: true, status: 'Closed', payments: [
      { pid: 'Pold1', date: '2026-06-05', mode: 'Cash', amount: 50000, status: 'Cleared' },
      { pid: pid, date: '2026-12-09', mode: 'Online', via: 'NEFT', ref: 'N123', amount: 136000, status: 'Cleared' }] }, base);
    const B = Object.assign({ id: 'B', acno: 'SE-2627-0007', secured: true, status: 'Active', payments: [] }, base);
    loans.splice(0, loans.length, A, B);
    try { recomputeAll(); } catch (e) {}
    A.outstanding = 0; A.arrears = 0;
    go('cert'); refreshLoanDropdown(); $('loadLoan').value = 'A'; loadFromLoan();
    const r = {};
    r.mode = $('f_mode').value; r.cmode = $('c_mode').textContent;
    r.papersDefault = $('f_papers').value;
    r.before = [$('c_ref').textContent, $('c_ref2').textContent, $('c_t_acno').textContent, $('f_certno').value, $('f_nocTrack').textContent];
    r.titleRetained = [document.querySelector('#pageCert .doc-title').textContent, document.querySelector('#pageRcpt .doc-title').textContent];
    A.outstanding = 0; printCert();
    r.after = [A.noc && A.noc.no, $('c_ref').textContent, $('r_ref').textContent, $('r_t_ref').textContent, /Acknowledgement pending/.test($('f_nocTrack').textContent)];
    const ackBtn = [...$('f_nocTrack').querySelectorAll('button')].find((x) => /Acknowledgement received/.test(x.textContent));
    if (ackBtn) ackBtn.click();
    r.ack = [!!(A.noc && A.noc.ackAt), /Acknowledgement received/.test($('f_nocTrack').textContent)];
    $('f_papers').value = ''; updateCert();
    r.titleReturned = document.querySelector('#pageCert .doc-title').textContent;
    $('f_secured').value = 'no'; updateCert();
    r.titleUnsecured = document.querySelector('#pageCert .doc-title').textContent;
    setCertLang('hi'); r.hiRef = $('c_ref').textContent; r.hiMode = $('c_mode').textContent; setCertLang('en');
    $('f_secured').value = 'yes'; $('f_papers').value = 'B'; updateCert();
    // receipt
    const html = payReceiptHTML(A, A.payments[1], 1);
    r.rcpPreview = (html.match(/Receipt No\.: <b>([^<]+)/) || [])[1];
    r.rcpMode = /Online \(NEFT\)/.test(html);
    printPayReceipt('A', 1);
    r.rcpNo = A.payments[1].rcpNo;
    r.oldRcp = (payReceiptHTML(A, A.payments[0], 0).match(/Receipt No\.: <b>([^<]+)/) || [])[1];
    // register
    go('reports'); setReportView('docs');
    r.reg = [...document.querySelectorAll('#docsBody tbody tr td:first-child')].map((td) => td.textContent);
    return r;
  });
  const checks = {
    'NOC mode from the final payment (NEFT)': out.mode === 'NEFT' && out.cmode === 'NEFT',
    'papers found retained for the running loan': out.papersDefault === 'B',
    'before printing: next NOC number shown, loan A/C kept in its place': out.before[0] === 'NOC/26-27/0001' && out.before[1] === '16272' && out.before[2] === '16272' && out.before[3] === 'NOC/26-27/0001' && /given when you print/.test(out.before[4]),
    'retained: NO DUES CERTIFICATE + ACKNOWLEDGEMENT & NO OBJECTION': out.titleRetained[0] === 'NO DUES CERTIFICATE' && out.titleRetained[1] === 'ACKNOWLEDGEMENT & NO OBJECTION',
    'printing numbers it on both pages': out.after[0] === 'NOC/26-27/0001' && out.after[1] === 'NOC/26-27/0001' && out.after[2] === 'NOC/26-27/0001' && out.after[3] === 'NOC/26-27/0001' && out.after[4] === true,
    'Acknowledgement received recorded': out.ack[0] === true && out.ack[1] === true,
    'returned: NO DUES & NO OBJECTION CERTIFICATE': out.titleReturned === 'NO DUES & NO OBJECTION CERTIFICATE',
    'unsecured: NO DUES CERTIFICATE': out.titleUnsecured === 'NO DUES CERTIFICATE',
    'Hindi keeps the number': out.hiRef === 'NOC/26-27/0001',
    'receipt: RCP number, Online (NEFT)': out.rcpPreview === 'RCP/26-27/0001' && out.rcpNo === 'RCP/26-27/0001' && out.rcpMode,
    'older payment keeps its old receipt number': out.oldRcp === 'RCP/16272/1',
    'Documents Issued register lists both': out.reg.join(',') === 'NOC/26-27/0001,RCP/26-27/0001',
    'no page errors': errs.length === 0
  };
  let fails = 0;
  Object.keys(checks).forEach((k) => { if (!checks[k]) fails++; console.log((checks[k] ? '  PASS  ' : '  FAIL  ') + k); });
  if (fails) console.log(JSON.stringify(out, null, 1), errs);
  console.log(fails ? '\n  ❌ DOCUMENT NUMBER UI FAILED' : '\n  ✅ DOCUMENT NUMBERS WORK IN THE APP');
  if (process.env.SHOTS) {
    try {
      await p.evaluate(() => { document.querySelectorAll('#loginScreen,#authOverlay,.login-wrap,.auth-overlay').forEach((x) => { x.style.display = 'none'; }); go('cert'); document.getElementById('loadLoan').value = 'A'; loadFromLoan(); document.getElementById('sec-cert').style.display = 'block'; });
      await p.locator('#pageCert').screenshot({ path: process.env.SHOTS + '/_noc_cert.png', timeout: 5000 });
      await p.locator('#pageRcpt').screenshot({ path: process.env.SHOTS + '/_noc_ack.png', timeout: 5000 });
    } catch (e) { console.log('  (screenshots skipped: ' + String(e).split('\n')[0] + ')'); }
  }
  await b.close();
  process.exitCode = fails ? 1 : 0;
})();
