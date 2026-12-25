/* ===========================================================================
 * src/app/31-loan-file.js
 *
 * LOAN FILE — the full printable loan booklet (Cover, Proposal Form, Loan
 * Agreement, Security & Declaration Letter + Promissory Note) in the firm's
 * serif theme with the framed cover. Auto-fills every detail it can from the
 * selected loan record (name, s/o, address, SE- account no., amounts, EMI,
 * dates, guarantor, security); anything not on record prints as a line to fill
 * in by hand. Print / Save-as-PDF.
 *
 * Public: window.openLoanFile(loanId)
 * ======================================================================== */
(function () {
  function _r(n) { n = Number(n) || 0; return n ? n.toLocaleString('en-IN') : ''; }
  function _d(iso) { try { return (typeof fmtDate === 'function' && fmtDate(iso)) ? fmtDate(iso) : (iso || ''); } catch (e) { return iso || ''; } }
  function _addM(iso, n) { try { return (typeof repAddMonths === 'function') ? repAddMonths(iso, n) : iso; } catch (e) { return iso; } }
  /* The lender's signature lives in one place (the certificate signature
     block) and every document reads it from there, so it only ever has to be
     replaced once. Returns nothing if none is set, leaving a blank line to
     sign by hand. */
  function _lfLenderSig() {
    try {
      var im = document.querySelector('#sec-cert .sigcol img');
      var src = im && im.getAttribute('src');
      if (src) return '<img src="' + src + '" alt="Authorised Signatory">';
    } catch (e) {}
    return '';
  }
  function _so(l) { var t = (l.reltype || 's/o'); return l.relname ? (t + ' ' + l.relname) : ''; }
  function _aadhaar(l) {
    try { if (Array.isArray(l.ids)) { var a = l.ids.find(function (x) { return /aadhaar/i.test(x.t || x.type || ''); }); if (a) return a.n || a.number || ''; } } catch (e) {}
    return l.idproof || '';
  }
  // filled value (underlined) when we have data, else a blank line to write on
  function fv(val, cls) { val = (val == null ? '' : String(val)).trim(); return val ? ('<span class="fv">' + esc(val) + '</span>') : ('<span class="b ' + (cls || '') + '"></span>'); }

  function _css() {
    return ':root{--navy:#0b1f4b;--gold:#c8a02a;--ink:#1a1a1a;}*{box-sizing:border-box;margin:0;padding:0;}'
      + '@page{size:A4;margin:11mm 0;}@page cover{size:A4;margin:0;}body{font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Helvetica,Arial,sans-serif;font-variant-numeric:lining-nums tabular-nums;color:var(--ink);font-size:12.5px;line-height:1.42;}'
      + '.sheet{position:relative;overflow:visible;padding:0 14mm;page-break-before:always;}.sheet:first-child{page-break-before:avoid;}.cover-sheet{page:cover;padding:0;min-height:296mm;height:296mm;overflow:hidden;}'
      /* a document longer than one page (the agreement) keeps a margin on every page, not just its first */
      + '.sheet:last-child{page-break-after:avoid;}'
      + '.cv-frame{position:absolute;top:6mm;left:6mm;right:6mm;bottom:6mm;border:2.5px solid var(--navy);}'
      + '.cv-frame::after{content:"";position:absolute;top:4px;left:4px;right:4px;bottom:4px;border:1px solid var(--gold);}'
      + '.cv-corner{position:absolute;width:17mm;height:17mm;z-index:3;}'
      + '.cv-tl{top:6mm;left:6mm;}.cv-tr{top:6mm;right:6mm;transform:rotate(90deg);}.cv-br{bottom:6mm;right:6mm;transform:rotate(180deg);}.cv-bl{bottom:6mm;left:6mm;transform:rotate(270deg);}'
      + '.cv-content{position:absolute;top:6mm;left:6mm;right:6mm;bottom:6mm;display:flex;flex-direction:column;align-items:center;padding:18mm;text-align:center;}'
      + '.cv-om{font-size:12px;color:#777;letter-spacing:1px;margin-top:6mm;}'
      + '.cv-firm{font-family:Georgia,serif;font-size:29px;font-weight:bold;color:var(--navy);letter-spacing:2px;margin-top:10px;}'
      + '.cv-addr{font-size:10.5px;color:#555;margin-top:9px;line-height:1.55;font-family:Arial,sans-serif;}'
      + '.cv-divide{width:55%;margin:16px auto 4px;border:none;border-top:1.5px solid var(--gold);}'
      + '.cv-title{font-family:Georgia,serif;font-size:26px;font-weight:bold;letter-spacing:8px;color:var(--navy);margin-top:12px;}'
      + '.cv-box{width:100%;max-width:155mm;margin:auto 0 8mm;border:1px solid #c9d2e0;border-radius:7px;padding:16px 22px;text-align:left;background:#fcfdff;}'
      + '.cv-box .line{margin:13px 0;font-size:12.5px;}.cv-box .line b{color:var(--navy);}'
      + '.om{text-align:center;font-size:13.5px;letter-spacing:1px;color:#666;}'
      + '.firm{text-align:center;font-size:27px;font-weight:bold;color:var(--navy);}'
      + '.addr{text-align:center;font-size:12px;color:#444;margin-top:3px;font-family:Arial,sans-serif;}'
      + '.rule{border-bottom:2px solid var(--gold);margin:6px 0 10px;}'
      + '.doctitle{text-align:center;font-size:19px;font-weight:bold;color:var(--navy);text-decoration:underline;letter-spacing:.5px;margin:6px 0 4px;}'
      + '.docsub{text-align:center;font-size:12.5px;font-style:italic;color:#555;margin-bottom:8px;}'
      + 'p.cl{margin:6px 0;text-align:justify;}'
      + '.b{display:inline-block;border-bottom:1px dotted #444;min-width:110px;height:15px;vertical-align:baseline;}'
      + '.bl{min-width:210px;}.bxl{min-width:330px;}.bw{min-width:165px;}.bfull{display:block;border-bottom:1px dotted #444;height:17px;margin-top:2px;}'
      + '.fv{border-bottom:1px solid #333;padding:0 5px;font-weight:600;color:#111;font-family:Arial,sans-serif;}'
      + '.sec-h{font-weight:bold;color:var(--navy);margin-top:8px;letter-spacing:.5px;}'
      + '.row{display:flex;gap:18px;flex-wrap:wrap;margin:5px 0;}.row>div{flex:1;min-width:180px;}'
      + 'table.kv{width:100%;border-collapse:collapse;margin-top:6px;}table.kv td{padding:5px 4px;vertical-align:top;}'
      + '.sig-line{border-top:1px solid #333;margin-top:16px;padding-top:4px;}'
      + '.sig-space{height:46px;display:flex;align-items:flex-end;justify-content:center;}'
      + '.sig-space img{max-height:44px;max-width:150px;display:block;}'
      + '.note{font-size:12.5px;font-style:italic;color:#333;margin-top:10px;border:1px solid #ddd;background:#fafafa;padding:8px 10px;}'
      + '.photo{float:right;width:30mm;height:38mm;border:1px solid #999;display:flex;align-items:center;justify-content:center;font-size:10px;color:#888;text-align:center;margin-left:12px;}'
      + 'ol.clauses{margin:5px 0 0 18px;}ol.clauses li{margin:3px 0;text-align:justify;page-break-inside:avoid;}'
      + '.sig-row,table.kv,.note{page-break-inside:avoid;}';
  }

  function _corner(cls) {
    return '<svg class="cv-corner ' + cls + '" viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg"><polygon points="0,0 100,0 0,100" fill="#0b1f4b" opacity="0.10"/><polygon points="0,0 64,0 0,64" fill="#c8a02a" opacity="0.30"/><polygon points="0,0 30,0 0,30" fill="#0b1f4b"/></svg>';
  }
  var OM = '|| ॐ नमः शिवाय ||';

  function _html(l) {
    /* recomputeLoan moves l.due forward as instalments are paid. Using it here
       meant a Loan File printed after three paid EMIs stated a start and end
       date three months later than the agreement the borrower signed.
       Anchor to the disbursement date, which does not move. */
    var firstDue = (l.disb && typeof loanFirstDue === 'function') ? loanFirstDue(l) : (l.disb ? _addM(l.disb, 1) : (l.due || ''));
    var untilD = (l.tenure && firstDue) ? ((l.disb && typeof loanLastDue === 'function' && loanLastDue(l)) || _addM(firstDue, (Number(l.tenure) || 1) - 1)) : '';
    /* An unsecured loan has no mortgage: the agreement must not recite one,
       nor bind the borrower to property covenants, nor promise a sale of
       "the mortgaged property" on default. Secured loans keep the full text. */
    var sec = !!l.secured;
    var _dt = l.disb ? new Date(l.disb + 'T00:00:00') : null;
    var dd = _dt ? _dt.getDate() : '', mon = _dt ? _dt.toLocaleString('en-IN', { month: 'long' }) : '', yy = _dt ? String(_dt.getFullYear()).slice(2) : '';
    var nameAddr = (l.name || '') + (l.relname ? (' ' + (l.reltype || 's/o') + ' ' + l.relname) : '') + (l.addr ? (', ' + l.addr) : '');
    return '<!DOCTYPE html><html><head><meta charset="utf-8"><title>' + esc(_docFileName(l.name, l.acno, 'Loan_File')) + '</title><style>' + _css() + '</style></head><body>'

      /* ---- Page 1: Cover ---- */
      + '<section class="sheet cover-sheet">'
      + '<div class="cv-frame"></div>' + _corner('cv-tl') + _corner('cv-tr') + _corner('cv-br') + _corner('cv-bl')
      + '<div class="cv-content">'
      + '<div class="cv-om">' + OM + '</div>'
      + '<div class="cv-firm">SHIVAM ENTERPRISES</div>'
      + '<div class="cv-addr">' + esc(firmAddrLine()) + '<br>' + esc(firmRegLine()) + '</div>'
      + '<hr class="cv-divide"><div class="cv-title">LOAN FILE</div>'
      + '<div class="cv-box">'
      + '<div class="line"><b>Name &amp; Address of Borrower:</b> ' + (nameAddr ? ('<span class="fv">' + esc(nameAddr) + '</span>') : '<span class="b bfull"></span><span class="b bfull"></span>') + '</div>'
      + '<div class="line"><b>Loan A/C No.:</b> ' + fv(l.acno, 'bl') + '</div>'
      + '<div class="line"><b>Loan Amount ₹:</b> ' + fv(_r(l.principal), 'bl') + '</div>'
      + '<div class="line"><b>Date:</b> ' + fv(_d(l.disb), 'bl') + '</div>'
      + '<div class="line"><b>Purpose:</b> ' + fv(l.product || l.type, 'bfull') + '</div>'
      + '</div></div></section>'

      /* ---- Page 2: Proposal Form ---- */
      + '<section class="sheet">'
      + '<div class="om">' + OM + '</div><div class="firm">SHIVAM ENTERPRISES</div>'
      + '<div class="addr">' + esc(l && firmAddrLine()) + '<br>' + esc(firmRegLine()) + '</div><div class="rule"></div>'
      + '<div class="doctitle">PROPOSAL FORM</div>'
      + '<div class="photo">Affix<br>Photo</div>'
      + '<div class="row"><div>Case No.: ' + fv(l.caseno) + '</div><div>Month: ' + fv(l.disb ? _d(l.disb) : '') + '</div></div>'
      + '<div class="row"><div>Loan Purpose: ' + fv(l.product) + '</div><div>Ref.: ' + fv(l.refno) + '</div></div>'
      + '<div class="sec-h">FOR OFFICE USE ONLY</div>'
      + '<table class="kv"><tr><td>Referred By / Source: ' + fv(l.dealer, 'bl') + '</td><td>Date: ' + fv(_d(l.disb)) + '</td></tr>'
      + '<tr><td>Adjustment ₹: ' + fv(_r(l.downpay)) + '</td><td>Financed Amount ₹: ' + fv(_r(l.principal)) + '</td></tr>'
      + '<tr><td>Interest @ (%): ' + fv(l.rate) + '</td><td></td></tr></table>'
      + '<div class="sec-h">APPLICANT</div>'
      + '<p class="cl">1. (a) Name of the Applicant: ' + fv(l.name, 'bl') + ' &nbsp; Date of Birth: ' + fv(_d(l.dob)) + '</p>'
      + '<p class="cl">(b) Father’s / Husband’s Name: ' + fv(l.relname, 'bxl') + '</p>'
      + '<p class="cl">(c) Permanent House Address in Full: ' + fv(l.addr, 'bfull') + '</p>'
      + '<p class="cl">Telephone: ' + fv(l.phone, 'bl') + '</p>'
      + '<p class="cl">(d) Residence: ' + (l.residence ? ('<span class="fv">' + esc(l.residence) + '</span>') : ' Own &#9633; &nbsp; Rental &#9633; &nbsp; Parent’s / Spouse &#9633; &nbsp; Employee Leased &#9633;') + '</p>'
      + '<p class="cl">(e) Occupation: ' + fv(l.occupation, 'bl') + ' &nbsp; (f) Designation: ' + fv(l.designation) + '</p>'
      + '<p class="cl">(g) Office Address / Place of Business: ' + fv(l.officeaddr, 'bfull') + '</p>'
      + '<p class="cl">(h) Aadhaar / Passport / Driving Licence No.: ' + fv(_aadhaar(l), 'bxl') + '</p>'
      + '<p class="cl">(i) PAN Card No.: ' + fv(l.pan, 'bl') + '</p>'
      /* The loan form has always collected the guarantor's father's / husband's
         name, address and phone; this page printed the name alone and left the
         rest to be written in by hand. */
      + '<p class="cl">2. (a) Guarantor Name: ' + fv(l.gname, 'bxl') + '</p>'
      + '<p class="cl">(b) Guarantor\u2019s Father\u2019s / Husband\u2019s Name: ' + fv(l.grelname, 'bxl') + '</p>'
      + '<p class="cl">(c) Guarantor\u2019s Address in Full: ' + fv(l.gaddr, 'bfull') + '</p>'
      + '<p class="cl">Telephone: ' + fv(l.gphone, 'bl') + '</p>'
      + '<div class="note">Note:- We the undersigned solemnly affirm that the declaration made above by us is absolutely true and no part is false and nothing has been withheld or concealed. This declaration is signed on the basis of the agreement.</div>'
      + '<div style="display:flex;justify-content:space-between;margin-top:36px;gap:40px;font-size:12.5px;"><div style="text-align:left;">Place: <b>Lucknow</b><br><br>Date: ' + fv(_d(l.disb), 'bl') + '</div>'
      + '<div style="text-align:center;flex:0 0 45%;"><div class="sig-line" style="margin-top:6px;">Applicant Signature</div><div class="sig-line" style="margin-top:34px;">Guarantor Signature</div></div></div>'
      + '</section>'

      /* ---- Page 3: Loan Agreement ----
         Two versions. SECURED: an equitable mortgage by deposit of the original
         title deeds, the deeds standing as continuing security for every loan
         of the Borrower (which is what lets papers be kept for a running loan
         when another one closes). UNSECURED: no property anywhere — the loan
         rests on the Borrower's covenant and the Guarantor's guarantee. */
      + '<section class="sheet">'
      + '<div class="om">' + OM + '</div><div class="doctitle">LOAN AGREEMENT</div>'
      + '<div class="docsub">' + (sec ? '(Secured by Equitable Mortgage by Deposit of Title Deeds)' : '(Unsecured Loan)') + '</div>'
      + '<div class="addr">Shivam Enterprises, ' + esc(FIRM().address) + ' &nbsp;|&nbsp; ' + esc(firmRegLine()) + '</div><div class="rule"></div>'
      + '<p class="cl">THIS LOAN AGREEMENT is made and executed at Lucknow on this ' + fv(dd) + ' day of ' + fv(mon) + ' 20' + fv(yy) + ',</p>'
      + '<p class="cl"><b>BETWEEN</b> Shivam Enterprises, a proprietorship concern having its office at ' + esc(FIRM().address) + ', hereinafter called the <b>“Lender”</b> (which expression shall, unless repugnant to the context, include its successors and assigns) of the <b>FIRST PART</b>;</p>'
      + '<p class="cl"><b>AND</b> Shri / Smt. ' + fv(l.name, 'bl') + ', son / daughter / wife of Shri ' + fv(l.relname, 'bw') + ', residing at ' + fv(l.addr, 'bl') + ', hereinafter called the <b>“Borrower”</b> (which expression shall include his / her heirs, executors, administrators and legal representatives) of the <b>SECOND PART</b>;</p>'
      + '<p class="cl"><b>AND</b> Shri / Smt. ' + fv(l.gname, 'bl') + ', son / daughter / wife of Shri ' + fv(l.grelname, 'bw') + ', residing at ' + fv(l.gaddr, 'bl') + ', hereinafter called the <b>“Guarantor”</b> (which expression shall include his / her heirs, executors, administrators and legal representatives) of the <b>THIRD PART</b>.</p>'
      + '<p class="cl"><b>WHEREAS</b> (A) the Borrower has applied to the Lender for a loan of Rs. ' + fv(_r(l.principal)) + ' for the purpose of ' + fv(l.product || (l.type ? (String(l.type).toLowerCase() + ' needs') : ''), 'bl') + '; '
      + (sec
        ? '(B) the Borrower is the sole and absolute owner of the immovable property described in the Schedule of Property below (“the Property”), and has agreed to secure the loan by depositing with the Lender the original title deeds of the Property; and (C) the Lender has agreed to grant the loan on the security of the Property, the personal covenant of the Borrower and the guarantee of the Guarantor, on the terms and conditions hereinafter appearing.</p>'
        : '(B) the Lender has agreed to grant the loan, without any security of immovable property, on the personal covenant of the Borrower and the guarantee of the Guarantor, on the terms and conditions hereinafter appearing.</p>')
      + '<p class="cl"><b>NOW THIS AGREEMENT WITNESSES AND THE PARTIES AGREE AS FOLLOWS:</b></p><ol class="clauses">'
      + '<li><b>Loan.</b> The Lender has advanced to the Borrower, and the Borrower acknowledges receipt of, the sum of Rs. ' + fv(_r(l.principal)) + ' (Rupees ' + fv((typeof inrWords === 'function') ? String(inrWords(l.principal) || '').replace(/\s*Only\s*$/i, '') + ' Only' : '', 'bl') + ') (“the Loan”)'
        + (Number(l.deductions) ? (', out of which processing charges of Rs. ' + fv(_r(l.deductions)) + ' have been retained at disbursement') : '') + '.</li>'
      + '<li><b>Interest.</b> The Loan shall carry interest at the flat rate of ' + fv(l.rate) + ' % per month on the principal sum' + (l.interestOnly ? ', payable every month until the principal is repaid in full' : (' for the full tenure of ' + fv(l.tenure) + ' months')) + '.</li>'
      + (l.interestOnly
        ? ('<li><b>Repayment.</b> The Borrower shall pay interest of Rs. ' + fv(_r(l.emi)) + ' every month, commencing on ' + fv(_d(firstDue)) + ' and on the same date of every succeeding month, until the principal sum of Rs. ' + fv(_r(l.principal)) + ' is repaid in full. The principal shall remain payable in full and shall not stand reduced by any payment of interest.</li>')
        : ('<li><b>Repayment.</b> The Borrower shall repay the Loan with interest in ' + fv(l.tenure) + ' equated monthly instalments (“EMIs”) of Rs. ' + fv(_r(l.emi)) + ' each, the first falling due on ' + fv(_d(firstDue)) + ' and the last on ' + fv(_d(untilD)) + ', aggregating Rs. ' + fv(_r(l.tpay)) + '.</li>'))
      + '<li><b>Mode of payment.</b> All payments shall be made at the Lender’s office at Lucknow, or into the Lender’s bank account quoting the loan account number, against the Lender’s printed receipt. Payment by cheque or electronic mandate shall be good only upon its realisation. Every payment shall be applied first to charges, then to overdue interest, and then to the instalments in the order in which they fell due.</li>'
      + '<li><b>Delayed payment.</b> If an instalment is not paid on its due date, the Borrower shall pay a late-payment charge and interest for the period of delay at the rates notified by the Lender from time to time, together with all costs of collection; and any instalment so deferred shall be carried forward to the end of the repayment schedule.</li>'
      + '<li><b>Events of default.</b> Each of the following is an event of default: (a) non-payment of any amount on its due date; (b) dishonour of any cheque or electronic mandate given by the Borrower; (c) any information or document furnished by the Borrower or the Guarantor being found false or misleading; (d) the Borrower changing residence or employment without notice to the Lender' + (sec ? '; or (e) the Borrower selling, transferring, leasing or otherwise encumbering the Property, or the Property being attached or becoming the subject of any dispute' : '') + '.</li>'
      + '<li><b>Consequences of default.</b> Upon an event of default the Lender may, by notice in writing, recall the entire outstanding amount of the Loan, interest and charges, which shall thereupon become immediately due and payable, and may recover the same ' + (sec ? 'by enforcing the security created hereunder, including by sale of the Property in accordance with law, and otherwise ' : '') + 'by proceedings in accordance with law; the Borrower and the Guarantor remaining jointly and severally liable for the whole of the dues' + (sec ? ' and for any shortfall' : '') + ', together with all costs and expenses of recovery.</li>'
      + (sec
        ? ('<li><b>Security.</b> In consideration of the Loan, the Borrower has, with intent to create security, deposited with the Lender at Lucknow the original title deeds of the Property, thereby creating an equitable mortgage of the Property in favour of the Lender. The title deeds shall be held by the Lender as <b>continuing security</b> for the Loan and for every other amount that is or may become due from the Borrower to the Lender under any other loan account, and shall be returned to the Borrower only when all such dues are fully repaid.</li>'
          + '<li><b>Covenants regarding the Property.</b> The Borrower declares that he / she is the sole, lawful and absolute owner of the Property, has a clear and marketable title thereto, and that the Property is free from any prior mortgage, charge, lien, attachment or encumbrance; and covenants, until the dues are fully repaid, to keep the Property in good repair and duly insured, to pay all taxes and outgoings in respect thereof, and not to sell, transfer, lease, gift, mortgage or otherwise encumber the Property or part with its possession without the prior written consent of the Lender.</li>')
        : ('<li><b>Nature of the Loan.</b> The Loan is unsecured. No immovable property is mortgaged or charged to the Lender, and the Borrower and the Guarantor are personally liable for its full repayment.</li>'
          + '<li><b>Borrower’s covenants.</b> The Borrower declares that all information and documents furnished to the Lender are true and complete, and covenants, until the dues are fully repaid, to pay every instalment punctually, to inform the Lender in writing within seven days of any change of residence, employment, business or mobile number, and not to stand surety for, or take, any other loan that may affect the repayment of the Loan without informing the Lender.</li>'))
      + '<li><b>Guarantee.</b> In consideration of the Loan being granted to the Borrower at the Guarantor’s request, the Guarantor irrevocably and unconditionally guarantees the due repayment of the Loan with interest and all charges. This is a continuing guarantee; the liability of the Guarantor is co-extensive with that of the Borrower, and shall not be discharged by any time, indulgence or rescheduling granted to the Borrower.</li>'
      + '<li><b>Notices.</b> Any notice or communication may be given at the addresses stated above, or at the mobile number recorded with the Lender by SMS or WhatsApp, and shall be deemed duly served when so delivered or sent.</li>'
      + '<li><b>Assignment.</b> The Lender may assign or transfer its rights' + (sec ? ' and the security' : '') + ' under this Agreement to any person, and the Borrower and the Guarantor shall accept such assignee as the Lender. The Borrower may not assign any of his / her obligations.</li>'
      + '<li><b>Disputes and jurisdiction.</b> Any dispute arising out of or relating to this Agreement shall be referred to the sole arbitrator Shri <span class="b bl"></span> under the Arbitration and Conciliation Act, 1996, the seat of arbitration being Lucknow, and the award shall be final and binding. Subject thereto, the courts at Lucknow alone shall have jurisdiction.</li>'
      + '<li><b>Stamp duty and costs.</b> Stamp duty, registration charges (if any) and all costs incidental to this Agreement shall be borne by the Borrower.</li></ol>'
      + (sec
        ? ('<div class="sec-h">SCHEDULE OF PROPERTY</div><table class="kv"><tr><td>Description: ' + fv(l.propdesc, 'bl') + '</td><td>Area: ' + fv(l.proparea) + '</td></tr>'
          + '<tr><td colspan="2">Situated at: ' + fv(l.propaddr, 'bxl') + '</td></tr>'
          + '<tr><td colspan="2">Boundaries — North: ' + fv(l.bN) + ' &nbsp; South: ' + fv(l.bS) + ' &nbsp; East: ' + fv(l.bE) + ' &nbsp; West: ' + fv(l.bW) + '</td></tr>'
          + '<tr><td>Approximate value: Rs. ' + fv(_r(l.propvalue)) + '</td><td>Title documents: ' + fv(l.title, 'bl') + '</td></tr></table>')
        : '<div class="sec-h">SECURITY</div><p class="cl">Nil — unsecured loan. Repayment is guaranteed by the Guarantor named above.</p>')
      + '<div class="sec-h">SCHEDULE OF LOAN</div><table class="kv"><tr><td>Loan amount Rs. ' + fv(_r(l.principal)) + '</td><td>Rate of interest ' + fv(l.rate) + ' % per month (flat)</td></tr>'
      + (l.interestOnly
        ? ('<tr><td>Monthly interest Rs. ' + fv(_r(l.emi)) + ', payable every month</td><td>Principal repayable Rs. ' + fv(_r(l.principal)) + ', plus interest until repaid</td></tr></table>')
        : ('<tr><td>Monthly instalment Rs. ' + fv(_r(l.emi)) + ' &times; ' + fv(l.tenure) + '</td><td>Total amount repayable Rs. ' + fv(_r(l.tpay)) + '</td></tr></table>'))
      + '<p class="cl" style="margin-top:8px;"><b>IN WITNESS WHEREOF</b> the parties have signed this Agreement at Lucknow on the date first written above, having read and understood its contents.</p>'
      + '<div style="display:flex;justify-content:space-between;margin-top:10px;gap:24px;font-size:12.5px;text-align:center;page-break-inside:avoid;"><div style="flex:1;"><div class="sig-space"></div><div class="sig-line" style="margin-top:0;">Borrower</div></div><div style="flex:1;"><div class="sig-space"></div><div class="sig-line" style="margin-top:0;">Guarantor</div></div><div style="flex:1;"><div class="sig-space">' + _lfLenderSig() + '</div><div class="sig-line" style="margin-top:0;">For Shivam Enterprises (Lender)</div></div></div>'
      + '<div class="row" style="margin-top:6px;"><div>Witness 1: <span class="b" style="min-width:95px;"></span> Addr: <span class="b" style="min-width:80px;"></span></div><div>Witness 2: <span class="b" style="min-width:95px;"></span> Addr: <span class="b" style="min-width:80px;"></span></div></div>'
      + '</section>'

      /* ---- Page 4: Declaration (+ Memorandum of Deposit of Title Deeds when secured) + Promissory Note ---- */
      + '<section class="sheet">'
      + '<div class="om">' + OM + '</div><div class="doctitle">' + (sec ? 'DECLARATION &amp; MEMORANDUM OF DEPOSIT OF TITLE DEEDS' : 'LOAN DECLARATION LETTER') + '</div><div class="rule"></div>'
      + '<p class="cl">To,<br><b>Shivam Enterprises</b><br>' + esc(FIRM().address) + '</p>'
      + '<div class="row"><div>From: ' + fv(l.name, 'bl') + '</div><div>Date: ' + fv(_d(l.disb)) + '</div></div>'
      + '<div class="row"><div>Loan A/C No.: ' + fv(l.acno, 'bl') + '</div><div>Loan amount: Rs. ' + fv(_r(l.principal)) + '</div></div>'
      + '<p class="cl">Dear Sir,</p>'
      + (sec
        ? ('<p class="cl">1. I confirm that I have availed the above loan from you, repayable with interest as set out in the Loan Agreement executed by me, which I have read and understood.</p>'
          + '<p class="cl">2. As security for the due repayment of the said loan, and of every other amount that is or may become due from me to you under any other loan account, I have this day, at Lucknow, deposited with you the original title deeds listed below relating to the property described below, <b>with the intent of creating an equitable mortgage</b> over the said property in your favour.</p>'
          + '<p class="cl">3. I declare that I am the sole, lawful and absolute owner of the said property, that it is free from any prior mortgage, charge or encumbrance, and I undertake not to sell, transfer, lease or further encumber it until all my dues to you are fully repaid. I understand that the title deeds will be returned to me only upon such full repayment.</p>'
          + '<table class="kv"><tr><td>Property: ' + fv(l.propdesc, 'bl') + '</td><td>Area: ' + fv(l.proparea) + '</td></tr>'
          + '<tr><td colspan="2">Situated at: ' + fv(l.propaddr, 'bxl') + '</td></tr>'
          + '<tr><td colspan="2"><b>Title deeds deposited:</b> 1. ' + fv(l.title, 'bl') + ' &nbsp; 2. <span class="b bl"></span> &nbsp; 3. <span class="b bl"></span></td></tr></table>')
        : ('<p class="cl">1. I confirm that I have availed the above <b>unsecured</b> loan from you, repayable with interest as set out in the Loan Agreement executed by me, which I have read and understood.</p>'
          + '<p class="cl">2. I declare that all the information and documents furnished by me to you are true, correct and complete, and that nothing material has been concealed.</p>'
          + '<p class="cl">3. I undertake to repay every instalment on its due date, and to inform you in writing of any change of my residence, employment, business or mobile number within seven days.</p>'
          + '<p class="cl">4. I understand that no property has been mortgaged or charged for this loan, and that I and the Guarantor are jointly and severally liable for its full repayment.</p>'))
      + '<p class="cl" style="margin-top:14px;">Yours faithfully,</p>'
      + '<div style="margin-top:8px;">Borrower (signature): <span class="b bl"></span> &nbsp; Name: ' + fv(l.name, 'bl') + '</div>'
      + (sec ? '<div style="margin-top:8px;font-size:12px;">Title deeds received by: <span class="b bl"></span> &nbsp; for Shivam Enterprises</div>' : '')
      + '<div class="rule" style="margin-top:22px;"></div><div class="doctitle" style="margin-top:6px;">PROMISSORY NOTE</div>'
      + '<p class="cl"><b>Rs. ' + fv(_r(l.principal)) + '</b> &nbsp; &nbsp; Place: <b>Lucknow</b> &nbsp; &nbsp; Date: ' + fv(_d(l.disb)) + '</p>'
      + '<p class="cl"><b>ON DEMAND</b> I / We, (Borrower) ' + fv(l.name, 'bl') + ' son / daughter / wife of ' + fv(l.relname, 'bw') + ', resident of ' + fv(l.addr, 'bl') + ', and (Guarantor) ' + fv(l.gname, 'bl') + ' son / daughter / wife of ' + fv(l.grelname, 'bw') + ', resident of ' + fv(l.gaddr, 'bl') + ', jointly and severally promise to pay <b>Shivam Enterprises, ' + esc(FIRM().address) + '</b>, or order, the sum of Rs. ' + fv(_r(l.principal)) + ' (Rupees ' + fv((typeof inrWords === 'function') ? String(inrWords(l.principal) || '').replace(/\s*Only\s*$/i, '') + ' Only' : '', 'bl') + ') together with interest thereon at ' + fv(l.rate) + ' % per month, for value received.</p>'
      + '<div style="display:flex;justify-content:space-between;margin-top:22px;gap:40px;font-size:12.5px;"><div></div><div style="text-align:center;flex:0 0 45%;"><div class="sig-line" style="margin-top:6px;">Signature of Borrower</div><div class="sig-line" style="margin-top:34px;">Signature of Guarantor</div></div></div>'
      + '</section>'

      + '</body></html>';
  }

  window.openLoanFile = function (id) {
    var l = loans.find(function (x) { return x.id === id; });
    if (!l) { toast('Loan not found'); return; }
    window._lfLoan = l;
    var ov = document.getElementById('lfOverlay');
    if (!ov) {
      ov = document.createElement('div');
      ov.id = 'lfOverlay';
      ov.style.cssText = 'position:fixed;inset:0;background:rgba(6,12,26,.6);z-index:9999;display:flex;align-items:flex-start;justify-content:center;padding:18px;overflow:auto;';
      document.body.appendChild(ov);
      ov.addEventListener('click', function (e) { if (e.target === ov) window.closeLoanFile(); });
    }
    ov.innerHTML =
      '<div style="background:#fff;max-width:880px;width:100%;border-radius:12px;box-shadow:0 12px 40px rgba(0,0,0,.4);overflow:hidden;">'
      + '<div style="display:flex;justify-content:space-between;align-items:center;padding:12px 16px;background:#0b1f4b;color:#fff;">'
      + '<div style="font-weight:700;">Loan File — ' + esc(l.name || '') + (l.acno ? (' (' + esc(l.acno) + ')') : '') + '</div>'
      + '<div style="display:flex;gap:8px;">'
      + '<button onclick="printLoanFile()" style="border:0;border-radius:8px;padding:7px 14px;background:#0b7a4b;color:#fff;font-weight:600;cursor:pointer;">🖶 Print / PDF</button>'
      + '<button onclick="waLoanFile()" style="border:0;border-radius:8px;padding:7px 14px;background:#128C7E;color:#fff;font-weight:600;cursor:pointer;">WhatsApp</button>'
      + '<button onclick="closeLoanFile()" style="border:0;border-radius:8px;padding:7px 12px;background:#334155;color:#fff;font-weight:600;cursor:pointer;">Close</button>'
      + '</div></div>'
      + '<div style="padding:10px 12px;"><iframe id="lfFrame" style="width:100%;height:78vh;border:1px solid #e2e8f0;border-radius:6px;background:#fff;"></iframe>'
      + '<div style="font-size:11.5px;color:#94a3b8;margin-top:6px;">Auto-filled from this loan. Blank lines are for details not on record (witnesses, arbitrator, property title) — and for any borrower or guarantor detail left empty on the loan form. Print / Save-as-PDF, then print on A4.</div>'
      + '</div></div>';
    ov.style.display = 'flex';
    var fr = document.getElementById('lfFrame');
    try { fr.srcdoc = _html(l); } catch (e) {}
    try { logAudit('Loan File Opened', (l.name || '') + ' (' + (l.acno || '') + ')'); } catch (e) {}
  };

  /* the same booklet, read-only, for the Loan file page on the computer */
  window.loanFileHTML = function (id) { var l = loans.find(function (x) { return String(x.id) === String(id); }); return l ? _html(l) : ''; };

  window.printLoanFile = function () {
    var fr = document.getElementById('lfFrame');
    if (!fr) return;
    printFrameWin(fr.contentWindow);
    try { logAudit('Loan File Printed', (window._lfLoan && window._lfLoan.acno) || ''); } catch (e) {}
  };

  window.closeLoanFile = function () { var ov = document.getElementById('lfOverlay'); if (ov) ov.style.display = 'none'; };

  window.waLoanFile = function () {
    var l = window._lfLoan; if (!l) return;
    var p = String(l.phone || '').replace(/\D/g, '');
    if (p.length === 10) p = '91' + p; else if (p.length === 11 && p[0] === '0') p = '91' + p.slice(1);
    if (!p) { toast('No phone number on file — open the loan to add one'); return; }
    var msg = 'Namaste ' + (l.name || '') + ', please find your loan file for account ' + (l.acno || '') + ' attached.\n\n— ' + FIRM().name;
    window.open('https://wa.me/' + p + '?text=' + encodeURIComponent(msg), '_blank');
    toast('WhatsApp opened — attach the saved PDF and send');
  };
})();
