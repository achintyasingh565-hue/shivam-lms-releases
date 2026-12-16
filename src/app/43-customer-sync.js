  /* ===================== Customer details kept in step across loans =====================
     A borrower with several loans has his personal details on each loan record.
     Older records were often saved with blanks (no father's name, no address),
     so documents for those loans printed incomplete.

     When a loan is saved, the borrower's PERSONAL details are copied to his
     other loans (closed ones too):
       - a blank on another loan is filled in silently;
       - a different value is only replaced after the owner agrees (one prompt
         listing what would change) — an old agreement may rightly show the
         address of that time.
     A saved blank never erases anything. Loan-specific details — guarantor,
     co-applicant, property, terms, payments — are never touched.

     "Same customer" = same name (ignoring Mr./Mrs./Shri…) AND same phone. A
     record with no phone on one side counts only for filling blanks.

     Once, on the first start of this version, the same blank-filling runs over
     the whole book (nothing is overwritten), with a restore point first. */
  (function () {
    var FIELDS = [['relname', 'Father’s / husband’s name'], ['reltype', 'Relation'], ['addr', 'Address'], ['dob', 'Date of birth'],
      ['residence', 'Residence'], ['occupation', 'Occupation'], ['designation', 'Designation'], ['officeaddr', 'Office address'], ['bgstin', 'GSTIN'],
      ['ids', 'Identity documents'], ['idproof', ''], ['idtype', ''], ['pan', '']];
    var ONCE_KEY = 'shivam_custsync_v1';
    function _nm(s) { return String(s || '').toLowerCase().replace(/\b(mr|mrs|ms|miss|shri|smt|sri|kumari|km|dr)\b\.?/g, ' ').replace(/[^a-z]+/g, ' ').trim(); }
    function _ph(s) { var d = String(s || '').replace(/\D/g, ''); return d.length > 10 ? d.slice(-10) : d; }
    function _blank(v) { return v == null || (typeof v === 'string' && !v.trim()) || (Array.isArray(v) && !v.length); }
    function _same(a, b) { return JSON.stringify(a == null ? '' : a) === JSON.stringify(b == null ? '' : b); }
    /* 'strong' = same name + same phone.
       'weak'   = the record being written to has no phone; the source has one,
                  and no other person in the book shares the name (two people
                  called the same with different phones make it unsafe).
       A source without a phone never gives its details to anyone — otherwise a
       phoneless record could pass one man's details on to his namesake. */
    function csMatch(a, b, book) {
      if (!a || !b || a.id === b.id || a._test || b._test) return '';
      if (!_nm(a.name) || _nm(a.name) !== _nm(b.name)) return '';
      var pa = _ph(a.phone), pb = _ph(b.phone);
      if (pa && pb) return pa === pb ? 'strong' : '';
      if (!pa) return '';
      var phones = {};
      (book || []).forEach(function (o) { if (o && !o._test && _nm(o.name) === _nm(a.name) && _ph(o.phone)) phones[_ph(o.phone)] = 1; });
      return Object.keys(phones).length <= 1 ? 'weak' : '';
    }
    /* what saving `src` would do to the rest of the book */
    function csPlan(src, book) {
      var fills = [], diffs = [];
      (book || []).forEach(function (o) {
        var m = csMatch(src, o, book); if (!m) return;
        FIELDS.forEach(function (f) {
          var k = f[0], nv = src[k], ov = o[k];
          if (_blank(nv) || _same(nv, ov)) return;
          if (k === 'reltype' && _blank(src.relname)) return;
          if (_blank(ov)) fills.push({ loan: o, k: k, v: nv });
          else if (m === 'strong' && f[1]) diffs.push({ loan: o, k: k, label: f[1], from: ov, to: nv });
          else if (m === 'strong' && !f[1]) diffs.push({ loan: o, k: k, label: '', from: ov, to: nv });   // id mirrors follow the ID list
        });
      });
      return { fills: fills, diffs: diffs };
    }
    function _show(v) { if (Array.isArray(v)) return v.map(function (x) { return x && (x.t || x.type || '') ; }).filter(Boolean).join(', ') || (v.length + ' item(s)'); return String(v == null ? '' : v); }
    /* called by saveLoan once the record is in the book, before it is saved */
    function csOnSave(rec) {
      try {
        var plan = csPlan(rec, loans), touched = {};
        if (!plan.fills.length && !plan.diffs.length) return '';
        plan.fills.forEach(function (x) { x.loan[x.k] = JSON.parse(JSON.stringify(x.v)); touched[x.loan.id] = x.loan; });
        var shown = plan.diffs.filter(function (d) { return d.label; }), changed = 0;
        if (shown.length) {
          var lines = shown.slice(0, 8).map(function (d) { return '• ' + (d.loan.acno || '') + ' — ' + d.label + ': “' + _show(d.from).slice(0, 50) + '” → “' + _show(d.to).slice(0, 50) + '”'; });
          if (shown.length > 8) lines.push('…and ' + (shown.length - 8) + ' more');
          if (confirm('Update ' + (rec.name || 'this customer') + '’s other loans with the details you just saved?\n\n' + lines.join('\n') + '\n\nOK = update them  ·  Cancel = leave the other loans as they are')) {
            plan.diffs.forEach(function (d) { d.loan[d.k] = JSON.parse(JSON.stringify(d.to)); touched[d.loan.id] = d.loan; });
            changed = shown.length;
          }
        }
        var ids = Object.keys(touched);
        if (ids.length) {
          var acs = ids.map(function (id) { return touched[id].acno || id; }).join(', ');
          try { logAudit('Customer Details Synced', (rec.name || '') + ' → ' + acs + ' (' + plan.fills.length + ' blank(s) filled' + (changed ? (', ' + changed + ' updated') : '') + ')'); } catch (e) {}
          return ' · details copied to ' + ids.length + ' other loan' + (ids.length > 1 ? 's' : '');
        }
      } catch (e) {}
      return '';
    }
    /* one pass over the whole book: blanks only, from the most recent record of each customer */
    function csFillAll(book) {
      var list = (book || []).filter(function (l) { return l && !l._test; }).slice()
        .sort(function (a, b) { return String(b.disb || b.createdAt || '').localeCompare(String(a.disb || a.createdAt || '')); });
      var n = 0, loansTouched = {};
      list.forEach(function (src) {
        csPlan(src, list).fills.forEach(function (x) {
          if (!_blank(x.loan[x.k])) return;
          x.loan[x.k] = JSON.parse(JSON.stringify(x.v)); n++; loansTouched[x.loan.id] = 1;
        });
      });
      return { fields: n, loans: Object.keys(loansTouched).length };
    }
    window.csMatch = csMatch; window.csPlan = csPlan; window.csOnSave = csOnSave; window.csFillAll = csFillAll;

    function _once() {
      try {
        if (localStorage.getItem(ONCE_KEY) || typeof loans === 'undefined' || !Array.isArray(loans) || !loans.length) return;
        try { if (typeof snapBefore === 'function') snapBefore('Before filling blank customer details'); } catch (e) {}
        var r = csFillAll(loans);
        localStorage.setItem(ONCE_KEY, new Date().toISOString());
        if (r.fields) {
          try { if (typeof save === 'function') save(); } catch (e) {}
          try { logAudit('Customer Details Synced', 'One-time fill: ' + r.fields + ' blank detail(s) on ' + r.loans + ' loan(s), from the same customer’s other loans'); } catch (e) {}
          try { toast('Filled ' + r.fields + ' missing customer detail(s) on ' + r.loans + ' older loan(s) from the same customers’ other loans', 6000); } catch (e) {}
        }
      } catch (e) {}
    }
    /* after the book (and the first cloud sync) has had time to load */
    if (typeof window !== 'undefined' && typeof document !== 'undefined' && document.addEventListener) {
      var start = function () { setTimeout(_once, 15000); };
      if (document.readyState === 'complete') start(); else window.addEventListener('load', start);
    }
  })();
