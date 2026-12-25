  /* ===================== Phone screens (Android app only) =====================
     The phone app gets its own screens instead of the computer layout squeezed
     onto a phone:

       Home       what needs doing today, this month's collection
       Customers  one searchable list → a customer → a loan
       Payments   record a payment (bottom sheet), recent payments, receipts
       Reports / More   open the existing screens

     Nothing here calculates or stores anything of its own. Every figure is
     read from the loan records the app already keeps (outstanding, arrears,
     next due …), and every action calls the function the computer app uses:
     a payment is saved by recordPayTab, a loan by the existing loan form,
     a receipt by printPayReceipt, a notice by openDefaultNotice, and so on.
     So interest, late fees, numbering and cloud sync behave exactly as before.

     On the Mac / Windows app (and in a browser) this file does nothing. */
  (function () {
    var ON = !!(window.isAndroidApp && window.isAndroidApp());
    window.mobileUiOn = function () { return ON && document.documentElement.classList.contains('m-on'); };
    if (!ON) return;

    var ST = { tab: 'home', stack: [], filter: 'all', q: '', lim: 80, pend: false };
    var root = null, sheet = null, selfGo = false;
    var TABS = ['home', 'cust', 'pay'];

    /* ---------- helpers ---------- */
    var H = document.documentElement;
    function E(s) { return (typeof esc === 'function') ? esc(s) : String(s == null ? '' : s); }
    function R(n) { return (typeof inr === 'function') ? inr(n) : ('₹' + Math.round(Number(n) || 0)); }
    function D(s) { try { return (typeof fmtDate === 'function' && fmtDate(s)) || s || ''; } catch (e) { return s || ''; } }
    function T() { return (typeof todayISO === 'function') ? todayISO() : new Date().toISOString().slice(0, 10); }
    function L() { return (typeof loans !== 'undefined' && Array.isArray(loans)) ? loans : []; }
    function F(id) { return L().find(function (x) { return x && String(x.id) === String(id); }) || null; }
    function S(l) { return (typeof autoStatus === 'function') ? autoStatus(l) : (l.status || ''); }
    function days(a, b) { if (!a || !b) return 0; return Math.round((new Date(b + 'T00:00:00') - new Date(a + 'T00:00:00')) / 86400000); }
    function emiOf(l) { var e = Math.round(Number(l && l.emi) || 0); if (!(e > 0) && l && l.interestOnly && typeof monthlyInterestOf === 'function') e = monthlyInterestOf(l); return e; }
    function initials(n) { var p = String(n || '').trim().split(/\s+/).filter(function (w) { return /[A-Za-z]/.test(w) && !/^(mr|mrs|ms|miss|shri|sri|smt|kumari|km|dr|late)\.?$/i.test(w); });   /* "Mr. Rahul Raj Chaudhary" → RC, not MC */ return ((p[0] || '?').charAt(0) + (p.length > 1 ? p[p.length - 1].charAt(0) : '')).toUpperCase(); }
    var PAL = [['#fde8e8', '#b83232'], ['#e9effc', '#2f5bd3'], ['#e6f5ee', '#1f8a5b'], ['#fdf3e1', '#a36a12'], ['#efe9fc', '#6b3fd3'], ['#e6f3f8', '#1d7090']];
    function pal(n) { var h = 0, s = String(n || ''); for (var i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0; return PAL[h % PAL.length]; }
    function ava(n, big) { var c = pal(n); return '<span class="m-av' + (big ? ' big' : '') + '" style="background:' + c[0] + ';color:' + c[1] + '">' + E(initials(n)) + '</span>'; }
    function pill(k, t) { return '<span class="m-pill m-' + k + '">' + E(t) + '</span>'; }
    var IC = {
      back: '<svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg>',
      search: '<svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="6.5"/><path d="M20 20l-4-4"/></svg>',
      call: '<svg viewBox="0 0 24 24"><path d="M5 4h3l2 5-2.5 1.5a11 11 0 0 0 6 6L15 14l5 2v3a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z"/></svg>',
      wa: '<svg viewBox="0 0 24 24"><path d="M4 20l1.3-4A8 8 0 1 1 8 18.7z"/><path d="M9 9.5c.3 2 2.5 4.3 5 5l1.2-1.3 1.8.9"/></svg>',
      sms: '<svg viewBox="0 0 24 24"><path d="M4 5h16v11H9l-5 4z"/></svg>',
      edit: '<svg viewBox="0 0 24 24"><path d="M4 20h4L19 9l-4-4L4 16z"/></svg>',
      plus: '<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>',
      rupee: '<svg viewBox="0 0 24 24"><path d="M7 5h10M7 9h10M7 5c5 0 7 1.5 7 4s-2 4-7 4l7 6"/></svg>',
      doc: '<svg viewBox="0 0 24 24"><path d="M7 3h7l4 4v14H7z"/><path d="M14 3v4h4M10 12h5M10 16h5"/></svg>',
      bell: '<svg viewBox="0 0 24 24"><path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4z"/><path d="M10 20a2 2 0 0 0 4 0"/></svg>',
      rcpt: '<svg viewBox="0 0 24 24"><path d="M6 3h12v18l-3-2-3 2-3-2-3 2z"/><path d="M9 8h6M9 12h6"/></svg>',
      more: '<svg viewBox="0 0 24 24"><circle cx="5" cy="12" r="1.3"/><circle cx="12" cy="12" r="1.3"/><circle cx="19" cy="12" r="1.3"/></svg>',
      cam: '<svg viewBox="0 0 24 24"><path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/></svg>',
      chev: '<svg viewBox="0 0 24 24"><path d="M9 5l7 7-7 7"/></svg>'
    };
    function ic(k) { return '<i class="m-ic">' + (IC[k] || '') + '</i>'; }

    /* ---------- reading the book ---------- */
    function buckets() { try { if (typeof acBuckets === 'function') return acBuckets(); } catch (e) {} return { overdue: [], soon: [], cheques: [], toCharge: [] }; }
    function custs() { try { return (typeof buildCustomers === 'function') ? buildCustomers() : []; } catch (e) { return []; } }
    function custState(c) {
      var ls = c.loans || [], t = T();
      var closed = ls.every(function (l) { return S(l) === 'Closed'; });
      var over = ls.filter(function (l) { return S(l) === 'Overdue'; });
      if (closed) return { k: 'closed', t: 'Closed', rank: 4 };
      if (over.length) {
        var emis = over.reduce(function (a, l) { var e = emiOf(l); return a + (e > 0 ? Math.max(1, Math.round((Number(l.arrears) || 0) / e)) : 1); }, 0);
        return { k: 'red', t: 'Overdue' + (emis > 1 ? ' ' + emis : ''), rank: 0 };
      }
      var soon = ls.filter(function (l) { return S(l) !== 'Closed' && l.due && days(t, l.due) >= 0 && days(t, l.due) <= 7; });
      if (soon.length) { var d = Math.min.apply(null, soon.map(function (l) { return days(t, l.due); })); return { k: 'amb', t: d === 0 ? 'Due today' : ('Due in ' + d + 'd'), rank: 1 }; }
      return { k: 'grn', t: 'On time', rank: 2 };
    }
    function custOut(c) { return (c.loans || []).reduce(function (a, l) { return a + (Number(l.outstanding) || 0); }, 0); }
    function custByKey(k) { return custs().find(function (c) { return c.key === k; }) || null; }
    function loanState(l) {
      var s = S(l), t = T();
      if (s === 'Closed') return { k: 'closed', t: 'Closed' };
      if (s === 'Overdue') return { k: 'red', t: 'Overdue' };
      if (l.due && days(t, l.due) >= 0 && days(t, l.due) <= 7) return { k: 'amb', t: days(t, l.due) === 0 ? 'Due today' : 'Due soon' };
      return { k: 'grn', t: 'On time' };
    }
    function paidCount(l) {
      if (l.interestOnly) { var B = (typeof byajSchedule === 'function') ? byajSchedule(l) : null; return B ? B.rows.filter(function (r) { return !r.prin && r.st === 'Paid'; }).length : 0; }
      var e = emiOf(l), n = Math.round(Number(l.tenure) || 0);
      if (!(e > 0)) return 0;
      /* after a restructure only money received on the NEW plan counts towards it */
      var c = Math.floor((Math.max(0, (Number(l.paid) || 0) - (Number(l.paidBase) || 0)) + 1) / e);
      return n > 0 ? Math.min(n, c) : c;
    }
    function progress(l) {
      if (l.interestOnly) { var P = Number(l.principal) || 0, bk = (l.payments || []).reduce(function (a, p) { return a + (p && p.status === 'Cleared' && p.kind === 'principal' ? (Number(p.amount) || 0) : 0); }, 0); return { paid: Math.min(P, bk), tot: P, pct: P > 0 ? Math.min(100, Math.round(bk / P * 100)) : 100 }; }   /* byaj: principal returned */
      var paid = Number(l.paid) || 0, out = Number(l.outstanding) || 0, tot = paid + out; return { paid: paid, tot: tot, pct: tot > 0 ? Math.max(0, Math.min(100, Math.round(paid / tot * 100))) : 100 }; }
    function monthCollected() {
      var m = T().slice(0, 7), sum = 0, n = 0;
      L().forEach(function (l) { (l.payments || []).forEach(function (p) { if (p && p.status === 'Cleared' && String(p.date || '').slice(0, 7) === m) { sum += Number(p.amount) || 0; n++; } }); });
      return { sum: Math.round(sum), n: n };
    }
    function stillDue() {
      var t = T(), end = (typeof repAddMonths === 'function') ? repAddMonths(t.slice(0, 8) + '01', 1) : '9999';
      var sum = 0;
      L().forEach(function (l) {
        var s = S(l); if (s === 'Closed') return;
        if (s === 'Overdue') { sum += Math.min(Number(l.arrears) || 0, Number(l.outstanding) || 0); return; }
        if (l.due && l.due >= t && l.due < end) sum += Math.min(emiOf(l), Number(l.outstanding) || 0);
      });
      return Math.round(sum);
    }

    /* ---------- shell ---------- */
    function mount() {
      if (root) return;
      root = document.createElement('div'); root.id = 'mApp';
      root.innerHTML = '<div id="mScr"></div>';
      document.body.appendChild(root);
      sheet = document.createElement('div'); sheet.id = 'mSheet';
      document.body.appendChild(sheet);
      root.addEventListener('click', onClick);
      sheet.addEventListener('click', onClick);
      root.addEventListener('input', onInput);
      sheet.addEventListener('input', onInput);
    }
    function enter(tab) {
      mount();
      if (tab) ST.tab = tab;
      H.classList.add('m-on');
      render(true);
      markBar();
    }
    function exitTo(sec) {
      closeSheet();
      H.classList.remove('m-on');
      if (sec && typeof go === 'function') { selfGo = true; try { go(sec); } catch (e) {} selfGo = false; }
      markBar();
    }
    function markBar() {
      var cur = window.mobileCurrentTab();
      Array.prototype.forEach.call(document.querySelectorAll('#seBottomBar button'), function (b) { b.classList.toggle('on', b.getAttribute('data-sec') === cur); });
    }
    window.mobileCurrentTab = function () {
      if (H.classList.contains('m-on')) return ST.tab === 'home' ? 'dash' : ST.tab;
      var act = document.querySelector('.section.active'), sec = act && act.id ? act.id.replace(/^sec-/, '') : '';
      return sec === 'reports' ? 'reports' : (sec ? '_menu' : '');
    };
    /* the bottom bar (built in 47-android.js) calls this */
    window.mobileNav = function (s) {
      if (s === '_menu') { openMore(); return; }
      if (s === 'reports') { ST.stack = []; exitTo('reports'); return; }
      var tab = s === 'dash' ? 'home' : s;
      if (TABS.indexOf(tab) < 0) { exitTo(s); return; }
      var same = H.classList.contains('m-on') && ST.tab === tab;
      ST.stack = same ? [] : ST.stack.filter(function () { return false; });
      enter(tab);
    };
    /* the Android back button (47-android.js) asks here first */
    window.mobileBack = function () {
      if (!root) return false;
      if (sheet && sheet.classList.contains('show')) { closeSheet(); return true; }
      if (!H.classList.contains('m-on')) { enter(); return true; }
      if (ST.stack.length) { var top = ST.stack.pop(); render(false, top && top.y); return true; }
      if (ST.tab !== 'home') { ST.tab = 'home'; render(true); markBar(); return true; }
      return false;
    };
    /* after a save or a cloud pull (called from refreshActiveView) */
    window.mobileUiRefresh = function () {
      if (!root || !H.classList.contains('m-on')) return;
      var ae = document.activeElement;
      if ((sheet && sheet.classList.contains('show')) || (ae && root.contains(ae) && /^(INPUT|TEXTAREA|SELECT)$/.test(ae.tagName))) { ST.pend = true; return; }
      render(false, window.scrollY);
    };
    function push(scr) { ST.stack.push(Object.assign({ y: window.scrollY }, scr)); render(true); }
    function cur() { return ST.stack.length ? ST.stack[ST.stack.length - 1] : { s: ST.tab }; }

    function render(top, y) {
      if (!root) return;
      ST.pend = false;
      var c = cur(), html = '';
      try {
        if (c.s === 'cust') html = c.key ? custScreen(c.key) : custList();
        else if (c.s === 'loan') html = loanScreen(c.id);
        else if (c.s === 'collect') html = collectScreen();
        else if (c.s === 'pay') html = payScreen();
        else html = homeScreen();
      } catch (e) { html = '<div class="m-empty">Could not draw this screen.<br><small>' + E(e && e.message) + '</small></div>'; }
      document.getElementById('mScr').innerHTML = html;
      if (c.s === 'cust' && !c.key) drawList();
      if (c.s === 'cust' && c.key) drawDocs(c.key);
      try { window.scrollTo(0, top ? 0 : (y || 0)); } catch (e) {}
    }

    /* ---------- Home ---------- */
    function greet() { var h = new Date().getHours(); return h < 12 ? 'Good morning' : (h < 17 ? 'Good afternoon' : 'Good evening'); }
    function syncChip() {
      var el = document.getElementById('cloudStatus'), t = el ? String(el.textContent || '').trim() : '';
      var ok = /synced/i.test(t), off = /offline|error|expired/i.test(t), busy = /sync/i.test(t) && !ok;
      var lab = ok ? 'Synced' : (off ? 'Offline' : (busy ? 'Syncing' : 'Not synced'));
      return '<span class="m-sync ' + (ok ? 'ok' : (off ? 'off' : 'idle')) + '" data-a="sync"><b></b>' + lab + '</span>';
    }
    function me() { var u = null; try { u = currentUser; } catch (e) {} return (u && (u.name || u.user)) || 'Owner'; }
    function homeScreen() {
      var B = buckets(), mc = monthCollected(), due = stillDue(), tot = mc.sum + due, pct = tot > 0 ? Math.round(mc.sum / tot * 100) : 100;
      var ovAmt = B.overdue.reduce(function (a, x) { return a + (Number(x.amt) || 0); }, 0);
      var soonAmt = B.soon.reduce(function (a, x) { return a + (Number(x.amt) || 0); }, 0);
      var chqAmt = B.cheques.reduce(function (a, x) { return a + (Number(x.amt) || 0); }, 0);
      var month = new Date().toLocaleString('en-IN', { month: 'long' });
      /* a customer who promised a later day is not chased before it; missed and today's promises come first */
      var P = B.promised || [], later = {}, first = P.filter(function (x) { return x.p.st !== 'open'; }).slice(0, 4), inFirst = {};
      P.forEach(function (x) { if (x.p.st === 'open') later[x.id] = 1; }); first.forEach(function (x) { inFirst[x.id] = 1; });
      var att = first.map(function (x) { return { x: x, k: 'pr' }; }).concat(B.overdue.filter(function (x) { return !later[x.id] && !inFirst[x.id]; }).slice(0, 5).map(function (x) { return { x: x, k: 'od' }; }))
        .concat(B.soon.filter(function (x) { return /today/.test(x.sub); }).slice(0, 4).map(function (x) { return { x: x, k: 'du' }; }));
      var rows = att.map(function (r) {
        var x = r.x;
        return '<div class="m-li" data-a="loan" data-id="' + E(x.id) + '">' + ava(x.name) +
          '<div class="m-mid"><div class="m-nm">' + E(x.name) + '</div><div class="m-sub">' + E(x.acno) + ' · ' + E(r.k === 'od' ? ('overdue' + (x.sub ? ', ' + x.sub : '')) : x.sub) + '</div></div>' +
          '<div class="m-end"><div class="m-amt' + (r.k !== 'du' ? ' red' : '') + '">' + R(x.amt) + '</div><span class="m-wa" data-a="remind" data-id="' + E(x.id) + '" data-k="' + (r.k === 'du' ? 'du' : 'od') + '">WhatsApp</span></div></div>';
      }).join('');
      return '<header class="m-top"><div class="m-title">' + greet() + '</div>' + syncChip() + '<span class="m-me" data-a="more">' + E(initials(me())) + '</span></header>' +
        '<div class="m-pad">' +
        '<div class="m-hero"><div class="k">' + E(month) + ' collection</div><div class="v">' + R(mc.sum) + '</div>' +
        '<div class="m-bar"><span style="width:' + pct + '%"></span></div>' +
        '<div class="f"><span>' + pct + '% collected · ' + mc.n + ' payment' + (mc.n === 1 ? '' : 's') + '</span><span>' + R(due) + ' to collect</span></div></div>' +
        '<div class="m-tiles">' +
        '<div class="m-tile" data-a="filter" data-f="over"><div class="l">Overdue</div><div class="n red">' + B.overdue.length + '</div><div class="s">' + R(ovAmt) + '</div></div>' +
        '<div class="m-tile" data-a="filter" data-f="due"><div class="l">Due this week</div><div class="n">' + B.soon.length + '</div><div class="s">' + R(soonAmt) + '</div></div>' +
        '<div class="m-tile" data-a="cheques"><div class="l">Cheques to present</div><div class="n">' + B.cheques.length + '</div><div class="s">' + R(chqAmt) + '</div></div>' +
        '<div class="m-tile" data-a="charges"><div class="l">Charges to apply</div><div class="n amb">' + B.toCharge.length + '</div><div class="s">late fees</div></div>' +
        '</div>' +
        '<div class="m-quick">' +
        '<div data-a="pay">' + ic('rupee') + 'Record payment</div>' +
        '<div data-a="newloan">' + ic('plus') + 'New loan</div>' +
        '<div data-a="desk" data-s="defaults">' + ic('bell') + 'Notice</div>' +
        '<div data-a="tab" data-s="pay">' + ic('rcpt') + 'Receipt</div>' +
        '</div>' +
        '<div class="m-sec">Needs attention today<a data-a="collect">Collection list ›</a></div>' +
        '<div class="m-card m-list">' + (rows || '<div class="m-empty sm">Nothing overdue or due today. 👍</div>') + '</div>' +
        '<div class="m-sec">Month by month</div><div class="m-card"><div class="m-seg m-seg2"><span data-a="graph" data-k="got" class="' + (ST.graph !== 'given' ? 'on' : '') + '">Collections</span><span data-a="graph" data-k="given" class="' + (ST.graph === 'given' ? 'on' : '') + '">New loans</span></div>' + LK.chart(LK.months(6), ST.graph === 'given' ? 'given' : 'got') + '</div>' +
        (B.overdue.length ? '<div class="m-sec">Overdue by age</div><div class="m-card">' + LK.ages() + '</div>' : '') +
        '<div class="m-sec">Latest activity</div><div class="m-card m-list">' + (auditAll().slice(-5).reverse().map(function (x) { return '<div class="m-li st"><div class="m-mid"><div class="m-nm sm">' + E(x.action) + '</div><div class="m-sub">' + E(x.detail || '') + '</div></div><span class="m-muted">' + E(new Date(x.ts).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })) + '</span></div>'; }).join('') || '<div class="m-empty sm">Nothing yet.</div>') + '</div>' +
        '</div>';
    }

    /* ---------- Customers ---------- */
    function custList() {
      var all = custs(), n = { all: all.length, over: 0, due: 0, act: 0, closed: 0 };
      all.forEach(function (c) { var s = custState(c); if (s.k === 'red') n.over++; if (s.k === 'amb') n.due++; if (s.k === 'closed') n.closed++; else n.act++; });
      var chip = function (f, t) { return '<span class="m-chip' + (ST.filter === f ? ' on' : '') + '" data-a="filter" data-f="' + f + '">' + t + '<em>' + n[f] + '</em></span>'; };
      return '<header class="m-top"><div class="m-title">Customers</div><span class="m-count">' + all.length + '</span></header>' +
        '<div class="m-search"><label class="m-box">' + ic('search') + '<input id="mQ" type="search" placeholder="Search name, phone or A/C no." value="' + E(ST.q) + '" autocomplete="off"></label>' +
        '<div class="m-chips">' + chip('all', 'All') + chip('over', 'Overdue') + chip('due', 'Due soon') + chip('act', 'Active') + chip('closed', 'Closed') + '</div></div>' +
        '<div class="m-list m-flat" id="mList"></div>' +
        '<button class="m-fab" data-a="newloan">' + ic('plus') + 'New loan</button>';
    }
    function drawList() {
      var host = document.getElementById('mList'); if (!host) return;
      var q = String(ST.q || '').toLowerCase().trim();
      var list = custs().map(function (c) { return { c: c, s: custState(c), o: custOut(c) }; });
      if (q) list = list.filter(function (r) { return (r.c.name + ' ' + (r.c.phone || '') + ' ' + r.c.loans.map(function (l) { return l.acno; }).join(' ')).toLowerCase().indexOf(q) >= 0; });
      var f = ST.filter;
      if (f === 'over') list = list.filter(function (r) { return r.s.k === 'red'; });
      else if (f === 'due') list = list.filter(function (r) { return r.s.k === 'amb'; });
      else if (f === 'act') list = list.filter(function (r) { return r.s.k !== 'closed'; });
      else if (f === 'closed') list = list.filter(function (r) { return r.s.k === 'closed'; });
      list.sort(function (a, b) { return (a.s.rank - b.s.rank) || (a.s.k === 'red' ? b.o - a.o : 0) || byName(a.c, b.c); });
      if (!list.length) { host.innerHTML = '<div class="m-empty">' + (q ? 'No customer matches “' + E(ST.q) + '”.' : 'No customers here.') + '</div>'; return; }
      var shown = list.slice(0, ST.lim);
      host.innerHTML = shown.map(function (r) {
        var c = r.c, act = c.loans.filter(function (l) { return S(l) !== 'Closed'; });
        var ac = (act[0] || c.loans[0] || {}).acno || '';
        return '<div class="m-li" data-a="cust" data-k="' + encodeURIComponent(c.key) + '">' + ava(c.name) +
          '<div class="m-mid"><div class="m-nm">' + E(c.name) + '</div><div class="m-sub">' + E(ac) + ' · ' + c.loans.length + ' loan' + (c.loans.length === 1 ? '' : 's') + '</div></div>' +
          '<div class="m-end"><div class="m-amt' + (r.s.k === 'closed' ? ' mut' : '') + '">' + R(r.o) + '</div>' + pill(r.s.k, r.s.t) + '</div></div>';
      }).join('') + (list.length > shown.length ? '<button class="m-more" data-a="lim">Show ' + Math.min(80, list.length - shown.length) + ' more</button>' : '');
    }

    /* ---------- Collection list: who to collect from, with everything on the row ---------- */
    function collectScreen() {
      var B = buckets(), t = T(), seen = {}, pr = {};
      (B.promised || []).forEach(function (x) { pr[x.id] = x.p; });
      var it = function (x) { return { id: x.id, name: x.name, acno: x.acno, amt: Number(x.amt) || 0, sub: x.sub || '' }; };
      var G = [['Promise missed', 'red', []], ['Promised today', 'amb', []], ['Overdue', 'red', []], ['Due today', 'amb', []], ['Next 7 days', 'grn', []], ['Promised for later', 'closed', []]];
      var put = function (g, x) { if (seen[x.id]) return; seen[x.id] = 1; G[g][2].push(x); };
      (B.promised || []).forEach(function (x) { var l = F(x.id), y = it(x); if (!(y.amt > 0) && l) y.amt = Math.min(Number(l.arrears) || emiOf(l), Number(l.outstanding) || 0); put(x.p.st === 'missed' ? 0 : (x.p.st === 'today' ? 1 : 5), y); });
      B.overdue.forEach(function (x) { put(2, it(x)); });
      B.soon.forEach(function (x) { var l = F(x.id); put(l && l.due === t ? 3 : 4, it(x)); });
      var now = G.slice(0, 4).reduce(function (a, g) { return a.concat(g[2]); }, []), sum = now.reduce(function (a, x) { return a + x.amt; }, 0);
      return '<header class="m-top">' + backBtn() + '<div class="m-title">Collection list</div></header><div class="m-pad">' +
        '<div class="m-hero sm"><div class="k">To collect now</div><div class="v">' + R(sum) + '</div><div class="f"><span>' + now.length + ' loan' + (now.length === 1 ? '' : 's') + '</span></div></div>' +
        (G.map(function (g) {
          return g[2].length ? '<div class="m-sec">' + g[0] + '<span class="m-muted">' + g[2].length + '</span></div>' + g[2].map(function (x) {
            var l = F(x.id) || {}, ph = String(l.phone || '').replace(/\D/g, ''), at = ' data-id="' + E(x.id) + '"';
            return '<div class="m-card m-col"><div class="m-colh" data-a="loan"' + at + '>' + ava(x.name) + '<div class="m-mid"><div class="m-nm">' + E(x.name) + '</div><div class="m-sub">' + E(x.acno) + (x.sub ? ' · ' + E(x.sub) : '') + '</div>' + (l.addr ? '<div class="m-sub">' + E(l.addr) + '</div>' : '') + '</div><div class="m-amt m-' + g[1] + '-t">' + R(x.amt) + '</div></div>' +
              '<div class="m-row4"><span data-a="call" data-p="' + E(ph) + '">Call</span><span class="wa" data-a="remind"' + at + ' data-k="' + (S(l) === 'Overdue' ? 'od' : 'du') + '">WhatsApp</span><span data-a="promise"' + at + '>' + (pr[x.id] ? 'Change' : 'Promise') + '</span><span class="gold" data-a="pay"' + at + '>Paid</span></div></div>';
          }).join('') : '';
        }).join('') || '<div class="m-card"><div class="m-empty">Nothing to collect in the next 7 days.</div></div>') + '</div>';
    }

    function custScreen(key) {
      var c = custByKey(key);
      if (!c) return '<header class="m-top">' + backBtn() + '<div class="m-title">Customer</div></header><div class="m-empty">This customer is no longer in the book.</div>';
      var ls = c.loans.slice().sort(function (a, b) { var x = S(a) === 'Closed', y = S(b) === 'Closed'; return (x - y) || String(b.disb || '').localeCompare(String(a.disb || '')); });
      var out = custOut(c), arr = ls.reduce(function (a, l) { return a + (S(l) === 'Overdue' ? Math.min(Number(l.arrears) || 0, Number(l.outstanding) || 0) : 0); }, 0);
      var nd = ls.filter(function (l) { return S(l) !== 'Closed' && l.due; }).map(function (l) { return l.due; }).sort()[0] || '';
      var rel = c.relname ? ((c.reltype === 'daughter of' ? 'D/o ' : c.reltype === 'wife of' ? 'W/o ' : 'S/o ') + c.relname) : '';
      var guars = []; ls.forEach(function (l) { if (l.gname) { var g = l.gname + (l.gphone ? ' · ' + l.gphone : ''); if (guars.indexOf(g) < 0) guars.push(g); } });
      var cards = ls.map(function (l) {
        var s = loanState(l), pg = progress(l), n = Math.round(Number(l.tenure) || 0), pc = paidCount(l);
        var sub = S(l) === 'Closed' ? 'Fully repaid' : l.interestOnly ? (pc + ' month' + (pc === 1 ? '' : 's') + ' interest paid') : (n > 0 ? (pc + ' of ' + n + ' EMIs paid') : (pg.pct + '% paid'));
        return '<div class="m-lc" data-a="loan" data-id="' + E(l.id) + '"><div class="h"><div><div class="ac">' + E(l.acno || '—') + '</div><div class="ty">' + E(l.type || 'Loan') + (l.interestOnly ? ' · byaj' : '') + ' · disbursed ' + E(D(l.disb)) + '</div></div>' + pill(s.k, s.t) + '</div>' +
          '<div class="g"><div><span>' + (l.interestOnly ? 'Interest' : 'EMI') + '</span><b>' + R(emiOf(l)) + '</b></div><div><span>Principal</span><b>' + R(l.principal) + '</b></div><div><span>Left</span><b>' + R(l.outstanding) + '</b></div></div>' +
          '<div class="m-bx">' + LK.boxes(l) + '</div><div class="pbt"><span>' + E(sub) + '</span>' + ic('chev') + '</div></div>';
      }).join('');
      var ph = String(c.phone || '').replace(/\D/g, '');
      return '<div class="m-phead">' +
        '<div class="row">' + backBtn() + ava(c.name, true) + '<div class="m-mid"><div class="nm">' + E(c.name) + '</div><div class="m-sub">' + E([rel, c.phone].filter(Boolean).join(' · ') || 'No phone on file') + '</div></div></div>' +
        '<div class="m-acts"><span data-a="call" data-p="' + E(ph) + '">' + ic('call') + 'Call</span><span class="wa" data-a="wa" data-p="' + E(ph) + '">' + ic('wa') + 'WhatsApp</span><span data-a="sms" data-p="' + E(ph) + '">' + ic('sms') + 'SMS</span><span data-a="edit" data-id="' + E((ls[0] || {}).id || '') + '">' + ic('edit') + 'Edit</span></div></div>' +
        '<div class="m-strip"><div><span>Outstanding</span><b>' + R(out) + '</b></div><div><span>Overdue</span><b class="' + (arr > 0 ? 'red' : 'grn') + '">' + R(arr) + '</b></div><div><span>Next due</span><b>' + E(nd ? D(nd) : '—') + '</b></div></div>' +
        '<div class="m-pad"><div class="m-sec">Loans<a data-a="newloan">+ New loan</a></div>' + cards +
        '<div class="m-card m-list">' +
        (c.addr ? '<div class="m-li st"><div class="m-mid"><div class="m-nm sm">Address</div><div class="m-sub wrap">' + E(c.addr) + '</div></div></div>' : '') +
        '<div class="m-li st"><div class="m-mid"><div class="m-nm sm">Guarantor</div><div class="m-sub wrap">' + (guars.length ? guars.map(E).join('<br>') : 'None recorded') + '</div></div></div>' +
        (c.occupation ? '<div class="m-li st"><div class="m-mid"><div class="m-nm sm">Occupation</div><div class="m-sub">' + E(c.occupation) + '</div></div></div>' : '') +
        '</div>' +
        '<div class="m-sec">Documents<a data-a="docadd">' + ic('cam') + ' Add</a></div>' +
        '<div class="m-card m-list" id="mDocs"><div class="m-empty sm">Loading…</div></div>' +
        '<input type="file" id="mDocFile" accept="image/*,application/pdf" multiple hidden>' +
        '</div>';
    }
    function backBtn() { return '<span class="m-back" data-a="back" aria-label="Back">' + IC.back + '</span>'; }
    function drawDocs(key) {
      var host = document.getElementById('mDocs'); if (!host) return;
      if (typeof vaultList !== 'function') { host.innerHTML = '<div class="m-empty sm">Document storage is not available.</div>'; return; }
      vaultList(key).then(function (docs) {
        if (!document.getElementById('mDocs')) return;
        docs = (docs || []).slice().sort(function (a, b) { return (b.addedAt || 0) - (a.addedAt || 0); });
        host.innerHTML = docs.length ? docs.map(function (d) {
          return '<div class="m-li" data-a="doc" data-id="' + E(d.id) + '"><span class="m-doc">' + ((d.type || '').indexOf('image') === 0 ? '🖼' : '📄') + '</span><div class="m-mid"><div class="m-nm sm">' + E(d.category || 'Document') + '</div><div class="m-sub">' + E(d.name || '') + ' · ' + E(new Date(d.addedAt || Date.now()).toLocaleDateString('en-GB')) + '</div></div>' + ic('chev') + '</div>';
        }).join('') : '<div class="m-empty sm">No documents yet — tap Add to take a photo or pick a file.</div>';
      }).catch(function () { host.innerHTML = '<div class="m-empty sm">Document storage is not available.</div>'; });
    }

    /* ---------- One loan ---------- */
    function loanScreen(id) {
      var l = F(id);
      if (!l) return '<header class="m-top">' + backBtn() + '<div class="m-title">Loan</div></header><div class="m-empty">This loan is no longer in the book.</div>';
      var s = loanState(l), pg = progress(l), n = Math.round(Number(l.tenure) || 0), pc = paidCount(l), t = T(), closed = S(l) === 'Closed';
      var e = emiOf(l), up = '', pm = (typeof promiseOf === 'function') ? promiseOf(l) : null;
      if (!closed && l.due && e > 0 && typeof repAddMonths === 'function') {
        var left = Number(l.outstanding) || 0, rows = [];
        for (var k = 0; k < 3 && left > 0; k++) {
          var dd = repAddMonths(l.due, k), amt = l.interestOnly ? e : Math.min(e, left), dl = days(t, dd);
          rows.push('<div class="m-sch"><span class="no' + (dl < 0 ? ' bad' : '') + '">' + (l.interestOnly ? '•' : (pc + k + 1)) + '</span><div class="m-mid">' + E(D(dd)) + '<small>' + (dl < 0 ? 'Overdue ' + (-dl) + ' day' + (dl === -1 ? '' : 's') : (dl === 0 ? 'Due today' : (k === 0 ? 'Due in ' + dl + ' day' + (dl === 1 ? '' : 's') : 'Upcoming'))) + '</small></div><b>' + R(amt) + '</b></div>');
          if (!l.interestOnly) left -= amt;
        }
        up = rows.join('');
      }
      var pays = (l.payments || []).map(function (p, i) { return { p: p, i: i }; }).filter(function (x) { return x.p; })
        .sort(function (a, b) { return String(b.p.date || '').localeCompare(String(a.p.date || '')) || (b.i - a.i); });
      var payRows = pays.slice(0, 12).map(function (x) {
        var p = x.p, via = (typeof payModeText === 'function') ? payModeText(p) : (p.mode || '');
        return '<div class="m-sch"><span class="no ok">✓</span><div class="m-mid">' + E(D(p.date)) + '<small>' + E(via) + (p.intOnly || p.type === 'Interest' ? ' · interest' : '') + (p.kind === 'principal' ? ' · principal' : '') + (p.status === 'Pending' ? ' · cheque pending' : '') + '</small></div><b>' + R(p.amount) + '</b>' +
          '<span class="m-rc" data-a="receipt" data-id="' + E(l.id) + '" data-i="' + x.i + '">' + ic('rcpt') + '</span></div>';
      }).join('');
      var chg = (l.charges || []).reduce(function (a, x) { return a + (Number(x && x.amount) || 0); }, 0);
      var subTop = closed ? 'Fully repaid' : l.interestOnly ? (pc + ' month' + (pc === 1 ? '' : 's') + ' of interest paid') : (n > 0 ? (pc + ' / ' + n) : '');
      return '<header class="m-top">' + backBtn() + '<div class="m-title sm">' + E(l.acno || 'Loan') + '</div>' + pill(s.k, s.t) + '</header>' +
        '<div class="m-pad">' +
        '<div class="m-card"><div class="m-cap">Outstanding · ' + E(l.name || '') + '</div><div class="m-big">' + R(l.outstanding) + '</div>' +
        '<div class="m-bx">' + LK.boxes(l) + '</div><div class="pbt"><span>' + (l.interestOnly ? 'Principal returned ' : 'Paid ') + R(pg.paid) + ' of ' + R(pg.tot) + '</span><span>' + E(subTop) + '</span></div>' +
        (pm ? '<div class="m-prom ' + pm.st + '" data-a="promise" data-id="' + E(l.id) + '">' + E(pm.text) + (pm.left > 0 ? ' · ' + R(pm.left) : '') + (pm.note ? '<small>' + E(pm.note) + '</small>' : '') + '</div>' : '') +
        (closed ? '' : '<button class="m-btn" data-a="pay" data-id="' + E(l.id) + '">' + ic('rupee') + 'Record payment</button>') +
        '<div class="m-row4"><span data-a="stmt" data-id="' + E(l.id) + '">Statement</span><span data-a="lastrcpt" data-id="' + E(l.id) + '">Receipt</span><span data-a="notice" data-id="' + E(l.id) + '">Notice</span><span data-a="lmore" data-id="' + E(l.id) + '">More ⋯</span></div></div>' +
        '<div class="m-card"><div class="m-kv">' +
        '<div><span>Principal</span><b>' + R(l.principal) + '</b></div><div><span>Interest (flat)</span><b>' + E(String(l.rate || 0)) + '% / month</b></div>' +
        '<div><span>Tenure</span><b>' + (l.interestOnly ? 'Byaj (open)' : (n + ' months')) + '</b></div><div><span>' + (l.interestOnly ? 'Monthly interest' : 'EMI') + '</span><b>' + R(e) + '</b></div>' +
        '<div><span>Disbursed</span><b>' + E(D(l.disb) || '—') + '</b></div><div><span>Next due</span><b>' + E(closed ? '—' : (D(l.due) || '—')) + '</b></div>' +
        (S(l) === 'Overdue' ? '<div><span>Overdue now</span><b class="red">' + R(Math.min(Number(l.arrears) || 0, Number(l.outstanding) || 0)) + '</b></div>' : '') +
        (S(l) === 'Overdue' ? '<div><span>Overdue for</span><b class="red">' + LK.lateDays(l) + ' days, ' + LK.risk(LK.lateDays(l))[0] + '</b></div>' : '') +
        (chg > 0 ? '<div><span>Charges added</span><b class="amb">' + R(chg) + '</b></div>' : '') +
        '<div><span>Last EMI</span><b>' + E(l.interestOnly ? 'When repaid' : (D(loanLastDue(l)) || '—')) + '</b></div><div><span>Security</span><b>' + (l.secured ? 'Mortgaged' : 'Unsecured') + '</b></div>' +
        '<div><span>Guarantor</span><b>' + E(l.gname || 'None') + '</b></div>' +
        '</div></div>' +
        (up ? '<div class="m-sec">Coming up<a data-a="sched" data-id="' + E(l.id) + '">Full schedule ›</a></div><div class="m-card m-list">' + up + '</div>' : '') +
        '<div class="m-sec">Payments<span class="m-muted">' + pays.length + '</span></div>' +
        '<div class="m-card m-list">' + (payRows || '<div class="m-empty sm">No payments recorded yet.</div>') + '</div>' +
        '</div>';
    }

    /* ---------- Payments tab ---------- */
    function payScreen() {
      var rows = [];
      L().forEach(function (l) { (l.payments || []).forEach(function (p, i) { if (p) rows.push({ l: l, p: p, i: i }); }); });
      rows.sort(function (a, b) { return String(b.p.date || '').localeCompare(String(a.p.date || '')); });
      var mc = monthCollected();
      var list = rows.slice(0, 30).map(function (r) {
        var via = (typeof payModeText === 'function') ? payModeText(r.p) : (r.p.mode || '');
        return '<div class="m-li"><div data-a="loan" data-id="' + E(r.l.id) + '" style="display:flex;gap:11px;align-items:center;flex:1;min-width:0">' + ava(r.l.name) + '<div class="m-mid"><div class="m-nm">' + E(r.l.name) + '</div><div class="m-sub">' + E(D(r.p.date)) + ' · ' + E(via) + (r.p.status === 'Pending' ? ' · pending' : '') + '</div></div></div>' +
          '<div class="m-end"><div class="m-amt">' + R(r.p.amount) + '</div><span class="m-wa" data-a="receipt" data-id="' + E(r.l.id) + '" data-i="' + r.i + '">Receipt</span></div></div>';
      }).join('');
      return '<header class="m-top"><div class="m-title">Payments</div></header><div class="m-pad">' +
        '<div class="m-hero sm"><div class="k">Received this month</div><div class="v">' + R(mc.sum) + '</div><div class="f"><span>' + mc.n + ' payment' + (mc.n === 1 ? '' : 's') + '</span></div></div>' +
        '<button class="m-btn gold" data-a="pay">' + ic('rupee') + 'Record a payment</button>' +
        '<div class="m-links"><span data-a="desk" data-s="pay" data-x="charges">Charges &amp; late fees</span><span data-a="bulk">Bulk entry</span><span data-a="bank">Bank statement</span><span data-a="register">All payments</span></div>' +
        '<div class="m-sec">Recent payments</div><div class="m-card m-list">' + (list || '<div class="m-empty sm">No payments recorded yet.</div>') + '</div></div>';
    }

    /* ---------- bottom sheets ---------- */
    function openSheet(html) {
      mount();
      sheet.innerHTML = '<div class="m-dim" data-a="close"></div><div class="m-sh"><div class="m-grab"></div>' + html + '</div>';
      sheet.classList.add('show');
      H.classList.add('m-sheet');
    }
    function closeSheet() {
      if (!sheet) return;
      sheet.classList.remove('show'); sheet.innerHTML = '';
      H.classList.remove('m-sheet');
      if (ST.pend) render(false, window.scrollY);
    }
    window.mobileCloseSheet = closeSheet;

    function openMore() {
      var it = function (a, t, x) { return '<div class="m-li" data-a="' + a + '"' + (x || '') + '><div class="m-mid"><div class="m-nm">' + t + '</div></div>' + ic('chev') + '</div>'; };
      openSheet('<h3>More</h3><div class="m-list m-flat sh">' +
        it('desk', 'Default notices', ' data-s="defaults"') +
        it('desk', 'Certificates &amp; receipts (NOC)', ' data-s="cert"') +
        it('desk', 'Reminders &amp; messages', ' data-s="messages"') +
        it('letter', 'Letterhead') +
        it('desk', 'Loan documents', ' data-s="hpfile"') +
        it('desk', 'Proposal form', ' data-s="proposal"') +
        it('desk', 'Reports', ' data-s="reports"') +
        it('bookcheck', 'Loan book check') +
        it('desk', 'Settings', ' data-s="backup"') +
        '</div><div class="m-row3"><span data-a="syncnow">Sync now</span><span data-a="theme">Dark / light</span><span data-a="lock">Lock</span></div>' +
        '<div class="m-foot">Shivam LMS · version ' + E('__APP_VERSION__') + ' · <a data-a="update">Check for update</a></div>');
    }
    function loanMore(id) {
      var l = F(id); if (!l) return;
      var it = function (a, t) { return '<div class="m-li" data-a="' + a + '" data-id="' + E(id) + '"><div class="m-mid"><div class="m-nm">' + t + '</div></div>' + ic('chev') + '</div>'; };
      openSheet('<h3>' + E(l.acno || 'Loan') + '</h3><div class="m-list m-flat sh">' +
        it('edit', 'Edit loan') + it('sched', 'Repayment schedule') +
        (S(l) !== 'Closed' ? it('restr', 'Restructure / prepayment') : '') +
        (S(l) !== 'Closed' && !l.interestOnly ? it('fore', 'Foreclose (settle early)') : '') +
        it('promise', 'Promise to pay') + it('chg', 'Charges &amp; late fees') + it('noc', 'No dues certificate') +
        it('lfile', 'Loan file (booklet)') + it('welcome', 'Welcome letter') +
        '</div>');
    }

    /* Record payment: the sheet fills the Payments-tab form and calls recordPayTab,
       so the payment is saved exactly as it would be on the computer. */
    var PM = null;
    function payPicker() {
      PM = null;
      openSheet('<h3>Record payment</h3><label class="m-box">' + ic('search') + '<input id="mPQ" type="search" placeholder="Borrower name or A/C no." autocomplete="off"></label><div class="m-list m-flat sh" id="mPList"></div>');
      drawPick('');
    }
    function drawPick(q) {
      var host = document.getElementById('mPList'); if (!host) return;
      q = String(q || '').toLowerCase().trim();
      var ls = L().filter(function (l) { return S(l) !== 'Closed'; });
      if (q) ls = ls.filter(function (l) { return ((l.name || '') + ' ' + (l.acno || '') + ' ' + (l.phone || '')).toLowerCase().indexOf(q) >= 0; });
      ls.sort(function (a, b) { return (S(a) === 'Overdue' ? 0 : 1) - (S(b) === 'Overdue' ? 0 : 1) || byName(a, b); });
      host.innerHTML = ls.slice(0, 40).map(function (l) {
        var s = loanState(l);
        return '<div class="m-li" data-a="paypick" data-id="' + E(l.id) + '">' + ava(l.name) + '<div class="m-mid"><div class="m-nm">' + E(l.name) + '</div><div class="m-sub">' + E(l.acno) + ' · ' + (l.interestOnly ? 'interest ' : 'EMI ') + R(emiOf(l)) + '</div></div>' + pill(s.k, s.t) + '</div>';
      }).join('') || '<div class="m-empty sm">No open loan matches.</div>';
    }
    var MODES = ['Cash', 'UPI', 'NEFT', 'IMPS', 'RTGS', 'Cheque'];
    function payForm(id) {
      var l = F(id); if (!l) return;
      var mi = (typeof monthlyInterestOf === 'function') ? monthlyInterestOf(l) : 0, out = Math.round(Number(l.outstanding) || 0), e = emiOf(l);
      var pc = paidCount(l), n = Math.round(Number(l.tenure) || 0);
      var lastMode = ''; try { lastMode = localStorage.getItem('shivam_m_paymode') || ''; } catch (x) {}
      var wa = false; try { wa = localStorage.getItem('shivam_m_payreceipt') === '1'; } catch (x) {}
      PM = { id: id, kind: l.interestOnly ? 'int' : 'emi', mode: MODES.indexOf(lastMode) >= 0 ? lastMode : 'Cash', wa: wa };
      var chips = l.interestOnly
        ? [['int', 'Interest ' + R(mi), mi], ['prin', 'Principal back ' + R(out), out]]
        : [['emi', 'EMI ' + R(Math.min(e, out)), Math.min(e, out)], ['int', 'Interest only ' + R(mi), mi], ['full', 'Full ' + R(out), out]];
      openSheet('<h3>Record payment</h3>' +
        '<div class="m-who">' + ava(l.name) + '<div class="m-mid"><div class="m-nm">' + E(l.name) + '</div><div class="m-sub">' + E(l.acno) + (l.interestOnly ? ' · byaj' : (n > 0 ? ' · EMI ' + Math.min(n, pc + 1) + ' of ' + n : '')) + ' · left ' + R(out) + '</div></div><a data-a="pay">Change</a></div>' +
        '<div class="m-lbl">Amount</div><label class="m-amtin">₹<input id="mPAmt" type="number" inputmode="decimal" min="0" value="' + (chips[0][2] > 0 ? chips[0][2] : '') + '"></label>' +
        '<div class="m-seg" id="mPKind">' + chips.map(function (c, i) { return '<span data-a="pkind" data-k="' + c[0] + '" data-v="' + c[2] + '" class="' + (i === 0 ? 'on' : '') + '">' + E(c[1]) + '</span>'; }).join('') + '</div>' +
        '<div class="m-lbl">Mode</div><div class="m-seg" id="mPMode">' + MODES.map(function (m) { return '<span data-a="pmode" data-m="' + m + '" class="' + (m === PM.mode ? 'on' : '') + '">' + m + '</span>'; }).join('') + '</div>' +
        '<div class="m-grid2"><div><div class="m-lbl">Date</div><input class="m-in" id="mPDate" type="date" value="' + T() + '"></div>' +
        '<div id="mPRefW"><div class="m-lbl" id="mPRefL">Reference</div><input class="m-in" id="mPRef" placeholder="optional"></div></div>' +
        '<div class="m-grid2" id="mPChq" style="display:none"><div><div class="m-lbl">Bank</div><input class="m-in" id="mPBank"></div><div><div class="m-lbl">Cheque status</div><select class="m-in" id="mPStat"><option>Cleared</option><option>Pending</option></select></div></div>' +
        '<div class="m-lbl">After this payment</div><div class="m-aft" id="mPAft"></div>' +
        '<label class="m-tog"><span>Send receipt message on WhatsApp</span><input type="checkbox" id="mPWa"' + (wa ? ' checked' : '') + '><i></i></label>' +
        '<button class="m-btn gold" data-a="paysave">Save payment</button>');
      modeUI();
    }
    function modeUI() {
      if (!PM) return;
      var m = PM.mode, w = document.getElementById('mPRefW'), lab = document.getElementById('mPRefL'), cq = document.getElementById('mPChq');
      if (w) w.style.visibility = m === 'Cash' ? 'hidden' : 'visible';
      if (lab) lab.textContent = m === 'Cheque' ? 'Cheque no.' : (m + ' ref. / UTR');
      if (cq) cq.style.display = m === 'Cheque' ? 'grid' : 'none';
      aftUI();
    }
    /* worked out on a copy of the loan; nothing is saved until Save payment */
    function aftUI() {
      var h = document.getElementById('mPAft'), l = PM && F(PM.id); if (!h || !l) return;
      var g = function (i) { return (document.getElementById(i) || {}).value || ''; }, p = { date: g('mPDate') || T(), amount: Number(g('mPAmt')) || 0, mode: PM.mode, status: PM.mode === 'Cheque' ? g('mPStat') : 'Cleared' };
      if (PM.kind === 'int') { p.intOnly = true; p.type = 'Interest'; } else if (PM.kind === 'prin') p.kind = 'principal';
      h.innerHTML = LK.afterHTML(l, p);
    }
    function setVal(id, v) { var el = document.getElementById(id); if (el) el.value = v; return el; }
    function setChk(id, v) { var el = document.getElementById(id); if (el) el.checked = !!v; }
    function savePay() {
      if (!PM) return;
      var l = F(PM.id); if (!l) { closeSheet(); return; }
      var amt = Number((document.getElementById('mPAmt') || {}).value) || 0;
      if (!(amt > 0)) { if (typeof toast === 'function') toast('Enter the amount received'); return; }
      if (typeof recordPayTab !== 'function' || !document.getElementById('payb_loan')) { if (typeof toast === 'function') toast('Payments are not available'); return; }
      var m = PM.mode, online = ['UPI', 'NEFT', 'IMPS', 'RTGS'].indexOf(m) >= 0;
      setVal('payb_search', '');
      try { refreshPayLoanDropdown(); } catch (e) {}
      var sel = setVal('payb_loan', l.id);
      if (!sel || sel.value !== String(l.id)) { if (typeof toast === 'function') toast('Could not select this loan'); return; }
      try { if (typeof payPrincipalUI === 'function') payPrincipalUI(); } catch (e) {}
      setVal('payb_amt', String(amt));
      setVal('payb_date', (document.getElementById('mPDate') || {}).value || T());
      setVal('payb_mode', online ? 'Online' : m);
      try { if (typeof payTabModeUI === 'function') payTabModeUI(); } catch (e) {}
      var ref = String((document.getElementById('mPRef') || {}).value || '').trim();
      if (online) { setVal('payb_via', m); setVal('payb_ref', ref); }
      if (m === 'Cheque') { setVal('payb_cheqno', ref); setVal('payb_bank', String((document.getElementById('mPBank') || {}).value || '').trim()); setVal('payb_status', (document.getElementById('mPStat') || {}).value || 'Cleared'); }
      setChk('payb_intonly', PM.kind === 'int');
      setChk('payb_principal', PM.kind === 'prin');
      var before = (l.payments || []).length, wa = !!(document.getElementById('mPWa') || {}).checked;
      try { localStorage.setItem('shivam_m_paymode', m); localStorage.setItem('shivam_m_payreceipt', wa ? '1' : '0'); } catch (e) {}
      recordPayTab();
      var after = (l.payments || []).length;
      if (after > before) {
        closeSheet();
        if (wa) {
          try {
            var p = l.payments[after - 1], tpl = (typeof TPL !== 'undefined' && TPL && TPL.thanks) || '';
            if (tpl && typeof applyVars === 'function' && typeof waSend === 'function') waSend(l.phone, applyVars(tpl, l, { amount: R(p.amount), outstanding: R(l.outstanding) }));
          } catch (e) {}
        }
        render(false, window.scrollY);
      }
    }

    /* ---------- actions ---------- */
    function remind(id, k) {
      var l = F(id); if (!l) return;
      try {
        var tpl = (typeof TPL !== 'undefined' && TPL) ? (k === 'od' ? TPL.overdue : TPL.reminder) : '';
        if (tpl && typeof applyVars === 'function' && typeof waSend === 'function') waSend(l.phone, applyVars(tpl, l, {}));
      } catch (e) {}
    }
    function ext(u) { if (typeof window.nativeOpenExternal === 'function') window.nativeOpenExternal(u); else location.href = u; }
    function intl(p) { return (typeof intlPhone === 'function') ? intlPhone(p) : String(p || ''); }
    function lastReceipt(id) {
      var l = F(id); if (!l) return;
      var ps = (l.payments || []).map(function (p, i) { return { p: p, i: i }; }).filter(function (x) { return x.p; })
        .sort(function (a, b) { return String(b.p.date || '').localeCompare(String(a.p.date || '')) || (b.i - a.i); });
      if (!ps.length) { if (typeof toast === 'function') toast('No payment recorded on this loan yet'); return; }
      if (typeof printPayReceipt === 'function') printPayReceipt(l.id, ps[0].i);
    }
    function statement(id) {
      try { if (typeof setReportView === 'function') setReportView('statement'); var s = document.getElementById('stLoan'); if (s) { s.value = String(id); if (typeof repStatementFill === 'function') repStatementFill(); if (typeof repStatementPrint === 'function') repStatementPrint(); } } catch (e) {}
    }
    function deskCharges() { exitTo('pay'); setTimeout(function () { var p = document.querySelector('.chg-panel'); if (p) try { p.scrollIntoView({ block: 'start' }); } catch (e) {} }, 120); }

    function onInput(e) {
      var t = e.target; if (!t) return;
      if (t.id === 'mQ') { ST.q = t.value; drawList(); }
      else if (t.id === 'mPQ') drawPick(t.value);
      else if (t.id === 'mPAmt') { Array.prototype.forEach.call(document.querySelectorAll('#mPKind span'), function (s) { if (Number(s.getAttribute('data-v')) !== Number(t.value)) s.classList.remove('on'); }); }
      if (PM && /^mP(Amt|Date|Stat)$/.test(t.id)) aftUI();
    }
    function onClick(e) {
      var el = e.target.closest('[data-a]'); if (!el) return;
      var a = el.getAttribute('data-a'), id = el.getAttribute('data-id');
      if (a === 'close') { closeSheet(); return; }
      if (sheet && sheet.contains(el) && ['pkind', 'pmode', 'paypick', 'paysave', 'pay'].indexOf(a) < 0) closeSheet();
      e.stopPropagation();
      switch (a) {
        case 'back': window.mobileBack(); break;
        case 'tab': ST.stack = []; enter(el.getAttribute('data-s')); break;
        case 'filter': ST.filter = el.getAttribute('data-f') || 'all'; if (cur().s === 'cust' && !cur().key) { render(false, 0); } else { ST.stack = []; enter('cust'); } break;
        case 'graph': ST.graph = el.getAttribute('data-k'); render(false, window.scrollY); break;
        case 'lim': ST.lim += 80; drawList(); break;
        case 'cust': push({ s: 'cust', key: decodeURIComponent(el.getAttribute('data-k') || '') }); break;
        case 'loan': if (F(id)) push({ s: 'loan', id: id }); break;
        case 'collect': push({ s: 'collect' }); break;
        case 'promise': if (typeof promiseOpen === 'function') promiseOpen(id); break;
        case 'bookcheck': ST.stack = []; exitTo('reports'); if (typeof setReportView === 'function') setReportView('check'); break;
        case 'remind': remind(id, el.getAttribute('data-k')); break;
        case 'call': if (el.getAttribute('data-p')) ext('tel:' + el.getAttribute('data-p')); else if (typeof toast === 'function') toast('No phone number on file'); break;
        case 'wa': if (el.getAttribute('data-p')) ext('https://wa.me/' + intl(el.getAttribute('data-p'))); else if (typeof toast === 'function') toast('No phone number on file'); break;
        case 'sms': if (el.getAttribute('data-p')) ext('sms:+' + intl(el.getAttribute('data-p'))); break;
        case 'edit': if (id && typeof openLoan === 'function') openLoan(id); break;
        case 'newloan': if (typeof openLoan === 'function') openLoan(); break;
        case 'pay': if (id) payForm(id); else payPicker(); break;
        case 'paypick': payForm(id); break;
        case 'pkind': if (PM) { PM.kind = el.getAttribute('data-k'); Array.prototype.forEach.call(el.parentNode.children, function (s) { s.classList.toggle('on', s === el); }); var v = Number(el.getAttribute('data-v')) || 0; setVal('mPAmt', v > 0 ? String(v) : ''); } aftUI(); break;
        case 'pmode': if (PM) { PM.mode = el.getAttribute('data-m'); Array.prototype.forEach.call(el.parentNode.children, function (s) { s.classList.toggle('on', s === el); }); modeUI(); } break;
        case 'paysave': savePay(); break;
        case 'receipt': if (typeof printPayReceipt === 'function') printPayReceipt(id, Number(el.getAttribute('data-i'))); break;
        case 'lastrcpt': lastReceipt(id); break;
        case 'stmt': statement(id); break;
        case 'notice': if (typeof openDefaultNotice === 'function') openDefaultNotice(id); break;
        case 'sched': if (typeof openSchedule === 'function') openSchedule(id); break;
        case 'lmore': loanMore(id); break;
        case 'restr': if (typeof openRestructure === 'function') openRestructure(id); break;
        case 'fore': if (typeof forecloseLoan === 'function') forecloseLoan(id); break;
        case 'chg': if (typeof acOpenCharges === 'function') acOpenCharges(id); break;
        case 'noc': if (typeof certFromLoan === 'function') certFromLoan(id); break;
        case 'lfile': if (typeof openLoanFile === 'function') openLoanFile(id); break;
        case 'welcome': if (typeof openWelcomeLetter === 'function') openWelcomeLetter(id); break;
        case 'cheques': if (typeof acOpenCheques === 'function') acOpenCheques(); break;
        case 'charges': deskCharges(); break;
        case 'desk': if (el.getAttribute('data-x') === 'charges') deskCharges(); else { ST.stack = []; exitTo(el.getAttribute('data-s')); } break;
        case 'bulk': exitTo('pay'); if (typeof openBulkEntry === 'function') openBulkEntry(); break;
        case 'bank': exitTo('pay'); if (typeof openBankImport === 'function') openBankImport(); break;
        case 'register': exitTo('pay'); if (typeof openPayRegister === 'function') openPayRegister(); break;
        case 'letter': if (typeof openBlankLetter === 'function') openBlankLetter(); break;
        case 'more': openMore(); break;
        case 'sync': case 'syncnow': try { if (typeof cloudPullNow === 'function') cloudPullNow(); if (typeof kvSyncNow === 'function') kvSyncNow(true); if (typeof toast === 'function') toast('Syncing with the cloud…'); } catch (x) {} break;
        case 'theme': if (typeof toggleTheme === 'function') toggleTheme(); break;
        case 'lock': if (typeof lockNow === 'function') lockNow(); break;
        case 'update': if (typeof checkAndroidUpdate === 'function') { checkAndroidUpdate(); if (typeof toast === 'function') toast('Checking GitHub for a newer version…'); } break;
        case 'doc': if (typeof previewDoc === 'function') previewDoc(Number(id)); break;
        case 'docadd': docAdd(); break;
      }
    }
    function docAdd() {
      var c = cur(); if (!c.key) return;
      var inp = document.getElementById('mDocFile'); if (!inp) return;
      var cats = ['Aadhaar', 'PAN', 'Photograph', 'Bank Statement', 'Salary Slip', 'ITR', 'Property Document', 'Signed Agreement', 'Other'];
      openSheet('<h3>Add a document</h3><div class="m-lbl">What is it?</div><div class="m-seg" id="mDocCat">' + cats.map(function (x, i) { return '<span data-c="' + x + '" class="' + (i === 0 ? 'on' : '') + '">' + x + '</span>'; }).join('') + '</div>' +
        '<button class="m-btn gold" id="mDocGo">' + ic('cam') + 'Take photo or choose file</button>');
      var seg = document.getElementById('mDocCat'), cat = cats[0];
      seg.addEventListener('click', function (ev) { var s = ev.target.closest('span[data-c]'); if (!s) return; ev.stopPropagation(); cat = s.getAttribute('data-c'); Array.prototype.forEach.call(seg.children, function (x) { x.classList.toggle('on', x === s); }); });
      document.getElementById('mDocGo').addEventListener('click', function (ev) {
        ev.stopPropagation();
        inp.onchange = function () {
          var files = Array.prototype.slice.call(inp.files || []); if (!files.length || typeof vaultAdd !== 'function') return;
          Promise.all(files.map(function (f) { return vaultAdd(c.key, f, cat); })).then(function () {
            inp.value = ''; closeSheet(); drawDocs(c.key);
            try { logAudit('Document Uploaded', files.length + ' file(s) · ' + cat + ' (phone)'); } catch (x) {}
            if (typeof toast === 'function') toast(files.length + ' document' + (files.length === 1 ? '' : 's') + ' saved');
          }).catch(function () { if (typeof toast === 'function') toast('Could not save the document'); });
        };
        inp.click();
      });
    }

    /* ---------- the loan form as steps (the same form, the same save) ---------- */
    var STEPS = ['borrower', 'terms', 'property', 'coapp', 'repay'];
    function stepNow() { var b = document.querySelector('#loanTabs .loan-tab.active'); return b ? b.getAttribute('data-ltab') : 'borrower'; }
    function stepsVisible() { return STEPS.filter(function (s) { var b = document.querySelector('#loanTabs .loan-tab[data-ltab="' + s + '"]'); return b && getComputedStyle(b).display !== 'none'; }); }
    function stepGo(d) {
      var v = stepsVisible(), i = v.indexOf(stepNow()), j = Math.max(0, Math.min(v.length - 1, i + d));
      if (typeof loanTab === 'function') loanTab(v[j]);
      stepUI();
    }
    function stepUI() {
      var v = stepsVisible(), i = v.indexOf(stepNow());
      var bk = document.getElementById('mStepBack'), nx = document.getElementById('mStepNext');
      if (bk) bk.style.visibility = i > 0 ? 'visible' : 'hidden';
      if (nx) { nx.style.display = i < v.length - 1 ? '' : 'none'; var nb = document.querySelector('#loanTabs .loan-tab[data-ltab="' + v[i + 1] + '"]'); nx.textContent = 'Next' + (nb ? ': ' + String(nb.childNodes[0] && nb.childNodes[0].nodeValue || '').trim() : '') + ' ›'; }
      Array.prototype.forEach.call(document.querySelectorAll('#loanTabs .loan-tab'), function (b) { b.classList.toggle('done', v.indexOf(b.getAttribute('data-ltab')) >= 0 && v.indexOf(b.getAttribute('data-ltab')) < i); });
      try { window.scrollTo(0, 0); var mb = document.querySelector('#loanOverlay .modal-body'); if (mb) mb.scrollTop = 0; } catch (e) {}
    }
    function stepMount() {
      var foot = document.querySelector('#loanOverlay .modal-foot'); if (!foot || document.getElementById('mStepNext')) return;
      var bk = document.createElement('button'); bk.type = 'button'; bk.id = 'mStepBack'; bk.className = 'btn btn-ghost m-step-b'; bk.textContent = '‹ Back';
      var nx = document.createElement('button'); nx.type = 'button'; nx.id = 'mStepNext'; nx.className = 'btn m-step-n'; nx.textContent = 'Next ›';
      bk.addEventListener('click', function () { stepGo(-1); });
      nx.addEventListener('click', function () { stepGo(1); });
      foot.insertBefore(bk, foot.firstChild); foot.insertBefore(nx, foot.lastElementChild);
      var tabs = document.getElementById('loanTabs');
      if (tabs) tabs.addEventListener('click', function () { setTimeout(stepUI, 0); });
    }
    (function watchLoanForm() {
      var ov = document.getElementById('loanOverlay'); if (!ov) return;
      stepMount();
      try { new MutationObserver(function () { if (ov.classList.contains('show')) stepUI(); }).observe(ov, { attributes: true, attributeFilter: ['class'] }); } catch (e) {}
    })();

    /* ---------- staying in step with the rest of the app ---------- */
    /* Something outside these screens moved to a computer screen (a No Dues
       certificate, the charges panel, …): show it. The dashboard and the
       customer screen are replaced on the phone, so those never take over. */
    try {
      var mo = new MutationObserver(function () {
        if (selfGo || !H.classList.contains('m-on')) { markBar(); return; }
        var act = document.querySelector('.section.active'), sec = act && act.id ? act.id.replace(/^sec-/, '') : '';
        if (sec && sec !== 'dash' && sec !== 'cust') { closeSheet(); H.classList.remove('m-on'); }
        markBar();
      });
      Array.prototype.forEach.call(document.querySelectorAll('.section'), function (s) { mo.observe(s, { attributes: true, attributeFilter: ['class'] }); });
    } catch (e) {}

    function boot() { enter('home'); }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
  })();
