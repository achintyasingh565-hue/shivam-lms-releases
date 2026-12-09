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
    var AMT_RE = /(?:^|[^\d.,])(-?\d{1,3}(?:,\d{2,3})*\.\d{2}|-?\d+\.\d{2}|-?\.\d{2})(?![\d])(\s*(?:Cr|CR|Dr|DR)\b)?/g;   // ".07" too: some banks drop the leading zero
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

    var RET_RE = /(^|[^a-z])(rtn|retn|return(ed)?|bounce[ds]?|dishono?u?red|insuff(icient)?|funds?\s*insuff|i\/?w\s*ret|inward\s*ret|chq\s*ret|ecs\s*ret|nach\s*ret|ach\s*ret|unpaid|rejected)([^a-z]|$)/i;
    var CHG_RE = /(^|[^a-z])(chg|chgs|charges?|fee|gst|penal(ty)?)([^a-z]|$)/i;
    /* "_EMI_" and "EMI-05" must count: plain \b does not see a word break at "_" */
    var EMI_RE = /(^|[^a-z])(nach|ecs|ach|emi|loan|mandate|si|standing\s*instr|auto\s*debit|e-?mandate|ach\s*d)([^a-z]|$)/i;
    var LENDER_RE = /(bajaj\s*fin|hdfc\s*ltd|hdb\s*fin|tata\s*cap|fullerton|idfc\s*first|l\s*&\s*t\s*fin|cholamandalam|chola|shriram|mahindra\s*fin|hero\s*fincorp|muthoot|manappuram|home\s*credit|kreditbee|money\s*view|moneyview|navi|paysense|cashe|fibe|early\s*salary|lazypay|simpl|slice|indiabulls|dhani|aditya\s*birla\s*fin|piramal|poonawalla|iifl|capital\s*first|finance|finserv|fincorp|housing\s*fin|home\s*loans?|pl\s*emi|personal\s*loan|car\s*loan|auto\s*loan|two\s*wheeler)/i;
    var CARD_RE = /(credit\s*card|creditcard|card\s*payment|cc\s*bill|card\s*bill|pymt-card|cardpay|card\s*dues|amex|sbicard|sbi\s*card)/i;
    var RENT_RE = /(^|[^a-z])rent([^a-z]|$)|nobroker|house\s*rent/i;
    var INVEST_RE = /(mutual\s*fund|sip|systematic|groww|zerodha|upstox|lic\b|life\s*insurance|insurance|premium|apy\/|atal\s*pension|ppf|nps|recurring\s*dep|rd\s*inst)/i;
    var GAMBLE_RE = /(dream\s*11|rummy|mobile\s*premier|my11circle|winzo|betting|bet365|casino|poker|stake\.com|junglee\s*games|pokerbaazi|1xbet|parimatch|lottery|teen\s*patti|(^|[^a-z0-9])(mpl|a23\s*games)([^a-z0-9]|$))/i;
    var SELF_RE = /(^|[^a-z])(self|own\s*a\/?c|sweep|reversal|refund|rev|cashback|int\.?\s*pd|interest\s*paid|int\s*cr|sb\s*int)([^a-z]|$)/i;
    var LOANCR_RE = /(loan\s*disb|disbursal|disbursement|loan\s*a\/?c\s*cr|ln\s*disb)/i;
    var CASH_RE = /(^|[^a-z])(cash\s*dep|by\s*cash|cash\s*deposit|cdm|csh\s*dep|cash)([^a-z]|$)/i;
    var CASHOUT_RE = /(atm[-\s\/]*cash|atm\s*wdl|cash\s*w(ith)?d(rawa)?l|cwdr|nwd|atw|self\s*cash|cash\s*paid)/i;
    var SAL_RE = /(^|[^a-z])(sal|salary|salaries|payroll|pay\s*roll|wages)([^a-z]|$)/i;
    var CHANNEL_RE = /^(upi|neft|imps|rtgs|pos|atm|ach|nach|ecs|chq|cheque|clg|by|to|trf|transfer|salary|sal|int|mb|ib|inb|iconn|brn|apy|sb|ppr|nfs|bil|billpay|vmt|cms|tpt|cash|self|card|creditcard|ecom|dc)\b/i;
    var STOP_RE = /(closing\s*balance|statement\s*summary|transaction\s*total|total\s*(debits?|credits?|withdrawals?|deposits?)|^\s*total\b|page\s*\d+\s*(of|\/)\s*\d+|this\s*is\s*a\s*(computer|system)|end\s*of\s*statement|legends?\s*:)/i;
    var BANKS = ['State Bank of India', 'HDFC Bank', 'ICICI Bank', 'Axis Bank', 'Punjab National Bank', 'Bank of Baroda', 'Canara Bank', 'Union Bank of India',
      'Bank of India', 'Kotak Mahindra', 'IndusInd', 'Yes Bank', 'IDBI', 'Central Bank of India', 'Indian Bank', 'UCO Bank', 'Federal Bank', 'IDFC FIRST',
      'AU Small Finance', 'Bank of Maharashtra', 'Indian Overseas Bank', 'Punjab & Sind', 'Bandhan', 'RBL', 'Equitas', 'Ujjivan', 'Airtel Payments', 'Paytm Payments', 'India Post Payments'];
    /* the IFSC on the statement names the bank even when the logo is a picture */
    var IFSC_BANK = { SBIN: 'State Bank of India', HDFC: 'HDFC Bank', ICIC: 'ICICI Bank', UTIB: 'Axis Bank', PUNB: 'Punjab National Bank', BARB: 'Bank of Baroda',
      CNRB: 'Canara Bank', UBIN: 'Union Bank of India', BKID: 'Bank of India', KKBK: 'Kotak Mahindra', INDB: 'IndusInd', YESB: 'Yes Bank', IBKL: 'IDBI',
      CBIN: 'Central Bank of India', IDIB: 'Indian Bank', UCBA: 'UCO Bank', FDRL: 'Federal Bank', IDFB: 'IDFC FIRST', AUBL: 'AU Small Finance',
      MAHB: 'Bank of Maharashtra', IOBA: 'Indian Overseas Bank', PSIB: 'Punjab & Sind', BDBL: 'Bandhan', RATN: 'RBL', ESFB: 'Equitas', UJVN: 'Ujjivan',
      AIRP: 'Airtel Payments', PYTM: 'Paytm Payments', IPOS: 'India Post Payments' };
    var PAN_RE = /\b([A-Z]{3}[PCHFATBLJG][A-Z]\d{4}[A-Z])\b/;

    function _sum(a) { return a.reduce(function (x, y) { return x + y; }, 0); }
    function _avg(a) { return a.length ? _sum(a) / a.length : 0; }
    function _median(a) { if (!a.length) return 0; var s = a.slice().sort(function (x, y) { return x - y; }), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; }
    function _ym(iso) { return String(iso).slice(0, 7); }
    function _addMonths(ym, k) { var y = +ym.slice(0, 4), m = +ym.slice(5, 7) + k; while (m < 1) { m += 12; y--; } while (m > 12) { m -= 12; y++; } return y + '-' + _pad(m); }
    function _days(a, b) { return Math.round((new Date(b + 'T00:00:00') - new Date(a + 'T00:00:00')) / 86400000); }
    function _nextDay(iso) { var d = new Date(iso + 'T00:00:00'); d.setDate(d.getDate() + 1); return d.getFullYear() + '-' + _pad(d.getMonth() + 1) + '-' + _pad(d.getDate()); }
    function _cleanName(s) { return String(s || '').replace(/[^A-Za-z .]/g, ' ').replace(/\s+/g, ' ').trim(); }

    /* ---- bank statement: lines of text in reading order -> figures ----
       Statements differ in where a long narration wraps: some print it on the
       date line and below (most banks), some above the date line (Axis), some
       half above and half below. All three readings are tried and the one whose
       narrations start like real ones (UPI/…, NEFT/…, ATM…) is kept. */
    function _bankRows(lines) {
      var items = [], head = [], opening = null, stop = false, seenTxn = false, totals = null, closing = null;
      (lines || []).forEach(function (ln) {
        var s = String(ln || '').replace(/\s+/g, ' ').trim(); if (!s) return;
        var d = drLeadDate(s);
        if (/opening\s*balance|balance\s*b\/?f|brought\s*forward/i.test(s)) {
          var oa = drAmounts(s); if (oa.length && opening == null) opening = oa[oa.length - 1];
          if (!seenTxn) { items.push({ t: 'mark' }); return; }
        }
        if (/^(transaction\s*total|total)\b/i.test(s) && drAmounts(s).length >= 2) { var ta = drAmounts(s); totals = { a: ta[0], b: ta[1] }; }
        if (/closing\s*balance/i.test(s)) { var ca = drAmounts(s); if (ca.length) closing = ca[ca.length - 1]; }
        if (d && drAmounts(s.replace(d.text, ' ')).length) {
          seenTxn = true; stop = false;
          var rest = s.replace(d.text, ' ');
          items.push({ t: 'd', iso: d.iso, text: rest, amts: drAmounts(rest) });
          return;
        }
        if (!seenTxn) { head.push(s); items.push({ t: 'h', s: s }); return; }
        if (STOP_RE.test(s)) { stop = true; items.push({ t: 'stop' }); return; }
        if (/^(tran(saction)?\s*date|date|txn\s*date|value\s*date)\b.*\b(balance|amount|debit|credit)/i.test(s)) { items.push({ t: 'stop' }); stop = true; return; }
        if (!stop) items.push({ t: 'x', s: s });
      });
      // text lines that sit right before the first transaction (after the column header) belong to it in "above" layouts
      var lastHdr = -1;
      items.forEach(function (it, i) { if (it.t === 'h' && /\b(balance)\b/i.test(it.s) && /\b(date)\b/i.test(it.s)) lastHdr = i; if (it.t === 'mark') lastHdr = Math.max(lastHdr, i); });
      if (lastHdr >= 0) for (var k = lastHdr + 1; k < items.length && items[k].t === 'h'; k++) items[k].t = 'x';
      return { items: items, head: head, opening: opening, totals: totals, closing: closing };
    }
    function _assemble(items, mode) {
      var txns = [], pend = [];
      var flushTo = function (t, arr, front) { if (!t || !arr.length) return; t.parts = front ? arr.concat(t.parts) : t.parts.concat(arr); };
      items.forEach(function (it) {
        if (it.t === 'x') { pend.push(it.s); return; }
        if (it.t === 'd') {
          var t = { date: it.iso, parts: [it.text], amts: it.amts.slice() }, prev = txns[txns.length - 1];
          if (mode === 'below') flushTo(prev, pend, false);
          else if (mode === 'above') flushTo(t, pend, true);
          else { var h = Math.floor(pend.length / 2); flushTo(prev, pend.slice(0, h), false); flushTo(t, pend.slice(h), true); }
          pend = []; txns.push(t); return;
        }
        // header / stop / mark: whatever was pending belongs below the last transaction (or to nothing)
        if (mode === 'below') flushTo(txns[txns.length - 1], pend, false);
        pend = [];
      });
      if (mode === 'below') flushTo(txns[txns.length - 1], pend, false);
      return txns.map(function (t) {
        var amts = t.amts;
        if (amts.length < 2) t.parts.forEach(function (p) { if (amts.length < 2) amts = amts.concat(drAmounts(p)); });
        var desc = t.parts.join(' ').replace(AMT_RE, ' ').replace(/\s+/g, ' ').trim();
        return { date: t.date, desc: desc, amts: amts };
      });
    }
    function _layoutScore(txns) {
      var n = 0; txns.forEach(function (t) { if (CHANNEL_RE.test(t.desc.replace(/^[\s\-\/:]+/, ''))) n++; }); return n;
    }
    function drParseBank(lines, opts) {
      opts = opts || {};
      var res = { kind: 'bank', bank: '', holder: '', acno: '', ifsc: '', pan: '', accType: '', txns: [], warnings: [], monthly: [] };
      var R = _bankRows(lines);
      var best = null;
      ['below', 'above', 'split'].forEach(function (m) {
        var tx = _assemble(R.items, m), sc = _layoutScore(tx);
        if (!best || sc > best.sc) best = { m: m, tx: tx, sc: sc };
      });
      res.layout = best.m;
      var txns = best.tx.filter(function (t) { return t.amts.length >= 2; }).map(function (t) {
        var a = t.amts.slice(), bal = a.pop(), amt = 0;
        for (var i = a.length - 1; i >= 0; i--) { if (Math.abs(a[i]) > 0.004) { amt = Math.abs(a[i]); break; } }
        return { date: t.date, desc: t.desc, amt: amt, bal: bal, dir: '' };
      });
      var up = 0, down = 0;
      for (var i = 1; i < txns.length; i++) { if (txns[i].date > txns[i - 1].date) up++; else if (txns[i].date < txns[i - 1].date) down++; }
      if (down > up) txns.reverse();
      var opening = R.opening;
      if (opening == null && txns.length) {
        /* no opening line: the first entry's balance minus/plus its amount, whichever fits the second line */
        opening = null;
      }
      var prev = opening, breaks = 0, checked = 0;
      txns.forEach(function (t) {
        if (prev != null) {
          checked++;
          var diff = Math.round((t.bal - prev) * 100) / 100;
          if (Math.abs(diff - t.amt) <= 0.011) t.dir = 'cr';
          else if (Math.abs(diff + t.amt) <= 0.011) t.dir = 'dr';
          else { breaks++; t.dir = /(^|[^a-z])(cr|by|credit|deposit|neft\s*cr|imps\s*cr|upi\s*cr|salary|sal|int\.?\s*pd|refund)([^a-z]|$)/i.test(t.desc) ? 'cr' : 'dr'; t.broken = true; }
        } else {
          t.dir = /(^|[^a-z])(cr|by|credit|deposit|salary)([^a-z]|$)/i.test(t.desc) ? 'cr' : 'dr';
        }
        prev = t.bal;
      });
      res.txns = txns; res.breaks = breaks; res.checked = checked;
      res.opening = opening; res.closing = txns.length ? txns[txns.length - 1].bal : null;

      /* ---- who, which bank, which account ---- */
      var headTxt = R.head.join(' \n ');
      var ifsc = headTxt.match(/\b([A-Z]{4})0[A-Z0-9]{6}\b/);
      if (ifsc) { res.ifsc = ifsc[0]; res.bank = IFSC_BANK[ifsc[1]] || ''; }
      if (!res.bank) for (var b = 0; b < BANKS.length; b++) { if (new RegExp(BANKS[b].replace(/[&]/g, '\\&'), 'i').test(headTxt)) { res.bank = BANKS[b]; break; } }
      if (!res.bank && /\bSBI\b/.test(headTxt)) res.bank = 'State Bank of India';
      if (!res.bank && /\baxis\b/i.test(headTxt)) res.bank = 'Axis Bank';
      var pan = headTxt.match(PAN_RE); if (pan) res.pan = pan[1];
      var acm = headTxt.match(/(?:a\/?c|account)\s*(?:no|number|num)?\.?\s*[:\-]?\s*([0-9X*]{6,20})/i); if (acm) res.acno = acm[1];
      var tym = headTxt.match(/\b(savings|current|salary|overdraft|cash\s*credit)\b[^\n]{0,30}/i); if (tym) res.accType = tym[0].split(/\s{2,}|\b(ckyc|cif|customer|nominee|currency|ifsc|micr)\b/i)[0].replace(/\s+/g, ' ').trim().slice(0, 40);
      R.head.some(function (h) {
        var hm = h.match(/(?:account\s*holder(?:'s)?\s*name|account\s*name|a\/?c\s*name|customer\s*name|holder\s*name|^\s*name)\s*[:\-]?\s*(.+)$/i);
        if (!hm) return false;
        var v = _cleanName(hm[1].split(/\s{2,}|\b(?:account|a\/c|branch|address|cif|customer\s*id|date|ifsc|joint)\b/i)[0]);
        if (v.length < 3) return false;
        res.holder = v; return true;
      });
      if (!res.holder) {
        /* many statements open with the holder's name on its own line */
        var first = R.head.find(function (h) { return /^(mr\.?|mrs\.?|ms\.?|m\/s\.?\s*)?[A-Z][A-Za-z.]+(\s+[A-Z][A-Za-z.]+){1,4}$/.test(h) && !/bank|statement|branch|limited|ltd|account/i.test(h); });
        if (first) res.holder = _cleanName(first);
      }

      /* ---- the books must balance: opening + credits - debits = closing ---- */
      var sumCr = _sum(txns.filter(function (t) { return t.dir === 'cr'; }).map(function (t) { return t.amt; }));
      var sumDr = _sum(txns.filter(function (t) { return t.dir === 'dr'; }).map(function (t) { return t.amt; }));
      res.sumCr = Math.round(sumCr * 100) / 100; res.sumDr = Math.round(sumDr * 100) / 100;
      if (R.totals) {
        var tA = R.totals.a, tB = R.totals.b;
        res.totalsOk = (Math.abs(tA - sumDr) < 1 && Math.abs(tB - sumCr) < 1) || (Math.abs(tA - sumCr) < 1 && Math.abs(tB - sumDr) < 1);
      }
      if (R.closing != null && opening != null) res.closingOk = Math.abs(opening + sumCr - sumDr - R.closing) < 1;

      if (!txns.length) { res.warnings.push({ lvl: 'bad', text: 'No transactions could be read from this statement.' }); return res; }
      res.from = txns[0].date; res.to = txns[txns.length - 1].date;

      /* ---- tag each entry ---- */
      txns.forEach(function (t) {
        var d = t.desc;
        if (RET_RE.test(d)) t.tag = CHG_RE.test(d) ? 'retchg' : 'return';
        else if (t.dir === 'cr') {
          t.tag = SAL_RE.test(d) ? 'salary' : LOANCR_RE.test(d) ? 'loancr' : SELF_RE.test(d) ? 'self' : CASH_RE.test(d) && !/upi|neft|imps/i.test(d) ? 'cashin' : 'credit';
        } else {
          t.tag = CASHOUT_RE.test(d) ? 'cashout' : CARD_RE.test(d) ? 'card' : (EMI_RE.test(d) || LENDER_RE.test(d)) && !CHG_RE.test(d) ? 'emi'
                : RENT_RE.test(d) ? 'rent' : INVEST_RE.test(d) ? 'invest' : 'debit';
        }
        if (GAMBLE_RE.test(d)) t.gamble = true;
      });

      /* ---- the latest six complete-or-current months ---- */
      /* banks read the latest six months; a month the statement covers for under
         15 days (it starts late or ends early) would drag the averages down */
      var lastYm = _ym(res.to), firstYm = _ym(res.from), mList = [], cover = function (ym) {
        var a = ym === firstYm ? res.from : ym + '-01', z = ym === lastYm ? res.to : _addMonths(ym, 1) + '-01';
        return _days(a, z) + (ym === lastYm ? 1 : 0);
      };
      for (var ym = lastYm; ym >= firstYm && mList.length < 6; ym = _addMonths(ym, -1)) if (cover(ym) >= 15 || (ym === lastYm && ym === firstYm)) mList.unshift(ym);
      if (!mList.length) mList.push(lastYm);
      res.months = mList.length;
      var cut = mList[0] + '-01', cutEnd = _addMonths(mList[mList.length - 1], 1) + '-01';
      var recent = txns.filter(function (t) { return t.date >= cut && t.date < cutEnd; });

      /* end-of-day balance for every calendar day, carried over quiet days */
      var eod = {}, lastBal = opening;
      txns.forEach(function (t) { eod[t.date] = t.bal; });
      var day = txns[0].date, dayBal = {}, endDay = res.to;
      if (opening == null) lastBal = txns[0].bal;
      while (day <= endDay) { if (eod[day] != null) lastBal = eod[day]; dayBal[day] = lastBal; day = _nextDay(day); }
      var balOn = function (iso) { if (dayBal[iso] != null) return dayBal[iso]; if (iso < txns[0].date) return opening; return null; };

      var samples = [], fifth = [];
      mList.forEach(function (ym) {
        var M = { ym: ym, credits: 0, debits: 0, nCr: 0, nDr: 0, salary: 0, emi: 0, card: 0, cashIn: 0, cashOut: 0, returns: 0, lowDays: 0, minBal: null, maxBal: null, avgBal: 0, eom: null };
        var mt = recent.filter(function (t) { return _ym(t.date) === ym; });
        mt.forEach(function (t) {
          if (t.dir === 'cr') {
            if (t.tag !== 'self' && t.tag !== 'return' && t.tag !== 'loancr') { M.credits += t.amt; M.nCr++; }
            if (t.tag === 'salary') M.salary += t.amt;
            if (t.tag === 'cashin') M.cashIn += t.amt;
          } else {
            M.debits += t.amt; M.nDr++;
            if (t.tag === 'emi') M.emi += t.amt;
            if (t.tag === 'card') M.card += t.amt;
            if (t.tag === 'cashout') M.cashOut += t.amt;
          }
          if (t.tag === 'return') M.returns++;
        });
        var bals = [], dd;
        for (dd = 1; dd <= 31; dd++) {
          var iso = ym + '-' + _pad(dd), v = balOn(iso);
          if (v == null) continue;
          bals.push(v); if (v < 1000) M.lowDays++;
          M.minBal = M.minBal == null ? v : Math.min(M.minBal, v); M.maxBal = M.maxBal == null ? v : Math.max(M.maxBal, v); M.eom = v;
        }
        M.avgBal = Math.round(_avg(bals));
        [5, 15, 25].forEach(function (k) { var v = balOn(ym + '-' + _pad(k)); if (v != null) { samples.push(v); if (k === 5) fifth.push(v); } });
        Object.keys(M).forEach(function (k) { if (typeof M[k] === 'number') M[k] = Math.round(M[k]); });
        M.days = bals.length;
        res.monthly.push(M);
      });
      var nM = Math.max(1, mList.length);
      res.abb = samples.length ? Math.round(_avg(samples)) : 0;
      res.adb = Math.round(_avg(res.monthly.filter(function (m) { return m.days; }).map(function (m) { return m.avgBal; })));
      res.minBal = fifth.length ? Math.round(Math.min.apply(null, fifth)) : 0;
      res.credits = Math.round(_sum(res.monthly.map(function (m) { return m.credits; })) / nM);
      res.debits = Math.round(_sum(res.monthly.map(function (m) { return m.debits; })) / nM);
      var cashIn = _sum(res.monthly.map(function (m) { return m.cashIn; })), crAll = _sum(res.monthly.map(function (m) { return m.credits; }));
      res.cashShare = crAll ? cashIn / crAll : 0;
      res.cashOutShare = res.debits ? _sum(res.monthly.map(function (m) { return m.cashOut; })) / (res.debits * nM) : 0;
      res.lowDays = Math.round(_avg(res.monthly.filter(function (m) { return m.days >= 20; }).map(function (m) { return m.lowDays; })) || 0);

      /* salary: who pays it, every month? */
      var salT = recent.filter(function (t) { return t.tag === 'salary'; });
      var salM = {}; salT.forEach(function (t) { salM[_ym(t.date)] = (salM[_ym(t.date)] || 0) + t.amt; });
      var salV = Object.keys(salM).sort().map(function (k) { return { ym: k, amt: Math.round(salM[k]) }; });
      res.salaryList = salV;
      res.salary = salV.length ? Math.round(_avg(salV.map(function (x) { return x.amt; }))) : 0;
      res.salaryMedian = salV.length ? Math.round(_median(salV.map(function (x) { return x.amt; }))) : 0;
      res.salaryMin = salV.length ? Math.min.apply(null, salV.map(function (x) { return x.amt; })) : 0;
      res.salaryMonths = salV.length;
      if (salT.length) res.salaryDesc = salT[salT.length - 1].desc.slice(0, 60);

      /* EMIs: the same debit to a lender (or by NACH / ECS / mandate) in 2+ months */
      var groups = [];
      recent.forEach(function (t) {
        if (t.dir !== 'dr' || t.tag === 'return' || t.tag === 'retchg' || t.amt < 300) return;
        var isEmi = t.tag === 'emi';
        /* own-account transfers and shop purchases are not loans */
        if (!isEmi && (SELF_RE.test(t.desc) || /(^|[^a-z])(pos|purchase|ecom|atm)([^a-z]|$)/i.test(t.desc))) return;
        var g = groups.find(function (x) { return Math.abs(x.amt - t.amt) <= Math.max(1, x.amt * 0.02) && x.emi === isEmi && (isEmi || x.key === _payee(t.desc)); });
        if (!g) { g = { amt: t.amt, months: {}, days: [], desc: t.desc.slice(0, 50), emi: isEmi, key: _payee(t.desc), tag: t.tag }; groups.push(g); }
        g.months[_ym(t.date)] = 1; g.days.push(+t.date.slice(8, 10));
      });
      res.emis = groups.filter(function (g) { return g.emi && Object.keys(g.months).length >= 2; })
        .map(function (g) { return { amt: Math.round(g.amt), months: Object.keys(g.months).length, day: Math.round(_median(g.days)), desc: g.desc }; });
      res.emiTotal = res.emis.reduce(function (a, g) { return a + g.amt; }, 0);
      /* the same amount to the same payee on about the same day, 3+ months, not tagged as a loan: might be an EMI paid by UPI */
      res.recurring = groups.filter(function (g) {
        if (g.emi || g.tag === 'card' || g.tag === 'invest' || g.tag === 'cashout' || g.amt < 2000) return false;
        var mc = Object.keys(g.months).length; if (mc < 3) return false;
        var med = _median(g.days); return g.days.every(function (d) { return Math.abs(d - med) <= 4; });
      }).map(function (g) { return { amt: Math.round(g.amt), months: Object.keys(g.months).length, desc: g.desc, rent: g.tag === 'rent' }; });

      var cardT = recent.filter(function (t) { return t.tag === 'card'; });
      res.cardPayAvg = Math.round(_sum(cardT.map(function (t) { return t.amt; })) / nM); res.cardPays = cardT.length;
      var rentT = recent.filter(function (t) { return t.tag === 'rent'; });
      res.rentAvg = Math.round(_sum(rentT.map(function (t) { return t.amt; })) / nM);
      var invT = recent.filter(function (t) { return t.tag === 'invest'; });
      res.investAvg = Math.round(_sum(invT.map(function (t) { return t.amt; })) / nM);
      res.gambling = recent.filter(function (t) { return t.gamble; }).length;
      res.loanCredits = recent.filter(function (t) { return t.tag === 'loancr'; }).map(function (t) { return { date: t.date, amt: Math.round(t.amt), desc: t.desc.slice(0, 50) }; });

      var rets = recent.filter(function (t) { return t.tag === 'return'; });
      var retChg = recent.filter(function (t) { return t.tag === 'retchg'; });
      res.bounces = rets.length || retChg.length;
      res.bounceList = (rets.length ? rets : retChg).map(function (t) { return { date: t.date, amt: Math.round(t.amt), desc: t.desc.slice(0, 50) }; });

      /* large credits that are not salary: ask where they came from */
      var normal = recent.filter(function (t) { return t.dir === 'cr' && t.tag === 'credit'; }).map(function (t) { return t.amt; });
      var bigLine = Math.max(25000, (res.salaryMedian || _median(normal)) * 1.0);
      res.bigCredits = recent.filter(function (t) { return t.dir === 'cr' && (t.tag === 'credit' || t.tag === 'cashin') && t.amt >= bigLine; })
        .map(function (t) { return { date: t.date, amt: Math.round(t.amt), desc: t.desc.slice(0, 50) }; });

      /* ---- what the owner should know about this statement ---- */
      var W = function (lvl, text) { res.warnings.push({ lvl: lvl, text: text }); };
      if (txns.length < 8 || (checked && breaks / checked > 0.15)) W('bad', 'This statement’s layout could not be read reliably. Check every figure, or type them in.');
      else if (breaks) W('bad', 'Running balance does not add up on ' + breaks + ' line' + (breaks > 1 ? 's' : '') + '. The statement may have been edited — verify it in net banking.');
      if (res.totalsOk === false || res.closingOk === false) W('bad', 'Opening balance + credits − debits does not equal the closing balance printed on the statement. Verify it in net banking.');
      if (mList.length < 6) W('warn', 'Statement covers ' + mList.length + ' month' + (mList.length === 1 ? '' : 's') + '. Banks ask for at least 6.');
      if (opts.today && res.to < _addMonths(_ym(opts.today), -2) + opts.today.slice(7)) W('warn', 'Latest entry is ' + res.to + '. Ask for a statement up to this month.');
      if (opts.borrower && res.holder && !_nameMatch(opts.borrower, res.holder)) W('bad', 'Account holder “' + res.holder + '” does not match the borrower.');
      if (res.cashShare > 0.5) W('warn', 'More than half of the money coming in is cash deposits.');
      if (res.gambling) W('bad', res.gambling + ' payment' + (res.gambling > 1 ? 's' : '') + ' to betting / gaming apps.');
      if (res.loanCredits.length) W('warn', 'Loan money credited recently (' + res.loanCredits.map(function (x) { return _dmy(x.date) + ' ₹' + _in(x.amt); }).join(', ') + '). Make sure its EMI is counted.');
      if (res.lowDays >= 10) W('warn', 'Balance stays under ₹1,000 for about ' + res.lowDays + ' days a month — money runs out before the next salary.');
      if (res.cardPays) W('info', 'Credit-card bills paid from this account (about ₹' + _in(res.cardPayAvg) + ' a month). Banks count 5% of the card outstanding as an EMI — ask for the card statement.');
      res.recurring.forEach(function (g) { W('warn', (g.rent ? 'Rent' : 'Regular payment') + ' of ₹' + _in(g.amt) + ' every month (' + g.desc.slice(0, 30) + '…)' + (g.rent ? '.' : ' — ask if it is a loan EMI.')); });
      if (res.bigCredits.length) W('info', res.bigCredits.length + ' large credit' + (res.bigCredits.length > 1 ? 's' : '') + ' other than salary — ask where the money came from.');
      return res;
    }
    function _payee(desc) {
      var d = String(desc || '').toLowerCase().replace(/[0-9]{5,}/g, ' ').replace(/(upi|p2m|p2a|neft|imps|rtgs|sent|paymen?t?|u\/|yes bank limited|ybs|\/)/g, ' ').replace(/\s+/g, ' ').trim();
      return d.slice(0, 18);
    }
    function _in(v) { return Math.round(v || 0).toLocaleString('en-IN'); }
    function _dmy(iso) { var p = String(iso || '').split('-'); return p.length === 3 ? p[2] + '-' + p[1] + '-' + p[0] : iso; }
    function _nameMatch(a, b) {
      var tok = function (s) { return String(s || '').toLowerCase().replace(/\b(mr|mrs|ms|shri|smt|sri|kumari)\b\.?/g, ' ').split(/[^a-z]+/).filter(function (x) { return x.length > 1; }); };
      var A = tok(a), B = tok(b); if (!A.length || !B.length) return true;
      var hit = A.filter(function (x) { return B.indexOf(x) >= 0; }).length;
      return hit >= Math.min(2, Math.min(A.length, B.length));
    }

    /* the last money figure on a line, or on the line after (labels and amounts often sit on separate lines) */
    function _valAfter(lines, i, min) {
      min = min == null ? 1 : min;
      var pick = function (s) {
        var v = drRupees(String(s || '').replace(/\b(19|20)\d{2}\s*[-–]\s*\d{2,4}\b/g, ' ').replace(/\b\d{1,2}[\/\-.]\d{1,2}[\/\-.]\d{2,4}\b/g, ' ')
          .replace(/(section|sec\.?|u\/s|rule|form\s*no\.?)\s*\d+[a-z]*(\s*\(\w{1,4}\))*/gi, ' ').replace(/\[[^\]]*\]|\([^)]*\)/g, ' '))
          .filter(function (x) { return x >= min; });
        return v.length ? v[v.length - 1] : null;
      };
      var v = pick(lines[i]);
      if (v == null && lines[i + 1] != null && !/[a-z]{4,}/i.test(String(lines[i + 1]).replace(/rs\.?|inr/gi, ''))) v = pick(lines[i + 1]);
      return v;
    }
    function _first(lines, res, min, notRe) {
      for (var k = 0; k < res.length; k++) { var v = _find(lines, res[k], min, notRe); if (v) return v; }
      return 0;
    }
    function _find(lines, re, min, notRe) {
      for (var i = 0; i < lines.length; i++) {
        var s = String(lines[i] || '');
        if (re.test(s) && !(notRe && notRe.test(s))) { var v = _valAfter(lines, i, min); if (v != null) return v; }
      }
      return 0;
    }

    /* ---- salary slip ----
       Banks count the FIXED take-home pay. Bonus, incentive, arrears, overtime
       and reimbursements vary month to month, so they are taken out. */
    var VAR_RE = /(bonus|incentive|commission|variable|v\.?\s*pay|vpay|performance|ex[\s\-]*gratia|arrear|over\s*time|overtime|\bot\b|leave\s*encash|encashment|lta|leave\s*travel|reimburs|joining|referral|retention|award|festival|one[\s\-]*time|night\s*shift|special\s*incentive)/i;
    var DED_LABEL = /(p\.?\s*f|provident|esi|esic|professional\s*tax|p\.?\s*tax|income\s*tax|tds|lwf|loan|advance|recovery|ded|deduction|insurance|nps|gratuity|canteen|wallet|vpf)/i;
    function drParseSalary(lines) {
      var res = { kind: 'salary', month: '', employer: '', name: '', empId: '', designation: '', doj: '', gross: 0, deductions: 0, net: 0, variable: 0, arrears: 0, fixedNet: 0, components: [], pf: false, warnings: [] };
      var all = (lines || []).join('\n');
      var mm = all.match(/(?:month\s*of|for\s*the\s*month|pay\s*period|salary\s*for|payslip\s*for)[^\n]{0,20}?\b(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*[\s\-,'\/]*(20\d{2}|\d{2})\b/i)
        || all.match(/\b(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*[\s\-,'\/]*(20\d{2}|\d{2})\b/i);
      if (mm) { var y = +mm[2]; if (y < 100) y += 2000; res.month = y + '-' + _pad(MON[mm[1].toLowerCase().slice(0, 3)]); }
      var emp = (lines || []).slice(0, 8).find(function (l) { return /\b(ltd|limited|pvt|private|corporation|bank|llp|industries|services|technologies|company|co\.)\b/i.test(l) && !/payslip|pay\s*slip|generated/i.test(l); });
      if (emp) res.employer = emp.replace(/\s+/g, ' ').trim().slice(0, 60);
      var NEXT = '(?=\\s{2,}|\\s+(?:PF|P\\.F|UAN|PAN|BANK|DESIGNATION|EMPLOYEE|EMP|LOP|STANDARD|JOINING|DATE|LOCATION|DEPARTMENT|DEPT|GRADE|ACCOUNT|A\\/C|DOJ|ESI|CODE|DAYS|PAY|MONTH|BRANCH)\\b[^:\\n]{0,25}:|\\n|$)';
      var nm = all.match(new RegExp('\\b(?:employee\\s*name|emp(?:loyee)?\\.?\\s*name|name)\\s*[:\\-]\\s*([A-Za-z][A-Za-z .]{2,40}?)' + NEXT, 'i'));
      if (nm) res.name = _cleanName(nm[1]);
      var id = all.match(/\b(?:employee\s*(?:number|no\.?|code|id)|emp\.?\s*(?:no|code|id))\s*[:\-]?\s*([A-Z0-9\-\/]{3,15})/i); if (id) res.empId = id[1];
      var dg = all.match(new RegExp('\\bdesignation\\s*[:\\-]\\s*([A-Za-z][A-Za-z .&\\-]{2,40}?)' + NEXT, 'i')); if (dg) res.designation = dg[1].trim();
      var dj = all.match(/(?:joining\s*date|date\s*of\s*joining|d\.?o\.?j\.?|doj)\s*[:\-]?\s*(\d{1,2}[\s\-\/.][A-Za-z]{3,9}[\s\-\/.,]*\d{2,4}|\d{1,2}[\/\-.]\d{1,2}[\/\-.]\d{2,4})/i);
      if (dj) { var dd = drLeadDate(dj[1]); if (dd) res.doj = dd.iso; }
      res.pf = /(p\.?\s*f\b|provident\s*fund|epf|uan)/i.test(all);
      var inEarn = false;
      for (var i = 0; i < lines.length; i++) {
        var s = String(lines[i] || '').replace(/\s+/g, ' ').trim();
        if (/^earnings?\b|\bearnings\b.*\b(amount|rate|current|total)/i.test(s)) { inEarn = true; continue; }
        if (/(gross\s*(earnings?|salary|pay)|total\s*earnings?)/i.test(s)) {
          var g = s.match(/(gross\s*(earnings?|salary|pay)|total\s*earnings?)\s*[:\-]?\s*([\d,]+\.?\d*)/i); if (g) res.gross = Number(g[3].replace(/,/g, ''));
          var gd = s.match(/(gross|total)\s*deductions?\s*[:\-]?\s*([\d,]+\.?\d*)/i); if (gd) res.deductions = Number(gd[2].replace(/,/g, ''));
          inEarn = false;
        }
        if (/net\s*(pay|salary|amount|payable|take\s*home)|take\s*home|amount\s*credited/i.test(s) && !/in\s*words/i.test(s) && !res.net) {
          var v = drRupees(s).filter(function (x) { return x >= 1000; });
          if (!v.length && lines[i + 1]) v = drRupees(lines[i + 1]).filter(function (x) { return x >= 1000; });
          if (v.length) res.net = v[v.length - 1];
          inEarn = false;
        }
        if (!inEarn) continue;
        /* one line may hold an earning and a deduction side by side: label numbers label numbers */
        var seg, segRe = /([A-Za-z][A-Za-z .&\/()'\-]*?)\s+((?:-?[\d,]+\.\d{2}\s*)+)/g, first = true;
        for (seg = segRe.exec(s); seg; seg = segRe.exec(s)) {
          var label = seg[1].trim(), nums = seg[2].trim().split(/\s+/).map(function (x) { return Number(x.replace(/,/g, '')); });
          if (!first || (DED_LABEL.test(label) && !/allowance|basic|hra/i.test(label))) { first = false; continue; }
          first = false;
          var amt = nums.length >= 4 ? nums[nums.length - 1] : nums[nums.length - 1];
          var arr = nums.length >= 4 ? nums[2] : 0;
          var isVar = VAR_RE.test(label);
          res.components.push({ name: label, amt: amt, variable: isVar, arrears: arr });
          if (isVar) res.variable += amt; else res.arrears += arr;
        }
      }
      if (!res.gross && res.components.length) res.gross = _sum(res.components.map(function (c) { return c.amt; }));
      if (!res.net && res.gross) res.net = res.gross - res.deductions;
      res.variable = Math.round(res.variable); res.arrears = Math.round(res.arrears);
      res.fixedNet = Math.max(0, Math.round(res.net - res.variable - res.arrears));
      if (!res.net) res.warnings.push({ lvl: 'warn', text: 'Net pay not found on this slip.' });
      return res;
    }

    /* ---- Form 16 (Part A: TDS summary from TRACES; Part B: salary and tax) ---- */
    function drParseForm16(lines) {
      var res = { kind: 'form16', part: '', ay: '', from: '', to: '', employer: '', name: '', pan: '', tan: '', gross: 0, salaryIncome: 0, taxable: 0, tax: 0, paid: 0, tds: 0, warnings: [] };
      var all = (lines || []).join('\n');
      res.part = /\bpart\s*b\b|annexure/i.test(all) && /gross\s*salary/i.test(all) ? 'B' : (/\bpart\s*a\b/i.test(all) ? 'A' : '');
      var ay = all.match(/assessment\s*year\s*[:\-]?\s*(20\d{2})\s*[-–]\s*(\d{2,4})/i) || all.match(/\b(20\d{2})-(\d{2})\b/);
      if (ay) res.ay = ay[1] + '-' + String(ay[2]).slice(-2);
      var per = all.match(/(\d{1,2}-[A-Za-z]{3}-\d{4})\s+(\d{1,2}-[A-Za-z]{3}-\d{4})/);
      if (per) { var a = drLeadDate(per[1]), b = drLeadDate(per[2]); res.from = a ? a.iso : ''; res.to = b ? b.iso : ''; }
      var hi = (lines || []).findIndex(function (l) { return /name\s*and\s*address\s*of\s*the\s*employer/i.test(l); });
      if (hi >= 0) {
        var blk = lines.slice(hi + 1, hi + 12).map(function (l) { return String(l).replace(/\s+/g, ' ').trim(); });
        res.employer = (blk[0] || '').slice(0, 60);
        var nmL = blk.slice(1).find(function (l) { return /^[A-Z][A-Z.]+(\s+[A-Z][A-Z.]+){1,4}$/.test(l) && !/\b(MARG|ROAD|NAGAR|FLOOR|STREET|LIMITED|LTD|BANK|MUMBAI|DELHI|INDIA)\b/.test(l); });
        if (nmL) res.name = _cleanName(nmL);
      }
      var pe = all.match(/PAN\s*of\s*(?:the\s*)?Employee\s*[:\-]?\s*([A-Z]{5}\d{4}[A-Z])/i);
      if (pe) res.pan = pe[1];
      else { var pl = (lines || []).find(function (l) { return (String(l).match(/[A-Z]{5}\d{4}[A-Z]/g) || []).length >= 2; }); if (pl) { var ps = pl.match(/[A-Z]{5}\d{4}[A-Z]/g); res.pan = ps[ps.length - 1]; } }
      var tn = all.match(/\b([A-Z]{4}\d{5}[A-Z])\b/); if (tn) res.tan = tn[1];
      if (res.part === 'B') {
        var gi = (lines || []).findIndex(function (l) { return /gross\s*salary/i.test(l); });
        for (var i = Math.max(0, gi); gi >= 0 && i < Math.min(lines.length, gi + 14); i++) {
          if (/^\s*\(d\)\s*total\b/i.test(lines[i])) { res.gross = _valAfter(lines, i, 1000) || 0; break; }
        }
        if (!res.gross) res.gross = _find(lines, /salary\s*as\s*per\s*provisions\s*contained\s*in\s*section\s*17\s*\(1\)/i, 1000);
        res.salaryIncome = _find(lines, /income\s*chargeable\s*under\s*the\s*head\s*["“”']?salaries/i, 1000);
        res.taxable = _find(lines, /total\s*taxable\s*income/i, 1000);
        res.tax = _find(lines, /^\s*\d*\.?\s*net\s*tax\s*payable/i, 0) || _find(lines, /tax\s*payable\s*\(/i, 0);
      } else {
        var ti = (lines || []).findIndex(function (l) { return /^\s*total\s*\(rs\.?\)/i.test(l); });
        if (ti >= 0) { var nums = drRupees(lines[ti]); var am = drAmounts(lines[ti]); var v = am.length ? am : nums; res.paid = v[0] || 0; res.tds = v[1] || 0; }
        res.gross = res.paid;
      }
      res.monthly = res.gross ? Math.round(res.gross / 12) : 0;
      if (!res.gross) res.warnings.push({ lvl: 'warn', text: 'Salary figure not found on this Form 16.' });
      return res;
    }

    /* ---- ITR: acknowledgement (ITR-V), full return, or the CA's computation of income ----
       Salaried (ITR-1/2) and business (ITR-3/4, presumptive 44AD/44ADA) alike. */
    function drParseItr(lines) {
      var res = { kind: 'itr', form: '', ay: '', pan: '', name: '', ack: '', income: 0, gti: 0, salary: 0, business: 0, houseProp: 0, otherSrc: 0, capGains: 0,
                  turnover: 0, tax: 0, taxPaid: 0, filed: '', computation: false, warnings: [] };
      lines = (lines || []).map(function (l) { return String(l || '').replace(/\s+/g, ' ').trim(); });
      var all = lines.join('\n');
      var ay = all.match(/assessment\s*year\s*[:\-]?\s*(20\d{2})\s*[-–\/]\s*(\d{2,4})/i) || all.match(/\bA\.?\s*Y\.?\s*[:\-]?\s*(20\d{2})\s*[-–\/]\s*(\d{2,4})/);
      if (ay) res.ay = ay[1] + '-' + String(ay[2]).slice(-2);
      var fm = all.match(/form\s*(?:number|no\.?|type)\s*[:\-]?\s*(ITR\s*[-–]?\s*[1-7])\b/i);
      if (!fm) { var fl = lines.find(function (l) { return /\bITR\s*-?\s*[1-7]\b/i.test(l) && !/filed\s*and\s*verified|where\s*the\s*data/i.test(l); }); if (fl) fm = fl.match(/(ITR\s*-?\s*[1-7])/i); }
      if (fm) res.form = fm[1].toUpperCase().replace(/\s|–/g, '').replace(/ITR(\d)/, 'ITR-$1');
      var pn = all.match(PAN_RE); if (pn) res.pan = pn[1];
      var ak = all.match(/acknowledg(?:e)?ment\s*(?:number|no\.?)\s*[:\-]?\s*(\d{10,20})/i); if (ak) res.ack = ak[1];
      var nm = all.match(/\b[Nn][Aa][Mm][Ee]\s*(?:[Oo][Ff]\s*(?:[Tt][Hh][Ee]\s*)?[Aa][Ss][Ss][Ee][Ss][Ss][Ee][Ee])?\s*[:\-]?\s*([A-Z][A-Z .]{2,40}?)(?=\n|\s{2,}|\s+PAN\b|\s+PROP\b|$)/); if (nm) res.name = _cleanName(nm[1]);
      var fd = all.match(/(?:filed|submitted|e-?filing)[^\n]{0,40}?on\s*[:\-]?\s*(\d{1,2}[\-\/.]\d{1,2}[\-\/.]\d{2,4}|\d{1,2}[\-\s][A-Za-z]{3}[\-\s]\d{4})/i);
      if (fd) { var fdd = drLeadDate(fd[1]); if (fdd) res.filed = fdd.iso; }
      res.computation = /computation\s*of\s*(total\s*)?income|statement\s*of\s*income/i.test(all) && !/acknowledg/i.test(all);
      var NOT_TOTAL = /(gross|loss|book\s*profit|adjusted|deemed|exempt|agricultur|under\s*mat|under\s*amt|tax\s*on)/i;
      res.income = _find(lines, /(^|\s)(net\s*)?total\s*income\b/i, 1000, NOT_TOTAL);
      res.gti = _find(lines, /gross\s*total\s*income/i, 1000);
      res.salary = _find(lines, /income\s*(from|under\s*the\s*head)?\s*["“]?salar|^salar(y|ies)\b|income\s*chargeable\s*under\s*the\s*head\s*["“]?salar/i, 1000, /exempt|allowance/i);
      /* business income after depreciation is added back; plain "net profit" only if nothing better */
      res.business = _first(lines, [/(profits?\s*(and|&)\s*gains?\s*(of|from)\s*business|income\s*from\s*business|business\s*(or|\/)\s*profession)/i,
        /(presumptive\s*income|section\s*44ad|u\/s\s*44ad|44ada)/i, /net\s*profit/i], 1000, /loss\s*brought|speculat|as\s*per\s*profit/i)
        || _find(lines, /net\s*profit/i, 1000);
      res.houseProp = _find(lines, /income\s*from\s*house\s*property|house\s*property/i, 1000);
      res.otherSrc = _find(lines, /income\s*from\s*other\s*sources|other\s*sources/i, 1000);
      res.capGains = _find(lines, /capital\s*gains?/i, 1000);
      res.turnover = _find(lines, /(gross\s*(turnover|receipts)|total\s*turnover|turnover\s*\/\s*gross|sales\s*\/\s*turnover|turnover)/i, 1000);
      res.tax = _find(lines, /(total\s*tax\s*,?\s*interest\s*(and|&)\s*fee\s*payable|net\s*tax\s*payable|tax\s*payable\s*on\s*total\s*income|total\s*tax\s*payable|tax\s*on\s*total\s*income)/i, 0);
      res.taxPaid = _find(lines, /taxes\s*paid|total\s*taxes\s*paid/i, 0);
      if (!res.income && res.gti) res.income = res.gti;
      /* what a bank counts: gross total income (80C savings are still income) less the tax */
      res.assessable = Math.max(0, (res.gti || res.income) - (res.tax || 0));
      res.occ = res.business ? 'self' : (res.salary ? 'salaried' : (/ITR-[34]/.test(res.form) ? 'self' : (/ITR-[12]/.test(res.form) ? 'salaried' : '')));
      if (!res.income) res.warnings.push({ lvl: 'warn', text: 'Total income not found on this ITR.' });
      if (res.computation) res.warnings.push({ lvl: 'info', text: 'This is a computation of income, not the filed return. Ask for the ITR-V acknowledgement too.' });
      return res;
    }

    function drClassify(lines) {
      var all = (lines || []).join('\n');
      if (all.replace(/\s/g, '').length < 60) return 'scanned';
      if (/form\s*no\.?\s*16\b/i.test(all) && /(section\s*203|tax\s*deducted\s*at\s*source|TRACES|part\s*[ab])/i.test(all)) return 'form16';
      if (/(income\s*tax\s*return|itr-?v\b|\bITR\s*-?\s*[1-7]\b|sahaj|sugam|computation\s*of\s*(total\s*)?income|statement\s*of\s*income)/i.test(all) && /(total\s*income|gross\s*total\s*income)/i.test(all)) return 'itr';
      if (/(pay\s*slip|payslip|salary\s*slip|salary\s*statement|pay\s*statement|net\s*pay|take\s*home|net\s*salary)/i.test(all) && /(earnings|deductions|basic|gross)/i.test(all)) return 'salary';
      var dated = (lines || []).filter(function (l) { var d = drLeadDate(l); return d && drAmounts(String(l).replace(d.text, ' ')).length; }).length;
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
    function drParse(kind, lines, opts) {
      if (kind === 'bank') return drParseBank(lines, opts);
      if (kind === 'itr') return drParseItr(lines);
      if (kind === 'salary') return drParseSalary(lines);
      if (kind === 'form16') return drParseForm16(lines);
      return null;
    }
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
        var kind = drClassify(r.lines), data = drParse(kind, r.lines, { borrower: opts.borrower, today: opts.today });
        var w = (data && data.warnings) || [];
        if (kind === 'scanned') w = [{ lvl: 'info', text: 'Scanned copy — no text inside to read. Type the figures in.' }];
        if (kind === 'unknown') w = [{ lvl: 'info', text: 'Not recognised as a bank statement, ITR, Form 16 or salary slip.' }];
        return { name: name, kind: kind, data: data, warnings: w, pages: r.pages };
      }).catch(function (e) {
        var pw = e && /password/i.test(String(e.name || '') + String(e.message || ''));
        return { name: name, kind: 'error', warnings: [{ lvl: 'bad', text: pw ? 'Password not given — file not read.' : 'Could not open this PDF.' }] };
      });
    }

    /* several files -> the figures to offer, each with where it came from,
       plus the cross-checks a bank's credit desk makes between the papers */
    function drCombine(results, opts) {
      opts = opts || {};
      var f = [], banks = [], itrs = [], slips = [], f16 = [];
      (results || []).forEach(function (r) {
        if (!r || !r.data) return;
        if (r.kind === 'bank') banks.push(r); else if (r.kind === 'itr') itrs.push(r); else if (r.kind === 'salary') slips.push(r); else if (r.kind === 'form16') f16.push(r);
      });
      var add = function (key, label, value, src, extra) { if (value || key === 'bounces') f.push(Object.assign({ key: key, label: label, value: Math.round(value || 0), src: src }, extra || {})); };
      var checks = [], C = function (lvl, text) { checks.push({ lvl: lvl, text: text }); };
      var b = banks.length ? banks.slice().sort(function (x, y) { return (y.data.months || 0) - (x.data.months || 0); })[0] : null, d = b ? b.data : null;
      if (d) {
        var src = (d.bank || 'Bank statement') + (d.months ? (' · ' + d.months + ' months') : '');
        add('abb', 'Average bank balance', d.abb, src + ' · 5th/15th/25th');
        add('minBal', 'Lowest balance near EMI date', d.minBal, src);
        add('credits', 'Average credits per month', d.credits, src + ' · own transfers and refunds left out');
        add('emis', 'Existing EMIs per month', d.emiTotal, src + (d.emis && d.emis.length ? (' · ' + d.emis.map(function (e) { return '₹' + _in(e.amt) + ' on the ' + e.day + 'th'; }).join(', ')) : ''));
        add('bounces', 'Cheque / ECS returns', d.bounces || 0, src);
      }
      /* salary: fixed take-home from the slips; bonus and arrears left out */
      var sl = slips.map(function (s) { return s.data; }).filter(function (x) { return x.net; }).sort(function (a, c) { return String(a.month).localeCompare(String(c.month)); });
      if (sl.length) {
        var fixed = sl.map(function (x) { return x.fixedNet || x.net; }), varAvg = _avg(sl.map(function (x) { return x.variable || 0; }));
        add('salary', 'Net salary per month (fixed)', _avg(fixed), sl.length + ' salary slip' + (sl.length > 1 ? 's' : '') + (varAvg ? (' · bonus / variable pay ₹' + _in(varAvg) + ' a month left out') : ''), { variable: Math.round(varAvg) });
        var doj = sl.map(function (x) { return x.doj; }).filter(Boolean)[0];
        if (doj && opts.today) add('vintage', 'Years in this job', Math.floor(_days(doj, opts.today) / 365.25), 'Salary slip · joined ' + _dmy(doj));
        /* the slip's net pay should arrive in the bank the same month */
        if (d && d.salaryList && d.salaryList.length) {
          var hit = 0, miss = [];
          sl.forEach(function (x) {
            var c = d.salaryList.find(function (y) { return y.ym === x.month; });
            if (c && Math.abs(c.amt - x.net) <= Math.max(10, x.net * 0.02)) hit++; else if (x.month >= d.from.slice(0, 7) && x.month <= d.to.slice(0, 7)) miss.push(x.month);
          });
          if (hit) C('ok', 'Salary slips match the salary credited in the bank (' + hit + ' of ' + sl.length + ' months).');
          if (miss.length) C('bad', 'Salary slip for ' + miss.join(', ') + ' does not match the bank credit. Verify the slip with the employer.');
        } else if (d && !d.salaryMonths) C('warn', 'No salary credit in this bank statement. Ask for the account the salary is paid into.');
      } else if (d && d.salaryMonths) {
        add('salary', 'Net salary per month', d.salaryMin && d.salaryMonths >= 3 ? d.salaryMedian : d.salary, src + ' · salary credits (' + d.salaryMonths + ' months)');
      }
      if (f16.length) {
        var fb = f16.map(function (x) { return x.data; }).sort(function (a, c) { return (c.gross || 0) - (a.gross || 0) || String(c.ay).localeCompare(String(a.ay)); })[0];
        add('f16', 'Form 16 salary per month (gross)', fb.monthly, 'Form 16' + (fb.ay ? (' · AY ' + fb.ay) : '') + (fb.employer ? (' · ' + fb.employer) : ''), { info: true });   // shown, not filled in
        if (sl.length) {
          var g = _avg(sl.map(function (x) { return x.gross - (x.variable || 0); }));
          if (g && fb.monthly && Math.abs(g - fb.monthly) / Math.max(g, fb.monthly) > 0.35) C('warn', 'Form 16 salary (₹' + _in(fb.monthly) + ' a month, AY ' + fb.ay + ') and the current slips (₹' + _in(g) + ' gross) differ a lot — a raise, or a different job. Ask.');
          else C('ok', 'Form 16 and salary slips agree on the salary level.');
          var e1 = (sl[0].employer || '').toLowerCase().split(/\s+/)[0], e2 = (fb.employer || '').toLowerCase().split(/\s+/)[0];
          if (e1 && e2 && e1 !== e2) C('warn', 'Employer on the Form 16 (' + fb.employer + ') is not the employer on the slips (' + sl[0].employer + ').');
        }
      }
      if (itrs.length) {
        var it = itrs.map(function (x) { return x.data; }).filter(function (x) { return x.income; }).sort(function (x, y) { return String(y.ay).localeCompare(String(x.ay)); });
        var lab = function (x) { return (x.form || 'ITR') + (x.ay ? (' · AY ' + x.ay) : '') + (x.business ? ' · business income ₹' + _in(x.business) : '') + (x.salary ? ' · salary ₹' + _in(x.salary) : ''); };
        if (it[0]) add('itr1', 'ITR income, latest year (after tax)', it[0].assessable || it[0].income, lab(it[0]), { occ: it[0].occ });
        if (it[1]) add('itr2', 'ITR income, year before (after tax)', it[1].assessable || it[1].income, lab(it[1]));
        if (it[0] && it[1] && it[1].income && it[0].income < it[1].income * 0.8) C('warn', 'ITR income fell ' + Math.round((1 - it[0].income / it[1].income) * 100) + '% from AY ' + it[1].ay + ' to AY ' + it[0].ay + '. Banks take the lower year when income is falling.');
        if (it.length === 1) C('info', 'Only one year’s ITR. Banks ask for two (three for business loans).');
        if (it[0] && d && d.credits && it[0].occ === 'self' && it[0].turnover && d.credits * 12 < it[0].turnover * 0.3) C('warn', 'Turnover in the ITR is much higher than what passes through this bank account. Ask for the business account.');
      }
      /* same person on every paper? */
      var pans = {}; [d].concat(f16.map(function (x) { return x.data; }), itrs.map(function (x) { return x.data; })).forEach(function (x) { if (x && x.pan) pans[x.pan] = 1; });
      var pk = Object.keys(pans);
      if (pk.length > 1) C('bad', 'Different PAN numbers on the papers: ' + pk.join(', ') + '.');
      else if (pk.length === 1 && (f16.length || itrs.length) && d && d.pan) C('ok', 'PAN ' + pk[0] + ' is the same on the bank statement and the tax papers.');
      var names = [d && d.holder].concat(sl.map(function (x) { return x.name; }), f16.map(function (x) { return x.data.name; }), itrs.map(function (x) { return x.data.name; })).filter(Boolean);
      if (opts.borrower) names.forEach(function (n) { if (!_nameMatch(opts.borrower, n)) C('bad', '“' + n + '” on the papers does not match the borrower “' + opts.borrower + '”.'); });
      if (d && d.breaks === 0 && d.checked > 20 && d.totalsOk !== false && d.closingOk !== false) C('ok', 'Bank statement adds up line by line' + (d.totalsOk || d.closingOk ? ' and matches its printed totals' : '') + ' — no sign of editing.');
      f.checks = checks;
      return f;
    }

    window.drLeadDate = drLeadDate; window.drAmounts = drAmounts; window.drRupees = drRupees;
    window.drParseBank = drParseBank; window.drParseItr = drParseItr; window.drParseSalary = drParseSalary; window.drParseForm16 = drParseForm16;
    window.drClassify = drClassify; window.drItemsToLines = drItemsToLines; window.drCombine = drCombine; window.drParse = drParse;
    window.drReadFile = drReadFile; window.drPdfjs = drPdfjs; window.drPdfLines = drPdfLines;
  })();
