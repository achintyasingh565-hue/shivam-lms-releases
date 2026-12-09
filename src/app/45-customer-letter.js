  /* ===================== Letter to the customer after the appraisal =====================
     Two printable documents on the letterhead, with an LTR/YY-YY/NNNN number:

       In-principle sanction letter — the offer: amount, flat rate, tenure, EMI,
         total payable, processing charge, papers received, conditions before
         disbursal, valid 30 days, and the customer's acceptance.
       Eligibility certificate — shorter: eligible for a loan up to ₹X at this
         EMI, on the papers submitted.

     Neither shows the internal risk score, grade or banking analysis — those
     stay in the credit appraisal memo. Figures come from the loan form (the
     amount, rate and tenure being offered), falling back to the appraisal's
     recommended amount when the form has none yet. */
  (function () {
    var _e = function (s) { return (typeof esc === 'function') ? esc(s) : String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };
    var _el = function (id) { return document.getElementById(id); };
    var _n = function (v) { v = Number(v); return isFinite(v) ? v : 0; };
    var M = function (v) { return '₹' + Math.round(_n(v)).toLocaleString('en-IN'); };
    function _today() { return (typeof todayISO === 'function') ? todayISO() : new Date().toISOString().slice(0, 10); }
    function _long(iso) { try { return new Date(iso + 'T00:00:00').toLocaleDateString('en-IN', { day: '2-digit', month: 'long', year: 'numeric' }); } catch (e) { return iso; } }
    function _addDays(iso, k) { var d = new Date(iso + 'T00:00:00'); d.setDate(d.getDate() + k); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
    function _words(v) { try { return (typeof inrWords === 'function') ? String(inrWords(Math.round(_n(v)))).replace(/\s*Only\s*$/i, '') + ' Only' : ''; } catch (e) { return ''; } }
    function _ord(d) { d = Number(d); var s = (d % 100 >= 11 && d % 100 <= 13) ? 'th' : ({ 1: 'st', 2: 'nd', 3: 'rd' }[d % 10] || 'th'); return d + s; }

    /* the repayment figures on this book's flat model */
    function custTerms(o) {
      var P = Math.round(_n(o.principal)), r = _n(o.rate) / 100, n = Math.round(_n(o.tenure));
      var t = { principal: P, rate: _n(o.rate), tenure: n, interestOnly: !!o.interestOnly };
      if (t.interestOnly) { t.emi = Math.round(P * r); t.tint = 0; t.tpay = 0; }
      else { t.tint = Math.round(P * r * n); t.tpay = P + t.tint; t.emi = n ? Math.round(t.tpay / n) : 0; }
      t.deductions = Math.round(_n(o.deductions)); t.net = Math.max(0, P - t.deductions);
      return t;
    }

    function custLetterHTML(kind, o) {
      o = o || {};
      var F = (typeof FIRM === 'function') ? FIRM() : { name: 'Shivam Enterprises', address: '', phones: '' };
      var T = custTerms(o), sanc = kind !== 'cert';
      var date = o.date || _today(), valid = _addDays(date, o.validDays || 30);
      var loanType = String(o.type || 'Personal').replace(/\b[a-z]/g, function (c) { return c.toUpperCase(); }) + ' Loan';
      var rel = o.relname ? (', ' + _e(o.reltype || 'son of') + ' ' + _e(o.relname)) : '';
      var row = function (k, v) { return '<tr><td class="k">' + k + '</td><td>' + v + '</td></tr>'; };
      var rateTxt = T.rate ? (T.rate + '% per month, flat (' + Math.round(T.rate * 12 * 100) / 100 + '% per annum, flat)') : '—';
      var terms = row('Loan amount', '<b>' + M(T.principal) + '</b><br><span class="w">Rupees ' + _e(_words(T.principal)) + '</span>')
        + row('Rate of interest', rateTxt)
        + (T.interestOnly ? row('Repayment', 'Monthly interest of <b>' + M(T.emi) + '</b>; the loan amount is repaid in full at the end')
                          : (row('Tenure', T.tenure + ' months') + row('Monthly instalment (EMI)', '<b>' + M(T.emi) + '</b> × ' + T.tenure)
                             + row('Total interest', M(T.tint)) + row('Total amount payable', '<b>' + M(T.tpay) + '</b>')));
      if (sanc) {
        terms += (T.deductions ? (row('Processing charge (deducted at disbursal)', M(T.deductions)) + row('Amount to be disbursed', '<b>' + M(T.net) + '</b>')) : '')
          + (o.due ? row('First EMI due', _e(_long(o.due)) + ' (then on the ' + _ord(+String(o.due).slice(8, 10)) + ' of every month)') : '')
          + row('Security', o.secured ? ('Mortgage of ' + _e(o.propText || 'the property') + ' (original title documents to be deposited)') : 'Unsecured');
      }
      var docs = (o.docs || []).filter(Boolean);
      var docsHTML = docs.length ? ('<p>' + (sanc ? 'This offer is based on the following documents submitted by you:' : 'Documents examined:') + '</p><ul class="docs">' + docs.map(function (d) { return '<li>' + _e(d) + '</li>'; }).join('') + '</ul>') : '';
      var head = (typeof docBrandHTML === 'function' ? docBrandHTML(true) : '')
        + '<div class="name">' + _e(F.name) + '</div><div class="addr">' + _e((typeof firmAddrLine === 'function') ? firmAddrLine() : (F.address || '')) + '<br>' + _e((typeof firmRegLine === 'function') ? firmRegLine() : '') + '</div><div class="rule"></div>'
        + '<div class="refrow"><div>Ref. No.: <b>' + _e(o.no || '—') + '</b></div><div>Date: <b>' + _e(_long(date)) + '</b></div></div>';
      var to = '<div class="to"><b>To,</b><br>' + _e(o.name || '') + rel + (o.addr ? ('<br>' + _e(o.addr).replace(/\n/g, '<br>')) : '') + (o.phone ? ('<br>Mobile: ' + _e(o.phone)) : '') + '</div>';
      var body;
      if (sanc) {
        body = '<h2>IN-PRINCIPLE SANCTION LETTER</h2>' + to
          + '<div class="sub"><b>Subject: In-principle sanction of ' + _e(loanType) + (o.acno ? (' — Loan A/C ' + _e(o.acno)) : '') + '</b></div>'
          + '<p>Dear ' + _e(o.name || 'Sir / Madam') + ',</p>'
          + '<p>With reference to your application for a loan and the documents submitted, we are pleased to inform you that ' + _e(F.name) + ' has agreed <b>in principle</b> to sanction a ' + _e(loanType.toLowerCase()) + ' to you on the following terms:</p>'
          + '<table class="det">' + terms + '</table>' + docsHTML
          + '<p><b>Conditions before disbursal</b></p><ol class="cond">'
          + '<li>Verification of the original KYC and income documents, and a satisfactory credit bureau (CIBIL) report.</li>'
          + '<li>Signing of the loan agreement and submission of post-dated cheques / NACH mandate for the EMIs' + (o.secured ? ', and deposit of the original property / title documents' : '') + '.</li>'
          + '<li>A guarantor acceptable to us, where asked for.</li>'
          + '<li>No material change in your income, employment or existing borrowings before disbursal.</li>'
          + '<li>This offer is valid until <b>' + _e(_long(valid)) + '</b>. It may be withdrawn if any information given is found to be incorrect.</li></ol>'
          + '<p>This is an in-principle sanction and not a loan agreement. The loan will be governed by the loan agreement signed at disbursal.</p>'
          + '<div class="sig"><div><div class="for">&nbsp;</div><div class="ln"></div>Accepted by the borrower<br><span class="w">' + _e(o.name || '') + ' · Date: ____________</span></div>'
          + '<div><div class="for">For <b>' + _e(F.name) + '</b></div><div class="ln"></div>Authorised Signatory</div></div>';
      } else {
        body = '<h2>LOAN ELIGIBILITY CERTIFICATE</h2>' + to
          + '<p>This is to certify that, on the basis of the documents submitted and examined by us, <b>' + _e(o.name || '') + '</b>' + rel + ' is eligible for a ' + _e(loanType.toLowerCase())
          + ' from ' + _e(F.name) + ' of up to <b>' + M(T.principal) + '</b> (Rupees ' + _e(_words(T.principal)) + ') on the following terms:</p>'
          + '<table class="det">' + terms + '</table>' + docsHTML
          + '<p>This certificate is not a sanction or a commitment to lend. A loan, if applied for, is subject to verification of the original documents, a satisfactory credit bureau report and our terms at the time. It is valid until <b>' + _e(_long(valid)) + '</b>.</p>'
          + '<div class="sig"><div></div><div><div class="for">For <b>' + _e(F.name) + '</b></div><div class="ln"></div>Authorised Signatory</div></div>';
      }
      var title = (typeof _docFileName === 'function') ? _docFileName(o.name, o.acno, sanc ? 'Sanction_Letter' : 'Eligibility_Certificate') : (sanc ? 'Sanction_Letter' : 'Eligibility_Certificate');
      return '<!DOCTYPE html><html><head><meta charset="utf-8"><title>' + _e(title) + '</title><style>'
        + (typeof docBrandCSS === 'function' ? docBrandCSS() : '')
        + 'body{font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Helvetica,Arial,sans-serif;color:#141414;margin:30px 34px;line-height:1.55;font-variant-numeric:lining-nums tabular-nums}'
        + '.name{font-size:24px;font-weight:bold;letter-spacing:1px;text-align:center;color:#0b1f4b}'
        + '.addr{text-align:center;font-size:11px;color:#444;margin:4px 0 2px}.rule{border-bottom:2px solid #c8a02a;margin:8px 0 14px}'
        + '.refrow{display:flex;justify-content:space-between;font-size:12px;margin:0 0 12px}'
        + 'h2{text-align:center;font-size:16px;margin:8px 0 12px;text-decoration:underline;letter-spacing:.5px;color:#0b1f4b}'
        + '.to{font-size:12.5px;margin:0 0 10px}.sub{font-size:12.5px;margin:6px 0 8px}p{font-size:12.5px;margin:7px 0;text-align:justify}'
        + 'table.det{width:100%;border-collapse:collapse;margin:8px 0 10px;font-size:12px}table.det td{border:1px solid #bbb;padding:5px 10px;vertical-align:top}table.det td.k{width:38%;color:#0b1f4b;font-weight:600;background:#f7f7f7}'
        + '.w{font-size:11px;color:#555}ul.docs,ol.cond{font-size:12px;margin:4px 0 8px;padding-left:22px}ul.docs li,ol.cond li{margin:2px 0}'
        + '.sig{display:flex;justify-content:space-between;gap:40px;margin-top:34px;font-size:12px;text-align:center}.sig>div{min-width:220px}.sig .ln{border-top:1px solid #333;margin:38px 0 4px}.sig .for{text-align:center}'
        + '.foot{margin-top:18px;font-size:10.5px;color:#555;font-style:italic;text-align:center;border-top:1px solid #c8a02a;padding-top:5px}'
        + '</style></head><body>' + head + body
        + '<div class="foot">This is a computer-generated document issued by ' + _e(F.name) + '.</div></body></html>';
    }

    /* ---- from the appraisal screen ---- */
    var _cl = { kind: 'sanc', o: null };
    function _key(o) { return 'cl:' + (o.loanId || String(o.name || '').toLowerCase()) + '|' + _cl.kind + '|' + (o.date || ''); }
    function _render() {
      var o = _cl.o; if (!o) return;
      try { o.no = (typeof docLtrFor === 'function') ? docLtrFor(_key(o), o.date) : ''; } catch (e) { o.no = ''; }
      var fr = _el('custLetterFrame'); if (fr) fr.srcdoc = custLetterHTML(_cl.kind, o);
      ['sanc', 'cert'].forEach(function (k) { var b = _el('cl_' + k); if (b) b.className = 'btn btn-sm ' + (_cl.kind === k ? 'btn-primary' : 'btn-ghost'); });
    }
    window.custLetterOpen = function (o) {
      _cl.o = o; _cl.kind = _cl.kind || 'sanc';
      var ov = _el('custLetter');
      if (!ov) { ov = document.createElement('div'); ov.id = 'custLetter'; ov.className = 'overlay'; ov.style.zIndex = '10060'; document.body.appendChild(ov); }
      ov.innerHTML = '<div class="modal" style="max-width:860px;width:100%"><div class="modal-head"><h3>Letter to the customer</h3><span class="ap-head-sub">' + _e(o.name || '') + '</span>'
        + '<button class="x" aria-label="Close" onclick="custLetterClose()">✕</button></div>'
        + '<div style="padding:10px 16px 0;display:flex;gap:8px;align-items:center"><button id="cl_sanc" onclick="custLetterKind(\'sanc\')">In-principle sanction letter</button>'
        + '<button id="cl_cert" onclick="custLetterKind(\'cert\')">Eligibility certificate</button>'
        + '<span style="margin-left:auto;font-size:11.5px;color:var(--muted)">No score or grade is shown to the customer</span></div>'
        + '<div style="padding:10px 16px"><iframe id="custLetterFrame" style="width:100%;height:68vh;border:1px solid var(--line);border-radius:8px;background:#fff"></iframe></div>'
        + '<div class="modal-foot"><button class="btn btn-ghost" onclick="custLetterClose()">Close</button><button class="btn btn-primary" onclick="custLetterPrint()">Print / Save PDF</button></div></div>';
      ov.classList.add('show');
      _render();
    };
    window.custLetterKind = function (k) { _cl.kind = k === 'cert' ? 'cert' : 'sanc'; _render(); };
    window.custLetterClose = function () { var ov = _el('custLetter'); if (ov) ov.classList.remove('show'); };
    window.custLetterPrint = function () {
      var o = _cl.o; if (!o) return;
      var shown = o.no;
      try {
        if (typeof docLtrIssue === 'function') {
          var e = docLtrIssue({ date: o.date, key: _key(o), title: _cl.kind === 'cert' ? 'Loan eligibility certificate' : 'In-principle sanction letter',
            loanId: o.loanId || '', acno: o.acno || '', name: o.name || '', subject: M(custTerms(o).principal) });
          if (e && e.no) o.no = e.no;
        }
      } catch (x) {}
      var fr = _el('custLetterFrame');
      if (fr && o.no !== shown) fr.srcdoc = custLetterHTML(_cl.kind, o);
      try { logAudit(_cl.kind === 'cert' ? 'Eligibility Certificate Printed' : 'Sanction Letter Printed', (o.name || '') + ' — ' + (o.no || '')); } catch (x) {}
      setTimeout(function () { if (fr) printFrameWin(fr.contentWindow); }, o.no !== shown ? 300 : 0);
    };
    window.custLetterHTML = custLetterHTML; window.custTerms = custTerms;
  })();
