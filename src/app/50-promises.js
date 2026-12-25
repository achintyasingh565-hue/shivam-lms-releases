  /* ===================== Promise to pay =====================
     A customer who is behind says "I will pay on the 28th". The promise is kept
     on the loan (so both devices see it): the date, the amount and a note.

       open    the date is still ahead
       today   it is the promised day
       missed  the day passed and the money did not come
       kept    enough was received since the promise was made — it goes quiet

     "Received since" is measured against everything received at the moment the
     promise was made, so an earlier payment on the same day does not count.
     A promise is only a note: overdue amounts, late fees and due dates are
     exactly what they were. */
  (function () {
    function _n(v) { var x = Number(v); return isFinite(x) ? x : 0; }
    function _e(s) { return (typeof esc === 'function') ? esc(s) : String(s == null ? '' : s); }
    function _got(l) { return (Array.isArray(l.payments) ? l.payments : []).reduce(function (a, p) { return a + (p && p.status === 'Cleared' ? _n(p.amount) : 0); }, 0); }
    function _find(id) { return (typeof loans !== 'undefined' && Array.isArray(loans)) ? loans.find(function (x) { return x && String(x.id) === String(id); }) : null; }
    function promiseOf(l) {
      var a = l && Array.isArray(l.promises) ? l.promises : [], p = a[a.length - 1];
      if (!p || p.off || !p.date) return null;
      if (typeof autoStatus === 'function' && autoStatus(l) === 'Closed') return null;
      var got = _got(l) - _n(p.base), need = _n(p.amt);
      if (need > 0 ? got >= need - 0.5 : got > 0.5) return null;                       // kept
      var t = todayISO(), st = p.date < t ? 'missed' : (p.date === t ? 'today' : 'open');
      return { st: st, date: p.date, amt: need, left: need > 0 ? Math.max(0, Math.round(need - Math.max(0, got))) : 0, note: p.note || '',
        text: (st === 'missed' ? 'Promise missed · ' : (st === 'today' ? 'Promised today' : 'Promised ')) + (st === 'today' ? '' : fmtDate(p.date)) };
    }
    window.promiseOf = promiseOf;
    window.promiseSet = function (id, o) {
      var l = _find(id); if (!l || !o || !/^\d{4}-\d{2}-\d{2}$/.test(o.date || '')) return false;
      var a = (Array.isArray(l.promises) ? l.promises : []).slice(-19);
      a.push({ date: o.date, amt: Math.max(0, Math.round(_n(o.amt))), note: String(o.note || '').slice(0, 200), base: Math.round(_got(l)), on: todayISO(), by: (typeof currentUser !== 'undefined' && currentUser && (currentUser.name || currentUser.user)) || '' });
      l.promises = a;
      try { logAudit('Promise to Pay', (l.name || '') + ' (' + (l.acno || '') + ') — ' + fmtDate(o.date) + (o.amt > 0 ? (' · ' + inr(o.amt)) : '')); } catch (e) {}
      save(); return true;
    };
    window.promiseClear = function (id) {
      var l = _find(id); if (!l || !Array.isArray(l.promises) || !l.promises.length) return;
      l.promises[l.promises.length - 1].off = true;
      try { logAudit('Promise Removed', (l.name || '') + ' (' + (l.acno || '') + ')'); } catch (e) {}
      save();
    };
    /* every promise that needs an eye: missed first, then today, then the ones ahead */
    window.promiseList = function () {
      var rank = { missed: 0, today: 1, open: 2 };
      return ((typeof loans !== 'undefined' && Array.isArray(loans)) ? loans : []).map(function (l) { var p = l && promiseOf(l); return p ? { id: l.id, name: l.name || '', acno: l.acno || '', amt: p.left, sub: p.text + (p.note ? (' · ' + p.note) : ''), p: p } : null; })
        .filter(Boolean).sort(function (a, b) { return (rank[a.p.st] - rank[b.p.st]) || String(a.p.date).localeCompare(String(b.p.date)); });
    };

    /* one small window, used on the computer and the phone */
    window.promiseClose = function () { var o = document.getElementById('promOverlay'); if (o) o.classList.remove('show'); };
    window.promiseOpen = function (id) {
      var l = _find(id); if (!l) return;
      var o = document.getElementById('promOverlay');
      if (!o) { o = document.createElement('div'); o.id = 'promOverlay'; o.className = 'overlay'; document.body.appendChild(o); o.addEventListener('click', function (e) { if (e.target === o) window.promiseClose(); }); }
      var cur = promiseOf(l), arr = _n(l.arrears) > 0 ? Math.min(_n(l.arrears), _n(l.outstanding)) : _n(l.emi);
      o.innerHTML = '<div class="modal" style="max-width:420px;"><div class="modal-head"><h3>Promise to pay</h3><button class="x" aria-label="Close" onclick="promiseClose()">✕</button></div><div class="modal-body">'
        + '<div style="margin-bottom:12px;"><b>' + _e(l.name) + '</b> <span class="muted">A/C ' + _e(l.acno || '') + '</span>' + (cur ? '<div class="muted" style="margin-top:3px;">' + _e(cur.text) + (cur.left > 0 ? (' · ' + inr(cur.left)) : '') + '</div>' : '') + '</div>'
        + '<div class="fg"><label>Will pay on</label><input type="date" id="prom_date" min="' + todayISO() + '" value="' + (cur && cur.st !== 'missed' ? cur.date : addDaysISO(todayISO(), 3)) + '"></div>'
        + '<div class="fg" style="margin-top:10px;"><label>Amount ₹</label><input type="number" inputmode="decimal" min="0" id="prom_amt" value="' + (cur && cur.left > 0 ? cur.left : (arr > 0 ? Math.round(arr) : '')) + '"></div>'
        + '<div class="fg" style="margin-top:10px;"><label>Note (optional)</label><input id="prom_note" maxlength="200" placeholder="e.g. salary on the 1st" value="' + _e(cur ? cur.note : '') + '"></div>'
        + '</div><div class="modal-foot">' + (cur ? '<button class="btn btn-ghost" onclick="promiseClear(\'' + _e(l.id) + '\');promiseClose()">Remove</button>' : '') + '<button class="btn btn-primary" onclick="promiseSave(\'' + _e(l.id) + '\')">Save promise</button></div></div>';
      o.classList.add('show');
    };
    window.promiseSave = function (id) {
      var d = (document.getElementById('prom_date') || {}).value || '', a = _n((document.getElementById('prom_amt') || {}).value);
      if (!d) { toast('Choose the date'); return; }
      if (d < todayISO()) { toast('The promised date has already passed'); return; }
      if (a < 0) { toast('Enter a valid amount'); return; }
      window.promiseClose();                                                            // close first, so the screen behind redraws
      if (window.promiseSet(id, { date: d, amt: a, note: (document.getElementById('prom_note') || {}).value || '' })) toast('Promise saved — ' + fmtDate(d));
      try { if (typeof renderActionCentre === 'function') renderActionCentre(); } catch (e) {}
    };
  })();
