// Credit appraisal in the real app: New Loan -> Check eligibility -> read the
// borrower's PDFs (statement, ITR-V, salary slips) on this computer -> fill the
// figures -> "Use ₹…" sets the loan amount -> Save keeps the appraisal; the
// papers land in the document vault; reopening shows the result.
const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');
const os = require('os');
const G = require('./e2e-doc-reader.js');

(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'appr-'));
  const L = G.ledger(), E = G.expected(L);
  const files = {
    stmt: path.join(dir, 'SBI_statement.pdf'), itr1: path.join(dir, 'ITRV_2026-27.pdf'), itr2: path.join(dir, 'ITRV_2025-26.pdf'),
    slip1: path.join(dir, 'Payslip_Sep.pdf'), slip2: path.join(dir, 'Payslip_Oct.pdf'), scan: path.join(dir, 'aadhaar_scan.pdf')
  };
  fs.writeFileSync(files.stmt, await G.statementPdf(L));
  fs.writeFileSync(files.itr1, await G.itrPdf('2026-27', 410000));
  fs.writeFileSync(files.itr2, await G.itrPdf('2025-26', 365000));
  fs.writeFileSync(files.slip1, await G.slipPdf('September 2026', 31000));
  fs.writeFileSync(files.slip2, await G.slipPdf('October 2026', 33000));
  fs.writeFileSync(files.scan, await G.scanPdf());

  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1360, height: 900 } });
  const errs = []; p.on('pageerror', (e) => errs.push(String(e)));
  await p.goto('file://' + path.resolve(__dirname, '..', 'index.html'), { waitUntil: 'load' });
  await p.waitForTimeout(500);
  let fails = 0;
  const chk = (label, got, want) => { const ok = JSON.stringify(got) === JSON.stringify(want); if (!ok) fails++; console.log((ok ? 'PASS  ' : 'FAIL  ') + label + (ok ? '' : '\n        got  ' + JSON.stringify(got) + '\n        want ' + JSON.stringify(want))); };

  await p.evaluate(() => {
    window.confirm = () => true; window.print = () => {};
    try { const c = document.getElementById('cloudSignIn'); if (c) c.remove(); } catch (e) {}
    loans.splice(0, loans.length);
    openLoan();
    const set = (id, v) => { const e = document.getElementById(id); e.value = v; e.dispatchEvent(new Event('input')); };
    set('m_name', 'Ram Lal Verma'); set('m_phone', '9000000001'); set('m_rate', '1.5'); set('m_tenure', '24'); set('m_disb', '2026-12-01');
    document.getElementById('m_secured').value = 'yes'; set('m_propvalue', '1800000');
    apprOpen();
  });
  const first = await p.evaluate(() => ({
    open: document.getElementById('apprOverlay').classList.contains('show'),
    inputs: [...document.querySelectorAll('#ap_in > .ap-grid input')].length,
    hiddenMore: !document.querySelector('.ap-more').open,
    pv: document.getElementById('ap_pv').value,
    buttons: [...document.querySelectorAll('#apprOverlay .modal-foot .btn')].map((x) => x.textContent),
    prompt: document.getElementById('ap_out').textContent
  }));
  chk('appraisal opens', first.open, true);
  chk('only the essential boxes up front', first.inputs, 6);
  chk('the rest is folded away', first.hiddenMore, true);
  chk('property value from the loan form', first.pv, '1800000');
  chk('two buttons', first.buttons, ['Cancel', 'Use amount']);
  chk('asks for income first', /net salary/i.test(first.prompt), true);

  await p.setInputFiles('#ap_rfile', [files.stmt, files.itr1, files.itr2, files.slip1, files.slip2, files.scan]);
  await p.waitForFunction(() => document.querySelectorAll('.ap-file').length === 6 && !/Reading/.test(document.querySelector('.ap-files').textContent), null, { timeout: 60000 });
  const read = await p.evaluate(() => ({
    files: [...document.querySelectorAll('.ap-file')].map((x) => x.textContent.split(' — ')[0].replace(/^[✓–]/, '')),
    found: [...document.querySelectorAll('.ap-fr')].map((x) => x.querySelector('b').textContent)
  }));
  chk('each paper recognised', read.files, ['Bank statement', 'ITR', 'ITR', 'Salary slip', 'Salary slip', 'Scanned copy']);
  chk('figures offered for review', read.found.length, 8);

  const after = await p.evaluate(() => {
    apprUseFound();
    const v = (id) => document.getElementById(id).value;
    document.getElementById('ap_score').value = '760'; document.getElementById('ap_title').checked = true; apprRecalc();
    return { sal: v('ap_sal'), abb: v('ap_abb'), emis: v('ap_emis'), bnc: v('ap_bnc'), itr1: v('ap_itr1'), itr2: v('ap_itr2'), cr: v('ap_cr'), minbal: v('ap_minbal'),
             more: document.querySelector('.ap-more').open, amt: document.querySelector('.ap-amt').textContent, grade: document.querySelector('.ap-gl').textContent,
             btn: document.getElementById('ap_apply').textContent };
  });
  chk('fields filled from the papers', [after.sal, after.abb, after.emis, after.bnc, after.itr1, after.itr2, after.cr, after.minbal],
    ['32000', String(E.abb), '4500', '1', '447500', '402500', String(E.credits), String(E.minBal)]);   // ITR: gross total income less tax
  chk('details opened to show what was filled', after.more, true);
  chk('one clear recommended amount', /^₹[\d,]+$/.test(after.amt), true);
  chk('button offers it', after.btn === 'Use ' + after.amt, true);

  const saved = await p.evaluate(async () => {
    apprPrint();
    const memo = document.getElementById('apprMemoFrame').srcdoc;
    apprMemoClose();
    apprCustLetter();
    const letter = document.getElementById('custLetterFrame').srcdoc;
    custLetterClose();
    apprKeep();
    const principal = document.getElementById('m_principal').value;
    document.getElementById('m_acno').value = 'SE-2627-0099';
    await saveLoan();
    const l = loans.find((x) => x.acno === 'SE-2627-0099');
    const docs = await vaultList(custKeyOf(l));
    openLoan(l.id); const hint = document.getElementById('m_apprHint').textContent; closeLoan();
    return { memo: /Credit appraisal memo/.test(memo) && /Eligibility under bank norms/.test(memo) && !/undefined|NaN/.test(memo),
             letter: /IN-PRINCIPLE SANCTION LETTER/.test(letter) && /LTR\/\d{2}-\d{2}\/\d{4}/.test(letter) && !/score|grade/i.test(letter),
             memoNew: /Documents verified/.test(memo) && /Banking analysis/.test(memo) && /Scorecard/.test(memo),
             principal, saved: l && l.appraisal && [l.appraisal.grade, l.appraisal.recommended === l.principal, l.appraisal.inputs.abb],
             docs: docs.map((d) => d.category).sort(), hint: /grade/.test(hint) };
  });
  chk('memo prints', saved.memo, true);
  chk('memo: documents verified, banking analysis, scorecard', saved.memoNew, true);
  chk('letter to the customer: sanction letter with its own LTR number, no score', saved.letter, true);
  chk('loan saved with the appraisal', saved.saved, [after.grade, true, String(E.abb)]);
  chk('papers stored with the borrower', saved.docs, ['Bank Statement', 'ITR', 'ITR', 'Other', 'Salary Slip', 'Salary Slip']);
  chk('reopening shows the appraisal', saved.hint, true);
  chk('no page errors', errs, []);
  await b.close();
  console.log(fails ? '\n' + fails + ' CHECK(S) FAILED' : '\nALL APPRAISAL-UI CHECKS PASS');
  process.exitCode = fails ? 1 : 0;
})().catch((e) => { console.log('CRASH', e); process.exitCode = 1; });
