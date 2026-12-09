  /* ===================== Credit appraisal (loan eligibility) =====================
     How much can this borrower safely be lent? Worked the way Indian banks and
     NBFCs appraise a retail loan — the five Cs, with the papers as evidence:

       Capacity    income from the salary slip / ITR, never more than what reaches
                   the bank; FOIR (all EMIs as a share of income) set by income slab
       Banking     average bank balance must cover the EMI
       Character   bureau score, overdue/settled accounts, cheque/ECS returns, and
                   this borrower's record with us
       Collateral  loan-to-value by property type, only on verified title
       Conditions  job / business vintage, age when the loan ends

     The three amounts are three readings of bank policy: minimum = the cautious
     end of what banks allow, average = the typical bank, maximum = the liberal end
     (NBFC-like). Each is the LOWEST of every limit that applies, then cut for risk.

     BANK_POLICY below is drawn from published bank / NBFC practice (SBI, HDFC and
     others; see CHANGELOG 2.36.0). These are industry norms, not RBI rules —
     each bank sets its own within its board-approved credit policy.

     Repayment is this book's model — FLAT interest: EMI = P x (1/n + r).
     Interest-only (byaj) loans are assessed as if repaid over 24 months. */
  (function () {
    var BANK_POLICY = {
      /* FOIR by net monthly income, salaried [min, avg, max] %; self-employed 5 points lower */
      foirSlabs: [
        { upTo: 25000, pct: [40, 45, 50] },
        { upTo: 50000, pct: [45, 50, 55] },
        { upTo: 100000, pct: [50, 55, 60] },
        { upTo: Infinity, pct: [55, 60, 65] }
      ],
      selfFoirLess: 5,
      /* loan-to-value by property type, % [min, avg, max] */
      ltv: {
        residential: [60, 65, 70], rented: [55, 60, 65], commercial: [50, 55, 65],
        industrial: [40, 50, 55], plot: [40, 45, 50]
      },
      /* unsecured ceiling: multiple of net monthly income (SBI: 24x for salaried);
         business: 4-5x monthly net profit */
      multSalaried: [12, 20, 24],
      multSelf: [4, 4.5, 5],
      abbCover: [2, 1.5, 1],            // average balance >= this many times the EMI
      itrHaircut: [60, 70, 75],         // % of business ITR income counted
      ageMax: { salaried: 60, self: 65, secured: 70 },   // age when the loan ends
      ageMin: 21,
      cardPct: 5,                       // credit-card outstanding: 5% counted as a monthly obligation
      round: 5000,
      ioAssessMonths: 24
    };
    var PROP_TYPES = [['residential', 'House / flat'], ['rented', 'House, rented out'],
      ['commercial', 'Shop / office'], ['industrial', 'Industrial'], ['plot', 'Open plot']];

    function _n(v) { v = Number(v); return isFinite(v) ? v : 0; }
    function _pos(v) { return Math.max(0, _n(v)); }
    function apprFoir(income, self, t, P) {
      P = P || BANK_POLICY;
      var s = P.foirSlabs.find(function (x) { return income <= x.upTo; }) || P.foirSlabs[P.foirSlabs.length - 1];
      return s.pct[t] - (self ? P.selfFoirLess : 0);
    }

    /* ---- this borrower's record with us ------------------------------------ */
    function apprPast(key, excludeId, book) {
      var out = { loans: 0, active: 0, closed: 0, activeEmi: 0, bounces: 0, lateFees: 0, inArrears: 0 };
      if (!key) return out;
      (book || []).forEach(function (l) {
        if (!l || l.id === excludeId || l._test) return;
        var k = (typeof custKeyOf === 'function') ? custKeyOf(l) : '';
        if (k !== key) return;
        out.loans++;
        var closed = /closed|settled|foreclosed/i.test(String(l.status || ''));
        if (closed) out.closed++; else { out.active++; out.activeEmi += _pos(l.emi); }
        (Array.isArray(l.charges) ? l.charges : []).forEach(function (c) {
          if (!c) return;
          if (/bounce/i.test(String(c.type || ''))) out.bounces++;
          else if (/late/i.test(String(c.type || ''))) out.lateFees++;
        });
        if (!closed && _pos(l.arrears) > 0) out.inArrears++;
      });
      return out;
    }

    function _ageAt(dob, fromIso, months) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(String(dob || ''))) return null;
      var b = new Date(dob + 'T00:00:00'), s = /^\d{4}-\d{2}-\d{2}$/.test(String(fromIso || '')) ? new Date(fromIso + 'T00:00:00') : new Date();
      if (isNaN(b) || isNaN(s)) return null;
      var e = new Date(s.getFullYear(), s.getMonth() + Math.max(0, Math.round(_n(months))), s.getDate());
      var a = e.getFullYear() - b.getFullYear();
      if (e.getMonth() < b.getMonth() || (e.getMonth() === b.getMonth() && e.getDate() < b.getDate())) a--;
      return a;
    }
    function _floorTo(v, step) {
      v = Math.max(0, v || 0);
      if (!isFinite(v)) return 0;
      if (v >= step) return Math.floor(v / step) * step;
      return Math.floor(v / 1000) * 1000;
    }
    function inrA(v) { return (typeof inr === 'function') ? inr(Math.round(v || 0)) : ('₹' + Math.round(v || 0).toLocaleString('en-IN')); }

    /* ---- the engine (pure: data in, result out) ----------------------------- */
    function apprCompute(inp, P, past) {
      P = P || BANK_POLICY; inp = inp || {}; past = past || apprPast('', null, []);
      var res = { ok: false, errors: [], tiers: [], flags: [], grade: '', score: 0, recommended: 0, recTier: -1, knockouts: [] };
      var flag = function (lvl, text) { res.flags.push({ lvl: lvl, text: text }); };

      var self = inp.occ === 'self';
      var S = _pos(inp.salary), C = _pos(inp.credits), abb = _pos(inp.abb);
      var cardObl = Math.round(_pos(inp.cardOut) * P.cardPct / 100);
      var emis = _pos(inp.emis) + cardObl;                 // every monthly obligation, cards included
      var checks = Array.isArray(inp.docChecks) ? inp.docChecks : [];
      var verified = checks.filter(function (x) { return x && x.lvl === 'ok'; }).length;
      var mismatch = checks.filter(function (x) { return x && x.lvl === 'bad'; }).length;
      var tamper = !!inp.tamper, gamble = Math.max(0, Math.round(_n(inp.gambling))), lowDays = Math.max(0, Math.round(_n(inp.lowDays)));
      var itr = [_pos(inp.itr1), _pos(inp.itr2)].filter(function (x) { return x > 0; });
      var Im = itr.length ? itr.reduce(function (a, x) { return a + x; }, 0) / itr.length / 12 : 0;
      var b = Math.max(0, Math.round(_n(inp.bounces)));
      var r = _pos(inp.rate) / 100, n = Math.round(_pos(inp.tenure)), io = !!inp.interestOnly;
      var scoreRaw = (inp.score === '' || inp.score == null) ? null : _n(inp.score);
      var ntc = scoreRaw !== null && scoreRaw <= 0;
      var score = (scoreRaw !== null && !ntc) ? scoreRaw : null;

      if (!S && !Im && !C) res.errors.push(self ? 'Enter the ITR income, or read the papers.' : 'Enter the net salary, or read the papers.');
      if (!io && !n) res.errors.push('Enter the tenure on the loan form.');
      if (io && !r) res.errors.push('Enter the interest rate on the loan form.');
      if (res.errors.length) return res;

      var per = io ? (1 / P.ioAssessMonths + r) : (1 / n + r);
      var secured = !!inp.secured && _pos(inp.propValue) > 0;
      var propOk = secured && !!inp.titleOk;
      var ltvT = P.ltv[inp.propType] || P.ltv.residential;
      var mult = self ? P.multSelf : P.multSalaried;

      var bouncePen = [1, 0.9, 0.8, 0.5][Math.min(b, 3)];
      var bureauPen = 1;
      if (score !== null) bureauPen = score >= 700 ? 1 : score >= 650 ? 0.85 : score >= 600 ? 0.6 : 0.4;
      else if (ntc) bureauPen = 0.9;
      var overduePen = inp.overdue ? 0.5 : 1;
      var riskMult = bouncePen * bureauPen * overduePen;

      for (var t = 0; t < 3; t++) {
        var It = Im ? Im * (self ? P.itrHaircut[t] / 100 : 1) : 0;
        var declared = [S, It].filter(function (x) { return x > 0; });
        var inc, basis;
        if (declared.length) {
          inc = t === 0 ? Math.min.apply(null, declared) : t === 2 ? Math.max.apply(null, declared)
              : declared.reduce(function (a, x) { return a + x; }, 0) / declared.length;
          basis = 'papers';
          if (C && inc > C) { inc = C; basis = 'bank'; }        // income must reach the bank
        } else { inc = C * [0.4, 0.5, 0.6][t]; basis = 'credits'; }
        var foir = apprFoir(inc, self, t, P);
        var emiF = Math.max(0, inc * foir / 100 - emis);
        /* average-balance cover limits a business borrower (banking surrogate) or
           anyone whose income rests on bank credits alone; for a salaried
           borrower banks go by FOIR and use the balance only as a conduct signal */
        var emiB = (abb && (self || basis === 'credits')) ? abb / P.abbCover[t] : Infinity;
        var emiCap = Math.min(emiF, emiB) * riskMult;
        var p = emiCap / per, limitBy = emiB < emiF ? 'balance' : 'income';
        var capMult = propOk ? Infinity : inc * mult[t];
        var capLtv = propOk ? _pos(inp.propValue) * ltvT[t] / 100 : Infinity;
        if (capMult < p) { p = capMult; limitBy = 'income multiple'; }
        if (capLtv < p) { p = capLtv; limitBy = 'property'; }
        res.tiers.push({ income: inc, basis: basis, foir: foir, emiIncome: emiF, emiBank: emiB,
                         mult: propOk ? 0 : mult[t], capMult: capMult, ltv: propOk ? ltvT[t] : 0, cap: capLtv,
                         limitBy: limitBy, principal: _floorTo(p, P.round) });
      }
      res.tiers[1].principal = Math.max(res.tiers[1].principal, res.tiers[0].principal);
      res.tiers[2].principal = Math.max(res.tiers[2].principal, res.tiers[1].principal);
      res.tiers.forEach(function (x) { x.emi = Math.round(io ? x.principal * r : x.principal * per); });
      res.riskMult = riskMult; res.per = per; res.interestOnly = io; res.secured = propOk; res.cardObl = cardObl;

      /* ---- risk score (points out of 100), the way a bank scorecard weighs it ---- */
      var mid = res.tiers[1], pts = 0, parts = [];
      var add = function (k, v, max) { pts += v; parts.push({ k: k, v: v, max: max }); };
      var foirAfter = mid.income ? (emis + mid.emi) / mid.income : 1;
      add('Repayment capacity (all EMIs ' + Math.round(foirAfter * 100) + '% of income)', foirAfter <= 0.35 ? 20 : foirAfter <= 0.45 ? 16 : foirAfter <= 0.55 ? 11 : foirAfter <= 0.65 ? 5 : 0, 20);
      add('Credit bureau', inp.overdue ? 0 : score === null ? (ntc ? 10 : 8) : score >= 750 ? 20 : score >= 700 ? 16 : score >= 650 ? 9 : score >= 600 ? 4 : 0, 20);
      var conduct = [10, 6, 3, 0][Math.min(b, 3)] + (lowDays >= 15 ? 0 : lowDays >= 8 ? 2 : lowDays >= 3 ? 4 : 5) - Math.min(5, gamble * 2);
      add('Banking conduct (returns, low balance)', Math.max(0, conduct), 15);
      var ver = Math.min(8, verified * 3) - Math.min(8, mismatch * 4);
      var regular = self ? (_pos(inp.itr2) ? 7 : _pos(inp.itr1) ? 4 : 0) : (_n(inp.salaryMonths) >= 6 ? 7 : _n(inp.salaryMonths) >= 3 ? 5 : S ? 3 : 0);
      add('Income proof and regularity', Math.max(0, ver + regular), 15);
      var vin = (inp.vintage === '' || inp.vintage == null) ? null : _pos(inp.vintage);
      add('Job / business stability', vin === null ? 4 : vin >= 3 ? 10 : vin >= (self ? 2 : 1) ? 6 : 0, 10);
      var obl = mid.income ? emis / mid.income : 1;
      add('Existing borrowing', obl <= 0.10 ? 10 : obl <= 0.25 ? 7 : obl <= 0.40 ? 3 : 0, 10);
      add('Security', propOk ? 10 : 0, 10);
      var pastAdj = (past.closed > 0 && past.bounces === 0 ? 5 : 0) - Math.min(15, past.bounces * 5) - (past.lateFees > 3 ? 5 : 0) - (past.inArrears ? 10 : 0);
      if (past.loans) add('Record with us', pastAdj, 5);
      res.score = Math.max(0, Math.min(100, Math.round(pts)));
      res.scoreParts = parts;

      var ageNow = _ageAt(inp.dob, inp.disb, 0), age = _ageAt(inp.dob, inp.disb, io ? P.ioAssessMonths : n);
      var ageLimit = propOk ? P.ageMax.secured : (self ? P.ageMax.self : P.ageMax.salaried);
      res.ageAtEnd = age; res.ageLimit = ageLimit;
      if (b >= 3 && score !== null && score < 650) res.knockouts.push('3 or more returns in 6 months and a bureau score under 650');
      if (inp.overdue && !propOk) res.knockouts.push('Overdue, settled or written-off loan in the credit report, with no verified security');
      if (age !== null && age > ageLimit) res.knockouts.push('Borrower will be ' + age + ' when the loan ends; banks lend up to ' + ageLimit + (propOk ? ' against property' : (self ? ' for business owners' : ' for salaried borrowers')));
      if (ageNow !== null && ageNow < P.ageMin) res.knockouts.push('Borrower is under ' + P.ageMin);
      if (!mid.principal) res.knockouts.push('No repayment capacity left after existing EMIs');
      if (tamper) res.knockouts.push('Bank statement does not add up — it may have been edited');
      if (gamble >= 3) res.knockouts.push(gamble + ' payments to betting / gaming apps in the bank statement');
      if (checks.some(function (x) { return x && x.lvl === 'bad' && /PAN/.test(x.text); })) res.knockouts.push('Different PAN numbers on the papers');
      res.grade = res.knockouts.length ? 'D' : res.score >= 75 ? 'A' : res.score >= 60 ? 'B' : res.score >= 45 ? 'C' : 'D';
      res.recTier = (res.grade === 'A' || res.grade === 'B') ? 1 : res.grade === 'C' ? 0 : -1;
      res.recommended = res.recTier >= 0 ? res.tiers[res.recTier].principal : 0;

      /* ---- observations, most serious first ---- */
      res.knockouts.forEach(function (k) { flag('bad', k + '.'); });
      (inp.docFlags || []).forEach(function (f) { if (f && f.text) flag(f.lvl || 'info', f.text); });
      checks.forEach(function (f) { if (f && f.text && f.lvl !== 'ok') flag(f.lvl || 'info', f.text); });
      if (cardObl) flag('info', 'Credit cards: 5% of ₹' + Math.round(_pos(inp.cardOut)).toLocaleString('en-IN') + ' outstanding (' + inrA(cardObl) + ') counted as an EMI.');
      if (_pos(inp.variable)) flag('info', 'Bonus / variable pay of about ' + inrA(_pos(inp.variable)) + ' a month was not counted — only fixed salary is.');
      if (b >= 3) flag('bad', b + ' cheque / ECS returns in 6 months. Amounts halved; take a guarantor and post-dated cheques, or decline.');
      else if (b) flag('warn', b + ' cheque / ECS return' + (b > 1 ? 's' : '') + ' in 6 months. Amounts reduced ' + Math.round((1 - bouncePen) * 100) + '%.');
      if (inp.overdue) flag('bad', 'Credit report shows an overdue, settled or written-off loan. Amounts halved.');
      if (score !== null && score < 650) flag(score < 600 ? 'bad' : 'warn', 'Bureau score ' + score + ' is below the 650 most lenders accept. Amounts reduced ' + Math.round((1 - bureauPen) * 100) + '%.');
      else if (score !== null && score < 700) flag('warn', 'Bureau score ' + score + ' is fair. Amounts reduced 15%.');
      if (secured && !inp.titleOk) flag('bad', 'Property title not verified. Property was not counted until the chain of title is checked.');
      if (past.inArrears) flag('bad', 'Behind on a current loan with you.');
      if (S && Im && Math.abs(Im - S) / Math.max(Im, S) > 0.3) flag('warn', 'ITR income and salary differ by more than 30%. Ask why before relying on either.');
      var decl = Math.max(S + _pos(inp.variable), Im);   // bonus reaches the bank too
      if (C && decl && C > decl * 1.5) flag('warn', 'Bank credits are well above declared income. Check for cash deposits, transfers between own accounts or loan money routed in.');
      if (C && decl && decl > C * 1.2) flag('warn', 'Declared income is higher than what reaches the bank. Only the banked amount is counted.');
      if (!S && !Im) flag('warn', 'No income proof. Amounts are based on bank credits alone.');
      if (_pos(inp.minBal) && mid.emi && _pos(inp.minBal) < mid.emi) flag('warn', 'Balance around the EMI date falls below the recommended EMI. Set the EMI date after salary or sales credit.');
      if (inp.secured && !_pos(inp.propValue)) flag('warn', 'Secured loan without a property value. Property was not counted.');
      if (vin !== null && vin < (self ? 2 : 1)) flag('warn', (self ? 'Business' : 'Job') + ' vintage under ' + (self ? '2 years' : '1 year') + '.');
      if (age !== null && age <= ageLimit && age > ageLimit - 3) flag('warn', 'Borrower will be ' + age + ' when the loan ends, close to the ' + ageLimit + ' limit.');
      if (past.bounces) flag('warn', past.bounces + ' cheque bounce' + (past.bounces > 1 ? 's' : '') + ' on earlier loans with you.');
      if (past.active) flag('info', 'Already has ' + past.active + ' active loan' + (past.active > 1 ? 's' : '') + ' with you (EMI ' + inrA(past.activeEmi) + '). Make sure it is in existing EMIs.');
      if (scoreRaw === null && !inp.overdue) flag('info', 'Credit bureau not checked. Pull the CIBIL report before sanction.');
      if (ntc) flag('warn', 'No credit history. Lean on the guarantor, security and bank statement.');
      if (!abb) flag('info', 'Average bank balance not entered. The balance-cover check was skipped.');
      if (io) flag('info', 'Interest-only loan: assessed as if repaid over ' + P.ioAssessMonths + ' months.');
      if (past.closed && !past.bounces && !past.inArrears) flag('ok', past.closed + ' loan' + (past.closed > 1 ? 's' : '') + ' with you closed without a bounce.');
      checks.forEach(function (f) { if (f && f.text && f.lvl === 'ok') flag('ok', f.text); });
      res.ok = true;
      return res;
    }

    window.APPR_POLICY = BANK_POLICY;
    window.apprFoir = apprFoir;
    window.apprCompute = apprCompute;
    window.apprPast = apprPast;

    /* ===================== UI ===================== */
    var GRADE = {
      A: { t: 'Low risk', d: 'Lend the recommended amount.' },
      B: { t: 'Acceptable', d: 'Lend the recommended amount with standard security.' },
      C: { t: 'Elevated risk', d: 'Lend the safe amount, with a guarantor and post-dated cheques.' },
      D: { t: 'High risk', d: 'Decline, or lend only against fully verified security.' }
    };
    var DOC_CATS = ['Salary Slip', 'ITR', 'Bank Statement', 'Property Document'];
    var KIND_CAT = { bank: 'Bank Statement', itr: 'ITR', salary: 'Salary Slip', form16: 'ITR' };
    var KIND_NAME = { bank: 'Bank statement', itr: 'ITR', salary: 'Salary slip', form16: 'Form 16', scanned: 'Scanned copy', unknown: 'Not recognised', error: 'Not read' };
    var MON3 = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    function _ymName(ym) { var m = /^(\d{4})-(\d{2})/.exec(String(ym || '')); return m ? (MON3[+m[2] - 1] + ' ' + m[1].slice(2)) : ''; }
    function _dmy(iso) { var p = String(iso || '').split('-'); return p.length === 3 ? (p[2] + '-' + p[1] + '-' + p[0].slice(2)) : ''; }
    /* one line per paper: what it is, and what was read from it (kept with the appraisal for the memo) */
    function _docLine(r) {
      var d = r && r.data; if (!d) return null;
      var m = function (v) { return '₹' + Math.round(v || 0).toLocaleString('en-IN'); };
      if (r.kind === 'bank') return { t: 'Bank statement', c: 'Bank statement — ' + (d.bank || 'bank') + ', ' + _dmy(d.from) + ' to ' + _dmy(d.to), d: (d.bank || 'Bank') + ' · ' + _dmy(d.from) + ' to ' + _dmy(d.to) + ' · ' + (d.txns ? d.txns.length : 0) + ' entries'
        + (d.breaks === 0 && (d.checked || 0) > 20 ? (d.totalsOk || d.closingOk ? ' · adds up, matches printed totals' : ' · adds up line by line') : (d.breaks ? ' · does NOT add up on ' + d.breaks + ' lines' : '')) };
      if (r.kind === 'salary') return { t: 'Salary slip ' + _ymName(d.month), c: 'Salary slip — ' + _ymName(d.month), d: 'net ' + m(d.net) + (d.variable ? ' · bonus ' + m(d.variable) + ' taken out → fixed ' + m(d.fixedNet) : '') + (d.employer ? ' · ' + d.employer : '') };
      if (r.kind === 'form16') return { t: 'Form 16 Part ' + (d.part || '?'), c: 'Form 16 Part ' + (d.part || '?') + ' — AY ' + (d.ay || ''), d: 'AY ' + (d.ay || '—') + (d.employer ? ' · ' + d.employer : '') + ' · salary ' + m(d.gross) + (d.pan ? ' · PAN ' + d.pan : '') };
      if (r.kind === 'itr') return { t: (d.form || 'ITR') + (d.computation ? ' (computation)' : ''), c: (d.computation ? 'Computation of income' : 'Income tax return' + (d.form ? ' (' + d.form + ')' : '')) + ' — AY ' + (d.ay || ''), d: 'AY ' + (d.ay || '—') + ' · total income ' + m(d.income) + (d.business ? ' · business ' + m(d.business) : '') + (d.turnover ? ' · turnover ' + m(d.turnover) : '') + ' · tax ' + m(d.tax) };
      return null;
    }
    var _e = function (s) { return (typeof esc === 'function') ? esc(s) : String(s == null ? '' : s); };
    var _el = function (id) { return document.getElementById(id); };
    var _last = null, _st = null;

    function _css() {
      if (_el('apprCss')) return;
      var s = document.createElement('style'); s.id = 'apprCss';
      s.textContent = ''
        + '#apprOverlay{z-index:10040}#apprOverlay .modal{max-width:1000px;width:100%}'
        + '.ap-head-sub{font-size:12.5px;color:var(--muted);margin-left:12px;font-weight:500}'
        + '.ap-body{display:grid;grid-template-columns:minmax(0,1.05fr) minmax(0,.95fr)}'
        + '.ap-in{padding:18px 22px;border-right:1px solid var(--line);max-height:66vh;overflow:auto}'
        + '.ap-out{padding:18px 22px;max-height:66vh;overflow:auto}'
        + '.ap-read{border:1.5px dashed var(--line2);border-radius:12px;padding:12px 14px;margin-bottom:16px;background:var(--bg)}'
        + '.ap-read-t{display:flex;align-items:center;gap:12px}.ap-read-t b{font-size:13.5px;color:var(--navy);display:block}.ap-read-t span{font-size:11.5px;color:var(--muted)}'
        + '.ap-read-t .btn{margin-left:auto;white-space:nowrap}'
        + '.ap-files{margin-top:10px}.ap-file{display:flex;gap:8px;align-items:baseline;font-size:12.5px;padding:4px 0;color:var(--text)}.ap-file small{color:var(--muted);font-size:11.5px}'
        + '.ap-file i{font-style:normal;width:14px;flex:none;text-align:center;font-weight:700}.ap-file .ok{color:#16a34a}.ap-file .no{color:#94a3b8}.ap-file .bad{color:#dc2626}'
        + '.ap-found{margin-top:8px;border-top:1px solid var(--line);padding-top:8px}'
        + '.ap-fr{display:flex;align-items:center;gap:8px;font-size:12.5px;padding:3px 0}.ap-fr input{width:15px;height:15px;flex:none}.ap-fr b{margin-left:auto;font-variant-numeric:tabular-nums}.ap-fr small{color:var(--muted);font-size:11px}'
        + '.ap-seg{display:inline-flex;border:1px solid var(--line2);border-radius:9px;overflow:hidden;margin-bottom:14px}'
        + '.ap-seg button{border:0;background:transparent;padding:7px 14px;font-size:12.5px;font-weight:600;color:var(--grey);cursor:pointer}'
        + '.ap-seg button.on{background:#0b1f4b;color:#fff}html.dark .ap-seg button.on{background:#c8a02a;color:#0b1f4b}'
        + '.ap-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px 14px}'
        + '.ap-f label{display:block;font-size:11.5px;font-weight:600;color:var(--grey);margin-bottom:4px}'
        + '.ap-f input,.ap-f select{width:100%;box-sizing:border-box;height:36px;border:1px solid var(--line2);border-radius:8px;padding:0 10px;font-size:13.5px;background:var(--field);color:var(--text);font-variant-numeric:tabular-nums}'
        + '.ap-f input:focus,.ap-f select:focus{outline:0;border-color:#0b1f4b;box-shadow:0 0 0 3px rgba(11,31,75,.12)}'
        + '.ap-f input.filled{background:var(--ok-bg)}'
        + '.ap-pv{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:6px}'
        + '.ap-chk{display:flex;align-items:center;gap:8px;font-size:12.5px;color:var(--text);margin-top:12px}.ap-chk input{width:16px;height:16px;flex:none}'
        + '.ap-more{margin-top:14px;border-top:1px solid var(--line);padding-top:10px}'
        + '.ap-more>summary,.ap-work>summary{cursor:pointer;font-size:12.5px;font-weight:600;color:#1d4ed8;list-style:none;padding:4px 0}'
        + 'html.dark .ap-more>summary,html.dark .ap-work>summary{color:#93c5fd}'
        + '.ap-more>summary::before,.ap-work>summary::before{content:"\\25B8";display:inline-block;margin-right:6px;transition:transform .15s}'
        + '.ap-more[open]>summary::before,.ap-work[open]>summary::before{transform:rotate(90deg)}'
        + '.ap-more>summary::-webkit-details-marker,.ap-work>summary::-webkit-details-marker{display:none}'
        + '.ap-more .ap-grid{margin-top:10px}'
        + '.ap-docs{display:flex;flex-wrap:wrap;gap:6px 14px;margin-top:14px;font-size:11.5px;color:var(--muted)}'
        + '.ap-docs span.on{color:#15803d;font-weight:600}html.dark .ap-docs span.on{color:#4ade80}'
        + '.ap-grade{display:flex;align-items:center;gap:12px}'
        + '.ap-gl{width:46px;height:46px;border-radius:11px;font:700 24px Georgia,serif;display:flex;align-items:center;justify-content:center;flex:none}'
        + '.ap-gA{background:var(--ok-bg);color:#15803d}.ap-gB{background:#eef4ff;color:#1d4ed8}.ap-gC{background:var(--warn-bg);color:#b45309}.ap-gD{background:var(--bad-bg);color:#b91c1c}'
        + 'html.dark .ap-gB{background:#16243f;color:#93c5fd}html.dark .ap-gA{color:#4ade80}html.dark .ap-gC{color:#fbbf24}html.dark .ap-gD{color:#f87171}'
        + '.ap-gt b{display:block;font-size:15px;color:var(--navy)}.ap-gt span{font-size:12px;color:var(--muted)}'
        + '.ap-rl{font-size:12px;color:var(--muted);margin-top:20px}'
        + '.ap-amt{font-size:32px;font-weight:700;color:var(--text);line-height:1.15;font-variant-numeric:tabular-nums;letter-spacing:-.3px}'
        + '.ap-emi{font-size:13px;color:var(--grey);font-variant-numeric:tabular-nums}'
        + '.ap-range{position:relative;height:6px;border-radius:3px;background:var(--line);margin:18px 0 6px}'
        + '.ap-range i{position:absolute;left:0;top:0;height:6px;border-radius:3px;background:#0b1f4b}html.dark .ap-range i{background:#c8a02a}'
        + '.ap-rg{display:flex;justify-content:space-between;font-size:11.5px;color:var(--grey);font-variant-numeric:tabular-nums}'
        + '.ap-flag{display:flex;gap:9px;align-items:flex-start;font-size:12.5px;line-height:1.45;padding:8px 11px;border-radius:9px;margin-top:8px;border:1px solid}'
        + '.ap-flag i{flex:none;width:7px;height:7px;border-radius:50%;margin-top:6px}'
        + '.ap-f-bad{background:var(--bad-bg);border-color:#fecaca;color:#991b1b}.ap-f-bad i{background:#dc2626}'
        + '.ap-f-warn{background:var(--warn-bg);border-color:#fde68a;color:#92400e}.ap-f-warn i{background:#d97706}'
        + '.ap-f-info{background:var(--panel);border-color:var(--line);color:var(--grey)}.ap-f-info i{background:#94a3b8}'
        + '.ap-f-ok{background:var(--ok-bg);border-color:#bbf7d0;color:#166534}.ap-f-ok i{background:#16a34a}'
        + 'html.dark .ap-flag{border-color:var(--line)}html.dark .ap-f-bad{color:#fca5a5}html.dark .ap-f-warn{color:#fcd34d}html.dark .ap-f-ok{color:#86efac}'
        + '.ap-work{margin-top:16px;border-top:1px solid var(--line);padding-top:10px}'
        + '.ap-h{font-size:11.5px;font-weight:700;color:var(--grey);margin:14px 0 6px}'
        + '.ap-tbl{width:100%;border-collapse:collapse;font-size:12.5px;border:1px solid var(--line);border-radius:10px;overflow:hidden}'
        + '.ap-tbl th{font-size:11px;font-weight:600;color:var(--muted);text-align:right;padding:7px 10px;border-bottom:1px solid var(--line)}.ap-tbl th:first-child{text-align:left}'
        + '.ap-tbl td{padding:7px 10px;border-bottom:1px solid var(--line);text-align:right;font-variant-numeric:tabular-nums;color:var(--text)}.ap-tbl td:first-child{text-align:left;color:var(--grey)}'
        + '.ap-tbl tr:last-child td{border-bottom:0}'
        + '.ap-err{padding:30px 18px;text-align:center;color:var(--grey);font-size:13px;border:1px dashed var(--line2);border-radius:12px}'
        + '.ap-foot-l{margin-right:auto}'
        + '@media(max-width:860px){.ap-body{grid-template-columns:1fr}.ap-in{border-right:0;border-bottom:1px solid var(--line);max-height:none}.ap-out{max-height:none}}';
      document.head.appendChild(s);
    }

    var _v = function (id) { var el = _el(id); return el ? el.value : ''; };
    var _c = function (id) { var el = _el(id); return !!(el && el.checked); };
    function _formLoan() {
      return {
        id: (typeof editId !== 'undefined') ? editId : null,
        name: _v('m_name').trim(), acno: _v('m_acno').trim(), phone: _v('m_phone'),
        dob: _v('m_dob'), disb: _v('m_disb'), rate: _n(_v('m_rate')), tenure: _n(_v('m_tenure')),
        interestOnly: _c('m_intonly'), secured: _v('m_secured') === 'yes', propvalue: _n(_v('m_propvalue')),
        occupation: _v('m_occupation')
      };
    }
    function _custKey(f) { try { return (typeof custKeyOf === 'function' && f.name) ? custKeyOf({ name: f.name, phone: f.phone }) : ''; } catch (e) { return ''; } }

    var FIELDS = ['salary', 'itr1', 'itr2', 'vintage', 'credits', 'abb', 'minBal', 'emis', 'bounces', 'score', 'propValue', 'cardOut'];
    var FID = { salary: 'ap_sal', itr1: 'ap_itr1', itr2: 'ap_itr2', vintage: 'ap_vin', credits: 'ap_cr', abb: 'ap_abb', minBal: 'ap_minbal', emis: 'ap_emis', bounces: 'ap_bnc', score: 'ap_score', propValue: 'ap_pv', cardOut: 'ap_card' };
    function _grab() {   // DOM -> state (so re-rendering the form loses nothing)
      if (!_st) return;
      FIELDS.forEach(function (k) { var el = _el(FID[k]); if (el) _st[k] = el.value; });
      if (_el('ap_pt')) _st.propType = _v('ap_pt');
      if (_el('ap_title')) _st.titleOk = _c('ap_title');
      if (_el('ap_od')) _st.overdue = _c('ap_od');
    }
    function _inputs() {
      _grab();
      var f = _formLoan(), s = _st || {};
      return {
        occ: s.occ || 'salaried', salary: s.salary, itr1: s.itr1, itr2: s.itr2, vintage: s.vintage,
        credits: s.credits, abb: s.abb, minBal: s.minBal, emis: s.emis, bounces: s.bounces,
        score: s.score, overdue: !!s.overdue,
        secured: f.secured, propValue: s.propValue, propType: s.propType || 'residential', titleOk: !!s.titleOk,
        rate: f.rate, tenure: f.tenure, interestOnly: f.interestOnly, dob: f.dob, disb: f.disb,
        docFlags: s.docFlags || [], docChecks: s.checks || [], cardOut: s.cardOut,
        variable: s.variable, tamper: !!(s.meta && s.meta.tamper), gambling: (s.meta && s.meta.gambling) || 0,
        lowDays: (s.meta && s.meta.lowDays) || 0, salaryMonths: (s.meta && s.meta.salaryMonths) || 0
      };
    }

    function _field(k, label, opts) {
      opts = opts || {};
      var v = (_st && _st[k] != null) ? _st[k] : '';
      return '<div class="ap-f"><label for="' + FID[k] + '">' + label + '</label><input id="' + FID[k] + '" type="number" min="0" step="' + (opts.step || 'any') + '"'
        + ' value="' + _e(v) + '"' + (opts.ph ? ' placeholder="' + _e(opts.ph) + '"' : '') + ((_st.filled || {})[k] ? ' class="filled"' : '') + ' oninput="apprRecalc()"></div>';
    }
    function _leftHTML() {
      var f = _formLoan(), self = _st.occ === 'self';
      var reads = _st.reads || [], found = _st.found || [];
      var readBox = '<div class="ap-read"><div class="ap-read-t"><div><b>Read the papers</b><span>Bank statements, salary slips, Form 16 and ITRs (PDF) — read on this computer</span></div>'
        + '<input type="file" id="ap_rfile" accept=".pdf,application/pdf,image/*" multiple style="display:none" onchange="apprReadFiles(this)">'
        + '<button type="button" class="btn btn-ghost btn-sm" onclick="document.getElementById(\'ap_rfile\').click()">' + (reads.length ? 'Add more' : 'Choose files') + '</button></div>'
        + (reads.length ? ('<div class="ap-files">' + reads.map(function (r) {
            var ok = r.data && r.kind !== 'scanned' && r.kind !== 'unknown' && r.kind !== 'error';
            var sub = '';
            if (r.kind === 'bank' && r.data) sub = (r.data.bank || '') + (r.data.months ? (' · ' + r.data.months + ' months') : '') + (r.data.breaks === 0 && r.data.checked > 20 ? ' · adds up' : '');
            else if (r.kind === 'itr' && r.data) sub = (r.data.form ? r.data.form + ' · ' : '') + (r.data.ay ? ('AY ' + r.data.ay) : '');
            else if (r.kind === 'salary' && r.data) sub = _ymName(r.data.month) + (r.data.variable ? ' · bonus taken out' : '');
            else if (r.kind === 'form16' && r.data) sub = 'Part ' + (r.data.part || '?') + (r.data.ay ? (' · AY ' + r.data.ay) : '');
            else sub = (r.warnings && r.warnings[0] && r.warnings[0].text) || '';
            return '<div class="ap-file"><i class="' + (r.pending ? 'no' : ok ? 'ok' : r.kind === 'error' ? 'bad' : 'no') + '">' + (r.pending ? '…' : ok ? '✓' : '–') + '</i><span>'
              + _e(r.pending ? 'Reading ' + r.name : (KIND_NAME[r.kind] || 'Document') + ' — ' + r.name) + (sub && !r.pending ? (' <small>' + _e(sub) + '</small>') : '') + '</span></div>';
          }).join('') + '</div>') : '')
        + (found.length ? ('<div class="ap-found">' + found.map(function (x, i) {
            var val = (x.key === 'bounces' || x.key === 'vintage') ? x.value : inrA(x.value);
            if (x.info) return '<div class="ap-fr"><span style="width:15px;flex:none"></span><span>' + _e(x.label) + ' <small>' + _e(x.src) + ' · for comparison</small></span><b>' + val + '</b></div>';
            return '<label class="ap-fr"><input type="checkbox" id="ap_fd' + i + '" checked><span>' + _e(x.label) + ' <small>' + _e(x.src) + '</small></span><b>' + val + '</b></label>';
          }).join('') + '<div style="text-align:right;margin-top:6px"><button type="button" class="btn btn-primary btn-sm" onclick="apprUseFound()">Fill these figures</button></div></div>') : '')
        + '</div>';
      var seg = '<div class="ap-seg" role="group" aria-label="Occupation"><button type="button" class="' + (self ? '' : 'on') + '" onclick="apprOcc(\'salaried\')">Salaried</button>'
        + '<button type="button" class="' + (self ? 'on' : '') + '" onclick="apprOcc(\'self\')">Business</button></div>';
      var grid = '<div class="ap-grid">'
        + (self ? _field('itr1', 'ITR income, latest year (₹)') : _field('salary', 'Net salary per month (₹)'))
        + _field('emis', 'Existing EMIs per month (₹)')
        + _field('abb', 'Average bank balance (₹)')
        + _field('bounces', 'Cheque / ECS returns, 6 months', { step: '1', ph: '0' })
        + _field('score', 'CIBIL score', { step: '1', ph: 'Not checked' })
        + (f.secured ? ('<div class="ap-f"><label for="ap_pv">Property value (₹)</label><div class="ap-pv"><input id="ap_pv" type="number" min="0" value="' + _e(_st.propValue == null ? '' : _st.propValue) + '" oninput="apprRecalc()">'
            + '<select id="ap_pt" onchange="apprRecalc()" aria-label="Property type">' + PROP_TYPES.map(function (o) { return '<option value="' + o[0] + '"' + ((_st.propType || 'residential') === o[0] ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') + '</select></div></div>')
            : '<div class="ap-f"><label>Security</label><div style="font-size:12.5px;color:var(--muted);padding-top:9px">Unsecured — change on the Borrower tab</div></div>')
        + '</div>'
        + (f.secured ? ('<label class="ap-chk"><input type="checkbox" id="ap_title" onchange="apprRecalc()"' + (_st.titleOk ? ' checked' : '') + '> Property title chain and papers verified</label>') : '');
      var more = '<details class="ap-more"' + (_st.moreOpen ? ' open' : '') + ' ontoggle="apprMoreToggle(this)"><summary>More details</summary><div class="ap-grid">'
        + (self ? _field('itr2', 'ITR income, year before (₹)') : (_field('itr1', 'ITR income, latest year (₹)') + _field('itr2', 'ITR income, year before (₹)')))
        + _field('credits', 'Average credits per month (₹)')
        + _field('minBal', 'Lowest balance near EMI date (₹)')
        + _field('vintage', 'Years in ' + (self ? 'business' : 'job'), { step: '0.5' })
        + _field('cardOut', 'Credit-card outstanding (₹)', { ph: '5% counted as EMI' })
        + '</div><label class="ap-chk"><input type="checkbox" id="ap_od" onchange="apprRecalc()"' + (_st.overdue ? ' checked' : '') + '> Credit report shows an overdue, settled or written-off account</label></details>';
      var docs = '<div class="ap-docs" id="ap_docs">' + DOC_CATS.map(function (c) { return '<span>' + c + '</span>'; }).join('') + '</div>';
      return readBox + seg + grid + more + docs;
    }
    function _renderLeft() { var box = _el('ap_in'); if (box) { box.innerHTML = _leftHTML(); _docsRefresh(); } }

    window.apprOpen = function () {
      var f = _formLoan();
      if (!f.name) { toast('Enter the borrower’s name first'); try { loanTab('borrower'); } catch (e) {} return; }
      _css();
      var prev = window._apprDraft || (function () { var l = f.id && loans.find(function (x) { return x.id === f.id; }); return l && l.appraisal; })() || null;
      var p = (prev && prev.inputs) || {};
      _st = { occ: p.occ || (/business|shop|self|trader|contract|dukan|proprietor|kirana|vyapar/i.test(f.occupation || '') ? 'self' : 'salaried'),
              propType: p.propType || 'residential', titleOk: !!p.titleOk, overdue: !!p.overdue, reads: [], found: [], filled: {}, docFlags: [] };
      FIELDS.forEach(function (k) { if (p[k] != null && p[k] !== '') _st[k] = p[k]; });
      if ((_st.propValue == null || _st.propValue === '') && f.propvalue) _st.propValue = f.propvalue;
      if (p.itr2 || p.credits || p.minBal || p.vintage || p.overdue || p.cardOut || (p.occ !== 'self' && p.itr1)) _st.moreOpen = true;
      if (prev) { _st.checks = prev.checks || []; _st.meta = prev.meta || null; _st.docs = prev.docs || []; _st.banking = prev.banking || null; _st.variable = p.variable; }
      var ov = _el('apprOverlay');
      if (!ov) { ov = document.createElement('div'); ov.id = 'apprOverlay'; ov.className = 'overlay'; document.body.appendChild(ov); }
      var terms = f.interestOnly ? ('Interest-only · ' + (f.rate || 0) + '% a month') : ('Flat ' + (f.rate || 0) + '% a month · ' + (f.tenure || 0) + ' months');
      ov.innerHTML = '<div class="modal" role="dialog" aria-label="Credit appraisal">'
        + '<div class="modal-head"><h3>Credit appraisal</h3><span class="ap-head-sub">' + _e(f.name) + ' · ' + _e(terms) + '</span>'
        + '<button class="x" aria-label="Close" onclick="apprClose()">✕</button></div>'
        + '<div class="ap-body"><div class="ap-in" id="ap_in"></div><div class="ap-out" id="ap_out"></div></div>'
        + '<div class="modal-foot"><span class="ap-foot-l"><button type="button" class="lnk" onclick="apprPrint()">Print memo</button> &nbsp;·&nbsp; <button type="button" class="lnk" onclick="apprCustLetter()">Letter to customer</button></span>'
        + '<button class="btn btn-ghost" onclick="apprClose()">Cancel</button>'
        + '<button class="btn btn-primary" id="ap_apply" onclick="apprKeep()">Use amount</button></div></div>';
      ov.classList.add('show');
      _renderLeft();
      window.apprRecalc();
    };
    window.apprClose = function () { var ov = _el('apprOverlay'); if (ov) ov.classList.remove('show'); };
    window.apprOcc = function (o) { _grab(); _st.occ = o === 'self' ? 'self' : 'salaried'; _renderLeft(); window.apprRecalc(); };
    window.apprMoreToggle = function (d) { if (_st) _st.moreOpen = !!d.open; };

    window.apprRecalc = function () {
      var out = _el('ap_out'); if (!out || !_st) return;
      var f = _formLoan(), inp = _inputs();
      var past = apprPast(_custKey(f), f.id, (typeof loans !== 'undefined') ? loans : []);
      var res = apprCompute(inp, BANK_POLICY, past);
      _last = { inputs: inp, res: res, past: past, form: f };
      var btn = _el('ap_apply');
      if (!res.ok) {
        out.innerHTML = '<div class="ap-err">' + res.errors.map(_e).join('<br>') + '</div>';
        if (btn) btn.textContent = 'Use amount';
        return;
      }
      var g = GRADE[res.grade], T = res.tiers, rec = res.recommended;
      var maxP = T[2].principal || 1, recPct = Math.round(Math.min(100, (rec || T[0].principal) / maxP * 100));
      var serious = res.flags.filter(function (x) { return x.lvl === 'bad' || x.lvl === 'warn'; }).slice(0, 2);
      var row = function (k, a, fmt) { return '<tr><td>' + k + '</td>' + a.map(function (v) { return '<td>' + (fmt ? fmt(v) : v) + '</td>'; }).join('') + '</tr>'; };
      var money = function (v) { return isFinite(v) ? inrA(v) : '—'; };
      out.innerHTML = ''
        + '<div class="ap-grade"><div class="ap-gl ap-g' + res.grade + '">' + res.grade + '</div><div class="ap-gt"><b>' + g.t + '</b><span>Risk score ' + res.score + ' / 100</span></div></div>'
        + '<div class="ap-rl">' + (rec ? 'Recommended loan' : 'Not recommended') + '</div>'
        + '<div class="ap-amt">' + (rec ? inrA(rec) : '—') + '</div>'
        + '<div class="ap-emi">' + (rec ? ((res.interestOnly ? 'Interest ' : 'EMI ') + inrA(T[res.recTier].emi) + (res.interestOnly ? ' a month' : (' × ' + (f.tenure || 0)))) : _e(g.d)) + '</div>'
        + '<div class="ap-range" title="Safe to stretch"><i style="width:' + recPct + '%"></i></div>'
        + '<div class="ap-rg"><span>Safe ' + inrA(T[0].principal) + '</span><span>Stretch ' + inrA(T[2].principal) + '</span></div>'
        + (serious.length ? serious.map(function (x) { return '<div class="ap-flag ap-f-' + x.lvl + '"><i></i><span>' + _e(x.text) + '</span></div>'; }).join('')
            : '<div class="ap-flag ap-f-ok"><i></i><span>No warning signs in these figures.</span></div>')
        + '<details class="ap-work"' + (_st.workOpen ? ' open' : '') + ' ontoggle="apprWorkToggle(this)"><summary>Show working</summary>'
        + '<table class="ap-tbl" style="margin-top:10px"><tr><th></th><th>Safe</th><th>Typical</th><th>Stretch</th></tr>'
        + row('Loan amount', T.map(function (x) { return x.principal; }), money)
        + row('Income counted / month', T.map(function (x) { return x.income; }), money)
        + row('EMIs allowed (FOIR)', T.map(function (x) { return x.foir + '%'; }))
        + row('EMI room after existing EMIs', T.map(function (x) { return x.emiIncome; }), money)
        + row('EMI the bank balance supports', T.map(function (x) { return x.emiBank; }), money)
        + (res.secured ? row('Property limit (LTV)', T.map(function (x) { return inrA(x.cap) + ' · ' + x.ltv + '%'; }))
                       : row('Income multiple limit', T.map(function (x) { return inrA(x.capMult) + ' · ' + x.mult + '×'; })))
        + row('Risk cut', T.map(function () { return res.riskMult < 1 ? ('−' + Math.round((1 - res.riskMult) * 100) + '%') : 'none'; }))
        + row('Limited by', T.map(function (x) { return x.limitBy; }))
        + '</table>'
        + '<div class="ap-h">Risk score</div><table class="ap-tbl">' + res.scoreParts.map(function (q) { return '<tr><td>' + q.k + '</td><td>' + q.v + ' / ' + q.max + '</td></tr>'; }).join('') + '</table>'
        + (res.flags.length ? ('<div class="ap-h">All observations</div>' + res.flags.map(function (x) { return '<div class="ap-flag ap-f-' + x.lvl + '"><i></i><span>' + _e(x.text) + '</span></div>'; }).join('')) : '')
        + '</details>';
      if (btn) btn.textContent = rec ? ('Use ' + inrA(rec)) : 'Save appraisal';
    };
    window.apprWorkToggle = function (d) { if (_st) _st.workOpen = !!d.open; };

    function _docsRefresh() {
      var box = _el('ap_docs'); if (!box) return;
      var key = _custKey(_formLoan());
      if (!key || typeof vaultList !== 'function') { box.innerHTML = '<span>Papers on file: none</span>'; return; }
      vaultList(key).then(function (docs) {
        var have = {}; (docs || []).forEach(function (d) { have[d.category] = (have[d.category] || 0) + 1; });
        box.innerHTML = '<span>Papers on file:</span>' + DOC_CATS.map(function (c) { return '<span class="' + (have[c] ? 'on' : '') + '">' + (have[c] ? '✓ ' : '') + c + (have[c] > 1 ? (' ×' + have[c]) : '') + '</span>'; }).join('');
      }).catch(function () {});
    }

    /* ---- read papers on this computer, then offer what was found ---- */
    window.apprReadFiles = function (input) {
      var files = input && input.files ? [].slice.call(input.files) : [];
      if (!files.length || !_st) return;
      if (typeof drReadFile !== 'function') { toast('The document reader is not available'); return; }
      _grab();
      var f = _formLoan(), key = _custKey(f);
      var today = (typeof todayISO === 'function') ? todayISO() : new Date().toISOString().slice(0, 10);
      var slots = files.map(function (fl) { var r = { name: fl.name, pending: true }; _st.reads.push(r); return r; });
      _renderLeft();
      var chain = Promise.resolve();
      files.forEach(function (fl, i) {
        chain = chain.then(function () { return drReadFile(fl, { borrower: f.name, today: today }); }).then(function (r) {
          Object.keys(r).forEach(function (k) { slots[i][k] = r[k]; }); slots[i].pending = false;
          /* keep the paper with the borrower's documents */
          if (key && typeof vaultAdd === 'function') {
            var cat = KIND_CAT[r.kind] || 'Other';
            return vaultAdd(key, fl, cat).then(function () { try { logAudit('Document Uploaded', fl.name + ' · ' + cat + ' (appraisal)'); } catch (e) {} }).catch(function () {});
          }
        });
      });
      chain.then(function () {
        input.value = '';
        _st.found = (typeof drCombine === 'function') ? drCombine(_st.reads, { today: today, borrower: f.name }) : [];
        _st.checks = _st.found.checks || [];
        var seen = {};
        _st.docFlags = [];
        _st.reads.forEach(function (r) { (r.data && r.data.warnings || []).forEach(function (w) { if (!seen[w.text]) { seen[w.text] = 1; _st.docFlags.push(w); } }); });
        _st.docs = _st.reads.map(_docLine).filter(Boolean);
        /* the statement with the most months drives the banking analysis */
        var bk = _st.reads.filter(function (r) { return r.kind === 'bank' && r.data && r.data.txns && r.data.txns.length; })
          .sort(function (a, c) { return (c.data.months || 0) - (a.data.months || 0); })[0];
        if (bk) {
          var d = bk.data;
          _st.meta = { tamper: d.totalsOk === false || d.closingOk === false || (d.totalsOk == null && d.closingOk == null && d.breaks > 0 && d.breaks <= 3 && d.checked >= 20),
                       gambling: d.gambling || 0, lowDays: d.lowDays || 0, salaryMonths: d.salaryMonths || 0 };
          _st.banking = { bank: d.bank, from: d.from, to: d.to, abb: d.abb, adb: d.adb, emis: d.emis || [], cardPayAvg: d.cardPayAvg || 0,
                          monthly: (d.monthly || []).map(function (x) { return { ym: x.ym, credits: x.credits, salary: x.salary, debits: x.debits, emi: x.emi, card: x.card, minBal: x.minBal, avgBal: x.avgBal, lowDays: x.lowDays, returns: x.returns }; }) };
        }
        var sv = _st.found.find(function (x) { return x.key === 'salary'; }); if (sv && sv.variable) _st.variable = sv.variable;
        _renderLeft();
        window.apprRecalc();
        if (!_st.found.length) toast('No figures could be read — type them in');
      });
    };
    window.apprUseFound = function () {
      if (!_st || !_st.found) return;
      _grab();
      var n = 0; _st.filled = {};
      _st.found.forEach(function (x, i) {
        if (x.info) return;
        var box = _el('ap_fd' + i); if (box && !box.checked) return;
        _st[x.key] = x.value; _st.filled[x.key] = 1; n++;
      });
      if (_st.found.some(function (x) { return (x.key === 'credits' || x.key === 'minBal' || (x.key === 'itr1' && _st.occ !== 'self') || x.key === 'itr2') && _st.filled[x.key]; })) _st.moreOpen = true;
      _st.found = [];
      _renderLeft(); window.apprRecalc();
      toast(n + ' figure' + (n === 1 ? '' : 's') + ' filled — check them before using the amount');
    };

    function _record() {
      if (!_last || !_last.res || !_last.res.ok) return null;
      var r = _last.res, i = _last.inputs;
      return {
        at: new Date().toISOString(), by: (typeof currentUser !== 'undefined' && currentUser && (currentUser.name || currentUser.user)) || '',
        inputs: { occ: i.occ, salary: i.salary, itr1: i.itr1, itr2: i.itr2, vintage: i.vintage, credits: i.credits, abb: i.abb, minBal: i.minBal,
                  emis: i.emis, bounces: i.bounces, score: i.score, overdue: i.overdue, propValue: i.propValue, propType: i.propType, titleOk: i.titleOk,
                  cardOut: i.cardOut, variable: i.variable },
        docs: (_st && _st.docs) || [], checks: ((_st && _st.checks) || []).map(function (c) { return { lvl: c.lvl, text: c.text }; }),
        meta: (_st && _st.meta) || null, banking: (_st && _st.banking) || null,
        scoreParts: r.scoreParts, cardObl: r.cardObl || 0,
        terms: { rate: i.rate, tenure: i.tenure, interestOnly: i.interestOnly, secured: i.secured },
        policy: { foir: r.tiers.map(function (t) { return t.foir; }), ltv: r.tiers.map(function (t) { return t.ltv; }), mult: r.tiers.map(function (t) { return t.mult; }) },
        min: r.tiers[0].principal, avg: r.tiers[1].principal, max: r.tiers[2].principal,
        emi: [r.tiers[0].emi, r.tiers[1].emi, r.tiers[2].emi],
        recommended: r.recommended, grade: r.grade, score: r.score,
        flags: r.flags.map(function (x) { return x.lvl + ':' + x.text; }),
        past: _last.past
      };
    }
    window.apprHint = function (a) {
      var h = _el('m_apprHint'); if (!h) return;
      if (!a) { h.textContent = ''; return; }
      h.innerHTML = 'Appraisal grade <b>' + _e(a.grade) + '</b> · eligible ' + inrA(a.min) + ' – ' + inrA(a.max)
        + (a.recommended ? (' · recommended <b>' + inrA(a.recommended) + '</b>') : ' · not recommended');
    };
    /* one button: uses the recommended amount, or — when nothing is
       recommended — keeps the appraisal without touching the amount */
    window.apprKeep = function () {
      _grab();
      var rec = _record();
      if (!rec) { toast('Complete the appraisal first'); return; }
      window._apprDraft = rec;
      if (rec.recommended) {
        var pr = _el('m_principal'); if (pr) pr.value = rec.recommended;
        var pv = _el('m_propvalue');
        if (pv && !_n(pv.value) && _n(rec.inputs.propValue)) pv.value = _n(rec.inputs.propValue);
        try { if (typeof recalc === 'function') recalc(); } catch (e) {}
      }
      window.apprHint(rec);
      window.apprClose();
      toast(rec.recommended ? ('Loan amount set to ' + inrA(rec.recommended) + ' — save the loan to keep the appraisal')
                            : ('Grade ' + rec.grade + ' appraisal kept — save the loan to store it'));
    };

    /* ---- printable memo (internal: NOT part of the borrower's Loan File) ---- */
    function apprMemoHTML(a, info) {
      info = info || {};
      var F = (typeof FIRM === 'function') ? FIRM() : { name: 'Shivam Enterprises', address: '' };
      var i = a.inputs || {}, t = a.terms || {}, g = GRADE[a.grade] || { t: '', d: '' }, pol = a.policy || {};
      var m = function (v) { return (v === '' || v == null || !isFinite(Number(v)) || Number(v) === 0) ? '—' : inrA(Number(v)); };
      var d = function (iso) { try { return (typeof fmtDate === 'function') ? fmtDate(String(iso).slice(0, 10)) : String(iso).slice(0, 10); } catch (e) { return ''; } };
      var kv = function (k, v) { return '<tr><td>' + k + '</td><td>' + v + '</td></tr>'; };
      var lvlName = { bad: 'Adverse', warn: 'Caution', info: 'Note', ok: 'Positive' };
      var ptName = (PROP_TYPES.find(function (x) { return x[0] === i.propType; }) || [0, 'Property'])[1];
      var trip = function (arr, suf) { return (arr || []).map(function (x) { return x ? (x + suf) : '—'; }).join('</td><td>'); };
      return '<!DOCTYPE html><html><head><meta charset="utf-8"><title>' + _e((typeof _docFileName === 'function') ? _docFileName(info.name, info.acno, 'Credit_Appraisal') : 'Credit_Appraisal') + '</title><style>'
        + '@page{size:A4;margin:14mm}body{font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Helvetica,Arial,sans-serif;color:#141414;margin:0;font-size:12.5px;line-height:1.5;font-variant-numeric:lining-nums tabular-nums}'
        + '.wrap{max-width:740px;margin:0 auto;padding:6px}.hd{display:flex;justify-content:space-between;gap:18px;border-bottom:2px solid #0b1f4b;padding-bottom:10px}'
        + '.fn{font-family:Georgia,"Times New Roman",serif;font-size:21px;font-weight:700;letter-spacing:.6px;color:#0b1f4b}.mut{color:#555;font-size:11.5px}'
        + '.ttl{font-size:16px;font-weight:700;color:#0b1f4b;text-align:right}.meta{text-align:right;font-size:11.5px;color:#555;line-height:1.7;white-space:nowrap}.meta b{color:#141414}'
        + 'h4{font-size:11.5px;letter-spacing:.4px;color:#0b1f4b;margin:16px 0 6px;text-transform:uppercase}'
        + '.rec{display:flex;align-items:center;gap:14px;border:1px solid #d8d2bd;background:#faf7ee;padding:10px 12px;margin-top:12px}'
        + '.gl{width:44px;height:44px;border:2px solid #0b1f4b;font:700 24px Georgia,serif;color:#0b1f4b;display:flex;align-items:center;justify-content:center}'
        + 'table{width:100%;border-collapse:collapse}td,th{padding:5px 8px;border-bottom:1px solid #e2e2e2;text-align:left;vertical-align:top}th{font-size:11px;color:#555;font-weight:600;border-bottom:1px solid #999}'
        + '.num td:not(:first-child),.num th:not(:first-child){text-align:right}.two{display:grid;grid-template-columns:1fr 1fr;gap:18px}'
        + '.kv td:first-child{color:#555;width:56%}.ob{margin:0;padding:0;list-style:none}.ob li{padding:4px 0;border-bottom:1px solid #eee}.ob b{display:inline-block;min-width:62px;font-size:11px;color:#0b1f4b}'
        + '.dec{border:1px solid #bbb;padding:10px 12px;margin-top:14px}.ln{display:inline-block;border-bottom:1px solid #333;min-width:150px;height:14px}'
        + '.sig{display:flex;justify-content:space-between;margin-top:34px}.sig div{border-top:1px solid #333;padding-top:4px;min-width:200px;text-align:center;font-size:11.5px}'
        + '.foot{margin-top:14px;font-size:10.5px;color:#777;text-align:center}'
        + '.kv.dv td:first-child{width:28%}'
        + '.bk td,.bk th{font-size:10.5px;padding:4px 5px;white-space:nowrap}h4{break-after:avoid}table{break-inside:auto}tr{break-inside:avoid}'
        + '</style></head><body><div class="wrap">'
        + '<div class="hd"><div><div class="fn">' + _e(F.name || 'Shivam Enterprises') + '</div><div class="mut">' + _e(F.address || '') + '</div></div>'
        + '<div><div class="ttl">Credit appraisal memo</div><div class="meta">A/C <b>' + _e(info.acno || '—') + '</b><br>Date <b>' + _e(d(a.at)) + '</b><br>Appraised by <b>' + _e(a.by || '—') + '</b></div></div></div>'
        + '<div class="two" style="margin-top:10px"><div><h4>Applicant</h4><table class="kv">'
        + kv('Name', '<b>' + _e(info.name || '') + '</b>') + kv('Occupation', i.occ === 'self' ? 'Business / self-employed' : 'Salaried')
        + kv('Years in job / business', i.vintage !== '' && i.vintage != null ? _e(i.vintage) : '—') + kv('Phone', _e(info.phone || '—')) + '</table></div>'
        + '<div><h4>Proposed loan</h4><table class="kv">'
        + kv('Loan amount on file', m(info.principal)) + kv('Repayment', t.interestOnly ? ('Interest only, ' + _e(t.rate) + '% a month') : ('Flat ' + _e(t.rate) + '% a month, ' + _e(t.tenure) + ' months'))
        + kv('Security', t.secured ? (_e(ptName) + ', ' + m(i.propValue) + (i.titleOk ? ', title verified' : ', title not verified')) : 'Unsecured') + '</table></div></div>'
        + '<div class="rec"><div class="gl">' + _e(a.grade) + '</div><div><b style="font-size:14px">' + _e(g.t) + ' · risk score ' + _e(a.score) + ' / 100</b><br>'
        + (a.recommended ? ('Recommended loan <b>' + inrA(a.recommended) + '</b>') : '<b>No amount recommended</b>') + ' · eligible range ' + inrA(a.min) + ' – ' + inrA(a.max) + '</div></div>'
        + '<h4>Eligibility under bank norms</h4><table class="num"><tr><th></th><th>Safe</th><th>Typical</th><th>Stretch</th></tr>'
        + '<tr><td>Loan amount</td><td>' + inrA(a.min) + '</td><td>' + inrA(a.avg) + '</td><td>' + inrA(a.max) + '</td></tr>'
        + '<tr><td>' + (t.interestOnly ? 'Monthly interest' : 'Monthly EMI') + '</td><td>' + (a.emi || []).map(inrA).join('</td><td>') + '</td></tr>'
        + '<tr><td>EMIs allowed as % of income (FOIR)</td><td>' + trip(pol.foir, '%') + '</td></tr>'
        + (t.secured && i.titleOk ? ('<tr><td>Loan as % of property value (LTV)</td><td>' + trip(pol.ltv, '%') + '</td></tr>') : ('<tr><td>Ceiling, times monthly income</td><td>' + trip(pol.mult, '×') + '</td></tr>'))
        + '</table>'
        + '<div class="two"><div><h4>Income and bank statement</h4><table class="kv">'
        + kv('Net salary per month' + (i.variable ? ' (fixed)' : ''), m(i.salary)) + (i.variable ? kv('Bonus / variable pay, not counted', m(i.variable)) : '')
        + kv('ITR income, latest year', m(i.itr1)) + kv('ITR income, year before', m(i.itr2))
        + kv('Average credits per month', m(i.credits)) + kv('Average bank balance', m(i.abb)) + kv('Lowest balance near EMI date', m(i.minBal)) + '</table></div>'
        + '<div><h4>Obligations and conduct</h4><table class="kv">'
        + kv('Existing EMIs per month', m(i.emis)) + (Number(i.cardOut) ? kv('Credit cards (5% of ' + m(i.cardOut) + ')', m(a.cardObl)) : '') + kv('Cheque / ECS returns, 6 months', _e(i.bounces || 0))
        + kv('Bureau score', (i.score === '' || i.score == null) ? 'Not checked' : (Number(i.score) <= 0 ? 'No credit history' : _e(i.score)))
        + kv('Overdue / settled accounts', i.overdue ? 'Yes' : 'None reported')
        + kv('Earlier loans with us', a.past && a.past.loans ? (a.past.loans + ' (' + a.past.closed + ' closed, ' + a.past.bounces + ' bounces)') : 'None') + '</table></div></div>'
        + (a.docs && a.docs.length ? ('<h4>Documents verified</h4><table class="kv dv">' + a.docs.map(function (x) { return kv(_e(x.t), _e(x.d)); }).join('')
            + (a.checks || []).filter(function (c) { return c.lvl === 'ok' || c.lvl === 'bad'; }).map(function (c) { return '<tr><td>' + (c.lvl === 'ok' ? 'Cross-check' : '<b>Mismatch</b>') + '</td><td>' + _e(c.text) + '</td></tr>'; }).join('') + '</table>') : '')
        + (a.banking && a.banking.monthly && a.banking.monthly.length ? ('<h4>Banking analysis — ' + _e(a.banking.bank || 'bank statement') + '</h4><table class="num bk"><tr><th>Month</th><th>Money in</th><th>Salary</th><th>Money out</th><th>Loan EMIs</th><th>Card bills</th><th>Lowest bal.</th><th>Avg bal.</th><th>Days &lt; ₹1,000</th><th>Returns</th></tr>'
            + a.banking.monthly.map(function (x) { return '<tr><td>' + _ymName(x.ym) + '</td><td>' + m(x.credits) + '</td><td>' + m(x.salary) + '</td><td>' + m(x.debits) + '</td><td>' + m(x.emi) + '</td><td>' + m(x.card) + '</td><td>' + inrA(x.minBal) + '</td><td>' + inrA(x.avgBal) + '</td><td>' + _e(x.lowDays) + '</td><td>' + _e(x.returns) + '</td></tr>'; }).join('')
            + '</table>' + (a.banking.emis && a.banking.emis.length ? ('<div class="mut" style="margin-top:4px">Loans paid from this account: ' + a.banking.emis.map(function (e) { return inrA(e.amt) + ' on the ' + e.day + 'th (' + e.months + ' months)'; }).join(', ') + '.</div>') : '')) : '')
        + (a.scoreParts && a.scoreParts.length ? ('<h4>Scorecard</h4><table class="num">' + a.scoreParts.map(function (q) { return '<tr><td>' + _e(q.k) + '</td><td>' + _e(q.v) + ' / ' + _e(q.max) + '</td></tr>'; }).join('')
            + '<tr><td><b>Total</b></td><td><b>' + _e(a.score) + ' / 100 · grade ' + _e(a.grade) + '</b></td></tr></table>') : '')
        + '<h4>Observations</h4><ul class="ob">' + ((a.flags || []).length ? a.flags.map(function (s) { var k = s.split(':')[0]; return '<li><b>' + (lvlName[k] || 'Note') + '</b>' + _e(s.slice(k.length + 1)) + '</li>'; }).join('') : '<li>No warning signs in the figures.</li>') + '</ul>'
        + '<div class="dec"><b>Decision</b><br><br>Approved &#9744;&nbsp;&nbsp; Approved with conditions &#9744;&nbsp;&nbsp; Declined &#9744;&nbsp;&nbsp;&nbsp; Sanctioned amount ₹ <span class="ln"></span><br><br>Conditions <span class="ln" style="min-width:560px"></span></div>'
        + '<div class="sig"><div>Appraised by</div><div>Approved by, for ' + _e(F.name || 'Shivam Enterprises') + '</div></div>'
        + '<div class="foot">Internal credit document — not to be given to the borrower. Limits follow common bank practice; figures are as entered or read from the documents on file.</div>'
        + '</div></body></html>';
    }
    window.apprMemoHTML = apprMemoHTML;

    function _openMemo(a, info) {
      var ov = _el('apprMemo');
      if (!ov) { ov = document.createElement('div'); ov.id = 'apprMemo'; ov.className = 'overlay'; ov.style.zIndex = '10060'; document.body.appendChild(ov); }
      ov.innerHTML = '<div class="modal" style="max-width:860px;width:100%"><div class="modal-head"><h3>Credit appraisal memo</h3><span class="ap-head-sub">' + _e(info.name || '') + '</span>'
        + '<button class="x" aria-label="Close" onclick="apprMemoClose()">✕</button></div>'
        + '<div style="padding:12px 16px"><iframe id="apprMemoFrame" style="width:100%;height:72vh;border:1px solid var(--line);border-radius:8px;background:#fff"></iframe></div>'
        + '<div class="modal-foot"><button class="btn btn-ghost" onclick="apprMemoClose()">Close</button><button class="btn btn-primary" onclick="apprMemoPrint()">Print / Save PDF</button></div></div>';
      ov.classList.add('show');
      var fr = _el('apprMemoFrame');
      try { fr.srcdoc = apprMemoHTML(a, info); } catch (e) {}
      try { logAudit('Credit Appraisal Printed', (info.name || '') + (info.acno ? (' (' + info.acno + ')') : '')); } catch (e) {}
    }
    window.apprPrint = function () {
      _grab();
      var rec = _record(); if (!rec) { toast('Complete the appraisal first'); return; }
      var f = _formLoan();
      _openMemo(rec, { name: f.name, acno: f.acno, phone: f.phone, principal: _n(_v('m_principal')) });
    };
    /* the customer's copy: sanction letter or eligibility certificate, no score */
    window.apprCustLetter = function () {
      _grab();
      var rec = _record(); if (!rec) { toast('Complete the appraisal first'); return; }
      if (typeof custLetterOpen !== 'function') { toast('Letters are not available'); return; }
      var f = _formLoan(), P = _n(_v('m_principal')) || rec.recommended;
      if (!P) { toast('No amount to offer — the appraisal does not recommend one. Enter the amount on the loan form first.'); return; }
      if (rec.max && P > rec.max && !confirm('The loan amount ' + inrA(P) + ' is above the eligible maximum of ' + inrA(rec.max) + '.\n\nPrepare the letter anyway?')) return;
      var groupSlips = [], docs = [];
      (rec.docs || []).forEach(function (d) { if (/^Salary slip/.test(d.t)) groupSlips.push(d.t.replace('Salary slip ', '')); else docs.push(d.c || d.t); });
      if (groupSlips.length) docs.push('Salary slip' + (groupSlips.length > 1 ? 's' : '') + ' — ' + groupSlips.join(', '));
      var prop = [_v('m_propdesc'), _v('m_propaddr')].map(function (x) { return String(x || '').trim(); }).filter(Boolean).join(', ');
      custLetterOpen({ loanId: f.id || '', name: f.name, reltype: _v('m_reltype'), relname: _v('m_relname').trim(), addr: _v('m_addr').trim(), phone: f.phone,
        acno: f.acno, type: _v('m_type') || 'Personal', principal: P, rate: f.rate, tenure: f.tenure, interestOnly: f.interestOnly,
        deductions: _n(_v('m_deductions')), due: _v('m_due'), secured: f.secured, propText: prop, docs: docs,
        date: (typeof todayISO === 'function') ? todayISO() : new Date().toISOString().slice(0, 10) });
    };
    window.apprMemoClose = function () { var ov = _el('apprMemo'); if (ov) ov.classList.remove('show'); };
    window.apprMemoPrint = function () { var fr = _el('apprMemoFrame'); if (fr) printFrameWin(fr.contentWindow); };
  })();
