// Default notice, formal wording: numbered paragraphs reciting the loan (date,
// amount, EMI), the default, the demand with a date, the consequence and the
// reservation of rights; WITHOUT PREJUDICE; delivery + acknowledgement box;
// no bank / payment details; one A4 page; Hindi; byaj loans.
const { chromium } = require('playwright');
const path = require('path');

(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1300, height: 900 } });
  const errs = []; p.on('pageerror', (e) => errs.push(String(e)));
  await p.goto('file://' + path.resolve(__dirname, '..', 'index.html'), { waitUntil: 'load' });
  await p.waitForTimeout(500);
  const out = await p.evaluate(async () => {
    window.confirm = () => true; try { document.getElementById('cloudSignIn').remove(); } catch (e) {}
    const pays = []; for (let i = 0; i < 8; i++) { const d = new Date(2025, 9 + i, 11); pays.push({ pid: 'P' + i, date: d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-11', mode: 'Cash', amount: 5416, status: 'Cleared' }); }
    loans.splice(0, loans.length,
      { id: 'X1', name: 'Mr. Test Borrower', reltype: 'son of', relname: 'Mr. Father', addr: 'Lucknow', phone: '9000000000', acno: '16273', type: 'Personal', principal: 50000, rate: 2.5, tenure: 12, emi: 5416, disb: '2025-09-11', payments: pays, status: 'Active' },
      { id: 'X2', name: 'Mr. Byaj Borrower', reltype: 'son of', relname: 'Mr. B', addr: 'Lucknow', phone: '9000000001', acno: '16299', type: 'Personal', principal: 100000, rate: 2, interestOnly: true, disb: '2026-06-01', payments: [], status: 'Active' });
    try { recomputeAll(); } catch (e) {} try { renderDefaults(); } catch (e) {}
    const grab = async (id, lang, type) => {
      setDnLang(lang); setDnType(type); defPickBorrower(id);
      document.getElementById('dnOut').value = '30414'; document.getElementById('dnArr').value = '8750'; document.getElementById('dnDate').value = '2026-12-10';
      defPreview(); printDefaultDoc();
      await new Promise((r) => setTimeout(r, 500));
      const fr = [...document.querySelectorAll('iframe')].pop(); const h = fr.contentDocument.documentElement.outerHTML; fr.remove(); return h;
    };
    const base = { type: 'Personal', principal: 50000, rate: 2.5, tenure: 12, emi: 5416, disb: '2025-09-11', payments: [], status: 'Active', addr: 'Lucknow', phone: '9' };
    loans.push(Object.assign({ id: 'G1', name: 'Mr. Only Guarantor', acno: 'A2', gname: 'Mr. Guar', grelname: 'Mr. GF', gaddr: 'Kanpur', gphone: '8' }, base),
               Object.assign({ id: 'CG', name: 'Mr. Both', acno: 'A3', secured: true, coname: 'Mrs. Co', corel: 'wife', coaddr: 'Lucknow', gname: 'Mr. Guar2' }, base));
    try { recomputeAll(); } catch (e) {} try { renderDefaults(); } catch (e) {}
    const vis = (id) => { const e = document.getElementById(id); return !!e && e.style.display !== 'none'; };
    const form = {};
    ['X1', 'G1', 'CG'].forEach((id) => { defPickBorrower(id); form[id] = [vis('dnParties'), vis('dnCoBox'), vis('dnGBox'), vis('dnForC'), vis('dnForG')]; });
    const r = { en: await grab('X1', 'en', 'demand'), fin: await grab('X1', 'en', 'final'), hi: await grab('X1', 'hi', 'demand'), io: await grab('X2', 'en', 'demand'),
      g1: await grab('G1', 'en', 'demand'), form };
    // both, with "Regd. Post" and "copy for Guarantor" ticked
    setDnLang('en'); setDnType('demand'); defPickBorrower('CG');
    document.querySelector('.dnSent[value="regd"]').checked = true; document.querySelector('.dnFor[value="g"]').checked = true;
    defPreview(); printDefaultDoc(); await new Promise((res) => setTimeout(res, 500));
    const fr = [...document.querySelectorAll('iframe')].pop(); r.cg = fr.contentDocument.documentElement.outerHTML; fr.remove();
    defReset();
    return r;
  });
  let fails = 0;
  const chk = (label, got, want) => { const ok = JSON.stringify(got) === JSON.stringify(want); if (!ok) fails++; console.log((ok ? '  PASS  ' : '  FAIL  ') + label + (ok ? '' : '\n        got  ' + JSON.stringify(got) + '\n        want ' + JSON.stringify(want))); };
  const t = (h) => h.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
  const en = t(out.en), fin = t(out.fin), hi = t(out.hi), io = t(out.io);
  chk('WITHOUT PREJUDICE and a formal subject', /WITHOUT PREJUDICE/.test(en) && /Subject: Demand for payment of the overdue amount — Loan Account No\. 16273/.test(en), true);
  chk('1. recites the loan: amount, date, EMIs', /1\. You had availed a loan of ₹50,000 from Shivam Enterprises on 11 September 2025 under Loan Account No\. 16273, repayable in 12 monthly instalments of ₹5,416/.test(en), true);
  chk('2. the default and the account position', /2\. You have failed to pay the instalment that fell due on 11 June 2026/.test(en) && /Monthly instalment \(EMI\) ₹5,416 × 12/.test(en), true);
  chk('3. the demand with a date', /3\. You are therefore hereby called upon to pay the overdue amount of ₹8,750 within 7 days .* on or before 17 December 2026/.test(en), true);
  chk('4. consequence (demand) / final notice', /recall the entire outstanding amount of ₹30,414/.test(en) && /This is a FINAL NOTICE/.test(fin) && /without any further notice/.test(fin), true);
  chk('5. already paid; rights reserved', /5\. If you have already made this payment/.test(en) && /expressly reserved/.test(en), true);
  chk('no bank or payment details in a formal notice', /Bank details|IFSC|UPI|@okaxis|@axisbank|926020030149552/.test(en + fin + hi), false);
  chk('delivery and acknowledgement box', /Sent by: ☐ Hand delivery/.test(en) && /I have received the original of this notice/.test(en), true);
  chk('Hindi: numbered, Hindi dates', /1\. आपने दिनांक 11 सितंबर 2025 को/.test(hi) && /प्राप्ति स्वीकृति/.test(hi) && /बिना पूर्वाग्रह के/.test(hi), true);
  const g1 = t(out.g1), cg = t(out.cg.replace(/&nbsp;/g, ' '));
  chk('form shows only who the loan has: none / guarantor / both', out.form, { X1: [false, false, false, false, false], G1: [true, false, true, false, true], CG: [true, true, true, true, true] });
  chk('no co-borrower or guarantor: borrower only, no guarantor or security clause', [/Dear Mr\. Test Borrower/.test(en), /Co-borrower|guarantor/i.test(en), /recovery, entirely at your risk/.test(en)], [true, false, true]);
  chk('guarantor only: named, numbered, no co-borrower', [/2\. Mr\. Guar/.test(g1), /Guarantor/.test(g1), /Co-borrower|co-borrower/.test(g1), /Dear Sir \/ Madam/.test(g1), /including action against the guarantor, entirely/.test(g1)], [true, true, false, true, true]);
  chk('both: jointly and severally liable; secured loan names the security', [/jointly and severally liable/.test(cg), /including enforcement of the security and action against the guarantor/.test(cg)], [true, true]);
  chk('ticks from the app print as ☑', [/Sent by: ☐ Hand delivery ☑ Regd\. Post A\.D\./.test(cg), /Received by: ☐ Borrower ☐ Co-borrower ☑ Guarantor/.test(cg)], [true, true]);
  chk('byaj loan: monthly interest, principal in full', /on which interest of ₹2,000 is payable every month and the principal is repayable in full/.test(io), true);
  // one A4 page
  let pages = [];
  for (const k of ['en', 'fin', 'hi', 'cg']) { await p.setContent(out[k]); await p.waitForTimeout(150); const pdf = await p.pdf({ format: 'A4', margin: { top: '10mm', bottom: '10mm', left: '10mm', right: '10mm' } }); pages.push((pdf.toString('latin1').match(/\/Type\s*\/Page[^s]/g) || []).length); }
  chk('each fits one A4 page', pages, [1, 1, 1, 1]);
  chk('no page errors', errs, []);
  console.log(fails ? '\n  ❌ NOTICE WORDING FAILED' : '\n  ✅ NOTICE WORDING CHECKS PASS');
  await b.close();
  process.exitCode = fails ? 1 : 0;
})();
