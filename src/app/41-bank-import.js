  /* ===================== Bank statement import =====================
     Payments tab -> "Import bank statement". The owner opens his Axis / ICICI
     statement (PDF from net banking, or CSV); every CREDIT is read on this
     computer and matched to a borrower WITHOUT relying on the loan number
     (borrowers rarely quote it):

       1. cheque number      — a cleared cheque already entered in the app
       2. remembered payer   — a UPI ID / sender name linked to a borrower before
       3. phone number       — in the UPI ID or narration = borrower, guarantor
                               or co-applicant phone
       4. name + amount      — sender name matches a person on the loan AND the
                               amount fits what is owed (EMI, interest, arrears)
       5. name only / amount only -> "Check", never recorded on its own

     Nothing is recorded until the owner has seen the list and clicked Record.
     Fail-safes: duplicates (same UTR / cheque, or same date + amount) are
     skipped; each import is kept in a history with "Undo", which removes exactly
     the payments that import added and puts cheque statuses back; and a restore
     point of the whole book is taken just before recording. */
  (function () {
    var PAYERS_KEY = 'shivam_payers_v1';
    var IMPORTS_KEY = 'shivam_bankimports_v1';
    var _e = function (s) { return (typeof esc === 'function') ? esc(s) : String(s == null ? '' : s); };
    var _n = function (v) { v = Number(v); return isFinite(v) ? v : 0; };
    var _rs = function (v) { return (typeof inr === 'function') ? inr(Math.round(v || 0)) : ('₹' + Math.round(v || 0).toLocaleString('en-IN')); };
    var _el = function (id) { return document.getElementById(id); };
    function _load(k, def) { try { var v = JSON.parse(localStorage.getItem(k) || 'null'); return v == null ? def : v; } catch (e) { return def; } }
    function _store(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }

    /* ---------------- reading the statement ---------------- */
    var MON = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
    function biDate(s) {
      s = String(s || '').trim();
      var m = s.match(/^(\d{1,2})[\/\-. ](\d{1,2})[\/\-. ](\d{2,4})/);
      if (m) { var y = +m[3]; if (y < 100) y += 2000; return y + '-' + ('0' + m[2]).slice(-2) + '-' + ('0' + m[1]).slice(-2); }
      m = s.match(/^(\d{1,2})[\/\-. ]([A-Za-z]{3})[A-Za-z]*[\/\-. ,']*(\d{2,4})/);
      if (m && MON[m[2].toLowerCase()]) { var y2 = +m[3]; if (y2 < 100) y2 += 2000; return y2 + '-' + ('0' + MON[m[2].toLowerCase()]).slice(-2) + '-' + ('0' + m[1]).slice(-2); }
      m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
      return m ? (m[1] + '-' + m[2] + '-' + m[3]) : '';
    }
    function biAmt(s) {
      s = String(s == null ? '' : s).replace(/[,\s₹]|INR|Rs\.?/gi, '');
      if (!s || s === '-') return 0;
      var neg = /^\(.*\)$/.test(s) || /dr$/i.test(s); s = s.replace(/[()]|cr$|dr$/gi, '');
      var v = Number(s); return isFinite(v) ? (neg ? -Math.abs(v) : v) : 0;
    }
    function biParseCSV(text) {
      var rows = [], row = [], cur = '', q = false;
      text = String(text || '').replace(/^\ufeff/, '');
      for (var i = 0; i < text.length; i++) {
        var c = text[i];
        if (q) { if (c === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += c; continue; }
        if (c === '"') q = true;
        else if (c === ',' || c === '\t') { row.push(cur); cur = ''; }
        else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cur); rows.push(row); row = []; cur = ''; }
        else cur += c;
      }
      if (cur || row.length) { row.push(cur); rows.push(row); }
      return rows.map(function (r) { return r.map(function (x) { return String(x).trim(); }); });
    }
    /* a table (CSV / HTML-xls): find the header row, map the columns */
    function biFromTable(rows) {
      var hi = -1, map = null;
      for (var i = 0; i < Math.min(rows.length, 60) && hi < 0; i++) {
        var h = rows[i].map(function (x) { return String(x || '').toLowerCase(); });
        var f = function (re) { for (var k = 0; k < h.length; k++) if (re.test(h[k])) return k; return -1; };
        var date = f(/^(tran(saction)?\.?\s*date|txn\.?\s*date|date|value\s*date|transaction\s*date)/);
        var desc = f(/particulars|remarks|narration|description|details/);
        var cr = f(/(^cr$|^cr\b|credit|deposit)/), dr = f(/(^dr$|^dr\b|debit|withdrawal)/);
        if (date >= 0 && desc >= 0 && (cr >= 0 || f(/^amount/) >= 0)) {
          var td = f(/^(tran(saction)?\.?\s*date|txn\.?\s*date|transaction\s*date)/);
          map = { date: td >= 0 ? td : date, desc: desc, cr: cr, dr: dr, bal: f(/bal/), chq: f(/chq|cheque/), amt: f(/^amount/), drcr: f(/^(dr\s*\/\s*cr|cr\s*\/\s*dr|type)$/) };
          hi = i;
        }
      }
      if (!map) return [];
      var out = [];
      for (var r = hi + 1; r < rows.length; r++) {
        var x = rows[r]; if (!x || !x.length) continue;
        var d = biDate(x[map.date]); if (!d) continue;
        var crv = map.cr >= 0 ? biAmt(x[map.cr]) : 0, drv = map.dr >= 0 ? biAmt(x[map.dr]) : 0;
        if (map.amt >= 0 && map.cr < 0) { var a = biAmt(x[map.amt]), t = String(x[map.drcr] || '').toLowerCase(); if (/cr|credit/.test(t)) crv = a; else drv = a; }
        out.push({ date: d, desc: String(x[map.desc] || '').replace(/\s+/g, ' ').trim(), cr: Math.max(0, crv), dr: Math.max(0, drv),
                   bal: map.bal >= 0 ? biAmt(x[map.bal]) : null, chq: map.chq >= 0 ? String(x[map.chq] || '').replace(/\D/g, '') : '' });
      }
      return out;
    }
    function biFromLines(lines) {
      if (typeof drParseBank !== 'function') return { txns: [], bank: '', warnings: [] };
      var b = drParseBank(lines, {});
      return { bank: b.bank, warnings: (b.warnings || []).filter(function (w) { return /edited|reliably/.test(w.text); }),
               txns: (b.txns || []).map(function (t) { return { date: t.date, desc: t.desc, cr: t.dir === 'cr' ? t.amt : 0, dr: t.dir === 'dr' ? t.amt : 0, bal: t.bal, chq: '' }; }) };
    }
    function biBankOf(text) {
      if (/axis\s*bank|UTIB/i.test(text)) return 'Axis Bank';
      if (/icici/i.test(text)) return 'ICICI Bank';
      return '';
    }
    function biReadFile(file) {
      var name = (file && file.name) || 'statement';
      var lower = name.toLowerCase();
      if (/\.pdf$/.test(lower) || /pdf/.test(file.type || '')) {
        if (typeof drPdfLines !== 'function') return Promise.resolve({ name: name, txns: [], error: 'The PDF reader is not available.' });
        return file.arrayBuffer().then(function (buf) {
          return drPdfLines(buf, function (retry) { return window.prompt((retry ? 'Wrong password. ' : '') + '“' + name + '” is password-protected. Enter its password:'); });
        }).then(function (r) {
          var x = biFromLines(r.lines);
          return { name: name, bank: x.bank || biBankOf(r.lines.slice(0, 40).join(' ')), txns: x.txns, warnings: x.warnings };
        }).catch(function () { return { name: name, txns: [], error: 'Could not open this PDF.' }; });
      }
      return file.text().then(function (text) {
        var rows;
        if (/^\s*</.test(text)) {   // many banks' ".xls" downloads are really HTML tables
          var doc = new DOMParser().parseFromString(text, 'text/html');
          rows = [].slice.call(doc.querySelectorAll('tr')).map(function (tr) { return [].slice.call(tr.querySelectorAll('td,th')).map(function (td) { return td.textContent.replace(/\s+/g, ' ').trim(); }); });
        } else if (/\.(xlsx?|xlsm)$/.test(lower)) {
          return { name: name, txns: [], error: 'Excel files cannot be read here. Download the statement as PDF or CSV from net banking (or open it in Excel and Save As CSV).' };
        } else rows = biParseCSV(text);
        var txns = biFromTable(rows);
        return { name: name, bank: biBankOf(text.slice(0, 4000)), txns: txns, error: txns.length ? '' : 'No transactions found. Download the statement as PDF or CSV and try again.' };
      }).catch(function () { return { name: name, txns: [], error: 'Could not read this file.' }; });
    }

    /* ---------------- understanding a narration ---------------- */
    var NOISE = /^(upi|neft|imps|rtgs|mmt|p2a|p2m|p2p|cr|dr|by|to|from|inb|mob|ib|trf|transfer|payment|paid|pay|sent|received|rev|ref|txn|utr|na|ph|clg|chq|cheque|inward|outward|ecs|nach|ach|cms|bil|bill|upi\s*collect|collect|axis\s*bank|icici\s*bank|state\s*bank\s*of\s*india|sbi|hdfc\s*bank|bank|india|payment\s*from\s*ph|other|others|no\s*remarks)$/i;
    function biDetails(desc, chqCol) {
      var d = String(desc || ''), u = d.toUpperCase();
      var r = { mode: 'Other', utr: '', vpa: '', phones: [], name: '', chq: chqCol || '', cash: false, self: false, charge: false };
      if (/\bUPI\b/.test(u)) r.mode = 'UPI'; else if (/\bNEFT\b/.test(u)) r.mode = 'NEFT'; else if (/\bRTGS\b/.test(u)) r.mode = 'RTGS';
      else if (/\bIMPS\b|\bMMT\b/.test(u)) r.mode = 'IMPS'; else if (/\b(CLG|CHQ|CHEQUE|CLEARING|INWARD\s*CLG)\b/.test(u)) r.mode = 'Cheque';
      else if (/\b(CASH|CDM|BY\s*CASH|CSH\s*DEP)\b/.test(u)) { r.mode = 'Cash'; r.cash = true; }
      var v = d.match(/([a-z0-9][a-z0-9.\-_]{1,})@([a-z][a-z0-9]{1,})/i); if (v) r.vpa = v[0].toLowerCase();
      var ph = {}, pm, pre = /(^|[^\d])([6-9]\d{9})(?!\d)/g;
      for (pm = pre.exec(d); pm; pm = pre.exec(d)) ph[pm[2]] = 1;
      r.phones = Object.keys(ph);
      var um = d.match(/(^|[^\d])(\d{12})(?!\d)/); if (um) r.utr = um[2];
      if (!r.utr) { var nm = d.match(/\b([A-Z]{4}[A-Z0-9]{8,18})\b/); if (nm && /\d{5}/.test(nm[1])) r.utr = nm[1]; }
      if (!r.chq) { var cm = d.match(/(?:CHQ|CHEQUE|CLG|CLEARING)[^\d]{0,8}(\d{6})(?!\d)/i); if (cm) r.chq = cm[1]; }
      r.self = /\b(self|own\s*a\/?c|sweep|to\s*self)\b/i.test(d);
      r.charge = /\b(chg|chgs|charges?|fee|gst|int\.?\s*pd|interest\s*credit|cashback)\b/i.test(d) && !/salary/i.test(d);
      // sender name: the most name-like piece of the narration
      var best = '';
      d.split(/[\/|:\-]+|\s{2,}/).forEach(function (part) {
        var p = part.replace(/[^A-Za-z .]/g, ' ').replace(/\s+/g, ' ').trim();
        if (p.length < 3 || p.length > 40 || NOISE.test(p) || /^[A-Z]{4}0/.test(part.trim())) return;
        if (/@/.test(part) || /\d{4,}/.test(part)) return;
        var words = p.split(' ').filter(function (w) { return w.length > 1 && !NOISE.test(w); });
        if (!words.length) return;
        var score = words.length >= 2 ? 3 : 1;
        if (score > (best ? (best.split(' ').length >= 2 ? 3 : 1) : 0)) best = words.join(' ');
      });
      r.name = best.toUpperCase();
      return r;
    }

    /* ---------------- matching ---------------- */
    function _tok(s) { return String(s || '').toUpperCase().replace(/\b(MR|MRS|MS|SHRI|SMT|SRI|KUMARI|DR)\b\.?/g, ' ').split(/[^A-Z]+/).filter(function (w) { return w.length > 1; }); }
    function biNameFits(a, b) {
      var A = _tok(a), B = _tok(b); if (!A.length || !B.length) return false;
      var short = A.length <= B.length ? A : B, long = short === A ? B : A;
      var hit = short.filter(function (w) { return long.some(function (x) { return x === w || (w.length >= 4 && x.indexOf(w) === 0) || (x.length >= 4 && w.indexOf(x) === 0); }); }).length;
      if (short.length === 1) return hit === 1 && short[0].length >= 4 && long.length <= 2;
      return hit >= Math.min(short.length, 2);
    }
    function _phone(p) { p = String(p || '').replace(/\D/g, ''); return p.length > 10 ? p.slice(-10) : p; }
    function biPeople(book) {
      return (book || []).filter(function (l) { return l && !l._test && !/closed|settled|foreclosed/i.test(String(l.status || '')); }).map(function (l) {
        var mi = (typeof monthlyInterestOf === 'function') ? monthlyInterestOf(l) : 0;
        return { l: l, names: [l.name, l.gname, l.coname].filter(Boolean), phones: [l.phone, l.gphone, l.cophone].map(_phone).filter(function (x) { return x.length === 10; }),
                 owed: [_n(l.emi), mi, _n(l.arrears), _n(l.outstanding)].filter(function (x) { return x > 0; }) };
      });
    }
    function biAmountFits(amt, p) {
      var emi = _n(p.l.emi);
      if (p.owed.some(function (x) { return Math.abs(x - amt) <= 1; })) return true;
      if (emi > 0) { var k = amt / emi; if (k >= 1 && k <= 6 && Math.abs(k - Math.round(k)) < 0.001) return true; }
      return false;
    }
    /* A UPI ID identifies one payer exactly; a bare sender name (NEFT / IMPS /
       cheque narrations carry no UPI ID) is weaker, so a remembered NAME only
       matches when the amount also fits. */
    function payerKeys(det) {
      if (det.vpa) return ['vpa:' + det.vpa];
      var t = _tok(det.name).join(' ');
      return t ? ['name:' + t] : [];
    }
    function biMatch(tx, book, payers) {
      var r = _match(tx, book, payers);
      if (r.kind === 'payment' && r.loanId && (r.status === 'matched' || r.status === 'check')) {
        var l = (book || []).find(function (x) { return x && x.id === r.loanId; });
        _dup(r, l);
      }
      return r;
    }
    function _match(tx, book, payers) {
      var det = biDetails(tx.desc, tx.chq), amt = Math.round(_n(tx.cr) * 100) / 100;
      var res = { tx: tx, det: det, amount: amt, status: 'none', loanId: '', reason: '', choices: [], kind: 'payment' };
      if (!(amt > 0)) { res.status = 'skip'; return res; }
      if (det.self) { res.status = 'skip'; res.reason = 'Own-account transfer'; return res; }
      if (det.charge && amt < 1000) { res.status = 'skip'; res.reason = 'Bank interest / charges'; return res; }
      // 1. a cheque already entered in the app
      if (det.chq) {
        for (var i = 0; i < (book || []).length; i++) {
          var L = book[i]; if (!L || !Array.isArray(L.payments)) continue;
          for (var j = 0; j < L.payments.length; j++) {
            var q = L.payments[j];
            if (q && q.mode === 'Cheque' && String(q.cheque || '').replace(/\D/g, '') === det.chq) {
              res.loanId = L.id; res.pid = q.pid;
              if (q.status === 'Cleared') { res.status = 'already'; res.reason = 'Cheque ' + det.chq + ' already cleared'; }
              else { res.status = 'exists'; res.kind = 'chequeClear'; res.reason = 'Cheque ' + det.chq + ' is in the app as ' + (q.status || 'Pending') + ' \u2014 tick to mark it cleared'; }
              return res;
            }
          }
        }
      }
      var people = biPeople(book), byId = {};
      people.forEach(function (p) { byId[p.l.id] = p; });
      // 2. a payer linked before
      var keys = payerKeys(det);
      for (var k = 0; k < keys.length; k++) {
        var lid = payers && payers[keys[k]];
        if (lid && byId[lid]) {
          var byVpa = keys[k].indexOf('vpa:') === 0;
          res.loanId = lid; res.choices = [lid];
          if (byVpa || biAmountFits(amt, byId[lid])) { res.status = 'matched'; res.reason = 'Known payer (' + (byVpa ? det.vpa : det.name) + ')'; }
          else { res.status = 'check'; res.reason = 'Known payer name, amount differs (part payment?)'; }
          return _dup(res, byId[lid].l);
        }
      }
      // 3. phone number
      var ph = det.phones.slice(); if (det.vpa) { var lp = det.vpa.split('@')[0].replace(/\D/g, ''); if (lp.length === 10) ph.push(lp); }
      var byPh = people.filter(function (p) { return p.phones.some(function (x) { return ph.indexOf(x) >= 0; }); });
      if (byPh.length === 1) { res.status = 'matched'; res.loanId = byPh[0].l.id; res.reason = 'Phone number'; return _dup(res, byPh[0].l); }
      if (byPh.length > 1) { res.status = 'check'; res.choices = byPh.map(function (p) { return p.l.id; }); res.loanId = res.choices[0]; res.reason = 'Phone shared by ' + byPh.length + ' loans'; return res; }
      // 4. name + amount
      var byName = det.name ? people.filter(function (p) { return p.names.some(function (n) { return biNameFits(n, det.name); }); }) : [];
      var both = byName.filter(function (p) { return biAmountFits(amt, p); });
      if (both.length === 1) { res.status = 'matched'; res.loanId = both[0].l.id; res.reason = 'Name and amount'; return _dup(res, both[0].l); }
      if (both.length > 1) { res.status = 'check'; res.choices = both.map(function (p) { return p.l.id; }); res.loanId = res.choices[0]; res.reason = both.length + ' borrowers fit'; return res; }
      if (byName.length) { res.status = 'check'; res.choices = byName.map(function (p) { return p.l.id; }); res.loanId = res.choices[0]; res.reason = 'Name fits, amount does not (part payment?)'; return _dup(res, byName[0].l); }
      // 5. amount only
      var byAmt = people.filter(function (p) { return Math.abs(_n(p.l.emi) - amt) <= 1; });
      if (byAmt.length === 1 && !det.cash) { res.status = 'check'; res.loanId = byAmt[0].l.id; res.choices = [res.loanId]; res.reason = 'Amount equals this EMI only'; return res; }
      if (det.cash) res.reason = 'Cash deposit — no name';
      else if (det.charge) { res.status = 'skip'; res.reason = 'Bank interest / charges'; }
      return res;
    }
    /* The statement never overrides what is already in the app. A credit that
       is clearly the same entry (same UTR / cheque, or same date + amount) is
       skipped; a borrower who already has ANY payment within 20 days of the
       credit, or in the same month, is only reported ("Already has a payment"),
       never ticked — the owner may have typed it in on another date. */
    function _days(a, b) { var x = Date.parse(a + 'T00:00:00'), y = Date.parse(b + 'T00:00:00'); return (isFinite(x) && isFinite(y)) ? Math.round(Math.abs(x - y) / 86400000) : 999; }
    function _existing(l, res) {
      var d = res.det, t = res.tx, exact = null, near = [];
      (l.payments || []).forEach(function (q) {
        if (!q || q.pid === res.pid) return;
        if ((d.utr && q.ref && String(q.ref).indexOf(d.utr) >= 0) || (d.chq && q.cheque && String(q.cheque).replace(/\D/g, '') === d.chq && res.kind !== 'chequeClear')
            || (q.date === t.date && Math.abs(_n(q.amount) - res.amount) < 0.5)) { exact = exact || q; return; }
        if (q.date && (_days(q.date, t.date) <= 20 || String(q.date).slice(0, 7) === String(t.date).slice(0, 7))) near.push(q);
      });
      return { exact: exact, near: near };
    }
    function _payTxt(q) {
      return _rs(q.amount) + ' on ' + ((typeof fmtDate === 'function') ? fmtDate(q.date) : q.date) + ' (' + (q.mode || '') + (q.mode === 'Cheque' && q.status ? (', ' + q.status) : '') + ')';
    }
    function _dup(res, l) {
      if (!l || res.status === 'already' || res.status === 'skip') return res;
      var x = _existing(l, res);
      if (x.exact) { res.status = 'already'; res.reason = 'Already in the app: ' + _payTxt(x.exact); return res; }
      if (x.near.length) {
        res.status = 'exists';
        res.existing = x.near.slice(0, 3).map(_payTxt);
        res.reason = 'In the app: ' + res.existing.join('; ');
      }
      return res;
    }

    window.biDate = biDate; window.biParseCSV = biParseCSV; window.biFromTable = biFromTable; window.biDetails = biDetails;
    window.biNameFits = biNameFits; window.biMatch = biMatch; window.biReadFile = biReadFile;

    /* ---------------- recording and undo ---------------- */
    function _payId() { return (typeof newPayId === 'function') ? newPayId() : ('P' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8)); }
    function biRecord(rows, meta) {
      var imp = { id: 'I' + Date.now().toString(36), at: new Date().toISOString(), by: (typeof currentUser !== 'undefined' && currentUser && (currentUser.name || currentUser.user)) || '',
                  files: (meta && meta.files) || [], added: [], cleared: [], undone: false };
      try { if (typeof snapBefore === 'function') snapBefore('Before bank statement import'); } catch (e) {}
      var touched = {}, payers = _load(PAYERS_KEY, {});
      rows.forEach(function (r) {
        var l = (loans || []).find(function (x) { return x && x.id === r.loanId; }); if (!l) return;
        if (!Array.isArray(l.payments)) l.payments = [];
        if (r.kind === 'chequeClear') {
          var q = l.payments.find(function (x) { return x && x.pid === r.pid; });
          if (q && q.status !== 'Cleared') { imp.cleared.push({ loanId: l.id, pid: q.pid, prev: q.status || 'Pending' }); q.status = 'Cleared'; touched[l.id] = l; }
          return;
        }
        var d = r.det, mode = d.mode === 'Cheque' ? 'Cheque' : (d.mode === 'Cash' ? 'Cash' : 'Online');
        var p = { pid: _payId(), date: r.tx.date, mode: mode, amount: r.amount, cheque: mode === 'Cheque' ? (d.chq || '') : '', bank: '',
                  ref: mode === 'Online' ? (d.utr || d.mode) : (mode === 'Cash' ? 'Bank cash deposit' : ''), status: 'Cleared', importId: imp.id };
        if (mode === 'Online' && /^(UPI|NEFT|RTGS|IMPS)$/.test(d.mode)) p.via = d.mode;
        l.payments.push(p); touched[l.id] = l;
        imp.added.push({ loanId: l.id, pid: p.pid, amount: p.amount, date: p.date, name: l.name || '' });
        if (r.remember) payerKeys(d).forEach(function (k) { payers[k] = l.id; });
      });
      Object.keys(touched).forEach(function (id) { try { recomputeLoan(touched[id]); } catch (e) {} });
      _store(PAYERS_KEY, payers);
      var hist = _load(IMPORTS_KEY, []); hist.unshift(imp); _store(IMPORTS_KEY, hist.slice(0, 30));
      try { save(); } catch (e) {}
      try { logAudit('Bank Statement Imported', imp.added.length + ' payment(s), ' + imp.cleared.length + ' cheque(s) cleared — ' + imp.files.join(', ')); } catch (e) {}
      return imp;
    }
    function biUndo(id) {
      var hist = _load(IMPORTS_KEY, []), imp = hist.find(function (x) { return x && x.id === id; });
      if (!imp || imp.undone) return 0;
      var touched = {}, n = 0;
      imp.added.forEach(function (a) {
        var l = (loans || []).find(function (x) { return x && x.id === a.loanId; }); if (!l || !Array.isArray(l.payments)) return;
        var before = l.payments.length;
        l.payments = l.payments.filter(function (q) { return !(q && q.pid === a.pid); });
        if (l.payments.length !== before) { n++; touched[l.id] = l; }
      });
      imp.cleared.forEach(function (c) {
        var l = (loans || []).find(function (x) { return x && x.id === c.loanId; }); if (!l) return;
        var q = (l.payments || []).find(function (x) { return x && x.pid === c.pid; });
        if (q) { q.status = c.prev; touched[l.id] = l; n++; }
      });
      Object.keys(touched).forEach(function (k) { try { recomputeLoan(touched[k]); } catch (e) {} });
      imp.undone = true; imp.undoneAt = new Date().toISOString();
      _store(IMPORTS_KEY, hist);
      try { save(); } catch (e) {}
      try { logAudit('Bank Import Undone', n + ' change(s) reversed — import of ' + String(imp.at).slice(0, 10)); } catch (e) {}
      return n;
    }
    window.biRecord = biRecord; window.biUndo = biUndo;

    /* ---------------- screen ---------------- */
    var _st = null;
    function _css() {
      if (_el('biCss')) return;
      var s = document.createElement('style'); s.id = 'biCss';
      s.textContent = '#biOverlay{z-index:10040}#biOverlay .modal{max-width:1060px;width:100%}'
        + '.bi-body{padding:16px 22px;max-height:66vh;overflow:auto}'
        + '.bi-drop{border:1.5px dashed var(--line2);border-radius:12px;padding:16px;display:flex;align-items:center;gap:14px;background:var(--bg)}'
        + '.bi-drop b{display:block;color:var(--navy);font-size:14px}.bi-drop span{font-size:12px;color:var(--muted)}'
        + '.bi-files{font-size:12.5px;color:var(--grey);margin:10px 0 0}.bi-files div{padding:2px 0}'
        + '.bi-h{display:flex;align-items:center;gap:8px;margin:18px 0 6px;font-size:13px;font-weight:700;color:var(--navy)}'
        + '.bi-h small{font-weight:500;color:var(--muted);font-size:12px}'
        + '.bi-pill{font-size:11px;font-weight:700;padding:2px 9px;border-radius:20px}'
        + '.bi-ok{background:var(--ok-bg);color:#15803d}.bi-wa{background:var(--warn-bg);color:#b45309}.bi-no{background:var(--bad-bg);color:#b91c1c}.bi-mu{background:var(--line);color:var(--grey)}'
        + 'html.dark .bi-ok{color:#4ade80}html.dark .bi-wa{color:#fbbf24}html.dark .bi-no{color:#f87171}'
        + '.bi-t{width:100%;border-collapse:collapse;font-size:12.5px;border:1px solid var(--line);border-radius:10px;overflow:hidden}'
        + '.bi-t td{padding:7px 10px;border-bottom:1px solid var(--line);vertical-align:middle;color:var(--text)}.bi-t tr:last-child td{border-bottom:0}'
        + '.bi-t .r{text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap;font-weight:600}'
        + '.bi-t .nar{color:var(--grey);font-size:11.5px;overflow-wrap:anywhere}.bi-t .why{color:var(--muted);font-size:11.5px}'
        + '.bi-t select{height:30px;border:1px solid var(--line2);border-radius:7px;background:var(--field);color:var(--text);font-size:12px;max-width:250px;width:100%}'
        + '.bi-t input[type=checkbox]{width:16px;height:16px}'
        + '.bi-rem{display:flex;align-items:center;gap:5px;font-size:11px;color:var(--muted);margin-top:3px;white-space:nowrap}.bi-rem input{width:13px!important;height:13px!important}'
        + '.bi-more{margin-top:14px}.bi-more summary{cursor:pointer;font-size:12.5px;font-weight:600;color:#1d4ed8}'
        + '.bi-hist td{font-size:12px}.bi-foot-l{margin-right:auto;font-size:12.5px;color:var(--grey)}'
        + '@media(max-width:820px){.bi-t td:last-child{width:200px!important}.bi-t td:nth-child(2){width:64px!important}}';
      document.head.appendChild(s);
    }
    function _loanOpts(sel, ids) {
      var list = (loans || []).filter(function (l) { return l && !l._test && (!ids || ids.indexOf(l.id) >= 0 || !/closed|settled|foreclosed/i.test(String(l.status || ''))); })
        .slice().sort(function (a, b) { return String(a.name || '').localeCompare(String(b.name || '')); });
      if (ids && ids.length) list.sort(function (a, b) { return (ids.indexOf(a.id) < 0) - (ids.indexOf(b.id) < 0); });
      return '<option value="">' + (sel ? 'Choose borrower…' : 'Assign to borrower…') + '</option><option value="__not">Not a loan payment</option>'
        + list.map(function (l) { return '<option value="' + _e(l.id) + '"' + (l.id === sel ? ' selected' : '') + '>' + _e(l.name) + ' · ' + _e(l.acno || '') + ' · EMI ' + _rs(l.emi) + '</option>'; }).join('');
    }
    window.openBankImport = function () {
      _css(); _st = { files: [], rows: [] };
      var ov = _el('biOverlay');
      if (!ov) { ov = document.createElement('div'); ov.id = 'biOverlay'; ov.className = 'overlay'; document.body.appendChild(ov); }
      ov.innerHTML = '<div class="modal" role="dialog" aria-label="Import bank statement">'
        + '<div class="modal-head"><h3>Import bank statement</h3><button class="x" aria-label="Close" onclick="closeBankImport()">✕</button></div>'
        + '<div class="bi-body" id="bi_body"></div>'
        + '<div class="modal-foot"><span class="bi-foot-l" id="bi_sum"></span><button class="btn btn-ghost" onclick="closeBankImport()">Close</button>'
        + '<button class="btn btn-primary" id="bi_go" onclick="biConfirm()" style="display:none">Record</button></div></div>';
      ov.classList.add('show');
      _render();
    };
    window.closeBankImport = function () { var ov = _el('biOverlay'); if (ov) ov.classList.remove('show'); };
    function _histHTML() {
      var hist = _load(IMPORTS_KEY, []);
      if (!hist.length) return '';
      return '<details class="bi-more"' + (_st.rows.length ? '' : ' open') + '><summary>Earlier imports — undo if something went wrong</summary>'
        + '<table class="bi-t bi-hist" style="margin-top:8px">' + hist.slice(0, 12).map(function (h) {
          var tot = h.added.reduce(function (a, x) { return a + _n(x.amount); }, 0);
          return '<tr><td>' + _e((typeof fmtDate === 'function') ? fmtDate(String(h.at).slice(0, 10)) : String(h.at).slice(0, 10)) + ' ' + _e(String(h.at).slice(11, 16)) + '</td><td>' + _e(h.files.join(', ')) + '</td>'
            + '<td>' + h.added.length + ' payment' + (h.added.length === 1 ? '' : 's') + (h.cleared.length ? (' · ' + h.cleared.length + ' cheque' + (h.cleared.length === 1 ? '' : 's') + ' cleared') : '') + '</td><td class="r">' + _rs(tot) + '</td>'
            + '<td style="text-align:right">' + (h.undone ? '<span class="bi-pill bi-mu">Undone</span>' : '<button class="btn btn-ghost btn-sm" onclick="biUndoAsk(\'' + h.id + '\')">Undo</button>') + '</td></tr>';
        }).join('') + '</table></details>';
    }
    function _render() {
      var body = _el('bi_body'); if (!body) return;
      var drop = '<div class="bi-drop"><div style="flex:1"><b>Choose your bank statement</b><span>Axis or ICICI — the PDF downloaded from net banking, or CSV. You can pick several files at once. Nothing is recorded until you check the list and click Record.</span></div>'
        + '<input type="file" id="bi_file" accept=".pdf,.csv,.txt,.xls,.xlsx,application/pdf,text/csv" multiple style="display:none" onchange="biFiles(this)">'
        + '<button class="btn btn-ghost" onclick="document.getElementById(\'bi_file\').click()">' + (_st.files.length ? 'Choose other files' : 'Choose files') + '</button></div>';
      var files = _st.files.length ? ('<div class="bi-files">' + _st.files.map(function (f) {
        return '<div>' + (f.pending ? '… Reading ' : (f.error ? '– ' : '✓ ')) + _e(f.name) + (f.bank ? (' · ' + _e(f.bank)) : '') + (f.pending ? '' : (f.error ? (' — ' + _e(f.error)) : (' · ' + f.credits + ' credit' + (f.credits === 1 ? '' : 's')))) + (f.warn ? (' · <span style="color:#b91c1c">' + _e(f.warn) + '</span>') : '') + '</div>';
      }).join('') + '</div>') : '';
      var R = _st.rows, grp = function (s) { return R.map(function (r, i) { return [r, i]; }).filter(function (x) { return x[0].status === s; }); };
      var row = function (x, mode) {
        var r = x[0], i = x[1], d = r.det;
        var who = d.name || (d.vpa ? d.vpa : (d.cash ? 'Cash deposit' : '—'));
        var sub = [d.mode !== 'Other' ? d.mode : '', d.vpa && d.name ? d.vpa : '', d.utr ? ('Ref ' + d.utr) : '', d.chq ? ('Chq ' + d.chq) : ''].filter(Boolean).join(' · ');
        var pick = (mode === 'skip' || mode === 'already') ? '' : ('<select onchange="biPick(' + i + ',this.value)">' + _loanOpts(r.loanId, r.choices) + '</select>'
          + (r.kind === 'chequeClear' ? '' : ('<label class="bi-rem"><input type="checkbox" ' + (r.remember ? 'checked ' : '') + 'onchange="biRem(' + i + ',this.checked)"> Remember this payer</label>')));
        return '<tr><td style="width:28px">' + ((mode === 'skip' || mode === 'already') ? '' : ('<input type="checkbox" ' + (r.use ? 'checked ' : '') + 'onchange="biUse(' + i + ',this.checked)" aria-label="Record">')) + '</td>'
          + '<td style="width:78px;white-space:nowrap">' + _e((typeof fmtDate === 'function') ? fmtDate(r.tx.date) : r.tx.date) + '</td>'
          + '<td><b style="font-weight:600">' + _e(who) + '</b><div class="nar">' + _e(sub || r.tx.desc.slice(0, 90)) + '</div></td>'
          + '<td class="r" style="width:96px">' + _rs(r.amount) + '</td>'
          + (mode === 'skip' || mode === 'already' ? ('<td class="why" style="width:260px">' + _e(r.reason) + '</td>') : ('<td style="width:260px">' + pick + '<div class="why">' + _e(r.reason) + '</div></td>'))
          + '</tr>';
      };
      var sec = function (s, pill, title, note, mode) {
        var g = grp(s); if (!g.length) return '';
        return '<div class="bi-h"><span class="bi-pill ' + pill + '">' + title + ' · ' + g.length + '</span><small>' + note + '</small></div>'
          + '<table class="bi-t">' + g.map(function (x) { return row(x, mode); }).join('') + '</table>';
      };
      var hidden = function (s, title) {
        var g = grp(s); if (!g.length) return '';
        return '<details class="bi-more"><summary>' + title + ' · ' + g.length + '</summary><table class="bi-t" style="margin-top:8px">' + g.map(function (x) { return row(x, s); }).join('') + '</table></details>';
      };
      body.innerHTML = drop + files
        + (R.length ? (sec('matched', 'bi-ok', 'Matched', 'ticked — untick anything that is wrong', 'm')
          + sec('check', 'bi-wa', 'Check', 'not ticked — confirm the borrower, then tick', 'c')
          + sec('exists', 'bi-wa', 'Already has a payment', 'not added — this borrower already has a payment recorded around this date; tick only if it is an extra payment', 'e')
          + sec('none', 'bi-no', 'Not matched', 'choose the borrower, or leave as not a loan payment', 'n')
          + hidden('already', 'Already recorded — skipped') + hidden('skip', 'Not loan payments — skipped')) : '')
        + _histHTML();
      _sum();
    }
    function _sum() {
      var use = _st.rows.filter(function (r) { return r.use && r.loanId && r.loanId !== '__not'; });
      var tot = use.reduce(function (a, r) { return a + (r.kind === 'chequeClear' ? 0 : r.amount); }, 0);
      var go = _el('bi_go'), s = _el('bi_sum');
      if (go) { go.style.display = _st.rows.length ? '' : 'none'; go.textContent = 'Record ' + use.length + ' payment' + (use.length === 1 ? '' : 's'); go.disabled = !use.length; }
      if (s) s.textContent = _st.rows.length ? (use.length + ' selected · ' + _rs(tot)) : '';
    }
    window.biFiles = function (input) {
      var files = input && input.files ? [].slice.call(input.files) : []; if (!files.length) return;
      _st.files = files.map(function (f) { return { name: f.name, pending: true }; }); _st.rows = []; _render();
      var payers = _load(PAYERS_KEY, {}), all = [];
      var chain = Promise.resolve();
      files.forEach(function (f, i) {
        chain = chain.then(function () { return biReadFile(f); }).then(function (r) {
          var credits = (r.txns || []).filter(function (t) { return t.cr > 0; });
          _st.files[i] = { name: f.name, bank: r.bank, error: r.error || '', credits: credits.length, warn: (r.warnings && r.warnings[0] && r.warnings[0].text) || '' };
          all = all.concat(credits);
        });
      });
      chain.then(function () {
        input.value = '';
        var seen = {};   // the same credit in two overlapping files counts once
        all = all.filter(function (t) { var k = t.date + '|' + t.cr + '|' + t.desc; if (seen[k]) return false; seen[k] = 1; return true; });
        all.sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : 0; });
        _st.rows = all.map(function (t) {
          var m = biMatch(t, loans, payers);
          m.use = m.status === 'matched';
          /* remember the payer whenever the owner is the one who decides, or the
             match came from name/phone — a known payer needs no new link */
          m.remember = m.kind === 'payment' && (m.status === 'check' || m.status === 'none' || (m.status === 'matched' && /Name and amount|Phone/.test(m.reason)));
          return m;
        });
        _render();
        if (!all.length) toast('No incoming payments found in ' + (files.length > 1 ? 'these files' : 'this file'));
      });
    };
    window.biPick = function (i, v) {
      var r = _st.rows[i]; if (!r) return;
      if (r.kind === 'chequeClear' && v !== r.loanId) r.kind = 'payment';
      r.loanId = v; r.use = !!v && v !== '__not';
      if (r.use && r.kind === 'payment') {
        var l = (loans || []).find(function (x) { return x && x.id === v; });
        var before = r.status; if (r.status === 'exists' || r.status === 'already') r.status = 'check';
        _dup(r, l);
        if (r.status === 'exists' || r.status === 'already') {
          r.use = false;
          toast((l ? l.name : 'This borrower') + ' already has a payment around this date \u2014 not ticked. ' + (r.status === 'exists' ? 'Tick it only if this is an extra payment.' : ''), 6000);
        } else if (before === 'exists') r.reason = 'Chosen by you';
      }
      _render();
    };
    window.biUse = function (i, on) { var r = _st.rows[i]; if (!r) return; if (on && (!r.loanId || r.loanId === '__not')) { toast('Choose the borrower first'); _render(); return; } r.use = on; _sum(); };
    window.biRem = function (i, on) { var r = _st.rows[i]; if (r) r.remember = on; };
    window.biConfirm = function () {
      var use = _st.rows.filter(function (r) { return r.use && r.loanId && r.loanId !== '__not'; });
      if (!use.length) { toast('Nothing ticked'); return; }
      var tot = use.reduce(function (a, r) { return a + (r.kind === 'chequeClear' ? 0 : r.amount); }, 0);
      var nChq = use.filter(function (r) { return r.kind === 'chequeClear'; }).length;
      if (!confirm('Record ' + (use.length - nChq) + ' payment(s) totalling ' + _rs(tot) + (nChq ? (' and mark ' + nChq + ' cheque(s) cleared') : '') + '?\n\nA restore point is taken first, and this import can be undone from "Earlier imports".')) return;
      var imp = biRecord(use, { files: _st.files.filter(function (f) { return !f.error; }).map(function (f) { return f.name; }) });
      _st.rows = []; _st.files = [];
      _render();
      try { if (typeof renderPayReg === 'function') renderPayReg(); if (typeof refreshPayLoanDropdown === 'function') refreshPayLoanDropdown(); } catch (e) {}
      toast(imp.added.length + ' payment(s) recorded' + (imp.cleared.length ? (', ' + imp.cleared.length + ' cheque(s) cleared') : '') + ' — undo from Earlier imports if needed', 6000);
    };
    window.biUndoAsk = function (id) {
      var hist = _load(IMPORTS_KEY, []), h = hist.find(function (x) { return x.id === id; }); if (!h) return;
      if (!confirm('Undo this import?\n\nThis removes the ' + h.added.length + ' payment(s) it added' + (h.cleared.length ? (' and puts ' + h.cleared.length + ' cheque(s) back to their earlier status') : '') + '. Payments you entered yourself are not touched.')) return;
      var n = biUndo(id);
      _render();
      try { if (typeof renderPayReg === 'function') renderPayReg(); if (typeof refreshPayLoanDropdown === 'function') refreshPayLoanDropdown(); } catch (e) {}
      toast('Import undone — ' + n + ' change(s) reversed', 5000);
    };
  })();
