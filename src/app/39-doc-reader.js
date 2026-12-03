  /* ===================== Document reader (runs on this computer) =====================
     Reads the borrower's papers for the credit appraisal WITHOUT sending them
     anywhere: bank statements, ITR-V acknowledgements and salary slips that are
     real (text) PDFs — the kind downloaded from net banking or the income-tax
     portal. Scanned copies and phone photos have no text inside, so they are
     recognised as such and left for typing by hand.

     PDF text is pulled out with pdf.js (src/vendor/pdfjs, Apache-2.0), loaded
     only when first needed, run on the main thread (the app's security policy
     allows no web workers) and with eval disabled — the documented hardening
     for untrusted PDFs.

     Every figure goes to a review list first; nothing changes until the owner
     applies it. The bank statement's running balance is re-added line by line:
     a statement that has been edited usually stops adding up. */
  (function () {
    var MON = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12 };
    function _pad(n) { return (n < 10 ? '0' : '') + n; }
    function _iso(y, m, d) {
      y = Number(y); m = Number(m); d = Number(d);
      if (y < 100) y += 2000;
      if (!(y >= 2000 && y <= 2100 && m >= 1 && m <= 12 && d >= 1 && d <= 31)) return null;
      return y + '-' + _pad(m) + '-' + _pad(d);
    }
    /* a date at (or near) the start of a line; Indian statements are day-first */
    var DATE_RES = [
      { re: /(?:^|\s)(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2,4})(?=\s|$)/, f: function (m) { return _iso(m[3], m[2], m[1]); } },
      { re: /(?:^|\s)(\d{1,2})[\s\-\/]([A-Za-z]{3,9})[\s\-\/,']*(\d{2,4})(?=\s|$)/, f: function (m) { var k = MON[m[2].toLowerCase().slice(0, m[2].length > 4 ? 4 : 3)] || MON[m[2].toLowerCase().slice(0, 3)]; return k ? _iso(m[3], k, m[1]) : null; } },
      { re: /(?:^|\s)(\d{4})-(\d{2})-(\d{2})(?=\s|$)/, f: function (m) { return _iso(m[1], m[2], m[3]); } }
    ];
    function drLeadDate(line) {
      var head = String(line || '').slice(0, 26);
      for (var i = 0; i < DATE_RES.length; i++) {
        var m = head.match(DATE_RES[i].re);
        if (m) { var v = DATE_RES[i].f(m); if (v) return { iso: v, text: m[0] }; }
      }
      return null;
    }
    /* money with paise (statements always print .00); optional Cr/Dr after it */
    var AMT_RE = /(?:^|[^\d.,])(-?\d{1,3}(?:,\d{2,3})*\.\d{2}|-?\d+\.\d{2})(\s*(?:Cr|CR|Dr|DR)\b)?/g;
    function drAmounts(line) {
      var out = [], str = String(line || ''), m; AMT_RE.lastIndex = 0;
      for (m = AMT_RE.exec(str); m; m = AMT_RE.exec(str)) {
        var v = Number(m[1].replace(/,/g, ''));
        if (m[2] && /dr/i.test(m[2])) v = -Math.abs(v);
        out.push(v);
      }
      return out;
    }
    /* plain rupee figures on slips / ITR-V: 32,000  or 410000  or 32,000.00 */
    function drRupees(line) {
      var out = [], str = String(line || ''), re = /(?:^|[^\d.,])(\d{1,3}(?:,\d{2,3})+(?:\.\d{1,2})?|\d{3,9}(?:\.\d{1,2})?)(?![\d,])/g, m;
      for (m = re.exec(str); m; m = re.exec(str)) out.push(Number(m[1].replace(/,/g, '')));
      return out;
    }

    var RET_RE = /\b(rtn|retn|return(ed)?|bounce[ds]?|dishono?u?red|insuff(icient)?|funds?\s*insuff|i\/?w\s*ret|inward\s*ret|chq\s*ret|unpaid|rejected)\b/i;
    var CHG_RE = /\b(chg|chgs|charges?|fee|gst|penal(ty)?)\b/i;
    var EMI_RE = /\b(nach|ecs|ach|emi|loan|mandate|si|standing\s*instr|auto\s*debit|e-?mandate)\b/i;
    var SELF_RE = /\b(self|own\s*a\/?c|sweep|reversal|refund|rev\b)/i;
    var CASH_RE = /\b(cash|cdm|by\s*cash|csh)\b/i;
    var SAL_RE = /\b(sal|salary|payroll)\b/i;
    var STOP_RE = /(closing\s*balance|statement\s*summary|total\s*(debits?|credits?|withdrawals?|deposits?)|^\s*total\b|page\s*\d+\s*(of|\/)\s*\d+|this\s*is\s*a\s*computer)/i;
    var BANKS = ['State Bank of India', 'HDFC Bank', 'ICICI Bank', 'Axis Bank', 'Punjab National Bank', 'Bank of Baroda', 'Canara Bank', 'Union Bank of India',
      'Bank of India', 'Kotak Mahindra', 'IndusInd', 'Yes Bank', 'IDBI', 'Central Bank of India', 'Indian Bank', 'UCO Bank', 'Federal Bank', 'IDFC FIRST',
      'AU Small Finance', 'Bank of Maharashtra', 'Indian Overseas Bank', 'Punjab & Sind', 'Bandhan', 'RBL', 'Equitas', 'Ujjivan', 'Airtel Payments', 'Paytm Payments', 'India Post Payments'];

    /* ---- bank statement: lines of text in reading order -> figures ---- */
    function drParseBank(lines, opts) {
      opts = opts || {};
      var res = { kind: 'bank', bank: '', holder: '', txns: [], warnings: [] };
      var head = [], cur = null, stop = false, opening = null, raw = [];
      var flush = function () { if (cur) { raw.push(cur); cur = null; } };
      (lines || []).forEach(function (ln) {
        var s = String(ln || '').replace(/\s+/g, ' ').trim(); if (!s) return;
        if (/opening\s*balance|balance\s*b\/?f|brought\s*forward/i.test(s) && !drLeadDate(s)) {
          var oa = drAmounts(s); if (oa.length) opening = oa[oa.length - 1]; return;
        }
        var d = drLeadDate(s);
        if (d) {
          flush(); stop = false;
          if (/opening\s*balance|balance\s*b\/?f|brought\s*forward/i.test(s)) { var ob = drAmounts(s); if (ob.length) opening = ob[ob.length - 1]; return; }
          cur = { date: d.iso, text: s.replace(d.text, ' '), amts: drAmounts(s.replace(d.text, ' ')) };
          return;
        }
        if (!raw.length && !cur) { head.push(s); return; }
        if (STOP_RE.test(s)) { flush(); stop = true; return; }
        if (cur && !stop) {
          cur.text += ' ' + s;
          if (cur.amts.length < 2) cur.amts = cur.amts.concat(drAmounts(s));
        }
      });
      flush();
      var txns = raw.filter(function (t) { return t.amts.length >= 2; }).map(function (t) {
        var a = t.amts.slice(), bal = a.pop(), amt = 0;
        for (var i = a.length - 1; i >= 0; i--) { if (Math.abs(a[i]) > 0.004) { amt = Math.abs(a[i]); break; } }
        var desc = t.text.replace(AMT_RE, ' ').replace(/\s+/g, ' ').trim();
        return { date: t.date, desc: desc, amt: amt, bal: bal, dir: '' };
      });
      // newest-first statements: put them in date order
      var up = 0, down = 0;
      for (var i = 1; i < txns.length; i++) { if (txns[i].date > txns[i - 1].date) up++; else if (txns[i].date < txns[i - 1].date) down++; }
      if (down > up) txns.reverse();
      // running-balance check decides each line's direction
      var prev = opening, breaks = 0, checked = 0;
      txns.forEach(function (t) {
        if (prev != null) {
          checked++;
          var diff = Math.round((t.bal - prev) * 100) / 100;
          if (Math.abs(diff - t.amt) <= 0.011) t.dir = 'cr';
          else if (Math.abs(diff + t.amt) <= 0.011) t.dir = 'dr';
          else { breaks++; t.dir = /\b(cr|by|credit|deposit|neft\s*cr|imps\s*cr|upi\s*cr)\b/i.test(t.desc) ? 'cr' : 'dr'; t.broken = true; }
        } else {
          t.dir = /\b(cr|by|credit|deposit|salary)\b/i.test(t.desc) ? 'cr' : (/\b(dr|to|debit|withdrawal|atm|pos)\b/i.test(t.desc) ? 'dr' : '');
        }
        prev = t.bal;
      });
      res.txns = txns; res.breaks = breaks; res.checked = checked;
      var headTxt = head.join(' \n ');
      for (var b = 0; b < BANKS.length; b++) { if (new RegExp(BANKS[b].replace(/[&]/g, '\\&'), 'i').test(headTxt)) { res.bank = BANKS[b]; break; } }
      if (!res.bank && /\bSBI\b/.test(headTxt)) res.bank = 'State Bank of India';
      head.some(function (h) {
        var hm = h.match(/(?:account\s*holder(?:'s)?\s*name|account\s*name|a\/?c\s*name|customer\s*name|holder\s*name|^\s*name)\s*[:\-]?\s*(.+)$/i);
        if (!hm) return false;
        var v = hm[1].split(/\s{2,}|\b(?:account|a\/c|branch|address|cif|customer\s*id|date|ifsc)\b/i)[0].replace(/[^A-Za-z .]/g, ' ').replace(/\s+/g, ' ').trim();
        if (v.length < 3) return false;
        res.holder = v; return true;
      });

      if (!txns.length) { res.warnings.push({ lvl: 'bad', text: 'No transactions could be read from this statement.' }); return res; }
      res.from = txns[0].date; res.to = txns[txns.length - 1].date;
      // look at the latest 6 months only
      var last = res.to, cut = (function () { var y = +last.slice(0, 4), m = +last.slice(5, 7) - 5; while (m < 1) { m += 12; y--; } return y + '-' + _pad(m) + '-01'; })();
      var recent = txns.filter(function (t) { return t.date >= cut; });
      var months = {}; recent.forEach(function (t) { months[t.date.slice(0, 7)] = 1; });
      var mList = Object.keys(months).sort(); res.months = mList.length;

      // closing balance on the 5th, 15th and 25th of each month
      var closeOn = function (iso) {
        var v = null;
        for (var k = 0; k < txns.length && txns[k].date <= iso; k++) v = txns[k].bal;
        if (v == null && opening != null && txns.length && iso >= (txns[0].date.slice(0, 8) + '01')) v = opening;
        return v;
      };
      var samples = [], fifth = [];
      mList.forEach(function (ym) {
        [5, 15, 25].forEach(function (d) {
          var iso = ym + '-' + _pad(d);
          if (iso > res.to) return;
          var v = closeOn(iso); if (v == null) return;
          samples.push(v); if (d === 5) fifth.push(v);
        });
      });
      res.abb = samples.length ? Math.round(samples.reduce(function (a, x) { return a + x; }, 0) / samples.length) : 0;
      res.minBal = fifth.length ? Math.round(Math.min.apply(null, fifth)) : 0;

      var cr = recent.filter(function (t) { return t.dir === 'cr'; });
      var dr = recent.filter(function (t) { return t.dir === 'dr'; });
      var counted = cr.filter(function (t) { return !SELF_RE.test(t.desc) && !RET_RE.test(t.desc); });
      var nM = Math.max(1, mList.length);
      res.credits = Math.round(counted.reduce(function (a, t) { return a + t.amt; }, 0) / nM);
      var cash = counted.filter(function (t) { return CASH_RE.test(t.desc); }).reduce(function (a, t) { return a + t.amt; }, 0);
      res.cashShare = res.credits ? cash / (res.credits * nM) : 0;
      var sal = counted.filter(function (t) { return SAL_RE.test(t.desc); });
      var salM = {}; sal.forEach(function (t) { salM[t.date.slice(0, 7)] = (salM[t.date.slice(0, 7)] || 0) + t.amt; });
      var salV = Object.keys(salM).map(function (k) { return salM[k]; });
      res.salary = salV.length ? Math.round(salV.reduce(function (a, x) { return a + x; }, 0) / salV.length) : 0;
      res.salaryMonths = salV.length;

      // the same debit by NACH / ECS / mandate in 2+ different months is an EMI
      var groups = [];
      dr.forEach(function (t) {
        if (!EMI_RE.test(t.desc) || RET_RE.test(t.desc) || CHG_RE.test(t.desc) || t.amt < 300) return;
        var g = groups.find(function (x) { return Math.abs(x.amt - t.amt) <= Math.max(1, x.amt * 0.01); });
        if (!g) { g = { amt: t.amt, months: {}, desc: t.desc.slice(0, 40) }; groups.push(g); }
        g.months[t.date.slice(0, 7)] = 1;
      });
      res.emis = groups.filter(function (g) { return Object.keys(g.months).length >= 2; })
        .map(function (g) { return { amt: Math.round(g.amt), months: Object.keys(g.months).length, desc: g.desc }; });
      res.emiTotal = res.emis.reduce(function (a, g) { return a + g.amt; }, 0);

      // returned cheques / ECS: count the return entries, or the charges if a bank prints only those
      var rets = recent.filter(function (t) { return RET_RE.test(t.desc) && !CHG_RE.test(t.desc); });
      var retChg = recent.filter(function (t) { return RET_RE.test(t.desc) && CHG_RE.test(t.desc); });
      res.bounces = rets.length || retChg.length;

      /* ---- what the owner should know about this statement ---- */
      var W = function (lvl, text) { res.warnings.push({ lvl: lvl, text: text }); };
      if (txns.length < 8 || (checked && breaks / checked > 0.15)) W('bad', 'This statement’s layout could not be read reliably. Check every figure, or type them in.');
      else if (breaks) W('bad', 'Running balance does not add up on ' + breaks + ' line' + (breaks > 1 ? 's' : '') + '. The statement may have been edited — verify it in net banking.');
      if (mList.length < 6) W('warn', 'Statement covers ' + mList.length + ' month' + (mList.length === 1 ? '' : 's') + '. Banks ask for at least 6.');
      if (opts.today && res.to < (function () { var t = opts.today, y = +t.slice(0, 4), m = +t.slice(5, 7) - 2; while (m < 1) { m += 12; y--; } return y + '-' + _pad(m) + t.slice(7); })())
        W('warn', 'Latest entry is ' + res.to + '. Ask for a statement up to this month.');
      if (opts.borrower && res.holder && !_nameMatch(opts.borrower, res.holder)) W('bad', 'Account holder “' + res.holder + '” does not match the borrower.');
      if (res.cashShare > 0.5) W('warn', 'More than half of the money coming in is cash deposits.');
      return res;
    }
    function _nameMatch(a, b) {
      var tok = function (s) { return String(s || '').toLowerCase().replace(/\b(mr|mrs|ms|shri|smt|sri|kumari)\b\.?/g, ' ').split(/[^a-z]+/).filter(function (x) { return x.length > 1; }); };
      var A = tok(a), B = tok(b); if (!A.length || !B.length) return true;
      var hit = A.filter(function (x) { return B.indexOf(x) >= 0; }).length;
      return hit >= Math.min(2, Math.min(A.length, B.length));
    }

    /* ---- ITR-V acknowledgement (or the full return) ---- */
    function drParseItr(lines) {
      var res = { kind: 'itr', ay: '', income: 0, name: '', warnings: [] };
      var all = (lines || []).join('\n');
      var ay = all.match(/assessment\s*year\s*[:\-]?\s*(20\d{2})\s*[-–\/]\s*(\d{2,4})/i);
      if (ay) res.ay = ay[1] + '-' + String(ay[2]).slice(-2);
      for (var i = 0; i < lines.length; i++) {
        var s = String(lines[i] || '');
        if (/total\s*income/i.test(s) && !/gross/i.test(s)) {
          var v = drRupees(s).filter(function (x) { return x >= 1000; });
          if (!v.length && lines[i + 1]) v = drRupees(lines[i + 1]).filter(function (x) { return x >= 1000; });
          if (v.length) { res.income = v[v.length - 1]; break; }
        }
      }
      var nm = all.match(/\bname\s*[:\-]?\s*([A-Z][A-Z .]{2,40})/);
      if (nm) res.name = nm[1].replace(/\s+/g, ' ').trim();
      if (!res.income) res.warnings.push({ lvl: 'warn', text: 'Total income not found on this ITR.' });
      return res;
    }

    /* ---- salary slip ---- */
    function drParseSalary(lines) {
      var res = { kind: 'salary', month: '', net: 0, warnings: [] };
      for (var i = 0; i < lines.length; i++) {
        var s = String(lines[i] || '');
        if (/net\s*(pay|salary|amount|payable|take\s*home)|take\s*home|amount\s*credited/i.test(s) && !/in\s*words/i.test(s)) {
          var v = drRupees(s).filter(function (x) { return x >= 1000; });
          if (!v.length && lines[i + 1]) v = drRupees(lines[i + 1]).filter(function (x) { return x >= 1000; });
          if (v.length) { res.net = v[v.length - 1]; break; }
        }
      }
      var all = (lines || []).join(' ');
      var mm = all.match(/\b(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*[\s\-,'\/]*(20\d{2}|\d{2})\b/i);
      if (mm) { var y = +mm[2]; if (y < 100) y += 2000; res.month = y + '-' + _pad(MON[mm[1].toLowerCase().slice(0, 3)]); }
      if (!res.net) res.warnings.push({ lvl: 'warn', text: 'Net pay not found on this slip.' });
      return res;
    }

    function drClassify(lines) {
      var all = (lines || []).join('\n');
      if (all.replace(/\s/g, '').length < 60) return 'scanned';
      if (/(income\s*tax\s*return|itr-?v\b|acknowledg(e)?ment\s*number|indian\s*income\s*tax)/i.test(all) && /total\s*income/i.test(all)) return 'itr';
      if (/(pay\s*slip|payslip|salary\s*slip|salary\s*statement|net\s*pay|take\s*home)/i.test(all) && /(earnings|deductions|basic|gross)/i.test(all)) return 'salary';
      var dated = (lines || []).filter(function (l) { return drLeadDate(l) && drAmounts(l).length; }).length;
      if (dated >= 5) return 'bank';
      return 'unknown';
    }

    /* ---- pdf.js: load once, on demand ---- */
    var _pdfReady = null;
    function _script(src) {
      return new Promise(function (res, rej) {
        var s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = function () { rej(new Error('load ' + src)); };
        document.head.appendChild(s);
      });
    }
    function drPdfjs() {
      if (window.pdfjsLib) return Promise.resolve(window.pdfjsLib);
      if (!_pdfReady) {
        /* worker code first: with it present pdf.js runs on the main thread
           instead of trying a web worker the app's security policy forbids */
        _pdfReady = _script('src/vendor/pdfjs/pdf.worker.min.js').then(function () { return _script('src/vendor/pdfjs/pdf.min.js'); })
          .then(function () {
            var lib = window.pdfjsLib;
            if (!lib) throw new Error('PDF reader unavailable');
            try { lib.GlobalWorkerOptions.workerSrc = 'src/vendor/pdfjs/pdf.worker.min.js'; } catch (e) {}
            return lib;
          });
        _pdfReady.catch(function () { _pdfReady = null; });
      }
      return _pdfReady;
    }
    /* text items -> lines in reading order (same baseline = same line) */
    function drItemsToLines(items) {
      var rows = [];
      (items || []).forEach(function (it) {
        if (!it || typeof it.str !== 'string' || !it.transform) return;
        var x = it.transform[4], y = it.transform[5];
        var r = rows.find(function (q) { return Math.abs(q.y - y) <= 2.5; });
        if (!r) { r = { y: y, parts: [] }; rows.push(r); }
        r.parts.push({ x: x, w: it.width || 0, s: it.str });
      });
      rows.sort(function (a, b) { return b.y - a.y; });
      return rows.map(function (r) {
        r.parts.sort(function (a, b) { return a.x - b.x; });
        var out = '', end = null;
        r.parts.forEach(function (p) {
          if (!p.s) return;
          if (end != null && p.x - end > 1.5) out += (p.x - end > 6 ? '  ' : ' ');
          out += p.s; end = p.x + p.w;
        });
        return out.replace(/\s+$/, '');
      }).filter(function (s) { return s.trim(); });
    }
    function drPdfLines(buf, askPassword) {
      return drPdfjs().then(function (lib) {
        var task = lib.getDocument({ data: new Uint8Array(buf), isEvalSupported: false, disableFontFace: true, useSystemFonts: false, verbosity: 0 });
        task.onPassword = function (update, reason) {
          var p = askPassword ? askPassword(reason === 2) : null;
          if (p) update(p); else task.destroy();
        };
        return task.promise.then(function (doc) {
          var pages = [], n = Math.min(doc.numPages, 60), chain = Promise.resolve();
          for (var i = 1; i <= n; i++) (function (k) {
            chain = chain.then(function () { return doc.getPage(k); }).then(function (pg) { return pg.getTextContent(); })
              .then(function (tc) { pages.push(drItemsToLines(tc.items)); });
          })(i);
          return chain.then(function () { try { doc.destroy(); } catch (e) {} return { lines: [].concat.apply([], pages), pages: n }; });
        });
      });
    }

    /* one file -> {name, kind, data, warnings} ; never throws */
    function drReadFile(file, opts) {
      opts = opts || {};
      var name = (file && file.name) || 'document';
      if (!file) return Promise.resolve({ name: name, kind: 'error', warnings: [{ lvl: 'bad', text: 'No file.' }] });
      if (!/pdf$/i.test(file.type || '') && !/\.pdf$/i.test(name)) {
        return Promise.resolve({ name: name, kind: 'scanned', warnings: [{ lvl: 'info', text: 'Photos and scans cannot be read on this computer. Type the figures in.' }] });
      }
      return file.arrayBuffer().then(function (buf) {
        return drPdfLines(buf, function (retry) {
          return window.prompt((retry ? 'Wrong password. ' : '') + '“' + name + '” is password-protected.\n\nEnter its password (banks usually explain it in the statement email):');
        });
      }).then(function (r) {
        var kind = drClassify(r.lines), data = null;
        if (kind === 'bank') data = drParseBank(r.lines, { borrower: opts.borrower, today: opts.today });
        else if (kind === 'itr') data = drParseItr(r.lines);
        else if (kind === 'salary') data = drParseSalary(r.lines);
        var w = (data && data.warnings) || [];
        if (kind === 'scanned') w = [{ lvl: 'info', text: 'Scanned copy — no text inside to read. Type the figures in.' }];
        if (kind === 'unknown') w = [{ lvl: 'info', text: 'Not recognised as a bank statement, ITR or salary slip.' }];
        return { name: name, kind: kind, data: data, warnings: w, pages: r.pages };
      }).catch(function (e) {
        var pw = e && /password/i.test(String(e.name || '') + String(e.message || ''));
        return { name: name, kind: 'error', warnings: [{ lvl: 'bad', text: pw ? 'Password not given — file not read.' : 'Could not open this PDF.' }] };
      });
    }

    /* several files -> the figures to offer, each with where it came from */
    function drCombine(results) {
      var f = [], banks = [], itrs = [], slips = [];
      (results || []).forEach(function (r) {
        if (!r || !r.data) return;
        if (r.kind === 'bank') banks.push(r); else if (r.kind === 'itr') itrs.push(r); else if (r.kind === 'salary') slips.push(r);
      });
      var add = function (key, label, value, src) { if (value) f.push({ key: key, label: label, value: Math.round(value), src: src }); };
      if (banks.length) {
        var b = banks.sort(function (x, y) { return (y.data.months || 0) - (x.data.months || 0); })[0], d = b.data;
        var src = (d.bank || 'Bank statement') + (d.months ? (' · ' + d.months + ' months') : '');
        add('abb', 'Average bank balance', d.abb, src);
        add('minBal', 'Lowest balance near EMI date', d.minBal, src);
        add('credits', 'Average credits per month', d.credits, src);
        add('emis', 'Existing EMIs per month', d.emiTotal, src + (d.emis && d.emis.length ? (' · ' + d.emis.length + ' recurring debit' + (d.emis.length > 1 ? 's' : '')) : ''));
        f.push({ key: 'bounces', label: 'Cheque / ECS returns', value: d.bounces || 0, src: src });
        if (d.salary && !slips.length) add('salary', 'Net salary per month', d.salary, src + ' · salary credits');
      }
      if (slips.length) {
        var nets = slips.map(function (s) { return s.data.net; }).filter(Boolean);
        if (nets.length) add('salary', 'Net salary per month', nets.reduce(function (a, x) { return a + x; }, 0) / nets.length, nets.length + ' salary slip' + (nets.length > 1 ? 's' : '') + ' averaged');
      }
      if (itrs.length) {
        var it = itrs.filter(function (x) { return x.data.income; }).sort(function (x, y) { return String(y.data.ay).localeCompare(String(x.data.ay)); });
        if (it[0]) add('itr1', 'ITR income, latest year', it[0].data.income, 'ITR ' + (it[0].data.ay ? ('AY ' + it[0].data.ay) : ''));
        if (it[1]) add('itr2', 'ITR income, year before', it[1].data.income, 'ITR ' + (it[1].data.ay ? ('AY ' + it[1].data.ay) : ''));
      }
      return f;
    }

    window.drLeadDate = drLeadDate; window.drAmounts = drAmounts; window.drRupees = drRupees;
    window.drParseBank = drParseBank; window.drParseItr = drParseItr; window.drParseSalary = drParseSalary;
    window.drClassify = drClassify; window.drItemsToLines = drItemsToLines; window.drCombine = drCombine;
    window.drReadFile = drReadFile; window.drPdfjs = drPdfjs; window.drPdfLines = drPdfLines;
  })();
