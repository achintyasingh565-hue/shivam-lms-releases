  /* ===================== The Navy look (Mac / Windows, v3) =====================
     The new computer screens. Everything the old screens had is still here, in
     the page, with the same ids: this file arranges it, adds summaries drawn
     from the same figures, and calls the same functions for every action. A
     payment is still saved by recordPayTab, a loan by the loan form, a paper
     printed by the function that always printed it.

     The colours and layout live in src/styles/11-navy.css, which applies to the
     SCREEN only, so nothing here can reach a printed page.

     html.nv is set by theme-boot.js on computers only. On the phone this file
     does nothing (the phone has its own screens in 48-mobile-ui.js). */
  (function () {
    var H = document.documentElement;
    if (!H.classList.contains('nv') || (window.isAndroidApp && window.isAndroidApp())) { H.classList.remove('nv'); return; }
    var E = function (s) { return esc(s); }, R = function (n) { return LK.rs(n); }, D = function (s) { return fmtDate(s) || '—'; };
    function q(s, r) { return (r || document).querySelector(s); }
    function qa(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }
    function el(tag, cls, html) { var e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; }
    function find(id) { return loans.find(function (l) { return l && String(l.id) === String(id); }) || null; }
    function plural(n, w) { return n + ' ' + w + (n === 1 ? '' : 's'); }
    function safe(f) { return function () { try { return f.apply(this, arguments); } catch (e) { try { reportError('desktop-look', e && e.message, e && e.stack); } catch (x) {} } }; }
    var IC = {
      home: 'M3 11l9-8 9 8M5 9.5V20h5v-6h4v6h5V9.5', people: 'M16 20v-1.5a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4V20M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8M22 20v-1.5a4 4 0 0 0-3-3.9M16 3.2a4 4 0 0 1 0 7.6', rupee: 'M6 4h12M6 8.5h12M6 4h4a4.5 4.5 0 0 1 0 9H6l8 7', bell: 'M6 9a6 6 0 1 1 12 0c0 6 2.5 7 2.5 7h-17S6 15 6 9M10 20a2.2 2.2 0 0 0 4 0', cert: 'M7 3h7l5 5v13H7zM14 3v5h5M10 13h6M10 17h4', notice: 'M12 3l10 17H2zM12 10v4M12 17.3v.2', file: 'M3 6h6l2 2.5h10V20H3z', letter: 'M3 5h18v14H3zM3 6l9 7 9-7', chart: 'M4 20V10M10 20V4M16 20v-7M21 20H2', cog: 'M4 7h10M18 7h2M4 17h2M10 17h10M16 9.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5M8 19.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5', plus: 'M12 5v14M5 12h14', phone: 'M5 3h4l2 5-2.5 1.5a11 11 0 0 0 6 6L16 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 5a2 2 0 0 1 2-2', chat: 'M4 5h16v11H9l-5 4z', print: 'M7 8V3h10v5M7 17H4V9h16v8h-3M7 14h10v7H7z', x: 'M6 6l12 12M18 6L6 18', cloud: 'M7 18a4.5 4.5 0 0 1-.5-9A6 6 0 0 1 18 10a4 4 0 0 1 0 8z', check: 'M4 12.5l5 5L20 6.5', clock: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18M12 7v5l3 2', edit: 'M4 20h4L19 9l-4-4L4 16zM13 7l4 4', lock: 'M5 11h14v10H5zM8 11V7a4 4 0 0 1 8 0v4', more: 'M5 12h.01M12 12h.01M19 12h.01'
    };
    function ic(k, s) { return '<svg class="nv-ic" width="' + (s || 16) + '" height="' + (s || 16) + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="' + (k === 'more' ? 3 : 1.8) + '" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="' + IC[k] + '"/></svg>'; }
    function initials(n) { var p = plainName(n).split(/\s+/).filter(function (w) { return /[^\W\d_]|[^\x00-\x7f]/.test(w); }); return ((p[0] || '?').charAt(0) + (p.length > 1 ? p[p.length - 1].charAt(0) : '')).toUpperCase(); }
    function ava(n) { return '<span class="nv-av" aria-hidden="true">' + E(initials(n)) + '</span>'; }
    function pill(s) { return '<span class="nv-pill ' + s.k + '">' + E(s.t) + '</span>'; }
    function btn(t, act, id, cls, icon) { return '<button type="button" class="btn ' + (cls || 'btn-ghost btn-sm') + '" data-nv="' + act + '"' + (id != null ? ' data-id="' + E(id) + '"' : '') + '>' + (icon ? ic(icon, 15) : '') + t + '</button>'; }
    function ibtn(icon, t, act, id) { return '<button type="button" class="nv-ib" title="' + E(t) + '" aria-label="' + E(t) + '" data-nv="' + act + '" data-id="' + E(id) + '">' + ic(icon, 15) + '</button>'; }
    function facts(a) { return '<div class="nv-facts">' + a.filter(Boolean).map(function (x) { return '<div><span>' + x[0] + '</span><b' + (x[3] ? ' class="' + x[3] + '"' : '') + '>' + x[1] + '</b>' + (x[2] ? '<i>' + x[2] + '</i>' : '') + '</div>'; }).join('') + '</div>'; }
    function mayDo(what) { var r = document.body.getAttribute('data-role') || 'admin'; return what === 'del' ? r === 'admin' : r !== 'staff'; }
    function clearedIn(key) { var s = 0, n = 0; loans.forEach(function (l) { (l.payments || []).forEach(function (p) { if (p && p.status === 'Cleared' && String(p.date || '').indexOf(key) === 0) { s += Number(p.amount) || 0; n++; } }); }); return { s: s, n: n }; }

    /* ---------- the frame: side menu, top bar, page heading ---------- */
    var NAMES = { dash: ['Home', ''], cust: ['Customers', 'Borrowers, their loans, payments and papers'], pay: ['Payments', 'Cash, online and cheque'], messages: ['Reminders and messages', 'WhatsApp reminders, greetings and history'], cert: ['Certificates and receipts', 'No dues certificate and acknowledgement receipt'], defaults: ['Default notices', 'Demand and final demand notice'], loanfile: ['Loan file', 'The booklet for each loan, filled from its record'], hpfile: ['Loan documents', 'File cover, agreement, security and note'], proposal: ['Loan documents', 'Proposal form'], reports: ['Reports', 'Registers, statements and accounts'], backup: ['Settings', 'Backup, firm details, team and wording'] };
    Object.keys(NAMES).forEach(function (k) { titles[k] = NAMES[k]; });
    (function frame() {
      var nav = $('nav'), by = {};
      qa('a', nav).forEach(function (a) { by[a.getAttribute('data-sec') || 'letter'] = a; });
      by.loanfile = el('a'); by.loanfile.setAttribute('data-sec', 'loanfile');
      var plan = [['', [['dash', 'Home', 'home'], ['cust', 'Customers', 'people'], ['pay', 'Payments', 'rupee'], ['messages', 'Reminders', 'bell']]], ['Papers', [['cert', 'Certificates', 'cert'], ['defaults', 'Default notices', 'notice'], ['loanfile', 'Loan file', 'file'], ['letter', 'Letterhead', 'letter']]], ['Office', [['reports', 'Reports', 'chart'], ['backup', 'Settings', 'cog']]]];
      qa('.lbl', nav).forEach(function (x) { x.remove(); });
      plan.forEach(function (g) {
        if (g[0]) nav.appendChild(el('div', 'lbl', '<span>' + g[0] + '</span>'));
        g[1].forEach(function (x) { var a = by[x[0]]; if (!a) return; a.innerHTML = '<span class="ic">' + ic(x[2], 18) + '</span><span class="nv-t">' + x[1] + '</span><em class="nv-n" data-n="' + x[0] + '"></em>'; a.title = x[1]; a.setAttribute('role', 'link'); a.tabIndex = 0; nav.appendChild(a); });
      });
      nav.addEventListener('keydown', function (e) { if ((e.key === 'Enter' || e.key === ' ') && e.target.tagName === 'A') { e.preventDefault(); e.target.click(); } });
      var bar = q('.topbar'), s = q('.gsearch'), right = $('topActions');
      bar.insertBefore(s, right); s.appendChild(el('kbd', '', /Mac/.test(navigator.platform || '') ? '⌘ K' : 'Ctrl K'));
      $('globalSearch').placeholder = 'Search customer, loan number or phone';
      /* the page heading moves into the page, with the two actions used most (never printed) */
      var head = el('div', 'nv-head no-print'), acts = el('div', 'nv-headacts', btn('New loan', 'new', null, 'btn-ghost', 'plus') + btn('Record payment', 'pay', '', 'btn-primary', 'rupee'));
      head.appendChild(q('.tb-title')); head.appendChild(acts);
      var c = q('.content'); c.insertBefore(head, c.firstChild);
      var pf = q('.tb-profile'); pf.setAttribute('role', 'button'); pf.tabIndex = 0; pf.setAttribute('data-nv', 'me'); pf.title = 'Your account';
      pf.addEventListener('keydown', function (e) { if (e.key === 'Enter') pf.click(); });
    })();
    var drawCounts = safe(function () {
      var B = acBuckets(), n = { cust: buildCustomers().length, messages: autoQueueLoad().length, defaults: B.overdue.filter(function (x) { return LK.lateDays(find(x.id) || {}) > 30; }).length };
      qa('.nv-n').forEach(function (e) { var v = n[e.getAttribute('data-n')]; e.textContent = v ? String(v) : ''; });
    });
    var goOld = go;
    go = function (sec) {
      closeMenus(); closePay();
      var r = goOld.apply(this, arguments);
      try {
        var a = q('.section.active'), cur = a ? a.id.replace('sec-', '') : '';
        qa('#nav a').forEach(function (x) { x.classList.toggle('active', x.getAttribute('data-sec') === cur); });
        document.body.setAttribute('data-nvsec', cur);
        if (cur === 'dash') $('pageCrumb').textContent = new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
        if (cur === 'pay') payTab(PT);
        if (cur === 'defaults') noticeLive();
        if (cur === 'loanfile') fileDraw();
        if (cur === 'backup') { var dg = $('diagPanel'), mt = q('#sec-backup .adm-tab[data-adm="maint"]'); if (dg && mt && dg.parentNode !== mt) mt.appendChild(dg); }
        drawCounts();
      } catch (e) {}
      return r;
    };

    /* ---------- Home ---------- */
    var WORK = '', GRAPH = 'got';
    function tileMap(host, box) { var m = {}; qa(box, host).forEach(function (t) { var k = q('.k-lbl', t), v = q('.k-val, .coll-val', t), s = q('.k-sub', t); if (k && v) m[k.textContent] = [v.innerHTML, s ? s.textContent : '']; }); return m; }
    function lastPay(l) { var p = (l.payments || []).filter(function (x) { return x && x.status === 'Cleared'; }).sort(function (a, b) { return String(b.date).localeCompare(String(a.date)); })[0]; return p ? D(p.date) + ', ' + E(payModeText(p)) : 'None yet'; }
    function workRows(k, list) {
      var who = function (l, x) { return '<td><button type="button" class="nv-who" data-nv="open" data-id="' + E(x.id) + '">' + ava(x.name) + '<span><b>' + E(x.name) + '</b><i>' + E(x.acno) + (l.phone ? ', ' + E(l.phone) : '') + '</i></span></button></td>'; };
      var act = function (l, x) { return '<td class="right"><span class="nv-acts">' + (l.phone ? ibtn('phone', 'Copy phone number', 'copyph', x.id) + ibtn('chat', 'Send WhatsApp reminder', 'wa', x.id) : '') + ibtn('clock', 'Promise to pay', 'promise', x.id) + btn('Record', 'pay', x.id, 'btn-ghost btn-sm') + '</span></td>'; };
      var HEAD = { overdue: ['Customer', 'Overdue by', 'Last payment', '>Amount', '>'], soon: ['Customer', 'Due on', 'Last payment', '>Amount', '>'], promised: ['Customer', 'Promise', 'Note', '>Amount', '>'], cheques: ['Customer', 'Cheque', '>Amount', '>'], toCharge: ['Customer', 'Overdue by', 'To charge', '>'] }[k];
      if (!list.length) return '<p class="nv-none">' + { overdue: 'Nobody is overdue.', soon: 'Nothing is due in the next 7 days.', promised: 'No promises saved.', cheques: 'No cheques are pending.', toCharge: 'All late fees are added.' }[k] + '</p>';
      return '<div class="nv-tw"><table class="data nv-tb"><thead><tr>' + HEAD.map(function (h) { return '<th' + (h.charAt(0) === '>' ? ' class="right"' : '') + '>' + h.replace('>', '') + '</th>'; }).join('') + '</tr></thead><tbody>' + list.slice(0, WMORE ? 500 : 8).map(function (x) {
        var l = find(x.id) || {}, late = '<td class="nv-bad">' + plural(LK.lateDays(l), 'day') + '</td>', amt = '<td class="right num">' + R(x.amt) + '</td>';
        if (k === 'cheques') return '<tr>' + who(l, x) + '<td>' + E(x.sub) + '</td>' + amt + '<td class="right"><span class="nv-acts">' + btn('Mark cleared', 'chqok', x.id + '|' + x.idx) + btn('Cheque notice', 'chqnote', x.id + '|' + x.idx) + btn('Register', 'register') + '</span></td></tr>';
        if (k === 'toCharge') return '<tr>' + who(l, x) + late + '<td>' + E(x.sub) + '</td><td class="right">' + btn('Add charge', 'charge', x.id) + '</td></tr>';
        if (k === 'promised') return '<tr>' + who(l, x) + '<td class="' + (x.p.st === 'missed' ? 'nv-bad' : '') + '">' + E(x.p.text) + '</td><td>' + E(x.p.note || '') + '</td>' + amt + act(l, x) + '</tr>';
        return '<tr>' + who(l, x) + (k === 'overdue' ? late : '<td>' + D(l.due) + (l.due === todayISO() ? ' <b>today</b>' : '') + '</td>') + '<td>' + lastPay(l) + '</td>' + amt + act(l, x) + '</tr>';
      }).join('') + '</tbody></table></div>' + (list.length > 8 && !WMORE ? '<div class="nv-foot">' + btn('Show all ' + list.length, 'wmore') + '</div>' : '');
    }
    var WMORE = false, WK = [['overdue', 'Overdue'], ['soon', 'Next 7 days'], ['promised', 'Promised'], ['cheques', 'Pending cheques'], ['toCharge', 'Charges to add']];
    function donut() {
      var g = [['On time', 0, '#3c9a6d', 'grn'], ['Due soon', 0, '#e0a63a', 'amb'], ['Overdue', 0, '#cf4f47', 'red'], ['Closed', 0, '#93a0b3', 'closed']], t = loans.length || 1, o = 25;
      loans.forEach(function (l) { var s = LK.state(l).k; g.forEach(function (x) { if (x[3] === s) x[1]++; }); });
      return '<div class="nv-donut"><svg viewBox="0 0 42 42" width="116" height="116" role="img" aria-label="Loans by status">' + g.filter(function (x) { return x[1]; }).map(function (x) { var p = x[1] / t * 100, w = Math.max(0.5, p - 1), r = '<circle cx="21" cy="21" r="15.9" fill="none" stroke="' + x[2] + '" stroke-width="5" stroke-dasharray="' + w + ' ' + (100 - w) + '" stroke-dashoffset="' + o + '"/>'; o -= p; return r; }).join('') + '<text x="21" y="22.4">' + loans.length + '</text><text x="21" y="27.6" class="s">loans</text></svg><ul>' + g.map(function (x) { return '<li><button type="button" data-nv="flt" data-id="' + x[3] + '"><i style="background:' + x[2] + '"></i>' + x[0] + '<b>' + x[1] + '</b></button></li>'; }).join('') + '</ul></div>';
    }
    function activity() {
      var a = auditAll().slice(-6).reverse(), t = todayISO();
      return a.length ? '<ul class="nv-act">' + a.map(function (x) { var d = new Date(x.ts), iso = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); return '<li><b>' + E(x.action) + '</b><span>' + E(x.detail || '') + '</span><i>' + (iso === t ? d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' }) : D(iso)) + '</i></li>'; }).join('') + '</ul>' : '<p class="nv-none">Nothing yet.</p>';
    }
    var home = safe(function () {
      var host = $('dashMain'); if (!host || host.style.display === 'none') return;
      var box = $('nvHome'); if (!box) { box = el('div'); box.id = 'nvHome'; host.insertBefore(box, host.firstChild); }
      /* the figures are the ones renderDash has just worked out, so they can never disagree with it */
      var K = tileMap($('kpiRow'), '.kpi'), C = tileMap($('collRow'), '.coll'), B = acBuckets(), t = todayISO(), m = t.slice(0, 7), ms = LK.months(6), now = clearedIn(m), day = clearedIn(t);
      var g = function (M, k) { return M[k] || ['—', '']; }, list = function (k) { return B[k] || []; };
      if (!WORK || !WK.some(function (x) { return x[0] === WORK; })) WORK = list('overdue').length ? 'overdue' : 'soon';
      var late = loans.filter(function (l) { return LK.st(l) === 'Overdue'; }).sort(function (a, b) { return LK.lateDays(b) - LK.lateDays(a); }), mon = new Date().toLocaleString('en-IN', { month: 'long' });
      var step = function (d) { return d > 90 ? 'Recovery / legal notice' : d > 60 ? 'Field visit' : d > 30 ? 'Call + reminder' : 'Send reminder'; };
      box.innerHTML = '<div class="nv-stats">' +
        '<button type="button" class="nv-stat hero" data-nv="work" data-id="soon"><span>To collect today</span><b>' + g(C, 'Due Today')[0] + '</b><i>' + E(g(C, 'Due Today')[1].replace('(s)', parseInt(g(C, 'Due Today')[1], 10) === 1 ? '' : 's')) + ', ' + R(day.s) + ' received today</i></button>' +
        '<button type="button" class="nv-stat" data-nv="work" data-id="overdue"><span>Overdue</span><b class="nv-bad">' + g(K, 'Overdue Amount')[0] + '</b><i>' + plural(late.length, 'loan') + '</i></button>' +
        '<button type="button" class="nv-stat" data-nv="rep" data-id="collection"><span>Collected in ' + E(mon) + '</span><b>' + R(now.s) + '</b><i>' + LK.short(ms[4].got) + ' in all of ' + LK.monthName(ms[4].k) + '</i></button>' +
        '<button type="button" class="nv-stat" data-nv="rep" data-id="status"><span>Total outstanding</span><b>' + g(K, 'Portfolio Value')[0] + '</b><i>' + E(g(K, 'Portfolio Value')[1]) + '</i></button></div>' +
        facts([['New business', g(K, 'New Business')[0], E(g(K, 'New Business')[1])], ['Next 7 days', g(C, 'Upcoming (7 days)')[0], E(g(C, 'Upcoming (7 days)')[1].replace('(s)', 's'))], ['Collection rate', g(K, 'Collection Rate')[0], 'of all dues so far'], ['Portfolio at risk', g(K, 'Portfolio at Risk')[0], E(g(K, 'Portfolio at Risk')[1])], ['Recovered to date', g(C, 'Recovered to date')[0], E(g(C, 'Recovered to date')[1])]]) +
        '<div class="nv-2"><div>' +
        '<section class="nv-box"><header><h3>Today’s work</h3>' + btn('Print list', 'printwork', null, 'btn-ghost btn-sm', 'print') + '</header><div class="nv-tabs" role="tablist">' + WK.map(function (x) { return '<button type="button" role="tab" aria-selected="' + (x[0] === WORK) + '" class="' + (x[0] === WORK ? 'on' : '') + '" data-nv="work" data-id="' + x[0] + '">' + x[1] + '<em>' + list(x[0]).length + '</em></button>'; }).join('') + '</div>' + workRows(WORK, list(WORK)) + '</section>' +
        (late.length ? '<section class="nv-box"><header><h3>Longest overdue</h3><button type="button" class="lnk" data-nv="rep" data-id="overdue">All overdue loans</button></header><div class="nv-tw"><table class="data nv-tb"><thead><tr><th>Customer</th><th class="right">Outstanding</th><th class="right">Days</th><th>Risk</th><th>Next step</th></tr></thead><tbody>' + late.slice(0, 6).map(function (l) { var d = LK.lateDays(l), r = LK.risk(d); return '<tr class="nv-go" data-nv="open" data-id="' + E(l.id) + '"><td class="name">' + E(l.name) + '</td><td class="right num">' + R(l.outstanding) + '</td><td class="right num">' + d + '</td><td>' + pill({ k: r[1], t: r[0] }) + '</td><td>' + step(d) + '</td></tr>'; }).join('') + '</tbody></table></div></section>' : '') +
        '</div>' +
        '<div><section class="nv-box"><header><h3>Month by month</h3><div class="nv-chips"><button type="button" class="' + (GRAPH === 'got' ? 'on' : '') + '" data-nv="graph" data-id="got">Collections</button><button type="button" class="' + (GRAPH === 'given' ? 'on' : '') + '" data-nv="graph" data-id="given">New loans</button></div></header>' + LK.chart(ms, GRAPH) + (GRAPH === 'given' ? '<p class="nv-note">Latest month with new loans: ' + g(K, 'Monthly Disbursement')[0] + ', ' + g(K, 'Monthly Disbursement')[1].replace(/[▲▼]\s*/, function (x) { return x.charAt(0) === '▲' ? 'up ' : 'down '; }) + '</p>' : '') + '</section>' +
        '<section class="nv-box"><header><h3>Overdue by age</h3></header>' + LK.ages() + '</section><section class="nv-box"><header><h3>Loans by status</h3></header>' + donut() + '</section>' +
        '<section class="nv-box"><header><h3>Latest activity</h3><button type="button" class="lnk" data-nv="log">Full log</button></header>' + activity() + '</section></div></div>';
      drawCounts();
    });
    var dashOld = renderDash; renderDash = function () { var r = dashOld.apply(this, arguments); home(); return r; };
    var acOld = window.renderActionCentre; window.renderActionCentre = function () { var r = acOld.apply(this, arguments); home(); return r; };

    /* ---------- Customers ---------- */
    var CF = 'all', CS = 'name', CT = 'loans', CKEY = null;
    var RANK = { red: 0, amb: 1, grn: 2, closed: 3 };
    function custState(c) { return c.loans.map(LK.state).sort(function (a, b) { return RANK[a.k] - RANK[b.k]; })[0] || { k: 'grn', t: '' }; }
    var listOld = renderCustomers;
    renderCustomers = function () { var r = listOld.apply(this, arguments); custList(); return r; };
    var custList = safe(function () {
      var body = $('custBody'); if (!body) return;
      if (!$('nvCTools')) {
        var tb = el('div', 'nv-ctools'); tb.id = 'nvCTools'; body.parentNode.insertBefore(tb, body);
        var wrap = el('div', 'nv-clp'); body.parentNode.insertBefore(wrap, tb); wrap.appendChild(tb); wrap.appendChild(body);
        tb.innerHTML = '<div class="nv-chips">' + [['all', 'All'], ['red', 'Overdue'], ['amb', 'Due soon'], ['grn', 'On time'], ['closed', 'Closed']].map(function (x) { return '<button type="button" data-nv="flt" data-id="' + x[0] + '">' + x[1] + '</button>'; }).join('') + '</div><div class="nv-crow"><label>Sort by <select id="nvSort"><option value="name">Name</option><option value="late">Most overdue</option><option value="out">Outstanding</option></select></label></div>';
        $('recycleBtn').textContent = 'Recycle Bin'; q('.nv-crow', tb).appendChild($('recycleBtn')); tb.appendChild($('custCount'));
        $('nvSort').addEventListener('change', function () { CS = this.value; window._custPage = CS === 'name' ? 1 : 99; renderCustomers(); });
      }
      qa('#nvCTools .nv-chips button').forEach(function (b) { b.classList.toggle('on', b.getAttribute('data-id') === CF); });
      var by = {}; buildCustomers().forEach(function (c) { by[c.key] = c; });
      var cards = qa('.cl-card', body), shown = 0;
      cards.forEach(function (d) {
        var k = decodeURIComponent((/openCustomer\('([^']*)'\)/.exec(d.getAttribute('onclick') || '') || [])[1] || ''), c = by[k]; if (!c) return;
        var s = custState(c), no = q('.cl-no', d), out = c.loans.reduce(function (a, l) { return a + (Number(l.outstanding) || 0); }, 0), lt = Math.max.apply(null, c.loans.map(LK.lateDays)), open = c.loans.filter(function (l) { return LK.st(l) !== 'Closed'; });
        var one = open.length === 1 && !open[0].interestOnly && Number(open[0].tenure) > 0 ? LK.paidCount(open[0]) + ' of ' + Math.round(open[0].tenure) + ' EMIs' : plural(c.loans.length, 'loan');
        d.innerHTML = ava(c.name) + '<span class="nv-ci"><b class="nm">' + (no ? no.outerHTML : '') + E(c.name) + '</b><i>' + E(c.loans.map(function (l) { return l.acno; }).join(', ')) + '</i><i class="ph">' + E(c.phone || 'No phone') + '</i></span><span class="nv-ce"><b>' + R(out) + '</b>' + (s.k === 'red' ? '<i class="nv-bad">' + plural(lt, 'day') + ' overdue</i>' : '<i>' + s.t + '</i>') + '<i>' + one + '</i></span>';
        d.setAttribute('role', 'button'); d.tabIndex = 0;
        var hide = CF !== 'all' && s.k !== CF; d.style.display = hide ? 'none' : ''; if (!hide) shown++;
        d._v = CS === 'late' ? -lt : CS === 'out' ? -out : 0;
      });
      if (CS !== 'name') cards.slice().sort(function (a, b) { return a._v - b._v; }).forEach(function (d) { body.appendChild(d); });
      if (CF !== 'all') { $('custCount').textContent = plural(shown, 'borrower') + (shown === 1 ? ' matches' : ' match'); if (!shown && cards.length) body.appendChild(el('p', 'nv-none', 'No customer here.')); }
    });
    function loanCard(l) {
      var s = LK.state(l), closed = s.k === 'closed', io = !!l.interestOnly, n = Math.round(Number(l.tenure) || 0), pc = LK.paidCount(l), od = LK.overdueNow(l), chg = (l.charges || []).reduce(function (a, c) { return a + (Number(c && c.amount) || 0); }, 0), pm = typeof promiseOf === 'function' ? promiseOf(l) : null, id = l.id;
      var last = !io && typeof loanLastDue === 'function' ? loanLastDue(l) : '';
      var dd = function (t, v) { return '<div><dt>' + t + '</dt><dd>' + v + '</dd></div>'; };
      var it = function (t, a) { return '<button type="button" data-nv="' + a + '" data-id="' + E(id) + '">' + t + '</button>'; };
      return '<section class="nv-box nv-loan" data-loan="' + E(id) + '"><header><h3>' + E(String(l.type || '').replace(/\s*loan$/i, '') + ' loan') + ' <small>' + E(l.acno || '') + '</small>' + newBadge(l) + '</h3>' + pill(s) + '</header>' +
        '<div class="nv-lm"><div><span>' + (io ? 'Principal owed' : 'Outstanding') + '</span><b class="big">' + R(l.outstanding) + '</b></div><div><span>' + (io ? 'Monthly interest' : 'EMI') + '</span><b>' + R(LK.emiOf(l)) + '</b></div><div><span>Next due</span><b>' + (closed ? 'None' : D(l.due)) + '</b></div><div><span>Overdue</span><b class="' + (od ? 'nv-bad' : '') + '">' + (od ? R(od) : 'None') + '</b></div></div>' +
        LK.boxes(l) + '<div class="nv-sp"><span>' + (io ? 'Interest only (byaj), ' + plural(pc, 'month') + ' paid' : n ? pc + ' of ' + n + ' EMIs paid' : '') + '</span><span>' + R(l.paid) + ' received</span></div>' +
        '<dl>' + dd('Loan amount', R(l.principal)) + dd('Disbursed', D(l.disb)) + dd('Interest', E(String(Number(l.rate) || 0)) + '% a month') + dd(io ? 'Ends' : 'Last EMI', io ? 'When repaid' : D(last)) + dd('Security', l.secured === 'yes' || l.secured === true ? 'Mortgaged' : 'Unsecured') + dd('Guarantor', l.gname ? E(l.gname) : 'None') + dd('Charges added', chg ? R(chg) : 'None') + dd('Promise to pay', pm ? E(pm.text) + (pm.left > 0 ? ', ' + R(pm.left) : '') : 'None') + '</dl>' +
        '<div class="nv-row">' + (closed ? btn('No dues certificate', 'cert', id, 'btn-primary', 'cert') : btn('Record payment', 'pay', id, 'btn-primary', 'rupee')) + btn('Schedule', 'sched', id, 'btn-ghost') + btn('Statement', 'stmt', id, 'btn-ghost') + (closed ? '' : btn('Promise to pay', 'promise', id, 'btn-ghost')) +
        '<span class="nv-mw">' + btn('More ' + ic('more', 15), 'menu', id, 'btn-ghost') + '<span class="nv-menu" hidden>' + it('Loan File (booklet)', 'lfile') + it('Welcome letter', 'welcome') + (closed ? '' : it('Certificate', 'cert')) + (od ? it('Default notice', 'notice') : '') + (mayDo('rs') ? it('Restructure / part payment', 'restr') : '') + (closed ? '' : it('Charges and late fees', 'charge')) + (mayDo('open') ? it('Edit loan', 'edit') : '') + (mayDo('del') ? it('Delete loan', 'del') : '') + '</span></span></div></section>';
    }
    function payTable(c) {
      var rows = []; c.loans.forEach(function (l) { (l.payments || []).forEach(function (p, i) { if (p) rows.push({ l: l, p: p, i: i }); }); });
      rows.sort(function (a, b) { return String(b.p.date || '').localeCompare(String(a.p.date || '')); });
      if (!rows.length) return '<p class="nv-none">No payments recorded.</p>';
      return '<div class="nv-tw"><table class="data nv-tb"><thead><tr><th>Date</th><th>Loan</th><th>Mode</th><th>Cheque or reference</th><th class="right">Amount</th><th>Status</th><th></th></tr></thead><tbody>' + rows.map(function (r) {
        var p = r.p, k = E(r.l.id) + '|' + r.i, chq = p.mode === 'Cheque';
        return '<tr><td>' + D(p.date) + '</td><td>' + E(r.l.acno) + '</td><td>' + E(payModeText(p)) + (p.intOnly || p.type === 'Interest' ? ', interest' : p.kind === 'principal' ? ', principal' : '') + '</td><td>' + E(chq ? [p.cheque, p.bank].filter(Boolean).join(', ') : (p.mode === 'Online' ? p.ref || '' : '')) + '</td><td class="right num">' + R(p.amount) + '</td><td>' + (p.status === 'Cleared' ? pill({ k: 'grn', t: 'Cleared' }) : pill({ k: 'amb', t: 'Pending' })) + '</td><td class="right"><span class="nv-acts"><button type="button" class="lnk" data-nv="rcpt" data-id="' + k + '">Receipt</button>' + (chq ? '<button type="button" class="lnk" data-nv="chqok" data-id="' + k + '">' + (p.status === 'Cleared' ? 'Mark pending' : 'Mark cleared') + '</button><button type="button" class="lnk" data-nv="chqnote" data-id="' + k + '">Cheque notice</button>' : '') + '<button type="button" class="lnk del" data-nv="payrm" data-id="' + k + '">Remove</button></span></td></tr>';
      }).join('') + '</tbody></table></div>';
    }
    var openOld = openCustomer;
    openCustomer = function (key) { var r = openOld.apply(this, arguments); custDetail(); return r; };
    var custDetail = safe(function () {
      var host = $('custDetail'), c = buildCustomers().find(function (x) { return x.key === currentCust; }); if (!c || !q('.panel', host)) return;
      if (CKEY !== c.key) { CKEY = c.key; CT = 'loans'; }
      var P = {}, first = q('.panel', host);
      qa('.panel', host).forEach(function (p) { var h = q('h3', p); if (p !== first && h) P[h.textContent.replace(/[\s—].*$/, '').replace(/\(.*$/, '')] = p; });   /* Active, Closed, Payment, Charges, Guarantor, Document */
      var od = c.loans.reduce(function (a, l) { return a + LK.overdueNow(l); }, 0), paid = c.loans.reduce(function (a, l) { return a + (Number(l.paid) || 0); }, 0), out = c.loans.reduce(function (a, l) { return a + (Number(l.outstanding) || 0); }, 0), giv = c.loans.reduce(function (a, l) { return a + (Number(l.principal) || 0); }, 0), act = c.loans.filter(function (l) { return LK.st(l) !== 'Closed'; }), np = c.loans.reduce(function (a, l) { return a + (l.payments || []).length; }, 0), since = c.loans.map(function (l) { return l.disb; }).filter(Boolean).sort()[0];
      var rel = c.relname ? ({ 'daughter of': 'D/o ', 'wife of': 'W/o ' }[c.reltype] || 'S/o ') + c.relname : '';
      var head = el('div', 'nv-box nv-chead', ava(c.name) + '<div class="nv-cn"><h2>' + E(c.name) + '</h2><p>' + E([rel, c.addr].filter(Boolean).join(', ')) + '</p><p>' + E([c.phone || 'No phone on file', c.occupation].filter(Boolean).join(', ')) + '</p></div><div class="nv-row">' + (c.phone ? btn('Copy phone', 'copyph', c.loans[0].id, 'btn-ghost btn-sm', 'phone') + btn('WhatsApp', 'chat', c.loans[0].id, 'btn-ghost btn-sm', 'chat') : '') + (mayDo('open') ? btn('Edit', 'edit', (act[0] || c.loans[0]).id, 'btn-ghost btn-sm', 'edit') : '') + '</div>' +
        facts([['Loans', c.loans.length, act.length + ' active, ' + (c.loans.length - act.length) + ' closed'], ['Outstanding', R(out)], ['Overdue', od ? R(od) : 'None', '', od ? 'nv-bad' : ''], ['Received', R(paid)], ['Loans given', R(giv), since ? 'since ' + D(since) : '']]));
      var T = [['loans', 'Loans', c.loans.length], ['pay', 'Payments', np], ['papers', 'Papers', ''], ['msg', 'Messages', ''], ['prof', 'Profile', '']];
      var bar = el('div', 'nv-tabs', T.map(function (x) { return '<button type="button" role="tab" data-nv="ctab" data-id="' + x[0] + '">' + x[1] + (x[2] !== '' ? '<em>' + x[2] + '</em>' : '<em hidden></em>') + '</button>'; }).join('')); bar.setAttribute('role', 'tablist');
      var pane = function (k, kids) { var d = el('div', 'nv-pane'); d.setAttribute('data-p', k); kids.forEach(function (x) { if (typeof x === 'string') { var t = el('div', '', x); while (t.firstChild) d.appendChild(t.firstChild); } else if (x) d.appendChild(x); }); return d; };
      var old = el('div', 'nv-old'); [P.Active, P.Closed, P.Payment].forEach(function (p) { if (p) old.appendChild(p); }); old.hidden = true;   /* the plain tables stay in the page, behind the cards */
      var ls = c.loans.slice().sort(function (a, b) { return (LK.st(a) === 'Closed') - (LK.st(b) === 'Closed') || LK.lateDays(b) - LK.lateDays(a) || String(b.disb || '').localeCompare(String(a.disb || '')); });
      var acs = {}, ids = {}; c.loans.forEach(function (l) { acs[l.acno] = 1; ids[l.id] = 1; });
      var iss = docRegLoad().filter(function (r) { return r && (ids[r.loanId] || (r.acno && acs[r.acno])); }).slice(-60).reverse();
      var ms = loadWaHist().filter(function (h) { return h && ((h.acno && acs[h.acno]) || (!h.acno && h.phone && String(h.phone).replace(/\D/g, '').slice(-10) === String(c.phone || 'x').replace(/\D/g, '').slice(-10))); }).slice(-60).reverse();
      var grid = q('.cust-grid', first), prof = el('section', 'nv-box', '<header><h3>Personal details</h3></header>'); if (grid) prof.appendChild(grid); else prof.appendChild(el('p', 'nv-none', 'No address, ID or work details saved.'));
      if (c.coname) prof.appendChild(el('p', 'nv-note', 'Co-applicant: ' + E(c.coname)));
      host.innerHTML = '';
      [head, bar, pane('loans', [ls.map(loanCard).join(''), old]), pane('pay', ['<section class="nv-box"><header><h3>Payment history</h3></header>' + payTable(c) + '</section>', P.Charges]),
        pane('papers', [P.Document, '<section class="nv-box"><header><h3>Papers issued</h3></header>' + (iss.length ? '<div class="nv-tw"><table class="data nv-tb"><thead><tr><th>Date</th><th>Paper</th><th>Number</th><th>Loan</th></tr></thead><tbody>' + iss.map(function (r) { return '<tr><td>' + D(r.date) + '</td><td>' + E(r.title || r.kind || r.series || 'Paper') + '</td><td>' + E(r.no || '') + '</td><td>' + E(r.acno || '') + '</td></tr>'; }).join('') + '</tbody></table></div>' : '<p class="nv-none">No numbered papers issued yet.</p>') + '</section>']),
        pane('msg', ['<section class="nv-box"><header><h3>Messages sent</h3></header>' + (ms.length ? '<div class="nv-tw"><table class="data nv-tb"><thead><tr><th>Sent</th><th>Type</th><th>Message</th><th>Status</th></tr></thead><tbody>' + ms.map(function (h) { return '<tr><td>' + E(h.at ? new Date(h.at).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: 'numeric', minute: '2-digit' }) : '') + '</td><td>' + E(h.category || '') + '</td><td class="nv-msg">' + E(h.content || '') + '</td><td>' + E(h.status || '') + '</td></tr>'; }).join('') + '</tbody></table></div>' : '<p class="nv-none">No messages sent to this customer yet.</p>') + '</section>']),
        pane('prof', [prof, P.Guarantor])].forEach(function (x) { host.appendChild(x); });
      showCTab();
    });
    function showCTab() { qa('#custDetail .nv-pane').forEach(function (p) { p.hidden = p.getAttribute('data-p') !== CT; }); qa('#custDetail .nv-tabs button').forEach(function (b) { var on = b.getAttribute('data-id') === CT; b.classList.toggle('on', on); b.setAttribute('aria-selected', on); }); }

    /* ---------- the loan form: the figures stay in view ---------- */
    (function loanForm() {
      var ov = $('loanOverlay'), bar = $('loanSummaryBar'); if (!ov || !bar) return;
      ov.classList.add('nv-form');
      var x = el('dl', 'nv-sum'); x.id = 'nvLoanSum'; bar.appendChild(x);
      var v = function (id) { return Number(($(id) || {}).value) || 0; };
      var draw = safe(function () {
        if (!ov.classList.contains('show')) return;
        var io = $('m_intonly').checked, P = v('m_principal'), n = Math.round(v('m_tenure')), first = ($('m_disb').value && repAddMonths($('m_disb').value, 1)) || '';
        var row = function (t, b, c) { return '<dt>' + t + '</dt><dd' + (c ? ' class="' + c + '"' : '') + '>' + b + '</dd>'; };
        x.innerHTML = row('Loan amount', R(P)) + (v('m_deductions') ? row('Processing', R(v('m_deductions'))) : '') + row('Given to customer', R(v('m_remaining')), 'k') + row('Interest a month', R(P * v('m_rate') / 100)) + (io ? row('Principal', 'Paid back any time') : row('Total interest', R(v('m_tint'))) + row('EMIs', n || '—')) + row('First due', D(first)) + (io || !n || !first ? '' : row('Last due', D(repAddMonths(first, n - 1)))) + row('Next due', D($('m_due').value));
      });
      ['input', 'change', 'click'].forEach(function (e) { ov.addEventListener(e, function () { setTimeout(draw, 0); }); });
      new MutationObserver(function () { setTimeout(draw, 0); }).observe(ov, { attributes: true, attributeFilter: ['class'] });
    })();

    /* ---------- Payments ---------- */
    var PT = 'rec', KIND = null;
    (function payPage() {
      var sec = $('sec-pay'), rec = q('.pay-panel', sec), chg = q('.chg-panel', sec), reg = qa('.panel', sec)[2];
      reg.classList.add('nv-reg');
      var tb = el('div', 'nv-tabs nv-ptabs', [['rec', 'Record'], ['chg', 'Charges and late fees'], ['reg', 'Registers']].map(function (x) { return '<button type="button" role="tab" data-nv="ptab" data-id="' + x[0] + '">' + x[1] + '</button>'; }).join('') + '<span class="nv-sp1"></span>' + btn('Bulk entry', 'bulk') + btn('Import bank statement', 'bank')); tb.setAttribute('role', 'tablist');
      sec.insertBefore(tb, sec.firstChild);
      var wrap = el('div', 'nv-pay'), slot = el('div', 'nv-slot'); slot.id = 'nvPaySlot'; sec.insertBefore(wrap, rec); wrap.appendChild(slot); slot.appendChild(rec);
      var side = el('div'); side.id = 'nvPaySide'; wrap.appendChild(side);
      var cw = el('div', 'nv-chgw'); sec.insertBefore(cw, chg); cw.appendChild(chg); var cs = el('div'); cs.id = 'nvChgSide'; cw.appendChild(cs);
      /* mode of payment as buttons; the two old boxes stay behind them and still hold the answer */
      var mode = $('payb_mode'), via = $('payb_via'), chips = el('div', 'nv-chips'); chips.id = 'nvModes';
      chips.innerHTML = ['Cash', 'UPI', 'NEFT', 'RTGS', 'IMPS', 'Cheque'].map(function (m) { return '<button type="button" data-nv="mode" data-id="' + m + '">' + m + '</button>'; }).join('');
      mode.parentNode.appendChild(chips); mode.classList.add('nv-behind'); via.parentNode.classList.add('nv-behind');
      var qk = el('div', 'nv-quick'); qk.id = 'nvQuick'; $('payb_amt').closest('.pay-row').insertAdjacentElement('afterend', qk);
      var af = el('div', 'nv-after', '<h4>After this payment</h4><div id="nvAfter"></div>'); q('.pay-actions', rec).insertAdjacentElement('beforebegin', af);
      ['input', 'change', 'click'].forEach(function (e) { rec.addEventListener(e, function () { setTimeout(payDraw, 0); }); });
      $('payb_loan').addEventListener('change', function () { var l = find(this.value); if (l && !$('payb_amt').value) $('payb_amt').value = sugg(l) || ''; });
    })();
    function sugg(l) { var od = LK.overdueNow(l), out = Number(l.outstanding) || 0; if (LK.st(l) === 'Closed') return 0; return Math.round(od || (l.interestOnly ? LK.emiOf(l) : Math.min(LK.emiOf(l), out))); }
    function formPay() { var g = function (i) { return ($(i) || {}).value || ''; }, m = g('payb_mode'), p = { date: g('payb_date') || todayISO(), mode: m, amount: Number(g('payb_amt')) || 0, status: m === 'Cheque' ? g('payb_status') : 'Cleared' }; if ($('payb_intonly').checked) { p.intOnly = true; p.type = 'Interest'; } else if ($('payb_principal').checked) p.kind = 'principal'; return p; }
    var payDraw = safe(function () {
      var l = find($('payb_loan').value), m = $('payb_mode').value, now = m === 'Online' ? $('payb_via').value : m, amt = Number($('payb_amt').value) || 0;
      qa('#nvModes button').forEach(function (b) { b.classList.toggle('on', b.getAttribute('data-id') === now); b.setAttribute('aria-pressed', b.classList.contains('on')); });
      var Q = $('nvQuick'); if (!l) { Q.innerHTML = ''; $('nvAfter').innerHTML = '<p class="lk-none">Choose a borrower.</p>'; return; }
      var od = LK.overdueNow(l), e = LK.emiOf(l), out = Number(l.outstanding) || 0, mi = monthlyInterestOf(l), opts = [];
      if (LK.st(l) !== 'Closed') { if (od) opts.push(['All overdue', od]); opts.push([l.interestOnly ? 'One month' : 'One EMI', l.interestOnly ? e : Math.min(e, out)]); if (l.interestOnly || out > e) opts.push([l.interestOnly ? 'Two months' : 'Two EMIs', l.interestOnly ? e * 2 : Math.min(e * 2, out)]); if (!l.interestOnly && mi > 0) opts.push(['Interest only', mi, 'int']); }
      Q.innerHTML = '<div class="nv-due"><span>' + E(LK.state(l).t) + (LK.lateDays(l) ? ' by ' + plural(LK.lateDays(l), 'day') : l.due && LK.st(l) !== 'Closed' ? ', ' + D(l.due) : '') + '</span><b>' + (LK.st(l) === 'Closed' ? 'Fully paid' : R(od || Math.min(e, l.interestOnly ? e : out)) + ' due') + '</b></div><div class="nv-chips">' + opts.filter(function (o, i, a) { return o[1] > 0 && (o[2] || a.findIndex(function (z) { return z[1] === o[1]; }) === i); }).map(function (o) { var on = Math.round(o[1]) === Math.round(amt) && !!o[2] === $('payb_intonly').checked; return '<button type="button" class="' + (on ? 'on' : '') + '" data-nv="amt" data-id="' + Math.round(o[1]) + (o[2] ? '|int' : '') + '">' + o[0] + ' ' + R(o[1]) + '</button>'; }).join('') + '</div>';
      $('nvAfter').innerHTML = LK.afterHTML(l, formPay());
    });
    var paySide = safe(function () {
      var rows = payAllRows(), t = todayISO(), td = rows.filter(function (r) { return r.date === t && r.status === 'Cleared'; }), sum = function (f) { return td.filter(f).reduce(function (a, r) { return a + r.amount; }, 0); }, pend = rows.filter(function (r) { return r.status === 'Pending'; });
      $('nvPaySide').innerHTML = facts([['Received today', R(sum(function () { return true; })), plural(td.length, 'payment')], ['Cash', R(sum(function (r) { return r.mode === 'Cash'; }))], ['Online', R(sum(function (r) { return r.mode === 'Online'; }))], ['Cheque', R(sum(function (r) { return r.mode === 'Cheque'; })), pend.length ? plural(pend.length, 'cheque') + ' pending' : '']]) +
        '<section class="nv-box"><header><h3>Recent payments</h3><button type="button" class="lnk" data-nv="register">Payments register</button></header>' + (rows.length ? '<div class="nv-tw"><table class="data nv-tb"><thead><tr><th>Date</th><th>Customer</th><th>Mode</th><th class="right">Amount</th><th></th></tr></thead><tbody>' + rows.slice(0, 14).map(function (r) { var k = E(r.loanId) + '|' + r.idx; return '<tr><td>' + D(r.date) + '</td><td><b>' + E(r.name) + '</b><i class="nv-sub">' + E(r.acno) + '</i></td><td>' + E(r.mode === 'Online' && r.via ? r.via : r.mode) + (r.status === 'Pending' ? ' ' + pill({ k: 'amb', t: 'Pending' }) : '') + '</td><td class="right num">' + R(r.amount) + '</td><td class="right"><span class="nv-acts"><button type="button" class="lnk" data-nv="rcpt" data-id="' + k + '">Receipt</button><button type="button" class="lnk del" data-nv="payrm" data-id="' + k + '">Remove</button></span></td></tr>'; }).join('') + '</tbody></table></div>' : '<p class="nv-none">No payments recorded yet.</p>') + '</section>';
      var ch = acBuckets().toCharge;
      $('nvChgSide').innerHTML = '<section class="nv-box"><header><h3>Late fees to add</h3><button type="button" class="lnk" data-nv="chgreg">Charges register</button></header>' + (ch.length ? '<div class="nv-pick">' + ch.map(function (x) { return '<button type="button" data-nv="charge" data-id="' + E(x.id) + '">' + ava(x.name) + '<span><b>' + E(x.name) + '</b><i>' + E(x.acno) + ', ' + E(x.sub) + '</i></span>' + ic('plus', 15) + '</button>'; }).join('') + '</div>' : '<p class="nv-none">All late fees are added.</p>') + '</section>';
    });
    function payTab(t) { PT = t; var s = $('sec-pay'); s.setAttribute('data-pt', t); qa('.nv-ptabs [data-nv="ptab"]').forEach(function (b) { var on = b.getAttribute('data-id') === t; b.classList.toggle('on', on); b.setAttribute('aria-selected', on); }); payDraw(); paySide(); }
    var regOld = renderPayReg; renderPayReg = function () { var r = regOld.apply(this, arguments); paySide(); payDraw(); return r; };
    var tabOld = renderPayTab; renderPayTab = function () { var r = tabOld.apply(this, arguments); paySide(); payDraw(); return r; };
    var chOld = window.acOpenCharges; window.acOpenCharges = function () { PT = 'chg'; var r = chOld.apply(this, arguments); payTab('chg'); return r; };

    /* the same payment form, lifted into a side panel so any page can record a payment */
    var DR = null;
    function openPay(id) {
      var l = id ? find(id) : null, sec = q('.section.active');
      if (sec && sec.id === 'sec-pay') { payTab('rec'); if (l) pickPay(l); return; }
      renderPayTab();
      if (!DR) { DR = el('div', 'overlay nv-draw', '<div class="nv-dp" role="dialog" aria-modal="true" aria-label="Record a payment"><header><h3>Record a payment</h3><button type="button" class="nv-ib" aria-label="Close" data-nv="closepay">' + ic('x', 16) + '</button></header><div class="nv-db"></div></div>'); document.body.appendChild(DR); DR.addEventListener('mousedown', function (e) { if (e.target === DR) closePay(); }); }
      q('.nv-db', DR).appendChild(q('.pay-panel')); DR.classList.add('show');
      pickPay(l);
      setTimeout(function () { var f = l ? $('payb_amt') : $('payb_search'); if (f) f.focus(); }, 30);
    }
    function closePay() { if (!DR || !DR.classList.contains('show')) return; DR.classList.remove('show'); $('nvPaySlot').appendChild(q('.pay-panel')); $('payb_amt').value = ''; $('payb_intonly').checked = false; $('payb_principal').checked = false; }
    function pickPay(l) { $('payb_search').value = ''; refreshPayLoanDropdown(); $('payb_loan').value = l ? l.id : ''; $('payb_amt').value = l ? (sugg(l) || '') : ''; $('payb_date').value = todayISO(); $('payb_intonly').checked = false; $('payb_principal').checked = false; if (l) payLoanPicked(); else payPrincipalUI(); payDraw(); }
    var recOld = recordPayTab;
    recordPayTab = function () {
      var id = $('payb_loan').value, l = find(id), n = l ? (l.payments || []).length : 0, r = recOld.apply(this, arguments);
      try { l = find(id); if (l && (l.payments || []).length > n && DR && DR.classList.contains('show')) { if ($('payb_rapid').checked) { payDraw(); } else closePay(); var a = q('.section.active'); if (a && a.id === 'sec-dash') renderDash(); else if (a && a.id === 'sec-cust') renderLoans(); } drawCounts(); } catch (e) {}
      return r;
    };
    document.addEventListener('keydown', function (e) { if (e.key !== 'Escape') return; if (closeMenus()) return; if (DR && DR.classList.contains('show') && !qa('.overlay.show').some(function (o) { return o !== DR; })) closePay(); });

    /* ---------- Reports: the same 14, in a list at the side ---------- */
    (function reports() {
      var seg = $('repseg'), sec = $('sec-reports'), g = [['Money in', ['collection', 'cashbook', 'cheque', 'online']], ['Loans', ['overdue', 'status', 'schedule', 'statement', 'check']], ['Accounts', ['interest', 'pnl', 'efficiency', 'gst', 'docs']]], n = 0;
      g.forEach(function (x) { var h = el('h4', '', x[0]); h.style.order = n++; seg.appendChild(h); x[1].forEach(function (k) { var b = q('[data-r="' + k + '"]', seg); if (b) b.style.order = n++; }); });
      sec.classList.add('nv-rep');
    })();

    /* ---------- Papers: the form on the left, the live paper on the right ---------- */
    var noticeLive = safe(function () {
      var f = $('nvNotice'); if (!f || !$('sec-defaults').classList.contains('active')) return;
      if (!String($('dnName').value || '').trim()) { f.hidden = true; $('nvNoticeNone').hidden = false; return; }
      f.hidden = false; $('nvNoticeNone').hidden = true;
      var h = window.dnLiveHTML(); if (f._h !== h) { f._h = h; f.srcdoc = h; }
    });
    var pickOld = window.defPickBorrower; window.defPickBorrower = function () { var r = pickOld.apply(this, arguments); noticeLive(); return r; };
    (function papers() {
      var sec = $('sec-defaults'), ps = qa('.panel', sec), left = el('div', 'nv-dl'), right = el('div', 'nv-dr', '<div class="nv-paper"><p class="nv-none" id="nvNoticeNone">Choose a borrower to see the notice here.</p><iframe id="nvNotice" title="Notice preview" hidden></iframe></div>');
      sec.classList.add('nv-doc'); sec.insertBefore(left, ps[0]); Array.prototype.slice.call(sec.children).forEach(function (p) { if (p !== left) left.appendChild(p); }); sec.appendChild(right);
      var t = null, soon = function () { clearTimeout(t); t = setTimeout(noticeLive, 180); };
      ['input', 'change', 'click'].forEach(function (e) { left.addEventListener(e, soon); });
      $('nvNotice').addEventListener('load', function () { try { var d = this.contentDocument; this.style.height = Math.max(780, d.documentElement.scrollHeight + 4) + 'px'; } catch (e) {} });
      /* Loan file: choose a loan, see its booklet, open it to print or send */
      var lf = el('section', 'section nv-lfile', '<div class="nv-box"><header><h3>Loan file</h3></header><div class="fg"><label for="nvLf">Customer and loan</label><select id="nvLf"></select></div><div id="nvLfInfo"></div></div><div class="nv-paper"><p class="nv-none" id="nvLfNone">Choose a loan to see its booklet here.</p><iframe id="nvLfFrame" title="Loan file booklet" hidden></iframe></div>');
      lf.id = 'sec-loanfile'; sec.parentNode.insertBefore(lf, sec.nextSibling); $('nvLf').addEventListener('change', fileDraw);
      ['cert', 'hpfile', 'proposal'].forEach(function (k) { $('sec-' + k).classList.add('nv-side'); });
    })();

    function fileDraw() {
      var s = $('nvLf'), cur = s.value; s.innerHTML = '<option value="">— Select a borrower —</option>' + loans.slice().sort(byName).map(function (l) { return '<option value="' + E(l.id) + '">' + E(plainName(l.name)) + ' (' + E(l.acno) + ')</option>'; }).join(''); s.value = cur;
      var l = find(s.value), f = $('nvLfFrame'); $('nvLfNone').hidden = !!l; f.hidden = !l; if (!l) { $('nvLfInfo').innerHTML = ''; f._h = ''; return; }
      var miss = [['Address', l.addr], ['Father or husband', l.relname], ['Guarantor', l.gname], ['Aadhaar or other ID', l.idproof || (l.ids && l.ids.length)], ['Property details', !l.secured || l.propdesc || l.propaddr]].filter(function (x) { return !x[1]; }).map(function (x) { return x[0]; });
      $('nvLfInfo').innerHTML = facts([['Loan amount', R(l.principal)], [l.interestOnly ? 'Monthly interest' : 'EMI', R(LK.emiOf(l))], ['Disbursed', D(l.disb)]]) + (miss.length ? '<p class="nv-note">Not saved on this loan, so left blank in the booklet: ' + E(miss.join(', ')) + '.</p>' : '') + '<div class="nv-row">' + btn('Open to print or send', 'lfile', l.id, 'btn-primary', 'print') + btn('Welcome letter', 'welcome', l.id, 'btn-ghost') + (mayDo('open') ? btn('Edit loan', 'edit', l.id, 'btn-ghost') : '') + '</div>';
      var h = window.loanFileHTML(l.id); if (f._h !== h) { f._h = h; f.srcdoc = h; }
    }

    /* ---------- Sign-in ---------- */
    (function login() {
      var b = q('.auth-brand'), s = q('.auth-sec'); if (!b || !s) return;
      b.appendChild(el('ul', 'nv-lpts', '<li>' + ic('lock') + 'Password protected</li><li>' + ic('cloud') + 'Saved in your private cloud</li><li>' + ic('check') + 'Every change is logged</li>'));
      s.classList.add('nv-behind');
    })();

    /* ---------- menus and buttons ---------- */
    function closeMenus() { var any = false; qa('.nv-menu').forEach(function (m) { if (!m.hidden) { m.hidden = true; any = true; } }); return any; }
    function copy(t) { var ok = function () { toast(t + ' copied'); }; try { navigator.clipboard.writeText(t).then(ok, function () { toast(t, 5000); }); } catch (e) { toast(t, 5000); } }
    function remind(l) { waSend(l.phone, applyVars(LK.st(l) === 'Overdue' ? TPL.overdue : TPL.reminder, l, {})); }
    function printWork() {
      var B = acBuckets()[WORK] || [], name = WK.filter(function (x) { return x[0] === WORK; })[0][1], tot = B.reduce(function (a, x) { return a + (Number(x.amt) || 0); }, 0); if (!B.length) { toast('Nothing to print'); return; }
      printReport('Collection List', name + ', ' + fmtDate(todayISO()), [['Customers', String(B.length)], ['Total', inr(tot)]], '<table><thead><tr><th>Customer</th><th>A/C No.</th><th>Phone</th><th>Address</th><th>Details</th><th class="r">Amount</th></tr></thead><tbody>' + B.map(function (x) { var l = find(x.id) || {}; return '<tr><td>' + E(x.name) + '</td><td>' + E(x.acno) + '</td><td>' + E(l.phone || '') + '</td><td>' + E(l.addr || '') + '</td><td>' + E(x.sub || (x.p ? x.p.text : '')) + '</td><td class="r">' + inr(x.amt) + '</td></tr>'; }).join('') + '</tbody></table>', 'Collection_List_' + todayISO());
    }
    function meMenu(at) {
      var m = $('nvMe'); if (!m) { m = el('span', 'nv-menu'); m.id = 'nvMe'; m.hidden = true; at.parentNode.appendChild(m); }
      var adm = !currentUser || currentUser.role === 'admin', lk = $('lockTopBtn'), it = function (t, a) { return '<button type="button" data-nv="' + a + '">' + t + '</button>'; };
      m.innerHTML = (adm ? it('Settings', 'settings') + it('Users and passwords', 'team') + it('Activity log', 'log') : '') + it('Refresh data', 'refresh') + it('Cloud sign in or out', 'cloud') + (lk && lk.style.display !== 'none' ? it('Lock the app', 'lock') : '');
      m.hidden = false;
    }
    var ACT = {
      'new': function () { openLoan(); }, pay: function (id) { openPay(id); }, closepay: closePay, me: function (id, b) { meMenu(b); },
      work: function (id) { WORK = id; WMORE = false; home(); }, wmore: function () { WMORE = true; home(); }, graph: function (id) { GRAPH = id; home(); }, rep: function (id) { go('reports'); setReportView(id); }, log: function () { go('backup'); admTab('maint'); }, printwork: printWork,
      open: function (id) { acOpenBorrower(id); }, copyph: function (id) { copy(find(id).phone); }, wa: function (id) { remind(find(id)); }, chat: function (id) { var d = intlPhone(find(id).phone); if (d) window.open('https://wa.me/' + d, '_blank'); }, promise: function (id) { promiseOpen(id); },
      chqok: function (id) { var x = id.split('|'); payToggle(x[0], +x[1]); again(); }, chqnote: function (id) { var x = id.split('|'); chequeNotice(x[0], +x[1]); }, rcpt: function (id) { var x = id.split('|'); printPayReceipt(x[0], +x[1]); }, payrm: function (id) { var x = id.split('|'); payRemove(x[0], +x[1]); again(); }, register: function () { acOpenCheques0(); }, chgreg: function () { openChargeRegister(); }, charge: function (id) { acOpenCharges(id); },
      flt: function (id) { var a = q('.section.active'); CF = id; if (!a || a.id !== 'sec-cust') { $('globalSearch').value = ''; go('cust'); } else renderCustomers(); }, ctab: function (id) { CT = id; showCTab(); },
      menu: function (id, b) { var m = b.nextElementSibling, was = m.hidden; closeMenus(); m.hidden = !was; }, sched: function (id) { openSchedule(id); }, stmt: function (id) { go('reports'); setReportView('statement'); $('stLoan').value = String(id); repStatementFill(); }, cert: function (id) { certFromLoan(id); }, lfile: function (id) { openLoanFile(id); }, welcome: function (id) { openWelcomeLetter(id); }, notice: function (id) { go('defaults'); defPickBorrower(id); noticeLive(); }, restr: function (id) { openRestructure(id); }, edit: function (id) { openLoan(id); }, del: function (id) { delLoan(id); },
      ptab: function (id) { payTab(id); }, bulk: function () { openBulkEntry(); }, bank: function () { openBankImport(); },
      mode: function (id) { var o = ['UPI', 'NEFT', 'RTGS', 'IMPS'].indexOf(id) >= 0; $('payb_mode').value = o ? 'Online' : id; if (o) $('payb_via').value = id; payTabModeUI(); }, amt: function (id) { var x = id.split('|'); $('payb_intonly').checked = false; $('payb_principal').checked = false; $('payb_amt').value = x[0]; if (x[1]) $('payb_intonly').checked = true; },
      settings: function () { go('backup'); }, team: function () { go('backup'); admTab('security'); }, refresh: function () { manualRefresh(); }, cloud: function () { cloudStatusClick(); }, lock: function () { lockNow(); }
    };
    function acOpenCheques0() { if (!$('sec-pay').classList.contains('active')) go('pay'); openPayRegister(); }
    function again() { var a = q('.section.active'); if (!a) return; if (a.id === 'sec-dash') renderDash(); else if (a.id === 'sec-cust') renderLoans(); }
    document.addEventListener('click', function (e) {
      var b = e.target.closest && e.target.closest('[data-nv]'), a = b && b.getAttribute('data-nv');
      if (a !== 'menu' && !(b && b.closest('.nv-menu'))) closeMenus();
      if (!b || !ACT[a]) return;
      if (b.closest('.nv-menu')) closeMenus();
      try { ACT[a](b.getAttribute('data-id'), b); } catch (x) { try { reportError('desktop-look:' + a, x && x.message, x && x.stack); } catch (y) {} toast('Could not do that. It is noted in Settings, Maintenance.'); }
      if (a === 'mode' || a === 'amt') payDraw();
    });
    document.addEventListener('keydown', function (e) { if (e.key === 'Enter' && e.target.classList && e.target.classList.contains('cl-card')) e.target.click(); });
    /* the app may already have drawn its first screen */
    document.body.setAttribute('data-nvsec', 'dash'); $('pageTitle').textContent = 'Home';
    $('pageCrumb').textContent = new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
    if ($('kpiRow').children.length) home();
    payTab('rec');
  })();
