  /* ===================== Loan book check =====================
     Reports → Loan Book Check lists the loans whose recorded figures do not
     agree with each other: a restructured loan edited afterwards, a loan with
     no interest, an EMI that does not add up to the total, a payment dated
     before the loan, the same payment twice …

     It only reads and points. Nothing is corrected automatically — a figure
     typed on purpose is marked "It's correct" and stays quiet until one of the
     numbers behind it changes again (kept on the loan, so both devices agree).

     bookEditGuard: changing principal, rate, tenure, EMI or total on a loan
     that has been restructured no longer matches its restructure plan, and the
     outstanding goes wrong silently. The loan form asks before saving that. */
  (function () {
    function _n(v) { var x = Number(v); return isFinite(x) ? x : 0; }
    function _r(v) { return (typeof inr === 'function') ? inr(v) : String(Math.round(_n(v))); }
    function _e(s) { return (typeof esc === 'function') ? esc(s) : String(s == null ? '' : s); }
    function _d(s) { return (typeof fmtDate === 'function' && fmtDate(s)) || s || ''; }
    function _st(l) { return (typeof autoStatus === 'function') ? autoStatus(l) : (l.status || ''); }

    function checkLoan(l, dupAc) {
      var out = [], open = _st(l) !== 'Closed', io = !!l.interestOnly, today = todayISO();
      var P = _n(l.principal), rate = _n(l.rate), n = Math.round(_n(l.tenure)), T = _n(l.tpay), emi = Math.round(_n(l.emi));
      var pays = (Array.isArray(l.payments) ? l.payments : []).filter(function (p) { return p && typeof p === 'object'; });
      var fees = (Array.isArray(l.charges) ? l.charges : []).reduce(function (a, c) { return a + (c ? _n(c.amount) : 0); }, 0);
      var restr = l.baseOut != null && !!(l.restructuredAt || l.baseDate);
      var add = function (code, sev, title, detail, sig) { out.push({ id: l.id, acno: l.acno || '', name: l.name || '', code: code, sev: sev, title: title, detail: detail, sig: String(sig) }); };

      if (open && restr && !io) {
        var plan = _n(l.paidBase) + _n(l.baseOut);
        if (Math.abs(plan - T) > fees + 5) add('restructure', 1, 'Changed after its restructure', 'The restructure left ' + _r(l.baseOut) + ' to pay after ' + _r(l.paidBase) + ' received (total ' + _r(plan) + '), but the loan now says the total is ' + _r(T) + '. The outstanding of ' + _r(l.outstanding) + ' may be wrong.', [l.paidBase, l.baseOut, T].join('|'));
        if (_n(l.paid) < _n(l.paidBase) - 5) add('restructure-paid', 1, 'A payment made before the restructure is missing', _r(l.paidBase) + ' had been received when it was restructured; only ' + _r(l.paid) + ' is recorded now.', [l.paid, l.paidBase].join('|'));
      }
      if (open && io && !(rate > 0)) add('no-interest', 1, 'Interest-only loan with no interest rate', 'No interest is being charged and it can never show as overdue.', rate);
      if (open && !io && !restr && P > 0) {
        if (T > 0 && T < P - 1) add('total', 1, 'Total payable is less than the loan', 'Loan ' + _r(P) + ', total payable ' + _r(T) + '.', [P, T].join('|'));
        else if (rate > 0 && T > 0 && T <= P + 1) add('total', 1, 'No interest in the total', 'The rate is ' + rate + '% a month but the total payable is only the loan amount, ' + _r(T) + '.', [P, T, rate].join('|'));
        else if (rate > 0 && n > 0) {
          var f = calcLoanTotals(P, rate, n).tpay;
          if (Math.abs(f - T) > Math.max(n, f * 0.01)) add('total', 2, 'Total differs from the usual formula', _r(P) + ' at ' + rate + '% for ' + n + ' months comes to ' + _r(f) + '; the loan says ' + _r(T) + '.', [P, rate, n, T].join('|'));
        } else if (!(rate > 0) && T > P + 1) add('rate', 2, 'Interest rate not recorded', 'The total includes ' + _r(T - P) + ' of interest but the rate is blank.', [P, T].join('|'));
        if (n > 0 && emi > 0 && Math.abs(T - P) <= 1 && emi * n - P > Math.max(n, emi * 0.5) && !(rate > 0)) add('emi', 1, 'The total leaves out the interest', 'EMI ' + _r(emi) + ' × ' + n + ' months is ' + _r(emi * n) + ', but the total payable is only the loan amount, ' + _r(T) + '. If the EMI is right, the outstanding is ' + _r(emi * n - T) + ' too low.', [emi, n, T].join('|'));
        else if (n > 0 && emi > 0 && T > 0 && Math.abs(emi * n - T) > Math.max(n, emi * 0.5)) add('emi', 2, 'EMI × months does not match the total', _r(emi) + ' × ' + n + ' = ' + _r(emi * n) + '; total payable is ' + _r(T) + '.', [emi, n, T].join('|'));
      }
      if (open && !l.disb) add('disb', 1, 'No disbursement date', 'Due dates and overdue amounts cannot be worked out.', '-');
      if (open && !/^[6-9]\d{9}$/.test((typeof normPhone === 'function') ? normPhone(l.phone || '') : String(l.phone || ''))) add('phone', 2, l.phone ? 'Phone number looks wrong' : 'No phone number', l.phone ? String(l.phone) : 'Reminders cannot be sent.', l.phone || '-');
      if (dupAc) add('acno', 1, 'Account number used twice', 'Another loan also has A/C ' + (l.acno || '') + '.', l.acno);
      var before = pays.filter(function (p) { return p.date && l.disb && String(p.date).slice(0, 10) < l.disb; });
      if (before.length) add('pay-before', 2, 'Payment dated before the loan', _r(before[0].amount) + ' on ' + _d(before[0].date) + '; the loan was given on ' + _d(l.disb) + '.', before.map(function (p) { return p.date + p.amount; }).join('|'));
      var ahead = pays.filter(function (p) { return p.status === 'Cleared' && String(p.date || '').slice(0, 10) > today; });
      if (ahead.length) add('pay-future', 1, 'Payment dated in the future', _r(ahead[0].amount) + ' on ' + _d(ahead[0].date) + ' already counts as received.', ahead.map(function (p) { return p.date + p.amount; }).join('|'));
      var seen = {}, twice = [];
      pays.forEach(function (p) { if (p.status !== 'Cleared' || !(_n(p.amount) > 0)) return; var k = [p.date, _n(p.amount), p.mode || '', p.cheque || '', p.ref || '', p.kind || ''].join('|'); if (seen[k]) twice.push(p); seen[k] = 1; });
      if (twice.length) add('pay-twice', 2, 'Same payment recorded twice', _r(twice[0].amount) + ' on ' + _d(twice[0].date) + (twice[0].mode ? (' (' + twice[0].mode + ')') : '') + '.', twice.map(function (p) { return p.date + p.amount; }).join('|') + '#' + twice.length);
      return out;
    }
    function bookCheck(list) {
      var book = (Array.isArray(list) ? list : []).filter(function (l) { return l && !l._test; }), ac = {}, res = { todo: [], ok: [] };
      book.forEach(function (l) { var k = String(l.acno || '').trim().toLowerCase(); if (k) ac[k] = (ac[k] || 0) + 1; });
      book.forEach(function (l) {
        var r = []; try { r = checkLoan(l, ac[String(l.acno || '').trim().toLowerCase()] > 1); } catch (e) {}
        r.forEach(function (x) { (((l.bookOk || {})[x.code] === x.sig) ? res.ok : res.todo).push(x); });
      });
      res.todo.sort(function (a, b) { return (a.sev - b.sev) || byName(a, b); });
      return res;
    }
    window.bookCheck = bookCheck;
    window.bookMarkOk = function (id, code) {
      var l = (loans || []).find(function (x) { return String(x.id) === String(id); }); if (!l) return;
      var it = bookCheck([l]).todo.concat(code === 'acno' ? bookCheck(loans).todo : []).filter(function (x) { return String(x.id) === String(id) && x.code === code; })[0]; if (!it) return;
      l.bookOk = Object.assign({}, l.bookOk || {}); l.bookOk[code] = it.sig;
      save(); try { logAudit('Book Check Confirmed', (l.name || '') + ' (' + (l.acno || '') + ') — ' + it.title); } catch (e) {}
      repCheck(); toast('Marked as correct');
    };
    window.bookUnmarkAll = function () {
      if (!confirm('Show the items you marked as correct again?')) return;
      (loans || []).forEach(function (l) { if (l && l.bookOk) delete l.bookOk; }); save(); repCheck();
    };
    function repCheck() {
      var host = document.getElementById('repBody'); if (!host) return;
      var r = bookCheck(loans);
      host.innerHTML = '<div class="panel"><div class="panel-head"><div class="t"><h3>Loan Book Check</h3><p>Loans whose recorded figures do not agree with each other. Nothing is changed for you: open the loan to correct it, or mark it as correct.</p></div></div>'
        + (r.todo.length ? r.todo.map(function (x) {
          return '<div class="bk-row' + (x.sev === 1 ? ' hi' : '') + '"><div class="bk-t"><b>' + _e(x.name) + '</b> <span class="muted">A/C ' + _e(x.acno) + '</span><div class="bk-h">' + _e(x.title) + '</div><div class="muted">' + _e(x.detail) + '</div></div>'
            + '<div class="bk-a"><button class="btn btn-sm btn-primary" onclick="openLoan(\'' + _e(x.id) + '\')">Open loan</button><button class="btn btn-sm btn-ghost" onclick="bookMarkOk(\'' + _e(x.id) + '\',\'' + _e(x.code) + '\')">It’s correct</button></div></div>';
        }).join('') : '<div class="pay-empty">Everything adds up — nothing to check.</div>')
        + (r.ok.length ? '<div class="muted" style="margin-top:12px;font-size:12.5px;">' + r.ok.length + ' item(s) you marked as correct are hidden. <button class="lnk" onclick="bookUnmarkAll()">Show again</button></div>' : '') + '</div>';
    }
    window.repCheck = repCheck;

    window.bookEditGuard = function (prev, rec) {
      if (!prev || prev.baseOut == null || prev.interestOnly) return true;
      var ch = [['principal', 'Loan amount'], ['rate', 'Interest rate'], ['tenure', 'Months'], ['emi', 'EMI'], ['tpay', 'Total payable']].filter(function (f) { return Math.abs(_n(prev[f[0]]) - _n(rec[f[0]])) > 0.009; });
      if (!ch.length) return true;
      return confirm('⚠ This loan was restructured on ' + _d(prev.restructuredAt || prev.baseDate) + '.\n\nYou changed:\n'
        + ch.map(function (f) { return '  • ' + f[1] + ': ' + _n(prev[f[0]]).toLocaleString('en-IN') + ' → ' + _n(rec[f[0]]).toLocaleString('en-IN'); }).join('\n')
        + '\n\nIts schedule and outstanding follow the restructure plan, so changing these here will make them disagree. To change the EMI or the months, use Restructure instead.\n\nOK = save anyway.   Cancel = go back.');
    };
  })();
