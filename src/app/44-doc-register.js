  /* ===================== Document reference numbers =====================
     Every document the firm issues carries its own running number, like the
     GST invoices do, instead of the loan account number:

       NOC/26-27/0001   No Dues / No Objection Certificate (+ acknowledgement)
       RCP/26-27/0001   Payment receipt
       LTR/26-27/0001   Letter on the letterhead, and notices

     The series restarts every financial year (1 April). A number is given the
     first time a document is printed and never reused — a reprint keeps it.
     The number is kept on the loan (NOC, receipt) so it syncs with the loan,
     and in a register on this device that travels in the backup.

     Payment mode "Online" is also split into UPI / NEFT / RTGS / IMPS. */
  (function () {
    var REG = 'shivam_docreg_v1', SEQ = 'shivam_docseq_v1';
    /* receipts for payments recorded from this release on get RCP numbers;
       older payments keep the receipt number they were first printed with */
    var RCP_FROM = Date.UTC(2026, 11, 8);
    var VIAS = ['UPI', 'NEFT', 'RTGS', 'IMPS'];
    var _e = function (s) { return (typeof esc === 'function') ? esc(s) : String(s == null ? '' : s); };
    var _el = function (id) { return document.getElementById(id); };
    function _iso(s) { return typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s); }
    function _today() { return (typeof todayISO === 'function') ? todayISO() : new Date().toISOString().slice(0, 10); }
    function _d(s) { try { return (typeof fmtDate === 'function' && fmtDate(s)) || s || ''; } catch (e) { return s || ''; } }
    function _by() { try { return (typeof currentUser !== 'undefined' && currentUser && (currentUser.name || currentUser.user)) || ''; } catch (e) { return ''; } }
    function _p2(n) { return String(n % 100).padStart(2, '0'); }
    function _book() { return (typeof loans !== 'undefined' && Array.isArray(loans)) ? loans : []; }

    /* ---------- numbering ---------- */
    function docFy(iso) {
      var d = _iso(iso) ? iso : _today(), y = +d.slice(0, 4), m = +d.slice(5, 7), s = m >= 4 ? y : y - 1;
      return _p2(s) + '-' + _p2(s + 1);
    }
    function docRegLoad() { try { var a = JSON.parse(localStorage.getItem(REG) || '[]'); return Array.isArray(a) ? a : []; } catch (e) { return []; } }
    function docRegSave(a) { try { localStorage.setItem(REG, JSON.stringify(a)); } catch (e) {} }
    /* every number already used: the register, plus what the loans carry
       (a loan synced from the other computer brings its numbers with it) */
    function _used(series) {
      var max = 0, pre = series + '/';
      var see = function (no) { if (typeof no === 'string' && no.indexOf(pre) === 0) { var n = parseInt(no.slice(pre.length), 10); if (n > max) max = n; } };
      docRegLoad().forEach(function (r) { see(r && r.no); });
      var src = _book().concat((typeof recycleLoad === 'function') ? recycleLoad() : []);
      src.forEach(function (l) {
        if (!l) return;
        if (l.noc) see(l.noc.no);
        (Array.isArray(l.payments) ? l.payments : []).forEach(function (p) { if (p) see(p.rcpNo); });
      });
      var seq = {}; try { seq = JSON.parse(localStorage.getItem(SEQ) || '{}') || {}; } catch (e) {}
      if ((Number(seq[series]) || 0) > max) max = Number(seq[series]);
      return max;
    }
    function docPeekNo(type, iso) { var s = type + '/' + docFy(iso); return s + '/' + String(_used(s) + 1).padStart(4, '0'); }
    function docNextNo(type, iso) {
      var s = type + '/' + docFy(iso), n = _used(s) + 1;
      var seq = {}; try { seq = JSON.parse(localStorage.getItem(SEQ) || '{}') || {}; } catch (e) {}
      seq[s] = n; try { localStorage.setItem(SEQ, JSON.stringify(seq)); } catch (e) {}
      return s + '/' + String(n).padStart(4, '0');
    }

    /* ---------- register ---------- */
    function docRegFind(fn) { var a = docRegLoad(); for (var i = a.length - 1; i >= 0; i--) { if (a[i] && fn(a[i])) return a[i]; } return null; }
    function docRegPut(entry) {
      if (!entry || !entry.no) return entry;
      var a = docRegLoad(), i = -1;
      for (var k = 0; k < a.length; k++) { if (a[k] && a[k].no === entry.no) { i = k; break; } }
      if (i >= 0) a[i] = Object.assign({}, a[i], entry); else a.push(entry);
      docRegSave(a); return entry;
    }
    /* Restoring a backup ADDS entries; it never drops one this device has. */
    function docRegMerge(list) {
      if (!Array.isArray(list)) return 0;
      var a = docRegLoad(), n = 0;
      list.forEach(function (d) {
        if (!d || !d.no) return;
        var j = -1;
        for (var k = 0; k < a.length; k++) { if (a[k] && a[k].no === d.no) { j = k; break; } }
        if (j < 0) { a.push(d); n++; return; }
        var m = Object.assign({}, d, a[j]);
        m.prints = Math.max(Number(a[j].prints) || 1, Number(d.prints) || 1);
        if (!a[j].ackAt && d.ackAt) { m.ackAt = d.ackAt; m.ackBy = d.ackBy; }
        a[j] = m;
      });
      docRegSave(a); return n;
    }
    /* Give a document its number — or, when the same document (same key) was
       printed before, keep that number and count the reprint. */
    function docRegIssue(o) {
      var now = Date.now();
      var old = o.key ? docRegFind(function (r) { return r.type === o.type && r.key === o.key; }) : null;
      if (old) {
        old.prints = (Number(old.prints) || 1) + 1; old.lastAt = now;
        ['title', 'name', 'acno', 'subject'].forEach(function (k) { if (o[k]) old[k] = o[k]; });
        return docRegPut(old);
      }
      var iso = _iso(o.date) ? o.date : _today();
      var e = { no: o.no || docNextNo(o.type, iso), type: o.type, title: o.title || '', date: iso, at: now, lastAt: now, by: _by(), prints: 1,
                key: o.key || '', loanId: o.loanId || '', acno: o.acno || '', name: o.name || '', subject: o.subject || '' };
      try { if (typeof logAudit === 'function') logAudit('Document Numbered', e.no + ' — ' + (e.title || e.type) + (e.name ? (' — ' + e.name) : '') + (e.acno ? (' (' + e.acno + ')') : '')); } catch (x) {}
      return docRegPut(e);
    }

    /* ---------- payment channel: UPI / NEFT / RTGS / IMPS ---------- */
    function payVia(p) {
      if (!p) return '';
      if (VIAS.indexOf(p.via) >= 0) return p.via;
      var m = String(p.ref || '').toUpperCase().match(/\b(UPI|NEFT|RTGS|IMPS)\b/);
      return m ? m[1] : '';
    }
    /* "Cash", "Cheque", "UPI", "NEFT", … or "Online" when the channel is not known */
    function payChannel(p) { if (!p) return ''; if (p.mode === 'Online') return payVia(p) || 'Online'; return p.mode || ''; }
    function payModeText(p) { if (!p) return ''; var v = payVia(p); return p.mode === 'Online' ? (v ? ('Online (' + v + ')') : 'Online') : (p.mode || ''); }

    /* ---------- No Dues Certificate ---------- */
    function _certLoan() { var id = (_el('loadLoan') || {}).value; return id ? _book().find(function (x) { return x && x.id === id; }) : null; }
    function _manualKey() {
      return 'noc:m:' + String((_el('f_name') || {}).value || '').trim().toLowerCase() + '|' + String((_el('f_ref') || {}).value || '').trim().toLowerCase();
    }
    /* The number shown on the certificate: the one already issued, or the next
       one (taken for real only when it is printed). */
    function docNocCurrent() {
      var l = _certLoan(), dt = (_el('f_date') || {}).value || _today();
      if (l && l.noc && l.noc.no) return { no: l.noc.no, issued: true, noc: l.noc };
      if (!l) { var r = docRegFind(function (x) { return x.type === 'NOC' && x.key === _manualKey(); }); if (r) return { no: r.no, issued: true }; }
      return { no: docPeekNo('NOC', dt), issued: false };
    }
    /* which of the three certificates this is */
    function docNocKind() {
      var secured = ((_el('f_secured') || {}).value === 'yes');
      if (!secured) return { kind: 'nodues', title: 'No Dues Certificate', papers: '' };
      var lid = (_el('f_papers') || {}).value || '';
      var other = lid ? _book().find(function (x) { return x && x.id === lid; }) : null;
      if (other) return { kind: 'retained', title: 'No Dues Certificate · Acknowledgement & No Objection (papers retained)', papers: 'retained', retainedFor: other.acno || '', retainedForId: other.id };
      return { kind: 'returned', title: 'No Dues & No Objection Certificate', papers: 'returned' };
    }
    /* called by printCert just before the print dialog */
    function docNocIssue() {
      var l = _certLoan(), K = docNocKind(), dt = (_el('f_date') || {}).value || _today();
      var name = (l && l.name) || ((_el('f_name') || {}).value || '').trim(), acno = (l && l.acno) || ((_el('f_ref') || {}).value || '').trim();
      var key = l ? ('noc:' + l.id) : _manualKey();
      var have = l && l.noc && l.noc.no ? l.noc.no : '';
      if (have && !docRegFind(function (r) { return r.no === have; })) {
        /* issued on the other computer — enter it in this register too */
        docRegPut({ no: have, type: 'NOC', title: l.noc.title || '', date: l.noc.date || dt, at: l.noc.at || Date.now(), lastAt: l.noc.at || Date.now(), by: l.noc.by || '', prints: Number(l.noc.prints) || 1, key: key, loanId: l.id, acno: acno, name: name });
      }
      var e = docRegIssue({ type: 'NOC', date: dt, key: key, loanId: l ? l.id : '', acno: acno, name: name, title: K.title, no: have || undefined });
      if (l) {
        var n = l.noc && l.noc.no === e.no ? l.noc : { no: e.no, at: e.at, by: e.by, date: dt };
        n.title = K.title; n.kind = K.kind; n.papers = K.papers; n.retainedFor = K.retainedFor || ''; n.retainedForId = K.retainedForId || '';
        n.prints = e.prints; n.lastAt = e.lastAt;
        if (!n.date) n.date = dt;
        l.noc = n;
        try { if (typeof save === 'function') save(); } catch (x) {}
      }
      try { if (typeof updateCert === 'function') updateCert(); } catch (x) {}
      return e;
    }
    function docNocAck(undo) {
      var l = _certLoan(); if (!l || !l.noc || !l.noc.no) return;
      if (undo) {
        if (!confirm('Mark the acknowledgement for ' + l.noc.no + ' as NOT received?')) return;
        delete l.noc.ackAt; delete l.noc.ackBy;
      } else { l.noc.ackAt = _today(); l.noc.ackBy = _by(); }
      try { if (typeof save === 'function') save(); } catch (x) {}
      var r = docRegFind(function (x) { return x.no === l.noc.no; });
      if (r) { if (undo) { r.ackAt = ''; r.ackBy = ''; } else { r.ackAt = l.noc.ackAt; r.ackBy = l.noc.ackBy; } docRegPut(r); }
      try { if (typeof logAudit === 'function') logAudit(undo ? 'Acknowledgement Unmarked' : 'Acknowledgement Received', l.noc.no + ' — ' + (l.name || '') + ' (' + (l.acno || '') + ')'); } catch (x) {}
      docNocTrack();
      try { if (typeof toast === 'function') toast(undo ? 'Marked as pending' : '✓ Acknowledgement received — ' + l.noc.no); } catch (x) {}
    }
    /* the line on the NOC screen: number, date issued, acknowledgement */
    function docNocTrack() {
      var c = docNocCurrent(), f = _el('f_certno'), t = _el('f_nocTrack');
      if (f) f.value = c.no;
      if (!t) return;
      var l = _certLoan();
      if (!c.issued || !l || !l.noc) { t.innerHTML = c.issued ? '' : 'The next number — given when you print.'; return; }
      var n = l.noc, h = 'Issued ' + _e(_d(n.date)) + ((Number(n.prints) || 1) > 1 ? (' · printed ' + n.prints + ' times') : '') + ' · ';
      h += n.ackAt
        ? '<span style="color:#0b7a4b;font-weight:600;">Acknowledgement received ' + _e(_d(n.ackAt)) + '</span> <button type="button" class="lnk" onclick="docNocAck(true)">undo</button>'
        : '<span style="color:#b45309;font-weight:600;">Acknowledgement pending</span> <button type="button" class="btn btn-sm" style="margin-left:6px;" onclick="docNocAck()">Acknowledgement received</button>';
      t.innerHTML = h;
    }

    /* ---------- payment receipts ---------- */
    function _payTime(p) {
      var m = /^P([0-9a-z]{7,9})/.exec(String((p && p.pid) || ''));
      if (!m) return 0;
      for (var len = m[1].length; len >= 7; len--) { var t = parseInt(m[1].slice(0, len), 36); if (t > 1.4e12 && t < 4e12) return t; }
      return 0;
    }
    function docRcpEligible(p) { return !!(p && (p.rcpNo || _payTime(p) >= RCP_FROM)); }
    /* the number printed on the receipt (does not take a number) */
    function docRcpNo(l, p, idx) {
      if (p && p.rcpNo) return p.rcpNo;
      if (docRcpEligible(p)) return docPeekNo('RCP', p.date);
      return 'RCP/' + ((l && l.acno) || '') + '/' + ((Number(idx) || 0) + 1);
    }
    /* called by printPayReceipt before the receipt is built */
    function docRcpIssue(l, p) {
      if (!l || !p || !docRcpEligible(p)) return '';
      var key = 'rcp:' + l.id + ':' + (p.pid || '');
      var e = docRegIssue({ type: 'RCP', date: p.date, key: key, loanId: l.id, acno: l.acno || '', name: l.name || '',
        title: 'Payment receipt — ₹' + (Number(p.amount) || 0).toLocaleString('en-IN') + ' ' + payModeText(p), no: p.rcpNo || undefined });
      if (p.rcpNo !== e.no) { p.rcpNo = e.no; try { if (typeof save === 'function') save(); } catch (x) {} }
      return e.no;
    }

    /* ---------- letters and notices ---------- */
    function docLtrFor(key, iso) {
      var r = key ? docRegFind(function (x) { return x.type === 'LTR' && x.key === key; }) : null;
      return r ? r.no : docPeekNo('LTR', iso);
    }
    function docLtrIssue(o) { o = Object.assign({ type: 'LTR' }, o); return docRegIssue(o); }
    function docIsLtr(no) { return !!(no && docRegFind(function (x) { return x.type === 'LTR' && x.no === no; })); }

    /* ---------- Reports → Documents issued ---------- */
    var _rdFy = '', _rdType = '';
    function repDocsData() {
      var fy = _rdFy || docFy(_today()), ty = _rdType;
      var a = docRegLoad().slice();
      /* certificates issued on the other computer, known only from the loan */
      _book().forEach(function (l) {
        if (l && l.noc && l.noc.no && !a.some(function (r) { return r.no === l.noc.no; })) {
          a.push({ no: l.noc.no, type: 'NOC', title: l.noc.title || 'No Dues Certificate', date: l.noc.date, at: l.noc.at, prints: l.noc.prints || 1, loanId: l.id, acno: l.acno, name: l.name, ackAt: l.noc.ackAt });
        }
      });
      /* the acknowledgement state lives on the loan — the loan wins */
      a.forEach(function (r) {
        if (r.type !== 'NOC' || !r.loanId) return;
        var l = _book().find(function (x) { return x && x.id === r.loanId; });
        if (l && l.noc && l.noc.no === r.no) r.ackAt = l.noc.ackAt || '';
      });
      a = a.filter(function (r) { return r && r.no && String(r.no).split('/')[1] === fy && (!ty || r.type === ty); });
      a.sort(function (x, y) { return String(x.no).localeCompare(String(y.no)); });
      var pend = a.filter(function (r) { return r.type === 'NOC' && !r.ackAt; }).length;
      return { fy: fy, rows: a, pend: pend };
    }
    function _ackCell(r) { return r.type !== 'NOC' ? '' : (r.ackAt ? ('Received ' + _d(r.ackAt)) : 'Pending'); }
    function repDocs() {
      var fys = {}; fys[docFy(_today())] = 1;
      docRegLoad().forEach(function (r) { var p = String((r && r.no) || '').split('/')[1]; if (p) fys[p] = 1; });
      var fyOpts = Object.keys(fys).sort().reverse().map(function (f) { return '<option value="' + f + '"' + (f === (_rdFy || docFy(_today())) ? ' selected' : '') + '>FY 20' + f.replace('-', '–') + '</option>'; }).join('');
      var tyOpts = [['', 'All documents'], ['NOC', 'No Dues / No Objection'], ['RCP', 'Payment receipts'], ['LTR', 'Letters & notices']]
        .map(function (x) { return '<option value="' + x[0] + '"' + (x[0] === _rdType ? ' selected' : '') + '>' + x[1] + '</option>'; }).join('');
      $('repBody').innerHTML = '<div class="panel"><div class="panel-head"><div class="t"><h3>Documents issued</h3>'
        + '<p>Every certificate, receipt and letter with its own reference number, and whether the borrower’s acknowledgement is back.</p></div>'
        + '<div class="actions"><select onchange="repDocsSet(\'fy\',this.value)" style="padding:6px 8px;">' + fyOpts + '</select>'
        + '<select onchange="repDocsSet(\'type\',this.value)" style="padding:6px 8px;">' + tyOpts + '</select>'
        + '<button class="btn" onclick="repDocsCSV()">Export CSV</button><button class="btn btn-primary" onclick="repDocsPrint()">Print</button></div></div>'
        + '<div id="docsBody"></div></div>';
      repDocsFill();
    }
    function repDocsSet(k, v) { if (k === 'fy') _rdFy = v; else _rdType = v; repDocsFill(); }
    function repDocsFill() {
      var host = _el('docsBody'); if (!host) return;
      var D = repDocsData(), h = '';
      var count = function (t) { return D.rows.filter(function (r) { return r.type === t; }).length; };
      h += '<div class="ptiles" style="margin-bottom:10px;">' + repTile('No Dues / NOC', String(count('NOC'))) + repTile('Receipts', String(count('RCP'))) + repTile('Letters & notices', String(count('LTR')))
        + repTile('Acknowledgements pending', String(D.pend), D.pend ? 'bad' : '') + '</div>';
      h += '<div class="table-wrap"><table class="data"><thead><tr><th>Ref. No.</th><th>Date</th><th>Document</th><th>Borrower</th><th>A/C</th><th>Acknowledgement</th><th class="right">Prints</th><th></th></tr></thead><tbody>'
        + (D.rows.length ? D.rows.map(function (r) {
          var ack = r.type === 'NOC' ? (r.ackAt ? '<span class="badge closed">received ' + _e(_d(r.ackAt)) + '</span>' : '<span class="badge overdue">pending</span>') : '';
          var open = r.type === 'NOC' && r.loanId ? '<button class="lnk" onclick="repDocsOpen(\'' + _e(r.loanId) + '\')">open</button>' : '';
          return '<tr><td><b>' + _e(r.no) + '</b></td><td>' + _e(_d(r.date)) + '</td><td>' + _e(r.title || r.type) + (r.subject ? ('<div class="muted" style="font-size:11.5px;">' + _e(r.subject) + '</div>') : '') + '</td>'
            + '<td class="name">' + _e(r.name || '') + '</td><td>' + _e(r.acno || '') + '</td><td>' + ack + '</td><td class="right num">' + (Number(r.prints) || 1) + '</td><td>' + open + '</td></tr>';
        }).join('') : '<tr><td colspan="8" style="text-align:center;color:var(--grey);padding:18px;">No documents numbered in this year yet.</td></tr>')
        + '</tbody></table></div>'
        + '<p class="muted" style="font-size:11.5px;margin-top:8px;">A number is given the first time a document is printed; a reprint keeps it. Mark an acknowledgement as received on the No Dues screen (open).</p>';
      host.innerHTML = h;
    }
    function repDocsOpen(id) { try { certFromLoan(id); } catch (e) {} }
    function repDocsCSV() {
      var D = repDocsData();
      repCSV('Documents_issued_FY' + D.fy + '.csv', ['Ref. No.', 'Date', 'Document', 'Borrower', 'A/C', 'Acknowledgement', 'Prints', 'Subject'],
        D.rows.map(function (r) { return [r.no, _d(r.date), r.title || r.type, r.name || '', r.acno || '', _ackCell(r), Number(r.prints) || 1, r.subject || '']; }));
    }
    function repDocsPrint() {
      var D = repDocsData();
      var t = '<table><thead><tr><th>Ref. No.</th><th>Date</th><th>Document</th><th>Borrower</th><th>A/C</th><th>Acknowledgement</th></tr></thead><tbody>'
        + (D.rows.length ? D.rows.map(function (r) { return '<tr><td>' + _e(r.no) + '</td><td>' + _e(_d(r.date)) + '</td><td>' + _e(r.title || r.type) + '</td><td>' + _e(r.name || '') + '</td><td>' + _e(r.acno || '') + '</td><td>' + _e(_ackCell(r)) + '</td></tr>'; }).join('')
          : '<tr><td colspan="6" style="text-align:center;">No documents numbered in this year yet.</td></tr>') + '</tbody></table>';
      printReport('Documents Issued', 'Certificates, receipts and letters', [['Financial year', '20' + D.fy.replace('-', '–')], ['Documents', String(D.rows.length)], ['Acknowledgements pending', String(D.pend)]], t, 'Documents_issued_FY' + D.fy);
    }

    window.docFy = docFy; window.docPeekNo = docPeekNo; window.docNextNo = docNextNo;
    window.docRegLoad = docRegLoad; window.docRegMerge = docRegMerge; window.docRegIssue = docRegIssue; window.docRegFind = docRegFind;
    window.payVia = payVia; window.payChannel = payChannel; window.payModeText = payModeText;
    window.docNocCurrent = docNocCurrent; window.docNocKind = docNocKind; window.docNocIssue = docNocIssue; window.docNocAck = docNocAck; window.docNocTrack = docNocTrack;
    window.docRcpNo = docRcpNo; window.docRcpIssue = docRcpIssue; window.docRcpEligible = docRcpEligible;
    window.docLtrFor = docLtrFor; window.docLtrIssue = docLtrIssue; window.docIsLtr = docIsLtr;
    window.repDocs = repDocs; window.repDocsData = repDocsData; window.repDocsSet = repDocsSet; window.repDocsCSV = repDocsCSV; window.repDocsPrint = repDocsPrint; window.repDocsOpen = repDocsOpen;
  })();
