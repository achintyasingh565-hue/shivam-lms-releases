  /* ===================== Look: shared read-only helpers (v3) =====================
     Small pictures and summaries used by BOTH the new computer look
     (53-desktop-look.js) and the phone screens (48-mobile-ui.js): the row of
     EMI boxes, the month-by-month chart, late amounts by age, and "after this
     payment".

     Nothing here changes a record. "After this payment" is worked out on a COPY
     of the loan by the app's own recomputeLoan, so it can only ever show what
     recording the payment will really do. */
  (function () {
    function L() { return (typeof loans !== 'undefined' && Array.isArray(loans)) ? loans.filter(Boolean) : []; }
    function N(v) { return Number(v) || 0; }
    function T() { return todayISO(); }
    function R(v) { return inr(Math.round(N(v))); }
    function st(l) { return autoStatus(l); }
    function days(a, b) { if (!a || !b) return 0; return Math.round((new Date(b + 'T00:00:00') - new Date(a + 'T00:00:00')) / 86400000); }
    function emiOf(l) { var e = Math.round(N(l && l.emi)); if (!(e > 0) && l && l.interestOnly && typeof monthlyInterestOf === 'function') e = monthlyInterestOf(l); return e; }
    function short(v) { v = Math.round(N(v)); return v >= 1e7 ? '₹' + (v / 1e7).toFixed(2) + ' Cr' : v >= 1e5 ? '₹' + (v / 1e5).toFixed(2) + ' L' : R(v); }
    function overdueNow(l) { return st(l) === 'Overdue' ? Math.min(N(l.arrears), N(l.outstanding)) : 0; }
    function lateDays(l) { return st(l) === 'Overdue' && l.due ? Math.max(0, days(l.due, T())) : 0; }

    /* where a loan stands, in the words both apps use */
    function state(l) {
      var s = st(l), d = l.due ? days(T(), l.due) : null;
      if (s === 'Closed') return { k: 'closed', t: 'Closed' };
      if (s === 'Overdue') return { k: 'red', t: 'Overdue' };
      if (d === 0) return { k: 'amb', t: 'Due today' };
      if (d != null && d > 0 && d <= 7) return { k: 'amb', t: 'Due soon' };
      return { k: 'grn', t: 'On time' };
    }
    function paidCount(l) {
      if (l.interestOnly) { var B = byajSchedule(l); return B ? B.rows.filter(function (r) { return !r.prin && r.st === 'Paid'; }).length : 0; }
      var e = emiOf(l), n = Math.round(N(l.tenure)); if (!(e > 0)) return 0;
      /* after a restructure only money received on the NEW plan counts towards it */
      var c = Math.floor((Math.max(0, N(l.paid) - N(l.paidBase)) + 1) / e);
      return n > 0 ? Math.min(n, c) : c;
    }

    /* one box per EMI: paid, late, next, still to come. Byaj has no last EMI, so its latest 12 months. */
    function boxes(l) {
      var out = [], i;
      if (l.interestOnly) {
        var B = byajSchedule(l), rows = B ? B.rows.filter(function (r) { return !r.prin; }) : [], nx = false, upto = 0;
        rows.forEach(function (r, k) { if (r.late) upto = k + 1; });
        rows.slice(Math.max(0, upto - 9), Math.max(0, upto - 9) + 12).forEach(function (r) {
          var s = r.st === 'Paid' ? 'pd' : (r.st === 'Overdue' || (r.st === 'Part-paid' && r.due < T())) ? 'lt' : '';
          if (!s && !nx) { s = 'nx'; nx = true; }
          out.push([s, 'Interest ' + fmtDate(r.due)]);
        });
      } else {
        var n = Math.min(120, Math.max(0, Math.round(N(l.tenure)))), pc = paidCount(l), e = emiOf(l), closed = st(l) === 'Closed';
        var late = e > 0 ? Math.min(n - pc, Math.ceil((overdueNow(l) - 1) / e)) : 0;
        for (i = 1; i <= n; i++) out.push([closed || i <= pc ? 'pd' : i <= pc + late ? 'lt' : i === pc + late + 1 ? 'nx' : '', 'EMI ' + i + (typeof emiDueDate === 'function' && emiDueDate(l, i) ? ', ' + fmtDate(emiDueDate(l, i)) : '')]);
      }
      var word = { pd: 'paid', lt: 'overdue', nx: 'next', '': 'to come' };
      return out.length ? '<div class="lk-emis">' + out.map(function (x) { return '<span class="' + x[0] + '" title="' + esc(x[1]) + ': ' + word[x[0]] + '"></span>'; }).join('') + '</div>' : '';
    }

    /* what fell due and what came in, month by month (cleared money only) */
    function months(n) {
      var t = T(), first = t.slice(0, 8) + '01', out = [], at = {}, i;
      for (i = n - 1; i >= 0; i--) { var k = repAddMonths(first, -i).slice(0, 7), o = { k: k, due: 0, got: 0, given: 0, n: 0, pays: 0 }; at[k] = o; out.push(o); }
      var hit = function (d) { return d && d <= t ? at[String(d).slice(0, 7)] : null; }, back = out[0].k;
      L().forEach(function (l) {
        var o = hit(l.disb); if (o) { o.given += N(l.principal); o.n++; }
        (l.payments || []).forEach(function (p) { var q = p && p.status === 'Cleared' ? at[String(p.date || '').slice(0, 7)] : null; if (q) { q.got += N(p.amount); q.pays++; } });
        if (l.interestOnly) { var B = byajSchedule(l); if (B) B.rows.forEach(function (r) { var q = r.prin ? null : hit(r.due); if (q) q.due += N(r.amt); }); return; }
        var e = Math.round(N(l.emi)), c = Math.round(N(l.tenure)), tot = l.baseOut != null ? Math.max(0, N(l.baseOut)) : (N(l.tpay) > 0 ? N(l.tpay) : e * c);
        for (var j = 1; j <= c; j++) { var d = emiDueDate(l, j); if (!d || d > t) break; if (d.slice(0, 7) < back) continue; var m = hit(d); if (m) m.due += j < c ? e : Math.max(0, tot - e * (c - 1)); }
      });
      return out;
    }
    function monthName(k) { return ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][Number(k.slice(5, 7)) - 1]; }
    function chart(ms, kind) {
      var col = kind !== 'given', mx = Math.max.apply(null, ms.map(function (m) { return col ? Math.max(m.due, m.got) : m.given; }).concat([1]));
      var h = function (v) { return v > 0 ? Math.max(3, Math.round(v / mx * 108)) : 0; };
      return '<div class="lk-bars">' + ms.map(function (m, i) {
        var tip = monthName(m.k) + ' ' + m.k.slice(0, 4) + ': ' + (col ? R(m.got) + ' collected, ' + R(m.due) + ' fell due' : m.n + ' new loan' + (m.n === 1 ? '' : 's') + ', ' + R(m.given));
        return '<div class="lk-bar" title="' + esc(tip) + '"><em>' + (col ? short(m.got) : m.given ? short(m.given) : '0') + '</em><div class="lk-pair">' + (col ? '<i class="b1" style="height:' + h(m.due) + 'px"></i>' : '') + '<i class="b2' + (i === ms.length - 1 ? ' now' : '') + '" style="height:' + h(col ? m.got : m.given) + 'px"></i></div><span>' + monthName(m.k) + '</span></div>';
      }).join('') + '</div>' + (col ? '<div class="lk-key"><span><i class="b1"></i>Fell due</span><span><i class="b2"></i>Collected</span></div>' : '');
    }

    /* overdue money by how long it has waited */
    function ages() {
      var b = [['1 to 30 days', 0, 30], ['31 to 60 days', 31, 60], ['61 to 90 days', 61, 90], ['Over 90 days', 91, 1e9]].map(function (x) { return { t: x[0], a: x[1], b: x[2], n: 0, amt: 0 }; });
      L().forEach(function (l) { if (st(l) !== 'Overdue') return; var d = lateDays(l), o = b.find(function (x) { return d >= x.a && d <= x.b; }); if (o) { o.n++; o.amt += overdueNow(l); } });
      var mx = Math.max.apply(null, b.map(function (x) { return x.amt; }).concat([1]));
      return '<div class="lk-ages">' + b.map(function (x, i) { return '<div><span>' + x.t + '</span><u><i class="a' + i + '" style="width:' + (x.amt / mx * 100).toFixed(1) + '%"></i></u><em>' + x.n + '</em><b>' + (x.amt ? R(x.amt) : '0') + '</b></div>'; }).join('') + '</div>';
    }
    /* the same bands the dashboard has always used */
    function risk(d) { return d > 90 ? ['Critical', 'red'] : d > 60 ? ['Doubtful', 'red'] : d > 30 ? ['Substandard', 'amb'] : ['SMA', 'amb']; }

    /* what a payment will do, worked out on a copy */
    function afterPay(l, p) {
      if (!l || !(N(p && p.amount) > 0)) return null;
      try {
        var c = JSON.parse(JSON.stringify(l)); recomputeLoan(c); var a = pick(c);
        c.payments = (Array.isArray(c.payments) ? c.payments : []).concat([p]); recomputeLoan(c);
        return { from: a, to: pick(c) };
      } catch (e) { return null; }
      function pick(x) { return { due: x.due || '', out: N(x.outstanding), late: overdueNow(x), st: st(x) }; }
    }
    function afterHTML(l, p) {
      var r = afterPay(l, p); if (!r) return '<p class="lk-none">Enter the amount to see what changes.</p>';
      if (p.status === 'Pending') return '<p class="lk-none">Cheque pending. Nothing changes until it clears.</p>';
      var row = function (t, a, b) { return '<div><span>' + t + '</span><b>' + (a === b ? a : a + ' <i>to</i> ' + b) + '</b></div>'; };
      var d = function (x) { return x.st === 'Closed' ? 'Fully paid' : (fmtDate(x.due) || '—'); };
      return '<div class="lk-aft">' + row('Next due', d(r.from), d(r.to)) + row(l.interestOnly ? 'Principal owed' : 'Balance', R(r.from.out), R(r.to.out)) + row('Overdue', R(r.from.late), R(r.to.late)) + '</div>';
    }

    window.LK = { list: L, state: state, st: st, days: days, emiOf: emiOf, paidCount: paidCount, overdueNow: overdueNow, lateDays: lateDays, boxes: boxes, months: months, monthName: monthName, chart: chart, ages: ages, risk: risk, afterPay: afterPay, afterHTML: afterHTML, short: short, rs: R };
  })();
