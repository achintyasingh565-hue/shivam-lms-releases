  /* ---------- certificate ---------- */
  const dash="__________";
  /* ---------- EMI day ----------
     The schedule used to be counted from the disbursement date and nothing
     else: disbursed on the 14th, every EMI on the 14th. A borrower whose
     salary comes on the 20th could only be accommodated by typing a Next Due
     Date by hand, which changed the label and none of the arithmetic.

     l.emiAnchors is a short list of {idx, date}: "instalment idx falls on this
     date, and the ones after it follow monthly from it". The last anchor at or
     before an instalment governs it, so
       * instalments BEFORE an anchor keep the dates they always had (nothing
         already paid is re-dated, so no past payment turns late or on-time
         after the fact), and
       * every consumer that asks emiDueDate — arrears, late fees, the
         schedule, statements, documents, reminders — moves together.
     An anchor dated on or before a restructure baseline is ignored (the
     restructure started a new plan). Byaj loans do not use anchors: their
     interest is counted in whole months from the disbursement date. */
  function emiDueDate(l, i){
    var _as=l && l.emiAnchors;
    if(_as && _as.length && !l.interestOnly){
      var _best=null;
      for(var _j=0;_j<_as.length;_j++){
        var _a=_as[_j];
        if(!_a || !(_a.idx>=1) || _a.idx>i || typeof _a.date!=='string' || !/^\d{4}-\d{2}-\d{2}$/.test(_a.date)) continue;
        if(l.baseDate && _a.date<=l.baseDate) continue;
        if(!_best || _a.idx>_best.idx) _best=_a;
      }
      if(_best) return repAddMonths(_best.date, i-_best.idx);
    }
    var anchor=l.baseDate||l.disb;
    if(anchor) return repAddMonths(anchor, i);
    if(l.due) return repAddMonths(l.due, i-1);
    return repAddMonths(todayISO(), i);
  }
  /* The first instalment not yet fully covered — the one a typed Next Due Date
     refers to. Same count recomputeLoan uses to advance "next due". */
  function firstUnpaidIdx(l){
    if(!l) return 1;
    var emi=Math.round(Number(l.emi)||0); if(!(emi>0)) return 1;
    var cleared=(Array.isArray(l.payments)?l.payments:[]).reduce(function(a,p){
      return (p && typeof p==='object' && p.status==='Cleared' && !(p.intOnly===true || p.type==='Interest')) ? a+(Number(p.amount)||0) : a; },0);
    var fwd=Math.max(0, cleared-(Number(l.paidBase)||0));
    var n=Math.max(0, Math.round(Number(l.tenure)||0)); var horizon=n>0?n:600;
    return Math.max(1, Math.min(horizon, Math.floor(fwd/emi)+1));
  }
  /* What does a typed Next Due Date mean?
       'day'    — it sits between the previous instalment and the one after, so
                  it is the borrower's EMI day: that instalment and every later
                  one move to it.
       'oneoff' — it is further out than that (a promise date on an account in
                  arrears), or the loan cannot carry an EMI day (byaj, no EMI,
                  no start date, interest-only months already pushing the
                  schedule): it stays a hand-set date for this instalment only.
       'none'   — not a date. */
  function emiDayDecide(l, typed){
    if(typeof typed!=='string' || !/^\d{4}-\d{2}-\d{2}$/.test(typed)) return {mode:'none'};
    if(!l || l.interestOnly) return {mode:'oneoff'};
    var emi=Math.round(Number(l.emi)||0);
    if(!(emi>0) || !(l.baseDate||l.disb)) return {mode:'oneoff'};
    var _afterBase=function(p){ return !l.baseDate || String(p.date||'') > String(l.baseDate); };
    var shifted=(Array.isArray(l.payments)?l.payments:[]).some(function(p){ return p && typeof p==='object' && p.status==='Cleared' && (p.intOnly===true || p.type==='Interest') && _afterBase(p); });
    if(shifted) return {mode:'oneoff'};
    var k=firstUnpaidIdx(l);
    // the schedule as it stands, without any anchor at or after this instalment
    var probe=Object.assign({}, l, { emiAnchors:(Array.isArray(l.emiAnchors)?l.emiAnchors:[]).filter(function(a){ return a && a.idx<k; }) });
    var prev=(k>1) ? emiDueDate(probe, k-1) : (l.baseDate||l.disb);
    var cur=emiDueDate(probe, k), next=emiDueDate(probe, k+1);
    if(!(prev && cur && next && typed>prev && typed<next)) return {mode:'oneoff'};
    /* One instalment per calendar month, in consecutive months — the schedule,
       the late-fee detector and the statement all file payments by month, so
       an EMI day may move the DAY but must not leave a month with no
       instalment or put two in one. For the first instalment there is no
       earlier one to collide with, so it may also land in a neighbouring
       month (disbursed on the 28th, first EMI on the 5th of the month after
       next). After that, only the day within the instalment's own month. */
    if(k>1 && typed.slice(0,7)!==cur.slice(0,7)) return {mode:'oneoff'};
    return {mode:'day', idx:k, date:typed};
  }
  function emiDayApply(l, dec){
    if(!l || !dec || dec.mode!=='day') return false;
    var as=(Array.isArray(l.emiAnchors)?l.emiAnchors:[]).filter(function(a){ return a && a.idx<dec.idx; });
    as.push({idx:dec.idx, date:dec.date});
    l.emiAnchors=as; l.dueManual=false; delete l.dueFor;
    return true;
  }
  /* Back to the disbursement day from the first unpaid instalment onward.
     Instalments already behind us keep whatever dates they had. */
  function emiDayClear(l){
    if(!l) return;
    var k=firstUnpaidIdx(l);
    var as=(Array.isArray(l.emiAnchors)?l.emiAnchors:[]).filter(function(a){ return a && a.idx<k; });
    var base=l.baseDate||l.disb;
    if(as.length && base){
      /* An earlier EMI day still governs the instalments before this one, and
         may have moved the first instalment into a different month. Going back
         to the disbursement DAY must keep the months consecutive, so instalment
         k takes the disbursement day in the month after instalment k-1 — not
         the date the original schedule had for it. */
      var probe=Object.assign({}, l, {emiAnchors:as});
      var prevD=(k>1) ? emiDueDate(probe, k-1) : '';
      var back=prevD ? repAddMonths(prevD.slice(0,8)+base.slice(8,10), 1) : repAddMonths(base, k);
      as.push({idx:k, date:back});
    }
    if(as.length) l.emiAnchors=as; else delete l.emiAnchors;
    l.dueManual=false;
  }
  /* Is the first unpaid instalment governed by an EMI day? Returns the day of
     the month, or 0. */
  function emiDayOf(l){
    if(!l || l.interestOnly || !Array.isArray(l.emiAnchors) || !l.emiAnchors.length) return 0;
    var k=firstUnpaidIdx(l), best=null;
    l.emiAnchors.forEach(function(a){ if(a && a.idx>=1 && a.idx<=k && typeof a.date==='string' && /^\d{4}-\d{2}-\d{2}$/.test(a.date) && !(l.baseDate && a.date<=l.baseDate) && (!best || a.idx>best.idx)) best=a; });
    return best ? Number(best.date.slice(8,10)) : 0;
  }
  /* The contract's first and last instalment dates, for the printed documents. */
  function loanFirstDue(l){
    if(!l || !l.disb) return (l && l.due) || '';
    if(!l.baseDate) return emiDueDate(l, 1);
    return repAddMonths(l.disb, 1);          // restructured: the ORIGINAL first date
  }
  function loanLastDue(l){
    var n=Math.round(Number(l && l.tenure)||0); var f=loanFirstDue(l);
    if(!(n>0) || !f) return '';
    if(l.disb && !l.baseDate) return emiDueDate(l, n);
    return repAddMonths(f, n-1);
  }
  /* Single source of truth for the interest model: monthly flat interest.
     Inputs are sanitised: negatives are clamped to 0 (a negative rate/principal/tenure can
     never silently produce a contract where the customer owes less than the principal),
     tenure is forced to a whole number of months, and non-finite input becomes 0. */
  function calcLoanTotals(principal, ratePctPerMonth, months){
    var p=Number(principal), r=Number(ratePctPerMonth), n=Number(months);
    p=(isFinite(p)&&p>0)?p:0; r=(isFinite(r)&&r>0)?r:0; n=(isFinite(n)&&n>0)?Math.round(n):0;
    /* Each input can be finite while the PRODUCT is not: 1e308 x 100 x 600
       overflows to Infinity, and Infinity/NaN must never reach a printed
       document or a stored balance. Clamp to the largest exactly-representable
       integer rather than zeroing — a zero would quietly turn an absurd figure
       into a free loan, which is the more dangerous failure. The loan form caps
       principal far below this; the clamp is a backstop for imports, restored
       backups and cloud rows. */
    var _cap=function(x){ return isFinite(x) ? Math.min(Math.max(x,0), Number.MAX_SAFE_INTEGER) : Number.MAX_SAFE_INTEGER; };
    const tint=Math.round(_cap(p*r/100*n));
    const tpay=Math.round(_cap(Math.round(p)+tint));
    const emi=n>0?Math.round(_cap(tpay/n)):0;
    return {tint:tint, tpay:tpay, emi:emi};
  }
  /* Strict validator for loan terms — used at entry points (form save / import).
     Returns {ok:true} or {ok:false, error:'human-readable reason'}. */
  function validateLoanTerms(principal, rate, tenure){
    var p=Number(principal), r=Number(rate), n=Number(tenure);
    if(!isFinite(p)||p<=0)  return {ok:false, error:'Loan amount (principal) must be a number greater than zero.'};
    if(!isFinite(r)||r<0)   return {ok:false, error:'Interest rate cannot be negative.'};
    if(r>100)               return {ok:false, error:'Interest rate looks wrong ('+r+'% per month). Please check.'};
    if(!isFinite(n)||n<0)   return {ok:false, error:'Tenure cannot be negative.'};
    if(Math.round(n)!==n)   return {ok:false, error:'Tenure must be a whole number of months.'};
    if(n>600)               return {ok:false, error:'Tenure looks wrong ('+n+' months = '+(n/12).toFixed(0)+' years). Please check.'};
    return {ok:true};
  }
  /* ---------- Interest-only ("byaj") loans ----------
     No fixed tenure. The customer pays only the MONTHLY INTEREST (principal × rate); the
     principal stays fully outstanding and is returned later in a lump sum. So interest
     payments are income and do NOT reduce the balance — only a payment tagged kind:'principal'
     (recorded via "Principal Returned") reduces it and, once it covers the principal, closes
     the loan. Arrears = interest that has fallen due but not been paid. */
  /* Byaj interest follows the principal still owed.
     Each month's interest is charged on the principal outstanding at the START
     of that month, so a part of the principal returned lowers the interest from
     the next instalment on. Before this the interest stayed at the original
     principal for ever: a borrower who returned ₹1,50,000 of a ₹2,00,000 loan
     was still billed ₹4,000 a month instead of ₹1,000, and showed Overdue after
     paying the right ₹1,000. With no principal returned the result is exactly
     the old figure (principal × rate every month). */
  function _byajPrincipalBack(l){
    return (Array.isArray(l.payments)?l.payments:[]).filter(function(p){ return p && typeof p==='object' && p.status==='Cleared' && p.kind==='principal'; })
      .map(function(p){ return { d:String(p.date||''), a:Number(p.amount)||0 }; });
  }
  function byajMonthInterest(l, k, back){
    var P=Math.max(0, Number(l.principal)||0), rate=Math.max(0, Number(l.rate)||0);
    var anchor=l.baseDate||l.disb||'';
    var start=(k<=1 || !anchor) ? anchor : repAddMonths(anchor, k-1);
    var ret=(back||_byajPrincipalBack(l)).reduce(function(a,x){ return a+((!start || x.d<=start)?x.a:0); },0);
    return Math.round(Math.max(0, P-ret)*rate/100);
  }
  /* total interest that has fallen due in the first `months` months */
  function byajInterestDue(l, months){
    var back=_byajPrincipalBack(l), sum=0, m=Math.min(600, Math.max(0, Math.floor(Number(months)||0)));
    for(var k=1;k<=m;k++) sum+=byajMonthInterest(l, k, back);
    return Math.round(sum);
  }
  /* whole months from the start of the loan to `iso` (the same count the ledger uses) */
  function byajMonthsTo(l, iso){
    var anchor=l.baseDate||l.disb, mo=0;
    try{ if(anchor && iso){ var d0=new Date(anchor+'T00:00:00'), dn=new Date(iso+'T00:00:00'); mo=(dn.getFullYear()-d0.getFullYear())*12+(dn.getMonth()-d0.getMonth()); if(dn.getDate()<d0.getDate()) mo--; } }catch(e){ mo=0; }
    return (isFinite(mo) && mo>0) ? mo : 0;
  }
  /* The byaj schedule: one row a month for the interest, plus a row for every
     return of principal. Interest received is set against the oldest month
     first, like the ledger. A byaj loan has no instalments, so treating the
     interest as an EMI (as both schedules did) printed it as if it paid the
     principal off. Returns null when there is nothing to schedule. */
  function byajSchedule(l){
    if(!l || !l.interestOnly || !(l.baseDate||l.disb)) return null;
    var P=Math.max(0, Number(l.principal)||0), t=todayISO(), back=_byajPrincipalBack(l).sort(function(a,b){ return a.d.localeCompare(b.d); });
    if(!(P>0) || !((Number(l.rate)||0)>0)) return null;
    var got=(Array.isArray(l.payments)?l.payments:[]).filter(function(p){ return p && p.status==='Cleared' && p.kind!=='principal'; }).reduce(function(a,p){ return a+(Number(p.amount)||0); },0);
    var ret=0, end=t; back.forEach(function(x){ var was=ret; ret+=x.a; if(was<P && ret>=P && x.d && x.d<t) end=x.d; });
    var open=ret<P, due=byajMonthsTo(l, end), rows=[], pool=got, dueSum=0;
    for(var k=1; k<=Math.min(600, due+(open?3:0)); k++){
      var amt=byajMonthInterest(l, k, back), d=emiDueDate(l, k); if(!(amt>0) || !d) break;
      var paid=Math.min(amt, pool); pool-=paid; if(k<=due) dueSum+=amt;
      var st=(paid>=amt-0.5) ? 'Paid' : (k<=due ? (paid>0 ? 'Part-paid' : 'Overdue') : (paid>0 ? 'Part-paid' : 'Upcoming'));
      if(st==='Overdue' && d===t) st='Due today';
      rows.push({ k:k, due:d, amt:amt, paid:Math.round(paid), short:Math.max(0,Math.round(amt-paid)), st:st, late:k<=due });
    }
    var cum=0;
    back.forEach(function(x){ cum+=x.a; rows.push({ prin:true, due:x.d, amt:x.a, paid:x.a, short:0, st:'Principal returned', left:Math.max(0,P-cum) }); });
    rows.sort(function(a,b){ return String(a.due).localeCompare(String(b.due)) || ((a.prin?1:0)-(b.prin?1:0)); });
    var left=P; rows.forEach(function(r){ if(r.prin) left=r.left; r.left=left; });
    return { rows:rows, principal:P, returned:Math.min(P,ret), left:Math.max(0,P-ret), monthly:monthlyInterestOf(l), dueSum:Math.round(dueSum), got:Math.round(got), advance:Math.max(0,Math.round(pool)) };
  }
  window.byajSchedule=byajSchedule;
  window.byajMonthInterest=byajMonthInterest; window.byajInterestDue=byajInterestDue; window.byajMonthsTo=byajMonthsTo;
  function _recomputeInterestOnly(l){
    var pays=(Array.isArray(l.payments)?l.payments:[]).filter(function(p){ return p && typeof p==='object'; });   // a null entry must not throw
    var P=Math.max(0, Number(l.principal)||0);
    var rate=Math.max(0, Number(l.rate)||0);
    var monthlyInt=Math.round(P*rate/100);   // interest on the full principal (the contract figure)
    l.tpay=P;                         // what's ultimately owed = the principal
    l.tint=0;
    var clearedAll=pays.filter(function(p){return p.status==='Cleared';}).reduce(function(a,p){return a+(Number(p.amount)||0);},0);
    var principalPaid=pays.filter(function(p){return p.status==='Cleared' && p.kind==='principal';}).reduce(function(a,p){return a+(Number(p.amount)||0);},0);
    var interestPaid=pays.filter(function(p){return p.status==='Cleared' && p.kind!=='principal';}).reduce(function(a,p){return a+(Number(p.amount)||0);},0);
    var fees=(Array.isArray(l.charges)?l.charges:[]).reduce(function(a,c){return a+(c?(Number(c.amount)||0):0);},0);
    l.paid=clearedAll;
    l.outstanding=Math.max(0, P - principalPaid + fees);
    l.lateFees=(Array.isArray(l.charges)?l.charges:[]).filter(function(c){return c&&c.type==='Late fee';}).reduce(function(a,c){return a+(Number(c.amount)||0);},0);
    /* Interest stops on the day the principal came back, not today. Measuring
       to today meant a settled byaj loan grew by another month's interest every
       month: it re-opened as Overdue and charged interest forever on principal
       already returned. */
    var t=todayISO(), endIso=t, monthsElapsed=0;
    if(P>0 && principalPaid>=P){
      var _pSorted=pays.filter(function(p){ return p && p.status==='Cleared' && p.kind==='principal' && p.date; })
        .slice().sort(function(a,b){ return String(a.date).localeCompare(String(b.date)); });
      var _pCum=0;
      for(var _pi=0; _pi<_pSorted.length; _pi++){
        _pCum += Number(_pSorted[_pi].amount)||0;
        if(_pCum >= P){ endIso = String(_pSorted[_pi].date); break; }
      }
      if(endIso > t) endIso = t;
    }
    try{ var anchor=l.baseDate||l.disb; if(anchor){ var d0=new Date(anchor+'T00:00:00'), dn=new Date(endIso+'T00:00:00'); monthsElapsed=(dn.getFullYear()-d0.getFullYear())*12+(dn.getMonth()-d0.getMonth()); if(dn.getDate()<d0.getDate()) monthsElapsed--; monthsElapsed=Math.max(0,monthsElapsed); } }catch(e){}
    if(!isFinite(monthsElapsed)) monthsElapsed=0;   // an unreadable start date must not turn the arrears into NaN
    /* Each month's interest is on the principal owed at the START of that month
       (self-contained on purpose: the ledger must not depend on helpers
       defined elsewhere — see byajMonthInterest below for the same rule). */
    var _anchor=l.baseDate||l.disb||'';
    var _am=function(iso, n){
      var y=+String(iso).slice(0,4), m=+String(iso).slice(5,7)-1+n, d=+String(iso).slice(8,10);
      y+=Math.floor(m/12); m=((m%12)+12)%12;
      var dim=new Date(y, m+1, 0).getDate(); if(d>dim) d=dim;
      return y+'-'+String(m+1).padStart(2,'0')+'-'+String(d).padStart(2,'0');
    };
    var _back=pays.filter(function(p){ return p.status==='Cleared' && p.kind==='principal'; }).map(function(p){ return { d:String(p.date||''), a:Number(p.amount)||0 }; });
    var _mInt=function(k){
      var st=(k<=1 || !_anchor) ? _anchor : _am(_anchor, k-1), ret=0;
      for(var q=0;q<_back.length;q++){ if(!st || _back[q].d<=st) ret+=_back[q].a; }
      return Math.round(Math.max(0, P-ret)*rate/100);
    };
    var intDue=0;
    for(var _k=1; _k<=Math.min(600, monthsElapsed); _k++) intDue+=_mInt(_k);
    var _left=Math.max(0, P - principalPaid);
    /* the "EMI" is this month's interest — on the principal still owed */
    l.emi=(_left>0) ? Math.round(_left*rate/100) : monthlyInt;
    /* A Next Due Date typed by hand and still ahead: the one month it stands
       for is not due yet (the same narrow rule the EMI ledger uses — an account
       two or more months behind stays overdue). */
    var _intDueNow=intDue;
    if(l.dueManual && typeof l.due==='string' && l.due>t && monthsElapsed>=1){
      var _lastM=_mInt(Math.min(600, monthsElapsed));
      if(interestPaid+0.5 >= intDue-_lastM) _intDueNow=intDue-_lastM;
    }
    var intArr=Math.max(0, _intDueNow - interestPaid);   // interest due but unpaid
    /* A charge the borrower has PAID.
       On a byaj loan only a payment tagged as principal ever came off the
       balance, and charges were added in full for ever — so there was no way
       to pay a late fee at all. A borrower charged Rs 500 who handed over
       Rs 500 still owed "principal + 500", and when he returned the principal
       in full the loan stayed open, Overdue, with Rs 500 outstanding.
       Principal is still untouched by ordinary receipts. But those receipts
       service the interest due to date FIRST, and whatever has been received
       beyond that interest has gone against the charges. */
    var _surplus=Math.max(0, interestPaid - intDue);
    var _feesDue=Math.max(0, fees - _surplus);
    l.outstanding=Math.max(0, P - principalPaid + _feesDue);
    if(P>0 && principalPaid>=P){
      /* The principal is back, so interest stops accruing from here — but
         interest that had ALREADY fallen due before it came back is still owed
         and used to vanish: arrears were rebuilt from principal+fees only, so a
         borrower who had serviced nothing for months was marked Closed with
         nothing outstanding the moment the principal was returned. */
      /* A loan merged into another has had its dues — including any unpaid
         interest — folded into the combined account. Carrying them here too
         would bill the borrower twice for the same money. */
      var _carry = l.mergedInto ? 0 : Math.max(0, Math.round(intArr));
      var stillOwed=Math.max(0, Math.round(Number(l.outstanding)||0)) + _carry;
      l.outstanding=Math.max(0, Math.round(Number(l.outstanding)||0)) + _carry;
      l.arrears=stillOwed;
      l.status=stillOwed>0?'Overdue':'Closed';
    }
    else {
      l.arrears=Math.round(intArr + _feesDue);
      if((l.baseDate||l.disb) && monthlyInt>0){
        /* the first month whose interest is not yet fully covered */
        var nextIdx=600, _cum=0;
        for(var _j=1; _j<=600; _j++){ var _a=_mInt(_j); _cum+=_a; if(_cum > interestPaid+0.5 || _a<=0){ nextIdx=_j; break; } }
        var nd=emiDueDate(l, nextIdx);
        if(nd){
          /* A typed date stands for ONE month. It used to be frozen for ever on
             a byaj loan: after that month was paid the loan still said "due
             25-12", and Reminders kept listing the customer. */
          if(l.dueManual){
            if(!(Number(l.dueFor)>0)) l.dueFor=nextIdx;      // the month this typed date stands for
            if(typeof l.due!=='string' || !l.due || nextIdx>l.dueFor || (nd>l.due &&
               (l.due<t || (l.due===t && pays.some(function(p){ return p.status==='Cleared' && p.kind!=='principal' && String(p.date||'').slice(0,10)===t; }))))) l.dueManual=false;
          }
          if(!l.dueManual){ l.due=nd; delete l.dueFor; }
        }
      }
      l.status=(intArr>0)?'Overdue':'Active';
    }
  }
  function recomputeLoan(l){
    if(l && l.interestOnly){ return _recomputeInterestOnly(l); }
    const pays=(Array.isArray(l.payments)?l.payments:[]).filter(function(p){ return p && typeof p==='object'; });   // a null entry must not throw
    const _isInt=function(p){ return p && (p.intOnly===true || p.type==='Interest'); };
    // Interest-only payments service that month's interest (byaj) — they are INCOME and push
    // the due date forward, but they do NOT reduce principal, so they are excluded from the
    // amount that brings the balance down.
    const clearedAll=pays.filter(p=>p.status==='Cleared').reduce((a,p)=>a+(Number(p.amount)||0),0);
    const intPaid=pays.filter(p=>p.status==='Cleared' && _isInt(p)).reduce((a,p)=>a+(Number(p.amount)||0),0);
    const cleared=Math.max(0, clearedAll-intPaid);
    l.paid=cleared;
    /* Only interest serviced on the CURRENT plan shifts the schedule. After a
       restructure the dates are anchored to l.baseDate, so counting
       pre-restructure interest here pushed every post-restructure due date
       forward by one month per old payment. */
    var _afterBase=function(p){ return !l.baseDate || String(p.date||'') > String(l.baseDate); };
    l.intServiced=pays.filter(p=>p.status==='Cleared' && _isInt(p) && _afterBase(p)).length;   // months serviced by interest only
    l.intIncome=Math.round(intPaid);                                          // total interest received this way
    const tpay=Number(l.tpay)||0;
    // Extra charges the customer must repay — late fees, cheque-bounce fees, etc. — are
    // ADDED to what they owe. They are stored line-items (sticky: once charged they stay
    // owed until a cleared payment brings the balance down), so there is no double-count.
    const _fees=(Array.isArray(l.charges)?l.charges:[]).reduce(function(a,c){return a+(c?(Number(c.amount)||0):0);},0);
    // Processing / deductions are withheld at disbursement only — the customer is liable for the FULL amount,
    // so they do NOT reduce the outstanding.
    l.outstanding=Math.max(0, tpay + _fees - cleared);
    const paidBase=Number(l.paidBase)||0;            // amount already paid as of the last restructure baseline
    const fwdCleared=Math.max(0, cleared-paidBase);  // payments counted against the current (forward) schedule
    const emi=Math.round(Number(l.emi)||0);
    const n=Math.max(0, Math.round(Number(l.tenure)||0));
    // Interest-only loans (tenure 0 with a monthly amount set) have dues every month with
    // no fixed end. Before this, n=0 meant "no EMIs are ever due", so these loans could sit
    // unpaid forever and still show "Active". Horizon-cap at 50 years as a safety bound.
    const horizon = n>0 ? n : (emi>0 ? 600 : 0);
    const t=todayISO();
    // Each interest-only month serviced pushes the WHOLE EMI schedule forward by a month, so
    // servicing this month's interest keeps the account current and defers the principal EMIs.
    var _shift=Math.max(0, Number(l.intServiced)||0);
    // how many EMIs were due on/before today (due dates are monotonic — stop at the first future one)
    var dueByToday=0;
    for(var i=1;i<=horizon;i++){ var d=emiDueDate(l,i); if(d && _shift) d=repAddMonths(d,_shift); if(d && d<=t) dueByToday++; else if(d && d>t) break; }
    // amount that should have been paid by today. For fixed-tenure loans this is capped at the
    // total payable of the current (forward) schedule, so the last month's rounding difference
    // (n*emi can differ from tpay by a few rupees) can never overstate arrears.
    /* A Next Due Date typed by hand, and still ahead.
       The schedule is counted from the disbursement date, so a loan disbursed
       on the 14th has its first EMI on the 14th of next month. If the owner
       types the 20th instead, the screen showed "Next due 20-11" while the
       arithmetic above had already counted that EMI as due on the 14th: a
       brand-new account was flagged Overdue, with arrears of one EMI, six days
       before the date printed beside it — and was sent the overdue wording.
       When the ONLY instalment the schedule counts as due beyond those paid is
       that next one, and the owner's own date for it has not arrived, it is
       not yet due. Deliberately narrow: an account two or more instalments
       behind is untouched (a hand-set date there is a promise to pay, not a
       reason to stop calling it overdue), and so is everything once the typed
       date has passed. */
    if(l.dueManual && typeof l.due==='string' && l.due>t && emi>0){
      var _firstUnpaid=Math.floor(fwdCleared/emi)+1;
      if(dueByToday===_firstUnpaid) dueByToday=_firstUnpaid-1;
    }
    var totalFwd=(l.baseOut!=null)?Math.max(0,Number(l.baseOut)):tpay;
    var expectedByToday=dueByToday*emi;
    if(n>0) expectedByToday=Math.min(expectedByToday, totalFwd);
    // Overdue EMIs (principal+interest past due) ...
    var emiArr=Math.max(0, expectedByToday - fwdCleared);
    // ... plus any charges (late fees, bounce fees) are all due now. The demand/overdue
    // "amount overdue" therefore includes the late fees the customer has been charged.
    /* ...but only the part of them that has not been PAID. Charges are sticky
       line-items, so this used to add every charge ever raised, for ever: a
       borrower who was charged a Rs 500 late fee and paid it — every EMI up to
       date, the fee settled — still carried "arrears Rs 500" and an Overdue
       badge until the loan closed. A fee paid on the day of disbursement did
       the same to a brand-new account whose first EMI was weeks away.
       The balance already treats money as money (outstanding = payable +
       charges - received), so arrears must too: whatever has been received
       beyond the instalments due to date has gone against the charges. */
    var _aheadOfEmis=Math.max(0, fwdCleared - expectedByToday);
    var _feesDue=Math.max(0, _fees - _aheadOfEmis);
    var arr=emiArr + _feesDue;
    if(arr>l.outstanding) arr=l.outstanding;
    l.lateFees=(Array.isArray(l.charges)?l.charges:[]).filter(function(c){return c&&c.type==='Late fee';}).reduce(function(a,c){return a+(Number(c.amount)||0);},0);
    l.arrears=Math.round(arr);
    if(l.outstanding<=0 && tpay>0){
      l.status='Closed'; l.arrears=0;
    } else {
      // advance "next due" to the first EMI not yet fully covered — unless the user set a custom due date
      if(emi>0 && (l.baseDate||l.disb)){
        var nextIdx=Math.min(horizon, Math.floor(fwdCleared/emi)+1);
        var nd=emiDueDate(l, nextIdx);
        if(nd){
          if(_shift) nd=repAddMonths(nd,_shift);
          /* A hand-set date stands for ONE instalment. It used to be frozen
             for ever: once that instalment was paid the screen went on
             showing the old date, no "EMI due" reminder was ever raised for
             the account again (its date was always in the past), and the next
             missed EMI was announced as overdue since a date that had in fact
             been paid. Once the typed date has passed AND the next unpaid
             instalment falls after it, the typed date has done its job and
             the schedule takes over again. */
          /* `dueFor` remembers WHICH instalment the typed date stands for, so
             paying that instalment releases it at once — early, on the day or
             late — instead of waiting for the typed date to go by. */
          if(l.dueManual){
            var _pos=nextIdx+_shift;
            if(!(Number(l.dueFor)>0)) l.dueFor=_pos;
            if(typeof l.due!=='string' || !l.due || _pos>l.dueFor || (nd>l.due &&
               (l.due<t || (l.due===t && pays.some(function(p){ return p.status==='Cleared' && String(p.date||'').slice(0,10)===t; }))))) l.dueManual=false;
          }
          if(!l.dueManual){ l.due=nd; delete l.dueFor; }
        }
      }
      // Status is driven by overdue EMIs only, so an unpaid fee on an otherwise-current
      // loan does not flip it to "Overdue" (but it still adds to the balance).
      l.status=(emiArr>0)?'Overdue':'Active';
    }
  }
  // Balance a borrower still owed immediately AFTER a given payment (by index in the
  // payments array, chronological). Used so a "Payment Received" message shows the
  // running balance as of THAT payment — e.g. after ₹75,000 on an ₹87,000 loan it
  // reads ₹12,000, and only the next ₹12,000 payment reads ₹0.
  /* Running balance as at payment `idx` — the figure printed on a receipt.
     It MUST agree with recomputeLoan(), so it follows the same product rules:
       flat-interest : interest-only payments are income and do not reduce the
                       balance (this used to subtract them, so a receipt showed
                       a balance lower than the ledger by every interest paid);
       byaj          : only a payment tagged kind:'principal' reduces principal.
     Charges are added on both paths. */
  function balanceAtPayment(l, idx){
    if(!l) return 0;
    var pays=Array.isArray(l.payments)?l.payments:[];
    /* Only charges that existed BY this payment. Counting every current charge
       meant reprinting an old receipt showed a balance that included fees raised
       months later — the reprint disagreed with the receipt first handed over.
       An undated charge is treated as already levied, the same rule dueToDate
       uses, so legacy rows keep their present behaviour. */
    var asOf=(pays[idx] && pays[idx].date) ? String(pays[idx].date) : '';
    var fees=(Array.isArray(l.charges)?l.charges:[]).reduce(function(a,c){
      if(!c) return a;
      var cd=c.date?String(c.date):'';
      if(asOf && cd && cd>asOf) return a;          // raised after this receipt
      return a+(Number(c.amount)||0);
    },0);
    var isInt=function(p){ return p && (p.intOnly===true || p.type==='Interest'); };
    /* Count by DATE, not by position in the array. Payments are appended in the
       order they are entered, and the user picks the date — so entering a March
       payment and then backdating a February one made the February receipt
       subtract the March money too. Same-day payments entered earlier in the
       array still count, which keeps a receipt consistent with the one handed
       over at the time. */
    var through=0;
    for(var i=0;i<pays.length;i++){
      var p=pays[i];
      if(!p || p.status!=='Cleared') continue;
      var pd=p.date?String(p.date):'';
      if(asOf && pd){
        if(pd>asOf) continue;                 // after this receipt
        if(pd===asOf && i>idx) continue;      // same day, entered after it
      } else if(i>idx) continue;              // undated: fall back to order
      var amt=Number(p.amount)||0;
      if(l.interestOnly){ if(p.kind==='principal') through+=amt; }
      else if(!isInt(p)) through+=amt;
    }
    var base=l.interestOnly ? (Math.max(0,Number(l.principal)||0)) : (Number(l.tpay)||0);
    /* On a byaj loan the ledger also carries interest that has fallen due and
       not been serviced. Without it a final principal receipt printed a balance
       of zero while the ledger still showed arrears. Accrue on the same rule as
       _recomputeInterestOnly, up to this receipt's date. */
    var owedInt=0;
    if(l.interestOnly){
      var _P=Math.max(0,Number(l.principal)||0), _r=Math.max(0,Number(l.rate)||0);
      var _mi=Math.round(_P*_r/100);
      var _anchor=l.baseDate||l.disb, _m=0;
      try{
        if(_anchor && asOf){
          var _d0=new Date(_anchor+'T00:00:00'), _dn=new Date(asOf+'T00:00:00');
          _m=(_dn.getFullYear()-_d0.getFullYear())*12+(_dn.getMonth()-_d0.getMonth());
          if(_dn.getDate()<_d0.getDate()) _m--;
          _m=Math.max(0,_m);
        }
      }catch(e){}
      var _intPaid=0;
      for(var _k=0;_k<pays.length;_k++){
        var _q=pays[_k]; if(!_q || _q.status!=='Cleared' || _q.kind==='principal') continue;
        var _qd=_q.date?String(_q.date):'';
        if(asOf && _qd && _qd>asOf) continue;
        if(!_qd && _k>idx) continue;
        _intPaid += Number(_q.amount)||0;
      }
      owedInt=Math.max(0, Math.round(_mi*_m-_intPaid));
      /* same rule as the ledger: receipts beyond the interest due by this date
         have gone against the charges */
      fees=Math.max(0, fees - Math.max(0, Math.round(_intPaid-_mi*_m)));
    }
    return Math.max(0, base + fees + owedInt - through);
  }
  window.balanceAtPayment=balanceAtPayment;
  /* recomputeAll runs before every screen is drawn. It used to be a bare
     forEach, so ONE record the engine could not work out threw out of the loop
     and took every other loan — and the navigation itself — down with it. Each
     loan is now worked out on its own: a bad one is reported once (Diagnostics)
     and left as it was, and the other forty-four carry on. */
  function recomputeAll(){
    if(typeof loans==='undefined' || !Array.isArray(loans)) return;
    for(var i=0;i<loans.length;i++){
      var l=loans[i];
      if(!l || typeof l!=='object') continue;
      try{ recomputeLoan(l); }
      catch(e){
        try{ if(typeof reportError==='function') reportError('recomputeLoan', 'A/C '+(l.acno||l.id||'?')+': '+((e&&e.message)||e), (e&&e.stack)||''); }catch(_){ }
      }
    }
  }

  /* ===== Sample / Test data (admin) — merges labelled (TEST) loans, removable in one click ===== */
  function _testLoans(){
    /* Parsed local midnight and read back as UTC, so every sample date came out
       one day early in IST. addDaysISO() is the shared local-time helper. */
    function aDays(iso,n){ return (typeof addDaysISO==='function')
      ? addDaysISO(iso,n)
      : (function(){ var p=String(iso).split('-'); var d=new Date(+p[0],+p[1]-1,+p[2]+(Number(n)||0));
          return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0'); })(); }
    var T=todayISO(), M=function(n){ return repAddMonths(T,n); };
    function mk(o){
      var p=o.principal, r=o.rate, n=o.tenure;
      var _t2=calcLoanTotals(p,r,n), tint=_t2.tint, tpay=_t2.tpay, emi=_t2.emi;
      return Object.assign({
        id:'LTEST_'+o.acno, _test:true, type:o.type||'Personal',
        principal:p, rate:r, tenure:n, tint:tint, tpay:tpay, emi:emi,
        deductions:o.deductions||0, paid:0, outstanding:tpay, arrears:0, status:'Active',
        payments:o.payments||[], charges:o.charges||[], createdAt:T
      }, o.extra||{}, { name:o.name, acno:o.acno, phone:o.phone, disb:o.disb, dob:o.dob||'' });
    }
    return [
      mk({ name:'Ramesh Kumar (TEST)', acno:'SE-T001', phone:'9000000001', principal:200000, rate:2.5, tenure:12, deductions:4000, disb:M(-2),
        payments:[{date:aDays(M(-1),-1),mode:'Online',amount:21667,status:'Cleared',ref:'UPI001'},{date:aDays(T,-1),mode:'Cash',amount:21667,status:'Cleared'}],
        extra:{ gname:'Suresh Kumar', gphone:'9000000011', coname:'Sita Kumar', cophone:'9000000021', corel:'Spouse', addr:'12 Test Nagar, Lucknow', remarks:'Sample borrower — current & paid on time' } }),
      mk({ name:'Sunita Devi (TEST)', acno:'SE-T002', phone:'9000000002', principal:150000, rate:3, tenure:10, disb:repAddMonths(aDays(T,-15),-2),
        payments:[{date:repAddMonths(aDays(T,-15),-1),mode:'Cash',amount:19500,status:'Cleared'}],
        extra:{ addr:'5 Sample Road, Lucknow', remarks:'Sample borrower — one EMI overdue' } }),
      mk({ name:'Mohan Lal (TEST)', acno:'SE-T003', phone:'9000000003', principal:300000, rate:2, tenure:24, disb:M(-6),
        payments:[{date:aDays(M(-5),1),mode:'Cash',amount:18500,status:'Cleared'},{date:aDays(M(-4),1),mode:'Cash',amount:18500,status:'Cleared'}],
        extra:{ gname:'Gopal Lal', gphone:'9000000013', addr:'88 Demo Lane, Lucknow', remarks:'Sample borrower — heavily overdue (aging)' } }),
      mk({ name:'Priya Sharma (TEST)', acno:'SE-T004', phone:'9000000004', principal:100000, rate:2, tenure:12, disb:M(-10),
        payments:[{date:M(-1),mode:'Online',amount:124000,status:'Cleared',ref:'FULLPAY'}],
        extra:{ remarks:'Sample borrower — fully paid / closed' } }),
      mk({ name:'Arjun Singh (TEST)', acno:'SE-T005', phone:'9000000005', principal:250000, rate:2.5, tenure:18, disb:M(-1),
        payments:[{date:aDays(T,-19),mode:'Cheque',amount:20139,status:'Cleared',cheque:'100231',bank:'HDFC Bank'},{date:aDays(T,-5),mode:'Cheque',amount:20139,status:'Pending',cheque:'100232',bank:'HDFC Bank'}],
        extra:{ remarks:'Sample borrower — cheque cleared + cheque pending' } }),
      mk({ name:'Kavita Yadav (TEST)', acno:'SE-T006', phone:'9000000006', principal:180000, rate:3, tenure:12, disb:M(-1),
        payments:[{date:aDays(T,-11),mode:'Online',amount:20400,status:'Cleared',ref:'UPI006'}],
        charges:[{id:'CT_006',date:aDays(T,-7),type:'Cheque bounce',amount:20400,cheque:'778812',note:'Cheque returned — insufficient funds'}],
        extra:{ remarks:'Sample borrower — bounced cheque charge' } }),
      mk({ name:'Deepak Verma (TEST)', acno:'SE-T007', phone:'9000000007', principal:120000, rate:2, tenure:12, disb:repAddMonths(aDays(T,3),-1), dob:'1990-'+T.slice(5),
        extra:{ remarks:'Sample borrower — birthday today + EMI due in 3 days' } }),
      mk({ name:'Anita Gupta (TEST)', acno:'SE-T008', phone:'9000000008', principal:220000, rate:2.5, tenure:12, disb:M(-1),
        payments:[{date:aDays(T,-4),mode:'Cash',amount:10000,status:'Cleared'}],
        extra:{ remarks:'Sample borrower — partial payment made' } })
    ];
  }
  function loadTestData(){
    if(typeof currentUser!=='undefined' && currentUser && currentUser.role!=='admin'){ toast('Only an administrator can load test data'); return; }
    if(!confirm('Add 8 sample (TEST) borrowers alongside your real records? You can remove them any time with "Remove test customers".')) return;
    snapBefore('Before loading test data');
    var have={}; loans.forEach(function(l){ if(l&&l.acno) have[l.acno]=true; });
    var add=_testLoans().filter(function(l){ return !have[l.acno]; });
    if(!add.length){ toast('Test customers are already loaded'); return; }
    loans = add.concat(loans);
    recomputeAll(); save();
    logAudit('Test Data Loaded', add.length+' sample borrowers added');
    if(typeof renderLoans==='function') renderLoans();
    if(typeof renderDash==='function') renderDash();
    toast(add.length+' test customers added — open Customers to explore. Remove them any time from Settings.');
  }
  function removeTestData(){
    if(typeof currentUser!=='undefined' && currentUser && currentUser.role!=='admin'){ toast('Only an administrator can remove test data'); return; }
    var n=loans.filter(function(l){ return l && l._test; }).length;
    if(!n){ toast('No test customers found'); return; }
    if(!confirm('Remove all '+n+' test customers? Your real records are not affected.')) return;
    loans = loans.filter(function(l){ return !(l && l._test); });
    recomputeAll(); save();
    logAudit('Test Data Removed', n+' sample borrowers removed');
    if(typeof renderLoans==='function') renderLoans();
    if(typeof renderDash==='function') renderDash();
    toast(n+' test customers removed.');
  }
  window.loadTestData=loadTestData; window.removeTestData=removeTestData;
  window.recomputeAll=recomputeAll;
  function refreshPayLoanDropdown(){
    const sel=$('payb_loan'); if(!sel) return; const cur=sel.value;
    // Borrowers are listed A\u2192Z; an optional search box filters the list as you type.
    var q=(($('payb_search')||{}).value||'').trim().toLowerCase();
    var list=loans.slice().sort(byName);
    if(q) list=list.filter(function(l){ return ((l.name||'')+' '+(l.acno||'')).toLowerCase().indexOf(q)>=0; });
    sel.innerHTML='<option value="">\u2014 Select a borrower \u2014</option>'+list.map(l=>`<option value="${l.id}">${esc(plainName(l.name))} (${esc(l.acno)}) \u2014 bal ${inr(l.outstanding)}</option>`).join('');
    // keep the current pick if it still matches the filter; if the search narrows to a
    // single borrower, select them automatically so recording is one step.
    if(cur && list.some(function(l){return l.id===cur;})) sel.value=cur;
    else if(q && list.length===1) sel.value=list[0].id;
  }
  window.filterPayLoans=function(){ refreshPayLoanDropdown(); };
  /* One month's interest for a flat loan = total interest ÷ tenure (e.g. ₹2,88,000 ÷ 48 = ₹6,000). */
  function monthlyInterestOf(l){ if(!l) return 0; if(l.interestOnly){ var _e=Math.round(Number(l.emi)||0); return _e>0?_e:Math.round(Math.max(0,Number(l.principal)||0)*Math.max(0,Number(l.rate)||0)/100); }   /* byaj: this month's interest, on the principal still owed */ var n=Math.max(1, Math.round(Number(l.tenure)||0)); var I=Number(l.tint); if(!(I>0)) I=Math.max(0,(Number(l.tpay)||0)-(Number(l.principal)||0)); return Math.round(I/n); }
  window.monthlyInterestOf=monthlyInterestOf;
  window.payIntOnlyToggle=function(){
    var on=$('payb_intonly')&&$('payb_intonly').checked;
    if(on && $('payb_principal')) $('payb_principal').checked=false;
    if(!on) return;
    var id=$('payb_loan')?$('payb_loan').value:''; var l=loans.find(function(x){return x.id===id;});
    if(!l){ toast('Choose a borrower first — then tick interest-only'); if($('payb_intonly')) $('payb_intonly').checked=false; return; }
    var mi=monthlyInterestOf(l);
    if($('payb_amt')) $('payb_amt').value=mi>0?mi:'';
  };
  function payTabModeUI(){ const m=$('payb_mode').value; const cq=$('payb_cheqRow'); const on=$('payb_onlineRow'); if(cq) cq.style.display=(m==='Cheque')?'flex':'none'; if(on) on.style.display=(m==='Online')?'flex':'none'; }
  /* Every payment gets a unique id so entries have an identity (dedup, audit, sync). */
  function newPayId(){ return 'P'+Date.now().toString(36)+Math.random().toString(36).slice(2,8); }
  /* True when an identical payment (same date+amount+mode+cheque/ref) already exists on the loan. */
  function isDuplicatePayment(l, p){
    return (l.payments||[]).some(function(q){
      return q && Number(q.amount)===Number(p.amount) && (q.date||'')===(p.date||'') && (q.mode||'')===(p.mode||'')
        && (q.cheque||'')===(p.cheque||'') && (q.ref||'')===(p.ref||'');
    });
  }
  function recordPayTab(){
    if(recordPayTab._busy) return; /* double-click guard */
    const id=$('payb_loan').value; if(!id){ toast('Choose a borrower first'); return; }
    const l=loans.find(x=>x.id===id); if(!l){ toast('Loan not found'); return; }
    const amt=Number($('payb_amt').value)||0; if(amt<=0){ toast('Enter a payment amount'); return; }
    if(amt>1000000000){ toast('⚠ That payment amount looks too large — please check.'); return; }
    var _out=Number(l.outstanding)||0;
    if(_out>0 && amt>_out*1.5 && !confirm('This payment of '+inr(amt)+' is much larger than the outstanding balance of '+inr(_out)+' for '+l.name+'.\n\nRecord it anyway?')){ return; }
    const mode=$('payb_mode').value;
    const isInt=!!($('payb_intonly')&&$('payb_intonly').checked);
    const p={ pid:newPayId(), date:$('payb_date').value||todayISO(), mode, amount:amt,
      cheque: mode==='Cheque'?$('payb_cheqno').value.trim():'',
      bank: mode==='Cheque'?$('payb_bank').value.trim():'',
      ref: mode==='Online'?$('payb_ref').value.trim():'',
      status: mode==='Cheque'?$('payb_status').value:'Cleared' };
    if(mode==='Online' && $('payb_via') && $('payb_via').value) p.via=$('payb_via').value;   // UPI / NEFT / RTGS / IMPS
    if(isInt){ p.intOnly=true; p.type='Interest'; }
    else if($('payb_principal') && $('payb_principal').checked){ p.kind='principal'; }   /* returns principal on a byaj loan */   // services the month's interest; principal unchanged
    if(!Array.isArray(l.payments)) l.payments=[];
    if(isDuplicatePayment(l,p) && !confirm('A payment of '+inr(amt)+' ('+mode+') on '+fmtDate(p.date)+' is ALREADY recorded for '+l.name+'.\n\nRecord it again anyway?')){ toast('Duplicate payment not recorded'); return; }
    recordPayTab._busy=true; try{
    l.payments.push(p); recomputeLoan(l); save(); logAudit(p.mode==='Cheque'?'Cheque Entry Added':'Cash Entry Added', l.name+' \u2014 '+inr(p.amount)+(p.mode==='Cheque'?(' chq '+(p.cheque||'')+' ['+p.status+']'):''));
    $('payb_amt').value=''; $('payb_cheqno').value=''; $('payb_bank').value=''; if($('payb_ref'))$('payb_ref').value='';
    if($('payb_intonly')) $('payb_intonly').checked=false;
    if($('payb_principal')) $('payb_principal').checked=false;
    renderPayReg(); refreshPayLoanDropdown();
    toast(isInt
      ? ('Interest-only payment recorded for '+l.name+' \u2014 due date moved forward, principal unchanged')
      : ('Payment recorded for '+l.name+(p.status==='Pending'?' (pending cheque \u2014 balance unchanged until cleared)':'')));
    // (Automatic WhatsApp receipt prompt removed \u2014 send receipts manually when needed.)
    } finally { setTimeout(function(){ recordPayTab._busy=false; }, 400); }
  }
  function payAllRows(){
    const rows=[];
    loans.forEach(l=>{ (l.payments||[]).forEach((p,idx)=>{ rows.push({loanId:l.id, idx, name:l.name, acno:l.acno, date:p.date, mode:p.mode, amount:Number(p.amount)||0, cheque:p.cheque||'', bank:p.bank||'', ref:p.ref||'', via:(typeof payVia==='function'?payVia(p):''), status:p.status, intOnly:!!(p.intOnly||p.type==='Interest')}); }); });
    rows.sort((a,b)=> (b.date||'').localeCompare(a.date||''));
    return rows;
  }
  function renderPayReg(){
    const q=($('payRegSearch')?$('payRegSearch').value:'').toLowerCase();
    const f=$('payRegFilter')?$('payRegFilter').value:'all';
    let rows=payAllRows();
    const clearedTot=rows.filter(r=>r.status==='Cleared').reduce((a,r)=>a+r.amount,0);
    const pendTot=rows.filter(r=>r.status==='Pending').reduce((a,r)=>a+r.amount,0);
    const cnt=rows.length;
    if(q) rows=rows.filter(r=>(r.name+' '+r.acno+' '+r.cheque+' '+r.bank).toLowerCase().includes(q));
    if(f==='Cash') rows=rows.filter(r=>r.mode==='Cash');
    else if(f==='Online') rows=rows.filter(r=>r.mode==='Online');
    else if(f==='Cheque') rows=rows.filter(r=>r.mode==='Cheque');
    else if(f==='Pending') rows=rows.filter(r=>r.status==='Pending');
    else if(f==='Cleared') rows=rows.filter(r=>r.status==='Cleared');
    const tiles=$('payTiles');
    if(tiles) tiles.innerHTML=`<div class="ptile ok"><span>Received (cleared)</span><b>${inr(clearedTot)}</b></div><div class="ptile warn"><span>Pending cheques</span><b>${inr(pendTot)}</b></div><div class="ptile"><span>Total entries</span><b>${cnt}</b></div>`;
    try{ updateRegCards(); }catch(e){}
    const body=$('payRegBody'); if(!body) return;
    if(!rows.length){ body.innerHTML=`<tr><td colspan="8"><div class="empty"><b>No payments recorded yet.</b><br>Use the form on the Payments tab to record a cash or cheque payment.</div></td></tr>`; return; }
    // Show the newest slice first and let the user pull in more — keeps the register
    // instant once there are thousands of entries. Any search/filter resets the window.
    const _total=rows.length;
    if(renderPayReg._key!==(q+'|'+f)){ renderPayReg._key=(q+'|'+f); renderPayReg._lim=200; }
    if(!renderPayReg._lim) renderPayReg._lim=200;
    const _more=Math.max(0,_total-renderPayReg._lim);
    rows=rows.slice(0,renderPayReg._lim);
    body.innerHTML=rows.map(r=>{
      const chq = r.mode==='Cheque' ? (esc(r.cheque||'\u2014')+(r.bank?(' / '+esc(r.bank)):'')) : (r.mode==='Online'?((r.via?(esc(r.via)+' \u00b7 '):'')+'Ref '+esc(r.ref||'\u2014')):'\u2014');
      const intTag = r.intOnly ? ' <span class="pp" style="background:#eef2ff;color:#4338ca;">Interest</span>' : '';
      const badge = (r.status==='Cleared'?'<span class="pp ok">Cleared</span>':'<span class="pp pend">Pending</span>')+intTag;
      const tog = r.mode==='Cheque' ? `<button class="lnk" onclick="payToggle('${r.loanId}',${r.idx})">${r.status==='Cleared'?'mark pending':'mark cleared'}</button>` : '';
      const chqNotice = r.mode==='Cheque' ? `<button class="lnk" style="color:#0b7a4b;" onclick="chequeNotice('${r.loanId}',${r.idx})">cheque notice</button>` : '';
      return `<tr><td>${fmtDate(r.date)||'\u2014'}</td><td><div class="name">${esc(r.name)}</div></td><td>${esc(r.acno)}</td><td>${esc(r.mode)}</td><td>${chq}</td><td class="right num">${inr(r.amount)}</td><td>${badge}</td><td><div class="rowact" style="gap:12px;"><button class="lnk" onclick="printPayReceipt('${r.loanId}',${r.idx})">receipt</button>${chqNotice}${tog}<button class="lnk del" onclick="payRemove('${r.loanId}',${r.idx})">remove</button></div></td></tr>`;
    }).join('')
      + (_more>0 ? `<tr class="reg-more"><td colspan="8"><button class="btn btn-sm btn-ghost" onclick="payRegMore()">Show ${Math.min(200,_more)} more &mdash; ${rows.length} of ${_total} shown</button></td></tr>` : '');
  }
  window.payRegMore=function(){ renderPayReg._lim=(renderPayReg._lim||200)+200; renderPayReg(); };
  /* ---- Registers open as their own full page, so the Payments tab stays uncluttered.
     The lists themselves (with their receipt / edit / remove actions) are unchanged — they
     simply render inside these sheets now. ---- */
  function updateRegCards(){
    try{
      var rows=(typeof payAllRows==='function')?payAllRows():[];
      var cl=rows.filter(function(r){return r.status==='Cleared';}).reduce(function(a,r){return a+r.amount;},0);
      var pd=rows.filter(function(r){return r.status==='Pending';}).reduce(function(a,r){return a+r.amount;},0);
      var s1=$('regCardPaySub');
      if(s1) s1.innerHTML=rows.length+' entr'+(rows.length===1?'y':'ies')+' &middot; '+inr(cl)+' received'+(pd>0?(' &middot; '+inr(pd)+' pending'):'');
      var cN=0,cT=0; loans.forEach(function(l){ (l.charges||[]).forEach(function(c){ cN++; cT+=Number(c&&c.amount)||0; }); });
      var s2=$('regCardChgSub');
      if(s2) s2.innerHTML=cN+' charge'+(cN===1?'':'s')+' &middot; '+inr(cT)+' total';
    }catch(e){}
  }
  window.updateRegCards=updateRegCards;
  window.openPayRegister=function(){ try{ renderPayReg(); }catch(e){} var o=$('payRegOverlay'); if(o) o.style.display='flex'; };
  window.closePayRegister=function(){ var o=$('payRegOverlay'); if(o) o.style.display='none'; updateRegCards(); };
  window.openChargeRegister=function(){ try{ renderChargeList(); }catch(e){} var o=$('chgRegOverlay'); if(o) o.style.display='flex'; };
  window.closeChargeRegister=function(){ var o=$('chgRegOverlay'); if(o) o.style.display='none'; updateRegCards(); };
  function payToggle(loanId, idx){
    const l=loans.find(x=>x.id===loanId); if(!l||!l.payments||!l.payments[idx]) return;
    const p=l.payments[idx]; if(p.mode!=='Cheque') return;
    p.status = (p.status==='Cleared')?'Pending':'Cleared';
    recomputeLoan(l); save(); logAudit('Cheque '+p.status, l.name+' \u2014 '+inr(p.amount)); renderPayReg(); refreshPayLoanDropdown();
  }
  function payRemove(loanId, idx){
    const l=loans.find(x=>x.id===loanId); if(!l||!l.payments||!l.payments[idx]) return;
    if(!confirm('Remove this payment entry? The borrower\u2019s balance will be recalculated.')) return;
    const _nm=l.name; l.payments.splice(idx,1); recomputeLoan(l); save(); logAudit('Payment Removed', _nm); renderPayReg(); refreshPayLoanDropdown();
  }
  /* "Next EMI" only on the receipt for the latest payment of a loan still running —
     on an older receipt the loan's current due date would be the wrong one. */
  function _rcNextRow(l, idx, bal){
    try{
      var ps=Array.isArray(l.payments)?l.payments:[];
      var latest=true; for(var i=0;i<ps.length;i++){ if(i!==idx && ps[i] && String(ps[i].date||'')>String((ps[idx]||{}).date||'')) { latest=false; break; } }
      var due=l.due, amt=Number(l.emi)||0;
      if(!latest || !(bal>0) || !due || !amt || /closed/i.test(String(l.status||''))) return '';
      return '<tr><td class="k">'+(l.interestOnly?'Next interest':'Next EMI')+'</td><td class="v">'+inr(amt)+' due on <b>'+(fmtDate(due)||'')+'</b></td></tr>';
    }catch(e){ return ''; }
  }
  function payReceiptHTML(l, p, idx){
    var refNo=(typeof docRcpNo==='function')?docRcpNo(l, p, idx):('RCP/'+(l.acno||'')+'/'+(idx+1));
    var modeLine=esc(((typeof payModeText==='function')?payModeText(p):p.mode)||'\u2014');
    if(p.mode==='Cheque') modeLine+=' \u2014 Cheque No. '+esc(p.cheque||'\u2014')+(p.bank?(', '+esc(p.bank)):'');
    if(p.mode==='Online') modeLine+=' \u2014 Ref/UTR '+esc(p.ref||'\u2014');
    /* one shared calculation — the receipt used to duplicate this and got a
       different answer from the ledger (no charges, interest counted twice) */
    var bal=balanceAtPayment(l, idx);
    var pending=(p.status!=='Cleared');
    /* reuse the same authorised-signature image the certificate / notices use, if one is set */
    var sigImg=''; try{ var _im=document.querySelector('#sec-cert .sigcol img'); var _src=_im&&_im.getAttribute('src'); if(_src) sigImg='<img src="'+_src+'" alt="signature" style="max-height:52px;max-width:170px;display:block;margin:8px auto 2px;">'; }catch(e){}
    var sigInner = sigImg
      ? '<div>For <b>Shivam Enterprises</b></div>'+sigImg+'<div class="ln" style="margin-top:2px;">Authorised Signatory</div>'
      : '<div>For <b>Shivam Enterprises</b></div><div class="ln">Authorised Signatory</div>';
    return '<!DOCTYPE html><html><head><meta charset="utf-8"><title>'+esc(_docFileName(l.name,l.acno,'Payment_Receipt_'+(p&&p.date?p.date:'')))+'</title><style>'+
      (typeof docBrandCSS==='function'?docBrandCSS():'')+
      'body{font-family:-apple-system,BlinkMacSystemFont,"SF Pro Text","Inter","Segoe UI",Roboto,Helvetica,Arial,sans-serif;color:#141414;margin:32px;line-height:1.6;}'+
      '.name{font-size:24px;font-weight:bold;letter-spacing:1px;text-align:center;color:#0b1f4b;}'+
      '.addr{text-align:center;font-size:11px;color:#444;margin:4px 0 2px;}.rule{border-bottom:2px solid #c8a02a;margin:8px 0 18px;}'+
      'h2{text-align:center;font-size:16px;margin:14px 0;text-decoration:underline;letter-spacing:.5px;color:#0b1f4b;}'+
      '.refrow{display:flex;justify-content:space-between;font-size:12.5px;margin:14px 0 6px;}'+
      'table{width:100%;border-collapse:collapse;margin-top:10px;font-size:12.5px;}td{border:1px solid #bbb;padding:7px 11px;}td.k{width:44%;color:#0b1f4b;font-weight:600;background:#f7f7f7;}td.v{text-align:right;font-variant-numeric:tabular-nums;}'+
      '.note{font-size:11.5px;font-style:italic;color:#555;margin-top:10px;}.words{font-size:11.5px;color:#555;margin-top:6px;}'+
      '.sig{margin-top:52px;display:flex;justify-content:flex-end;}.sig div{text-align:center;font-size:12.5px;}.sig .ln{border-top:1px solid #444;padding-top:5px;margin-top:44px;min-width:210px;}'+
      '.foot{border-top:1px solid #c8a02a;margin-top:36px;padding-top:6px;text-align:center;font-size:11px;color:#555;font-style:italic;}'+
      '</style></head><body>'+
      (typeof docBrandHTML==='function'?docBrandHTML(true):'')+
      '<div class="name">'+esc(FIRM().name)+'</div>'+
      '<div class="addr">'+esc(FIRM().address)+' &nbsp;|&nbsp; Mobile: '+esc(FIRM().phones)+'</div>'+
      '<div class="addr">'+esc(firmRegLine())+'</div>'+
      '<div class="rule"></div>'+
      '<h2>PAYMENT RECEIPT</h2>'+
      '<div class="refrow"><div>Receipt No.: <b>'+esc(refNo)+'</b></div><div>Date: <b>'+(fmtDate(p.date)||'\u2014')+'</b></div></div>'+
      '<table>'+
      '<tr><td class="k">Received with thanks from</td><td>'+esc(l.name||'')+'</td></tr>'+
      '<tr><td class="k">Loan account no.</td><td>'+esc(l.acno||'')+'</td></tr>'+
      '<tr><td class="k">Mode of payment</td><td>'+modeLine+'</td></tr>'+
      '<tr><td class="k">Amount received</td><td class="v"><b>'+inr(Number(p.amount)||0)+'</b></td></tr>'+
      '<tr><td class="k">Balance outstanding after this payment</td><td class="v">'+inr(bal)+'</td></tr>'+
      _rcNextRow(l, idx, bal)+
      '</table>'+
      '<div class="words">Amount in words: Rupees '+esc(String((typeof inrWords==='function')?inrWords(Number(p.amount)||0):'').replace(/\s*Only\s*$/i,''))+' Only</div>'+
      (pending?'<div class="note">Note: This payment is by cheque and is subject to realisation. The balance above will update once the cheque clears.</div>':'')+
      ((typeof bankBoxHTML==='function' && bal>0)?bankBoxHTML({acno:l.acno, what:l.interestOnly?'interest':'emi'}):'')+
      '<div class="sig"><div>'+sigInner+'</div></div>'+
      '<div class="foot">This is a computer-generated receipt issued by Shivam Enterprises.</div>'+
      '</body></html>';
  }
  function printPayReceipt(loanId, idx){
    const l=loans.find(x=>x.id===loanId); if(!l||!l.payments||!l.payments[idx]){ toast('Payment entry not found'); return; }
    try{ if(typeof docRcpIssue==='function') docRcpIssue(l, l.payments[idx]); }catch(e){}   // its own RCP/26-27/NNNN number, kept on reprint
    var html=payReceiptHTML(l, l.payments[idx], idx);
    var f=document.createElement('iframe'); f.style.position='fixed'; f.style.right='0'; f.style.bottom='0'; f.style.width='0'; f.style.height='0'; f.style.border='0'; document.body.appendChild(f);
    var doc=f.contentWindow.document; doc.open(); doc.write(html); doc.close();
    setTimeout(function(){ printFrameWin(f.contentWindow); setTimeout(function(){ f.remove(); },1500); },350);
    try{ logAudit('Receipt Printed', (l.name||'')+' \u2014 '+inr(Number(l.payments[idx].amount)||0)); }catch(_){}
  }
  function renderPayTab(){ refreshPayLoanDropdown(); if($('payb_date')&&!$('payb_date').value)$('payb_date').value=todayISO(); refreshChargeUI(); payTabModeUI(); renderPayReg(); }
  function refreshChargeUI(){ var sel=$('chg_loan'); if(sel){ var cur=sel.value; sel.innerHTML='<option value="">\u2014 Select a borrower \u2014</option>'+loans.slice().sort(byName).map(function(l){return '<option value="'+l.id+'">'+esc(plainName(l.name))+' ('+esc(l.acno)+')</option>';}).join(''); sel.value=cur; } if($('chg_date')&&!$('chg_date').value)$('chg_date').value=todayISO(); if($('lateFeeRate')) $('lateFeeRate').value=getLateFeeRate(); if($('lateGraceDays')) $('lateGraceDays').value=getLateGraceDays(); if($('ovdIntRate')){ var _mi=getManualOvdInt(); $('ovdIntRate').value=_mi>0?_mi:''; } if($('ovdFromDate')) $('ovdFromDate').value=getOvdFrom(); renderChargeList(); try{ chgUpdateHint(); }catch(e){} }
  /* ---- Late-fee rate (₹ per overdue month) — persistent, default ₹500 ---- */
  function getLateFeeRate(){ try{ var raw=localStorage.getItem('shivam_latefee_v1'); if(raw==null||raw==='') return 500; var v=Number(raw); return (!isNaN(v) && v>=0)?v:500; }catch(e){ return 500; } }
  window.getLateFeeRate=getLateFeeRate;
  window.setLateFeeRate=function(v){ try{ localStorage.setItem('shivam_latefee_v1', String(Math.max(0,Math.round(Number(v)||0)))); }catch(e){} try{ chgUpdateHint(); }catch(e){} };
  /* Grace period (days) before a late-paid / unpaid installment attracts a late fee. Default 7. */
  function getLateGraceDays(){ try{ var raw=localStorage.getItem('shivam_lategrace_v1'); if(raw==null||raw==='') return 7; var v=Number(raw); return (!isNaN(v) && v>=0)?Math.round(v):7; }catch(e){ return 7; } }
  window.getLateGraceDays=getLateGraceDays;
  window.setLateGraceDays=function(v){ try{ localStorage.setItem('shivam_lategrace_v1', String(Math.max(0,Math.round(Number(v)||0)))); }catch(e){} try{ chgUpdateHint(); }catch(e){} };
  /* ---- Manual overdue-interest amount (₹ per fully-missed month) ----
     Blank/0 = work it out automatically from the loan (the fixed monthly byaj). If a figure is
     entered here, THAT exact amount is charged for every unpaid month instead. */
  function getManualOvdInt(){ try{ var raw=localStorage.getItem('shivam_ovdint_v1'); if(raw==null||raw==='') return 0; var v=Number(raw); return (!isNaN(v)&&v>0)?Math.round(v):0; }catch(e){ return 0; } }
  window.getManualOvdInt=getManualOvdInt;
  /* "Charge only from" — a cut-off date for the one-click overdue button. After entering years of
     handwritten history the app would otherwise be entitled to back-charge every missed month at
     once; this lets the lender say "start charging from here". Blank = no limit (previous behaviour). */
  function getOvdFrom(){ try{ var raw=localStorage.getItem('shivam_ovdfrom_v1'); return (raw&&/^\d{4}-\d{2}-\d{2}$/.test(raw))?raw:''; }catch(e){ return ''; } }
  window.getOvdFrom=getOvdFrom;
  window.setOvdFrom=function(v){
    var s=String(v==null?'':v).trim();
    try{
      if(!s || !/^\d{4}-\d{2}-\d{2}$/.test(s)){ localStorage.removeItem('shivam_ovdfrom_v1'); s=''; }
      else localStorage.setItem('shivam_ovdfrom_v1', s);
    }catch(e){}
    try{ chgUpdateHint(); }catch(e){}
    if(typeof toast==='function') toast(s?('Overdue charges will start from '+s):'Overdue charges no longer limited by date');
  };
  window.setManualOvdInt=function(v){
    try{
      var n=Number(v);
      if(v===''||v==null||isNaN(n)||n<=0) localStorage.removeItem('shivam_ovdint_v1');
      else localStorage.setItem('shivam_ovdint_v1', String(Math.round(n)));
    }catch(e){}
    try{ chgUpdateHint(); }catch(e){}
  };
  function _lfAddDays(iso, days){ if(!iso) return iso; var p=String(iso).split('-'); var dt=new Date(+p[0], +p[1]-1, +p[2]); dt.setDate(dt.getDate()+(Number(days)||0)); return dt.getFullYear()+'-'+String(dt.getMonth()+1).padStart(2,'0')+'-'+String(dt.getDate()).padStart(2,'0'); }
  /* Installments that attract a late fee: an installment is LATE if it was not fully covered by
     cleared payments received on/before (its due date + grace days). This catches missed months,
     partially-paid months, AND months that were paid but after the due date (beyond grace). */
  /* Which EMI each CLEARED payment actually pays — matched by the MONTH the money was
     received, not just the running total. So a month the customer genuinely skipped stays
     unpaid even if later months were paid; a "catch-up" payment (more than one EMI in a
     month) overflows to the oldest still-unpaid EMI. Restructured loans keep the simple
     oldest-first waterfall (their pre-restructure payments are baselined out).
     Returns an array where index i (1..n) holds the amount allocated to EMI i. */
  function _ymKey(iso){ var m=String(iso||'').match(/^(\d{4})-(\d{2})/); return m?(m[1]+'-'+m[2]):null; }
  function emiPaidByIndex(l){
    var n=Math.max(0,Math.round(Number(l&&l.tenure)||0));
    var emi=Math.round(Number(l&&l.emi)||0);
    var total=(l&&l.baseOut!=null)?Math.max(0,Number(l.baseOut)):((Number(l&&l.tpay)>0)?Number(l.tpay):emi*n);
    var alloc=[]; for(var k=0;k<=n;k++) alloc[k]=0;
    if(!l || n<=0) return alloc;
    var _isInt=function(p){ if(!p) return false;
      /* byaj: everything that is not kind:'principal' is interest — same rule
         as _recomputeInterestOnly and repScheduleData. */
      if(l && l.interestOnly) return p.kind!=='principal';
      return (p.intOnly===true || p.type==='Interest'); };  // interest-only payments don't cover EMIs
    var emiOf=function(i){ return (i<n)?emi:Math.max(0,total-emi*(n-1)); };
    var paidBase=Number(l.paidBase)||0;
    var clearedTot=Math.max(0,(l.payments||[]).filter(function(p){return p.status==='Cleared' && !_isInt(p);}).reduce(function(a,p){return a+(Number(p.amount)||0);},0)-paidBase);
    if(paidBase>0){ for(var w=1;w<=n;w++) alloc[w]=Math.max(0,Math.min(emiOf(w), clearedTot-emi*(w-1))); return alloc; }
    var keyToIdx={}; for(var i2=1;i2<=n;i2++){ var dk=_ymKey(emiDueDate(l,i2)); if(dk && keyToIdx[dk]==null) keyToIdx[dk]=i2; }
    var monthKeyOf=function(i){ return _ymKey(emiDueDate(l,i)); };
    // First installment whose due-month is on/after the payment's month. A payment dated AFTER
    // the last installment returns n+1 (→ not credited to any earlier row: it's an advance).
    var fwdStartFor=function(pk){ if(pk==null) return 1; for(var j=1;j<=n;j++){ var mk=monthKeyOf(j); if(mk && mk>=pk) return j; } return n+1; };
    var earliestUnfull=function(from){ for(var j=(from||1);j<=n;j++){ if(alloc[j] < emiOf(j)-0.001) return j; } return 0; };
    var pays=(l.payments||[]).filter(function(p){return p.status==='Cleared' && !_isInt(p) && (Number(p.amount)||0)>0;})
      .map(function(p){return {date:p.date||'', amt:Number(p.amount)||0};})
      .sort(function(a,b){ return String(a.date).localeCompare(String(b.date)); });
    pays.forEach(function(p){
      var remaining=p.amt, pk=_ymKey(p.date), target=(pk!=null)?keyToIdx[pk]:null;
      if(target!=null && alloc[target] < emiOf(target)-0.001){ var room=emiOf(target)-alloc[target], put=Math.min(room,remaining); alloc[target]+=put; remaining-=put; }
      // Any surplus spills FORWARD only (to later unpaid installments) — a payment never
      // back-fills an EARLIER month, and a payment made after the last installment is left as
      // an advance (not merged into past-due rows).
      var startIdx=(target!=null)?target:fwdStartFor(pk);
      while(remaining>0.001 && startIdx<=n){ var e=earliestUnfull(startIdx); if(!e) break; var room2=emiOf(e)-alloc[e], put2=Math.min(room2,remaining); alloc[e]+=put2; remaining-=put2; }
    });
    return alloc;
  }
  window.emiPaidByIndex=emiPaidByIndex;
  function overdueEmiIdxs(l){
    if(!l) return [];
    var n=Math.max(0,Math.round(Number(l.tenure)||0)), emi=Math.round(Number(l.emi)||0), t=todayISO();
    var total=(l.baseOut!=null)?Math.max(0,Number(l.baseOut)):((Number(l.tpay)>0)?Number(l.tpay):emi*n);
    var grace=getLateGraceDays(), paidBase=Number(l.paidBase)||0;
    // Does the loan still owe money today? If so, the schedule keeps running PAST the tenure and
    // every unpaid month after it is also a late month — so late fees keep accruing until repaid.
    var clearedNI=Math.max(0,(l.payments||[]).filter(function(p){return p&&p.status==='Cleared'&&!(p.intOnly||p.type==='Interest');}).reduce(function(a,p){return a+(Number(p.amount)||0);},0)-paidBase);
    var stillOwes=(total-clearedNI)>0.5;
    // Effective number of months to examine: the tenure, extended month-by-month up to TODAY while
    // the loan is still unpaid (so overdue months after the tenure are detected too).
    var nEff=n;
    if(stillOwes && n>0){ for(var mm=n+1; mm-n<=240; mm++){ var dmm=emiDueDate(l,mm); if(!dmm) break; if(_lfAddDays(dmm,grace)>t) break; nEff=mm; } }
    var emiOf=function(i){ return (i<n)?emi:(i===n?Math.max(0,total-emi*(n-1)):emi); };  // extension months expect a full catch-up EMI
    // Restructured loans reset the schedule baseline — keep the simple rule there.
    if(paidBase>0){
      var a=emiPaidByIndex(l), o=[]; for(var i0=1;i0<=n;i0++){ var d0=emiDueDate(l,i0); if(d0 && d0<t && a[i0]<emiOf(i0)-0.001) o.push({i:i0,due:d0}); } return o;
    }
    // Date-aware allocation (same forward-spill as emiPaidByIndex) that also records the DATE
    // each installment became fully covered, so we can tell if it was covered on time.
    var alloc=[], cover=[]; for(var k=0;k<=nEff;k++){ alloc[k]=0; cover[k]=null; }
    var keyToIdx={}; for(var i2=1;i2<=nEff;i2++){ var dk=_ymKey(emiDueDate(l,i2)); if(dk && keyToIdx[dk]==null) keyToIdx[dk]=i2; }
    var monthKeyOf=function(i){ return _ymKey(emiDueDate(l,i)); };
    var fwdStartFor=function(pk){ if(pk==null) return 1; for(var j=1;j<=nEff;j++){ var mk=monthKeyOf(j); if(mk && mk>=pk) return j; } return nEff+1; };
    var earliestUnfull=function(from){ for(var j=(from||1);j<=nEff;j++){ if(alloc[j] < emiOf(j)-0.001) return j; } return 0; };
    var pays=(l.payments||[]).filter(function(p){ return p && p.status==='Cleared' && !(p.intOnly||p.type==='Interest') && (Number(p.amount)||0)>0; })
      .map(function(p){ return {date:String(p.date||''), amt:Number(p.amount)||0}; })
      .sort(function(a,b){ return a.date.localeCompare(b.date); });
    pays.forEach(function(p){
      var remaining=p.amt, pk=_ymKey(p.date), target=(pk!=null?keyToIdx[pk]:null);
      var fill=function(j){ if(j && alloc[j] < emiOf(j)-0.001){ var put=Math.min(emiOf(j)-alloc[j], remaining); alloc[j]+=put; remaining-=put; if(alloc[j] >= emiOf(j)-0.5 && !cover[j]) cover[j]=p.date; } };
      if(target!=null) fill(target);
      var start=(target!=null)?target:fwdStartFor(pk);   // forward-only; after-last payment is an advance
      while(remaining>0.5 && start<=nEff){ var e=earliestUnfull(start); if(!e) break; fill(e); }
    });
    // Months serviced by an INTEREST-ONLY (byaj) payment are NOT late — the customer paid that
    // month's interest and the EMI simply defers. Never charge a late fee or overdue interest there.
    var intMonths={};
    (l.payments||[]).forEach(function(p){ if(p && p.status==='Cleared' && (p.intOnly||p.type==='Interest') && (Number(p.amount)||0)>0){ var k=_ymKey(p.date); if(k) intMonths[k]=true; } });
    var out=[];
    for(var i=1;i<=nEff;i++){
      var d=emiDueDate(l,i); if(!d) continue;
      if(intMonths[_ymKey(d)]) continue;                  // interest serviced this month → not late
      var deadline=_lfAddDays(d, grace);
      if(deadline>t) continue;                            // grace window not elapsed yet — not late
      // late if never fully covered (missed/partial) OR only covered after the grace deadline
      if(!cover[i] || cover[i] > deadline) out.push({i:i, due:d, ext:(i>n)});
    }
    return out;
  }
  window.overdueEmiIdxs=overdueEmiIdxs;
  /* Late fee and Overdue interest were removed from this dropdown: the
     automatic tool already covers every overdue month INCLUDING months after
     the tenure, and a one-off amount can be corrected by editing that charge
     in the register. Having both routes was how the same month ended up
     charged twice. What remains here is what the automatic tool cannot create.
     For "Other", the note stops being optional — an unexplained charge on a
     borrower's statement is indefensible. */  function chgTypeChange(){
    try{
      var _t=($('chg_type')||{}).value, _lbl=$('chg_noteLbl'), _n=$('chg_note');
      if(_lbl) _lbl.textContent=(_t==='Other')?'What is this charge? *':'Note (optional)';
      if(_n) _n.placeholder=(_t==='Other')?'e.g. Valuation fee, legal notice cost':'Reason / reference';
    }catch(e){}
    var t=($('chg_type')||{}).value; var row=$('chg_chequeRow')||$('chg_chequeWrap'); if(row) row.style.display=(t==='Cheque bounce')?'flex':'none'; chgUpdateHint(); }
  function chgUpdateHint(){
    try{ if(typeof window.chgFeeSummary==='function') window.chgFeeSummary(); }catch(e){}
    if($('lateFeeRate') && document.activeElement!==$('lateFeeRate')) $('lateFeeRate').value=getLateFeeRate();
    var hint=$('lateFeeHint'); if(!hint) return;
    var l=loans.find(function(x){return x.id===(($('chg_loan')||{}).value);});
    if(!l){ hint.textContent=''; return; }
    var idxs=overdueEmiIdxs(l), rate=getLateFeeRate();
    var _from=(typeof getOvdFrom==='function')?getOvdFrom():'', _skip=0;
    if(_from){ var _all=idxs.length; idxs=idxs.filter(function(o){ return String(o.due||'')>=_from; }); _skip=_all-idxs.length; }
    var already=(l.charges||[]).filter(function(c){return c&&c.type==='Late fee'&&c.emiIdx;}).length;
    var pending=Math.max(0, idxs.length-already);
    var _mi=(typeof getManualOvdInt==='function')?getManualOvdInt():0;
    var _iAmt=(_mi>0)?_mi:((typeof overdueMonthlyInterest==='function')?overdueMonthlyInterest(l):0);
    var _iTxt=_iAmt>0?(' · interest '+inr(_iAmt)+'/unpaid month'+(_mi>0?' (manual)':' (auto)')):'';
    var _skipTxt=_skip?(' · <b>'+_skip+' earlier month(s) skipped</b> (charging only from '+esc(_from)+')'):'';
    hint.innerHTML = idxs.length ? (esc(l.name)+' is '+idxs.length+' month(s) overdue · '+(pending>0?('<b>'+pending+' late fee(s) pending = '+inr(rate*pending)+'</b>'):'late fees up to date')+_iTxt+_skipTxt)
                                 : (esc(l.name)+(_skip?(' has no overdue EMIs on or after '+esc(_from)+_skipTxt):' has no overdue EMIs.'));
    if(($('chg_type')||{}).value==='Late fee' && $('chg_amt') && !$('chg_amt').value && pending>0){ $('chg_amt').value = rate*pending; }
  }
  /* The two borrower pickers on the Payments screen — one on Record a Payment,
     one on Charges — list the same borrowers, so choosing a person meant doing
     it twice. Picking in either now mirrors to the other.
     Mirroring only; neither dropdown is removed and neither id changes, so
     every existing caller (including the Action Centre, which sets chg_loan
     directly) keeps working. `fromUser` stops the two from echoing each other. */
  function _mirrorLoanPick(fromId, toId){
    try{
      var a=$(fromId), b=$(toId);
      if(!a || !b || !a.value) return;
      if(b.value===a.value) return;
      // only mirror if the other dropdown actually offers that borrower
      var ok=false;
      for(var i=0;i<b.options.length;i++){ if(b.options[i].value===a.value){ ok=true; break; } }
      if(!ok) return;
      b.value=a.value;
    }catch(e){}
  }
  window.chgLoanChange=function(fromUser){
    if($('chg_amt')) $('chg_amt').value='';
    if(fromUser) _mirrorLoanPick('chg_loan','payb_loan');
    chgUpdateHint();
  };
  window.payLoanPicked=function(){
    _mirrorLoanPick('payb_loan','chg_loan');
    try{ if(typeof chgUpdateHint==='function') chgUpdateHint(); }catch(e){}
    try{ payPrincipalUI(); }catch(e){}
  };

  /* On an interest-only (byaj) loan the principal stands until it is returned,
     so the engine only reduces the balance for a payment tagged kind:'principal'.
     Nothing in the Payments tab could write that tag, so recording the whole
     amount left the loan showing the full principal and still Active.
     This is an explicit tick rather than a guess: treating every untagged
     payment on a byaj loan as principal would wipe the balance of every loan
     whose monthly interest was recorded without the interest tick. */
  function payPrincipalUI(){
    var wrap=$('payb_principalWrap'); if(!wrap) return;
    var id=$('payb_loan')?$('payb_loan').value:'';
    var l=(typeof loans!=='undefined'&&Array.isArray(loans))?loans.find(function(x){return x.id===id;}):null;
    var io=!!(l&&l.interestOnly);
    wrap.style.display=io?'':'none';
    if(!io && $('payb_principal')) $('payb_principal').checked=false;
  }
  window.payPrincipalUI=payPrincipalUI;
  window.payPrincipalToggle=function(){
    var on=$('payb_principal')&&$('payb_principal').checked;
    if(!on) return;
    if($('payb_intonly')) $('payb_intonly').checked=false;   /* a payment is one or the other */
    var id=$('payb_loan')?$('payb_loan').value:'';
    var l=loans.find(function(x){return x.id===id;});
    if(!l){ toast('Choose a borrower first'); $('payb_principal').checked=false; return; }
    var left=Math.max(0, Math.round(Number(l.outstanding)||0));
    if($('payb_amt')) $('payb_amt').value=left>0?left:'';
  };

  /* Interest-only loans: record the principal being returned (in full, or the remaining
     part) as a kind:'principal' payment — this reduces the balance and, once the whole
     principal is back, closes the loan. Regular interest payments stay untouched. */
  window.settlePrincipal=function(id){
    var l=loans.find(function(x){return x.id===id;}); if(!l){ toast('Loan not found'); return false; }
    if(!l.interestOnly){ toast('This is not an interest-only loan.'); return false; }
    if(!Array.isArray(l.payments)) l.payments=[];
    var P=Math.max(0, Number(l.principal)||0);
    var principalPaid=l.payments.filter(function(p){return p.status==='Cleared' && p.kind==='principal';}).reduce(function(a,p){return a+(Number(p.amount)||0);},0);
    var remaining=Math.max(0, P-principalPaid);
    if(remaining<=0){ toast('The principal has already been returned — this loan is closed.'); return false; }
    // Advisory: flag instalments already due but unpaid. Warns only — never blocks.
    if(typeof warnUnpaidEmis==='function' && !warnUnpaidEmis(l,'closing this loan')) return false;
    if(!confirm('Record the principal returned for '+(l.name||'')+' (A/C '+(l.acno||'')+')?\n\nPrincipal being returned: Rs '+remaining.toLocaleString('en-IN')+'\n\nThe loan will be marked CLOSED.')) return false;
    l.payments.push({ date:todayISO(), mode:'Cash', amount:remaining, status:'Cleared', cheque:'', bank:'', ref:'', kind:'principal', note:'Principal returned' });
    try{ recomputeLoan(l); }catch(e){}
    save();
    try{ logAudit('Principal Returned', (l.name||'')+' ('+(l.acno||'')+') — Rs '+remaining.toLocaleString('en-IN')); }catch(e){}
    try{ if(typeof renderLoans==='function') renderLoans(); }catch(e){}
    try{ if(typeof renderPayReg==='function') renderPayReg(); }catch(e){}
    try{ if(typeof renderDash==='function') renderDash(); }catch(e){}
    toast('✓ Principal returned (Rs '+remaining.toLocaleString('en-IN')+') — loan closed', 6000);
    return true;
  };

  /* ---------- Foreclosure (early settlement) ----------
     The borrower clears the loan early: the interest on the UNPAID months is waived, so
     they pay only the remaining PRINCIPAL (plus any unpaid charges and an optional manual
     foreclosure charge). Allowed only once at least 6 EMIs have actually been paid.
     Implemented by lowering the loan's total-payable to (paid + remaining
     principal) — which removes the future interest — then recording the settlement
     payment so the loan closes with a zero balance. */
  function _foreclosePreview(l){
    var tpay0=Number(l.tpay)||0, principal=Number(l.principal)||0, emi=Math.round(Number(l.emi)||0);
    /* Interest-only payments service the month's interest and repay no
       principal — recomputeLoan excludes them from `cleared`. Counting them
       here made remainingPrincipal too small, so the borrower was
       UNDERCHARGED to foreclose, and the settlement left l.outstanding
       equal to the interest received, so the loan never closed. */
    var _isIntF=function(p){ return p && (p.intOnly===true || p.type==='Interest'); };
    var cleared0=(Array.isArray(l.payments)?l.payments:[]).filter(function(p){return p && p.status==='Cleared' && !_isIntF(p);}).reduce(function(a,p){return a+(Number(p.amount)||0);},0);
    var remainingAll=Math.max(0, tpay0-cleared0);
    var remainingPrincipal=Math.round(principal*(tpay0>0?(tpay0-cleared0)/tpay0:0));
    if(remainingPrincipal>remainingAll) remainingPrincipal=remainingAll;
    var interestWaived=Math.max(0, remainingAll-remainingPrincipal);
    var feesNow=(Array.isArray(l.charges)?l.charges:[]).reduce(function(a,c){return a+(c?(Number(c.amount)||0):0);},0);
    var emisPaid=emi>0?Math.floor((cleared0+1)/emi):0;
    var monthsElapsed=0; try{ var disb=l.disb||l.baseDate; if(disb){ var d0=new Date(disb+'T00:00:00'), dn=new Date(todayISO()+'T00:00:00'); monthsElapsed=(dn.getFullYear()-d0.getFullYear())*12+(dn.getMonth()-d0.getMonth()); } }catch(e){}
    return { tpay0:tpay0, cleared0:cleared0, remainingAll:remainingAll, remainingPrincipal:remainingPrincipal,
             interestWaived:interestWaived, feesNow:feesNow, emisPaid:emisPaid, monthsElapsed:monthsElapsed };
  }
  // Opens the in-app foreclosure dialog (Electron has no window.prompt). Returns true if
  // the dialog opened, false if the loan is ineligible/ already settled.
  window.forecloseLoan=function(id){
    var l=loans.find(function(x){return x.id===id;}); if(!l){ toast('Loan not found'); return false; }
    if((Number(l.tpay)||0)<=0){ toast('This loan has no payable amount to foreclose.'); return false; }
    if(!Array.isArray(l.payments)) l.payments=[];
    var pv=_foreclosePreview(l);
    if(pv.remainingAll<=0){ toast('This loan is already fully paid / closed.'); return false; }
    if(pv.emisPaid<6){
      toast('⚠ Foreclosure is allowed only after at least 6 EMIs have been paid — this loan has '+pv.emisPaid+' EMI(s) paid.', 7000); return false;
    }
    window._fcPreview={ id:id, cleared0:pv.cleared0, remainingPrincipal:pv.remainingPrincipal, feesNow:pv.feesNow, interestWaived:pv.interestWaived };
    if($('fcWho')) $('fcWho').textContent=(l.name||'')+' — A/C '+(l.acno||'');
    if($('fcPrin')) $('fcPrin').textContent=inr(pv.remainingPrincipal);
    if($('fcWaived')) $('fcWaived').textContent=inr(pv.interestWaived);
    if($('fcFeesRow')) $('fcFeesRow').style.display=pv.feesNow>0?'flex':'none';
    if($('fcFees')) $('fcFees').textContent=inr(pv.feesNow);
    if($('fcCharge')) $('fcCharge').value='0';
    if($('fcMode')) $('fcMode').value='Cash';
    if($('fcDate')) $('fcDate').value=todayISO();
    fcUpdateTotal();
    if($('fcOverlay')) $('fcOverlay').classList.add('show');
    return true;
  };
  window.fcUpdateTotal=function(){
    var pv=window._fcPreview||{}; var charge=Math.max(0, Math.round(Number(($('fcCharge')||{}).value)||0));
    var total=(Number(pv.remainingPrincipal)||0)+(Number(pv.feesNow)||0)+charge;
    if($('fcTotal')) $('fcTotal').value=inr(total);
  };
  window.closeForeclose=function(){ if($('fcOverlay')) $('fcOverlay').classList.remove('show'); };
  window.confirmForeclose=function(){
    var pv=window._fcPreview; if(!pv){ window.closeForeclose(); return; }
    var l=loans.find(function(x){return x.id===pv.id;}); if(!l){ window.closeForeclose(); return; }
    /* Informational, not a barrier — foreclosure already refuses below 6 EMIs
       paid. This just puts the arrears to date in front of the owner before he
       settles, so an early settlement is never agreed without seeing them. */
    if(typeof warnUnpaidEmis==='function' &&
       !warnUnpaidEmis(l, '', { single:true,
         heading:'\u2139  ARREARS TO DATE \u2014 BEFORE FORECLOSURE',
         reason:'Foreclosing settles the loan early. The amount above is what is '
              + 'already overdue and is separate from the settlement figure shown '
              + 'on this screen.',
         confirmText:'Continue with foreclosure?' })) return;
    var charge=Math.max(0, Math.round(Number(($('fcCharge')||{}).value)||0));
    var mode=(($('fcMode')||{}).value)||'Cash';
    var date=(($('fcDate')||{}).value)||todayISO();
    var settlement=(Number(pv.remainingPrincipal)||0)+(Number(pv.feesNow)||0)+charge;
    l.tpay=(Number(pv.cleared0)||0)+(Number(pv.remainingPrincipal)||0);   // waive future interest
    l.baseOut=null; l.paidBase=0;
    if(!Array.isArray(l.charges)) l.charges=[];
    if(charge>0){ l.charges.unshift({ id:'C'+Date.now().toString(36)+Math.random().toString(36).slice(2,6), date:date, type:'Foreclosure charge', amount:charge, note:'Foreclosure charge' }); }
    if(!Array.isArray(l.payments)) l.payments=[];
    l.payments.push({ date:date, mode:mode, amount:settlement, status:'Cleared', cheque:'', bank:'', ref:(mode==='Online'?'Foreclosure':''), note:'Foreclosure settlement', foreclosure:true });
    l.foreclosed=true; l.foreclosedAt=date; l.interestWaived=(Number(l.interestWaived)||0)+(Number(pv.interestWaived)||0);
    try{ recomputeLoan(l); }catch(e){}
    save();
    try{ logAudit('Loan Foreclosed', (l.name||'')+' ('+(l.acno||'')+') — settled Rs '+settlement.toLocaleString('en-IN')+', interest waived Rs '+(Number(pv.interestWaived)||0).toLocaleString('en-IN')+(charge>0?(', charge Rs '+charge.toLocaleString('en-IN')):'')); }catch(e){}
    window._fcPreview=null;
    window.closeForeclose();
    try{ if(typeof closeLoan==='function') closeLoan(); }catch(e){}
    try{ if(typeof renderLoans==='function') renderLoans(); }catch(e){}
    try{ if(typeof renderPayReg==='function') renderPayReg(); }catch(e){}
    try{ if(typeof renderChargeList==='function') renderChargeList(); }catch(e){}
    try{ if(typeof renderDash==='function') renderDash(); }catch(e){}
    toast('✓ Loan foreclosed — settled '+inr(settlement)+', '+inr(Number(pv.interestWaived)||0)+' interest waived', 6000);
  };
  /* The loan's FIXED (flat) monthly interest — the "original interest amount" baked into every EMI.
     Same every month; does NOT reduce as the principal is repaid (flat rate, not reducing balance).
     e.g. ₹50,000 @ 2.5% = ₹1,250/month. Used to charge interest on a fully-unpaid overdue month.
     Derived from the loan's own booked interest (total interest ÷ tenure) so it always matches the
     EMI; falls back to principal × monthly rate when the total interest isn't stored. */
  function overdueMonthlyInterest(l){
    if(!l) return 0;
    if(l.interestOnly && typeof monthlyInterestOf==='function') return monthlyInterestOf(l);   /* byaj: on the principal still owed */
    var tint=Number(l.tint)||0, ten=Math.max(1,Math.round(Number(l.tenure)||0));
    if(tint>0 && ten>0) return Math.round(tint/ten);
    var P=Number(l.principal)||0, rate=Number(l.rate)||0;
    return Math.round(P*rate/100);
  }
  window.overdueMonthlyInterest=overdueMonthlyInterest;
  /* Amount actually received (cleared, principal-bearing) IN a given installment's own month. */
  function _monthPaidInEmiMonth(l, i){
    var mk=_ymKey(emiDueDate(l,i)); if(!mk) return 0;
    return (l.payments||[]).filter(function(p){ return p && p.status==='Cleared' && !(p.intOnly||p.type==='Interest') && _ymKey(p.date)===mk; })
      .reduce(function(a,p){ return a+(Number(p.amount)||0); }, 0);
  }
  /* One-click: for every overdue month, apply a ₹rate late fee; AND for months where NOTHING was
     paid, also apply that month's interest (byaj on the outstanding principal). Keyed by EMI number
     + type so repeated clicks never double-charge. All are ordinary, removable/editable charges. */
  /* `only` narrows what is applied: 'fee' = late fees alone, 'int' = overdue
     interest alone, anything else = both. Separating them lets one be applied
     or undone without disturbing the other. */
  window.applyLateFees=function(id, only){
    var l=loans.find(function(x){return x.id===id;}); if(!l){ toast('Choose a borrower first'); return; }
    var rate=(only==='int') ? 0 : getLateFeeRate();
    // A figure typed into the "Overdue interest ₹/month" box wins — that exact amount is charged
    // for every fully-missed month. Left blank, we work it out from the loan automatically.
    var manualInt=(typeof getManualOvdInt==='function')?getManualOvdInt():0;
    var monthInt=(only==='fee') ? 0 : ((manualInt>0)?manualInt:overdueMonthlyInterest(l));
    if(rate<=0 && monthInt<=0){ toast(only==='fee' ? 'Set a late-fee rate first.' : (only==='int' ? 'Set an overdue-interest amount, or leave it blank to work it out automatically.' : 'Set a late-fee rate and/or an overdue-interest amount first.')); return; }
    if(!Array.isArray(l.charges)) l.charges=[];
    var idxs=overdueEmiIdxs(l), addedFee=0, addedInt=0;
    // Honour the "Charge only from" cut-off: months whose due date falls before it are left alone.
    var _from=(typeof getOvdFrom==='function')?getOvdFrom():'', _skipped=0;
    if(_from){ idxs=idxs.filter(function(o){ var keep=String(o.due||'')>=_from; if(!keep) _skipped++; return keep; }); }
    var _noteInt=(manualInt>0)?' (manual)':'';
    /* Duplicate guard.
       This used to test only `c.emiIdx === o.i`. Charges added by hand through
       the Record-a-charge form carry NO emiIdx — just a date — so a manually
       entered ₹500 late fee was invisible here and Apply added a second ₹500
       for the same month. The register then showed ₹1,000 against one month.
       A charge now counts as already present if it matches the instalment
       index OR falls in the same calendar month as that instalment's due date,
       which is the only thing a hand-entered charge can be matched on. */
    var _ym=function(d){ d=String(d||''); return d.length>=7 ? d.slice(0,7) : ''; };
    var _already=function(type,o){
      var m=_ym(o.due);
      return (l.charges||[]).some(function(c){
        if(!c || c.type!==type) return false;
        if(c.emiIdx===o.i) return true;
        return !!m && _ym(c.date)===m;
      });
    };
    idxs.forEach(function(o){
      if(rate>0){ var hasFee=_already('Late fee',o); if(!hasFee){ l.charges.unshift({ id:'C'+Date.now().toString(36)+Math.random().toString(36).slice(2,6), date:o.due, type:'Late fee', amount:rate, emiIdx:o.i, note:'Late fee — EMI #'+o.i+' overdue' }); addedFee++; } }
      // interest only for FULLY-MISSED months (nothing paid that month)
      if(monthInt>0 && _monthPaidInEmiMonth(l,o.i)<=0.5){ var hasInt=_already('Overdue interest',o); if(!hasInt){ l.charges.unshift({ id:'C'+Date.now().toString(36)+Math.random().toString(36).slice(2,6), date:o.due, type:'Overdue interest', amount:monthInt, emiIdx:o.i, note:'Interest — EMI #'+o.i+' (month unpaid)'+_noteInt }); addedInt++; } }
    });
    if(addedFee||addedInt){ try{ recomputeLoan(l); }catch(e){} save(); try{ logAudit('Overdue Charges Applied', addedFee+' late fee(s), '+addedInt+' interest — '+(l.name||'')+' ('+(l.acno||'')+')'); }catch(e){} renderChargeList(); chgUpdateHint(); try{ chgFeeSummary(); }catch(e){} try{ if(typeof renderLoans==='function') renderLoans(); }catch(e){} toast('Applied '+addedFee+' late fee(s)'+(addedInt?(' + '+addedInt+' interest charge(s)'):'')+(_skipped?(' — '+_skipped+' month(s) before '+_from+' skipped'):'')); }
    else if(_skipped){ toast(_skipped+' overdue month(s) fall before '+_from+' and were skipped. Clear "Charge only from" to include them.', 6000); }
    else { toast('Overdue charges already up to date for '+(l.name||'this borrower')); }
  };
  window.applyLateFeesSelected=function(){ applyLateFees(($('chg_loan')||{}).value); };
  window.applyLateFeesOnly=function(){ applyLateFees(($('chg_loan')||{}).value,'fee'); };
  window.applyOvdIntOnly=function(){ applyLateFees(($('chg_loan')||{}).value,'int'); };
  /* One Apply / one Remove, with a scope picker beside them. Six buttons said
     the same thing in more words and made this the busiest panel on the screen.
     The three underlying paths are unchanged and still individually tested. */
  function _chgScope(){ var v=(($('chgScope')||{}).value)||'both'; return (v==='fee'||v==='int')?v:undefined; }
  window.applyOverdueScoped=function(){ applyLateFees(($('chg_loan')||{}).value, _chgScope()); };
  window.removeOverdueScoped=function(){ waiveLateFees(($('chg_loan')||{}).value, _chgScope()); };
  /* One-line summary on the collapsed Fee settings row, so the current policy
     is visible without opening it. */
  window.chgFeeSummary=function(){
    var el=$('chgFeeSummary'); if(!el) return;
    var bits=[];
    var fee=(typeof getLateFeeRate==='function')?getLateFeeRate():0;
    var oi=(typeof getManualOvdInt==='function')?getManualOvdInt():0;
    var gr=(typeof getLateGraceDays==='function')?getLateGraceDays():null;
    var fr=(typeof getOvdFrom==='function')?getOvdFrom():'';
    if(fee>0) bits.push(inr(fee)+'/month late fee');
    bits.push(oi>0 ? (inr(oi)+'/month interest') : 'interest auto');
    if(gr!=null) bits.push(gr+' grace day'+(gr===1?'':'s'));
    if(fr) bits.push('from '+fmtDate(fr));
    el.textContent = bits.length ? ('\u2014 '+bits.join(' \u00b7 ')) : '';
  };
  /* One-click undo: remove ALL late-fee charges for the selected borrower (individual
     charges can still be deleted from the list below). Recomputes so the outstanding,
     schedule, reminders and reports drop the fees immediately. */
  window.waiveLateFees=function(id, only){
    var l=loans.find(function(x){return x.id===id;}); if(!l){ toast('Choose a borrower first'); return; }
    var _want=function(c){
      if(!c) return false;
      if(only==='fee') return c.type==='Late fee';
      if(only==='int') return c.type==='Overdue interest';
      return c.type==='Late fee'||c.type==='Overdue interest';
    };
    var _label=(only==='fee'?'late fee':(only==='int'?'overdue interest charge':'overdue charge'));
    var late=(l.charges||[]).filter(_want);
    if(!late.length){ toast('No '+_label+'s to remove for '+(l.name||'this borrower')+'.'); return; }
    var tot=late.reduce(function(a,c){return a+(Number(c.amount)||0);},0);
    if(!confirm('Remove all '+late.length+' '+_label+'(s) ('+inr(tot)+') for '+(l.name||'')+'?\n\nThis clears them from the outstanding, schedule, reminders and reports.')) return;
    l.charges=(l.charges||[]).filter(function(c){ return !_want(c); });
    try{ recomputeLoan(l); }catch(e){} save();
    try{ logAudit('Overdue Charges Removed', late.length+' charge(s) ('+inr(tot)+') — '+(l.name||'')+' ('+(l.acno||'')+')'); }catch(e){}
    renderChargeList(); chgUpdateHint(); try{ chgFeeSummary(); }catch(e){} try{ if(typeof renderLoans==='function') renderLoans(); }catch(e){}
    toast(late.length+' '+_label+'(s) removed');
  };
  window.waiveLateFeesSelected=function(){ waiveLateFees(($('chg_loan')||{}).value); };
  window.waiveLateFeesOnly=function(){ waiveLateFees(($('chg_loan')||{}).value,'fee'); };
  window.waiveOvdIntOnly=function(){ waiveLateFees(($('chg_loan')||{}).value,'int'); };
  var _editCharge=null;
  function recordCharge(){
    var id=($('chg_loan')||{}).value; if(!id){ toast('Choose a borrower first'); return; }
    var l=loans.find(function(x){return x.id===id;}); if(!l){ toast('Loan not found'); return; }
    var amt=Number(($('chg_amt')||{}).value)||0; if(amt<=0){ toast('Enter a charge amount'); return; }
    var type=($('chg_type')||{}).value||'Other';
    var cheque=(type==='Cheque bounce'?(($('chg_cheque')||{}).value||'').trim():'');
    var note=(($('chg_note')||{}).value||'').trim();
    if(type==='Other' && !note){ toast('\u26a0 Say what this charge is \u2014 it appears on the borrower\u2019s statement'); try{ $('chg_note').focus(); }catch(e){} return; }
    var date=($('chg_date')||{}).value||todayISO();
    // EDIT MODE: update an existing charge instead of adding
    if(_editCharge){
      var el=loans.find(function(x){return x.id===_editCharge.loanId;});
      var ec=el&&(el.charges||[]).find(function(x){return x.id===_editCharge.chargeId;});
      if(ec){
        ec.date=date; ec.type=type; ec.amount=amt; ec.cheque=cheque; ec.note=note;
        if(el.id!==l.id){ el.charges=el.charges.filter(function(x){return x.id!==ec.id;}); if(!Array.isArray(l.charges)) l.charges=[]; l.charges.unshift(ec); }
        try{ recomputeLoan(l); if(el&&el.id!==l.id) recomputeLoan(el); }catch(e){}
        save();
        logAudit('Charge Edited', type+' '+inr(amt)+' \u2014 '+(l.name||'')+' ('+(l.acno||'')+')');
        _editCharge=null; clearChargeForm();
        renderChargeList(); try{ if(typeof renderLoans==='function') renderLoans(); }catch(e){}
        toast('Charge updated \u2014 balance & schedule updated');
        return;
      }
      _editCharge=null;
    }
    var charge={ id:'C'+Date.now().toString(36)+Math.random().toString(36).slice(2,6), date:date, type:type, amount:amt, cheque:cheque, note:note };
    if(!Array.isArray(l.charges)) l.charges=[];
    l.charges.unshift(charge);
    try{ recomputeLoan(l); }catch(e){}
    save();
    logAudit('Charge Recorded', type+' '+inr(amt)+' \u2014 '+(l.name||'')+' ('+(l.acno||'')+')'+(charge.cheque?(' cheque '+charge.cheque):''));
    clearChargeForm();
    renderChargeList(); try{ if(typeof renderLoans==='function') renderLoans(); }catch(e){}
    toast(type+' of '+inr(amt)+' recorded \u2014 added to balance & schedule');
  }
  function clearChargeForm(){
    if($('chg_amt'))$('chg_amt').value=''; if($('chg_cheque'))$('chg_cheque').value=''; if($('chg_note'))$('chg_note').value='';
    var btn=$('chgRecordBtn'); if(btn) btn.innerHTML='\uFF0B Record charge';
  }
  function waBounce(l, charge){
    var p=String(l.phone||'').replace(/\D/g,''); if(p.length===10) p='91'+p; else if(p.length===11&&p[0]==='0') p='91'+p.slice(1);
    if(!p){ toast('No phone number on this loan'); return; }
    var msg='Namaste '+(l.name||'')+', we wish to inform you that your cheque'+(charge.cheque?(' no. '+charge.cheque):'')+' towards loan account '+(l.acno||'')+' has been returned/bounced by the bank. A charge of '+inr(charge.amount)+' is applicable. Kindly arrange the payment at the earliest.\n\n\u2014 Shivam Enterprises';
    window.open('https://wa.me/'+p+'?text='+encodeURIComponent(msg), '_blank');
    toast('WhatsApp opened to notify the customer');
  }
  function renderChargeList(){
    var host=$('chgList'); if(!host) return;
    var rows=[];
    loans.forEach(function(l){ (l.charges||[]).forEach(function(c){ if(!c.id) c.id='C'+Date.now().toString(36)+Math.random().toString(36).slice(2,6); rows.push({loanId:l.id, name:l.name, acno:l.acno, c:c}); }); });
    rows.sort(function(a,b){ return (b.c.date||'').localeCompare(a.c.date||''); });
    try{ updateRegCards(); }catch(e){}
    var _all = rows.length, _allTotal = rows.reduce(function(a,r){return a+(Number(r.c.amount)||0);},0);

    /* Duplicate detector.
       applyLateFees() used to de-duplicate on emiIdx only, so a hand-entered
       late fee and an auto-applied one could both land on the same month and
       the register showed e.g. 1,000 where 500 was charged. The cause is fixed,
       but records created before that fix are still in the book. This flags
       them; it never deletes anything — they are money records, so removing
       the right one is a judgement call. */
    var _dupKey = {};
    rows.forEach(function(r){
      var t=r.c.type;
      if(t!=='Late fee' && t!=='Overdue interest') return;
      var k = r.loanId+'|'+t+'|'+String(r.c.date||'').slice(0,7);
      (_dupKey[k] = _dupKey[k] || []).push(r);
    });
    var _dupRows = [];
    Object.keys(_dupKey).forEach(function(k){ if(_dupKey[k].length>1) _dupRows = _dupRows.concat(_dupKey[k]); });
    var _dupIds = {}; _dupRows.forEach(function(r){ _dupIds[r.c.id]=true; });
    window._chgDupCount = _dupRows.length;

    /* Filter. 156 charges with no way to find one was unworkable. Matches the
       borrower, the account number, the type and the note. */
    var _q = ((($('chgSearch')||{}).value)||'').trim().toLowerCase();
    var _dupOnly = !!(($('chgDupOnly')||{}).checked);
    if(_dupOnly) rows = rows.filter(function(r){ return _dupIds[r.c.id]; });
    if(_q){
      rows = rows.filter(function(r){
        return (String(r.name||'')+' '+String(r.acno||'')+' '+String(r.c.type||'')+' '
               +String(r.c.note||'')+' '+String(r.c.cheque||'')+' '+String(r.c.amount||''))
               .toLowerCase().indexOf(_q) >= 0;
      });
    }
    var _bar = '<div class="chg-reg-tools" style="display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin:6px 2px 10px;">'
      +'<input id="chgSearch" type="search" placeholder="Search borrower, A/C, type or note\u2026" value="'+esc(_q)+'" oninput="renderChargeList()" '
      +'style="flex:1 1 260px;min-width:200px;padding:7px 10px;border:1px solid var(--line);border-radius:8px;font-size:13px;">'
      +(window._chgDupCount>0
        ? ('<label style="display:flex;align-items:center;gap:6px;font-size:13px;color:#b26a00;white-space:nowrap;cursor:pointer;">'
           +'<input id="chgDupOnly" type="checkbox" '+(_dupOnly?'checked':'')+' onchange="renderChargeList()"> '
           +'\u26a0 Possible duplicates ('+window._chgDupCount+')</label>')
        : '')
      +'</div>';
    if(!_all){ host.innerHTML='<div class="chg-list-h">Recorded charges</div><p style="color:var(--muted);font-size:13px;margin:4px 2px;">No charges recorded yet.</p>'; return; }
    if(!rows.length){
      host.innerHTML='<div class="chg-list-h">Recorded charges <span style="font-weight:400;color:var(--muted);">'+_all+' \u00b7 '+inr(_allTotal)+' total</span></div>'+_bar
        +'<p style="color:var(--muted);font-size:13px;margin:4px 2px;">Nothing matches that search.</p>';
      return;
    }
    var total=rows.reduce(function(a,r){return a+(Number(r.c.amount)||0);},0);
    var badgeClass=function(t){ return t==='Cheque bounce'?'cbounce':(t==='Late fee'?'clate':(t==='Overdue interest'?'cint':'cother')); };
    var body=rows.map(function(r){
      var meta=[]; if(r.c.cheque) meta.push('chq '+esc(r.c.cheque)); if(r.c.note) meta.push(esc(r.c.note));
      var _dup = !!_dupIds[r.c.id];
      return '<tr'+(_dup?' style="background:#fff7ed;" title="Another charge of the same type exists for this borrower in the same month — check whether one is a duplicate."':'')+'>'
        +'<td><span class="chg-badge '+badgeClass(r.c.type)+'">'+esc(r.c.type)+'</span>'+(_dup?' <span style="color:#b26a00;font-weight:700;" title="Possible duplicate">\u26a0</span>':'')+'</td>'
        +'<td><div class="name">'+esc(r.name||'')+'</div><div class="chg-sub">'+esc(r.acno||'')+(meta.length?(' &middot; '+meta.join(' &middot; ')):'')+'</div></td>'
        +'<td class="right num">'+inr(r.c.amount)+'</td>'
        +'<td class="chg-date">'+fmtDate(r.c.date)+'</td>'
        +'<td class="right"><div class="rowact" style="gap:12px;justify-content:flex-end;"><button class="lnk" onclick="editCharge(\''+r.loanId+'\',\''+r.c.id+'\')">edit</button><button class="lnk del" onclick="deleteCharge(\''+r.loanId+'\',\''+r.c.id+'\')">delete</button></div></td>'
        +'</tr>';
    }).join('');
    host.innerHTML='<div class="chg-list-h">Recorded charges <span class="chg-list-sum">'
        +((rows.length!==_all)?(rows.length+' of '+_all+' &middot; '+inr(total)):(_all+' &middot; '+inr(_allTotal)+' total'))+'</span></div>'+_bar
      +'<div class="reg-wrap" style="max-height:460px;overflow:auto;"><table class="data reg-table chg-table"><thead><tr><th>Type</th><th>Borrower</th><th class="right">Amount</th><th>Date</th><th class="right">Actions</th></tr></thead><tbody>'+body+'</tbody></table></div>';
  }
  function deleteCharge(loanId, chargeId){
    var l=loans.find(function(x){return x.id===loanId;}); if(!l||!Array.isArray(l.charges)) return;
    var c=l.charges.find(function(x){return x.id===chargeId;}); if(!c) return;
    if(!confirm('Delete this '+(c.type||'charge')+' of '+inr(c.amount)+' for '+(l.name||'')+'?')) return;
    l.charges=l.charges.filter(function(x){return x.id!==chargeId;});
    try{ recomputeLoan(l); }catch(e){}
    save();
    logAudit('Charge Deleted', (c.type||'')+' '+inr(c.amount)+' \u2014 '+(l.name||'')+' ('+(l.acno||'')+')');
    if(_editCharge&&_editCharge.chargeId===chargeId){ _editCharge=null; clearChargeForm(); }
    renderChargeList(); try{ if(typeof renderLoans==='function') renderLoans(); }catch(e){}
    toast('Charge deleted \u2014 balance & schedule updated');
  }
  function editCharge(loanId, chargeId){
    var l=loans.find(function(x){return x.id===loanId;}); if(!l) return;
    var c=(l.charges||[]).find(function(x){return x.id===chargeId;}); if(!c) return;
    _editCharge={loanId:loanId, chargeId:chargeId};
    if($('chg_loan'))$('chg_loan').value=loanId;
    if($('chg_type'))$('chg_type').value=c.type||'Late fee';
    chgTypeChange();
    if($('chg_amt'))$('chg_amt').value=c.amount||'';
    if($('chg_date'))$('chg_date').value=c.date||todayISO();
    if($('chg_cheque'))$('chg_cheque').value=c.cheque||'';
    if($('chg_note'))$('chg_note').value=c.note||'';
    var btn=$('chgRecordBtn'); if(btn) btn.innerHTML='\u2713 Update charge';
    if($('chg_loan'))$('chg_loan').scrollIntoView({behavior:'smooth',block:'center'});
    toast('Editing charge \u2014 change values, then click Update');
  }
  window.editCharge=editCharge; window.deleteCharge=deleteCharge;
  window.chgTypeChange=chgTypeChange; window.recordCharge=recordCharge;
  function refreshLoanDropdown(){
    const sel=$('loadLoan'); const cur=sel.value;
    sel.innerHTML='<option value="">— Select a borrower —</option>'+loans.slice().sort(byName).map(l=>`<option value="${l.id}">${esc(plainName(l.name))} (${esc(l.acno)})</option>`).join('');
    sel.value=cur;
  }
  function loadFromLoan(){
    const id=$('loadLoan').value; if(!id) return;
    const l=loans.find(x=>x.id===id); if(!l) return;
    $('f_name').value=l.name||''; $('f_reltype').value=l.reltype||'son of'; $('f_relname').value=l.relname||'';
    $('f_addr').value=l.addr||''; $('f_loan').value=(l.type||'Personal').toLowerCase()+' loan';
    $('f_ref').value=l.acno||'';
    if($('f_amount')) $('f_amount').value=(Number(l.principal)||0)||'';
    if($('f_secured')) $('f_secured').value=l.secured?'yes':'no';
    /* mode of payment: how the final payment came in (UPI / NEFT / RTGS / IMPS for online) */
    try{
      var _last=(l.payments||[]).filter(function(p){ return p && p.status!=='Bounced' && Number(p.amount)>0; })
        .sort(function(a,b){ return String(b.date||'').localeCompare(String(a.date||'')); })[0];
      var _ch=_last&&typeof payChannel==='function'?payChannel(_last):'';
      if(_ch && $('f_mode') && [].some.call($('f_mode').options,function(o){ return o.value===_ch; })) $('f_mode').value=_ch;
    }catch(e){}
    /* An older loan record may lack the father's name or address that a later
       loan of the same borrower carries — fill the blanks from there. */
    var _from='';
    try{
      if(!l.relname || !l.addr){
        var _k=(typeof custKeyOf==='function')?custKeyOf(l):'';
        var _sib=_k?loans.filter(function(o){ return o && o.id!==l.id && custKeyOf(o)===_k && (o.relname||o.addr); })
                      .sort(function(a,b){ return String(b.disb||b.createdAt||'').localeCompare(String(a.disb||a.createdAt||'')); })[0]:null;
        if(_sib){
          if(!l.relname && _sib.relname){ $('f_relname').value=_sib.relname; $('f_reltype').value=_sib.reltype||'son of'; _from=_sib.acno||''; }
          if(!l.addr && _sib.addr){ $('f_addr').value=_sib.addr; _from=_sib.acno||''; }
        }
      }
    }catch(e){}
    try{ if(typeof secPapersRender==='function') secPapersRender(l); }catch(e){}
    updateCert();
    toast('Details loaded from '+l.name+(_from?(' \u2014 father\u2019s name / address taken from loan '+_from):''), _from?6000:undefined);
  }
  function certFromLoan(id){ go('cert'); refreshLoanDropdown(); $('loadLoan').value=id; loadFromLoan(); }
  function loanCap(v){ return v?v.charAt(0).toUpperCase()+v.slice(1):''; }
  /* Title-case each word (English only) so the loan type reads "Personal Loan", not
     "personal loan". Devanagari has no ASCII word chars, so Hindi is left untouched. */
  function loanTitle(v){ return String(v||'').replace(/\b[a-z]/g, function(c){ return c.toUpperCase(); }); }
  function _clLoan(v){ if(window._certLang!=='hi') return v; return v==='personal loan'?'व्यक्तिगत ऋण':(v==='housing loan'?'आवास ऋण':(v==='product loan'?'उत्पाद ऋण':v)); }
  function _clMode(v){ if(window._certLang!=='hi') return v; return v==='Cash'?'नकद':(v==='Cheque'?'चेक':(v==='Online'?'ऑनलाइन':v)); }
  function _clRel(t){ if(window._certLang!=='hi') return t; return t==='son of'?'पुत्र':(t==='daughter of'?'पुत्री':(t==='wife of'?'पत्नी':t)); }
  function updateCert(){
    applyFirmToDocs();
    const name=$('f_name').value.trim(), relt=$('f_reltype').value, relname=$('f_relname').value.trim();
    const addr=$('f_addr').value.trim(), loan=loanTitle(_clLoan($('f_loan').value)), mode=_clMode($('f_mode').value);
    const ref=$('f_ref').value.trim(), date=fmtDate($('f_date').value);
    const hi=(window._certLang==='hi');
    /* the certificate's own number (NOC/26-27/0001); the loan A/C stays in the text */
    var certNo=''; try{ certNo=(typeof docNocCurrent==='function')?docNocCurrent().no:''; }catch(e){}
    if(!certNo) certNo=ref;
    $('c_ref').textContent=certNo||"______"; $('c_ref2').textContent=ref||"______"; $('c_date').textContent=date||"______";
    if($('c_t_acno')) $('c_t_acno').textContent=ref||"—";
    $('c_name').textContent=name||dash; $('c_addr').textContent=addr||dash; $('c_loan').textContent=loan; $('c_mode').textContent=mode;
    if($('c_rel')) $('c_rel').innerHTML=relname?(", "+esc(_clRel(relt))+' <span class="fillv">'+esc(relname)+'</span>'):"";
    $('c_t_name').textContent=name||"—"; $('c_t_addr').textContent=addr||"—"; $('c_t_mode').textContent=mode;
    $('r_ref').textContent=certNo||"______"; $('r_date').textContent=date||"______";
    $('r_name').textContent=name||dash;
    if($('r_rel')) $('r_rel').innerHTML=relname?(esc(_clRel(relt))+' <span class="fillv">'+esc(relname)+'</span>'):(esc(_clRel(relt))+" "+dash);
    $('r_addr').textContent=addr||dash; $('r_loan').textContent=loan+(ref?((hi?' खाता ':' A/C ')+ref):'');
    $('r_t_name').textContent=name||"—"; $('r_t_addr').textContent=addr||"—"; $('r_t_loan').textContent=loan;
    $('r_t_ref').textContent=certNo||"—"; $('r_t_mode').textContent=mode; $('r_t_date').textContent=date||"—";
    // Loan amount + security (shown on both the certificate and the receipt)
    var amt=Number(($('f_amount')||{}).value)||0;
    var amtTxt=amt>0?('Rs. '+amt.toLocaleString('en-IN')):dash;
    var secured=(($('f_secured')||{}).value==='yes');
    var secTxt=hi?(secured?'सुरक्षित / बंधक ऋण':'असुरक्षित ऋण'):(secured?'Secured / Mortgaged':'Unsecured');
    if($('c_t_amount')) $('c_t_amount').textContent=amtTxt;
    if($('c_t_secured')) $('c_t_secured').textContent=secTxt;
    if($('r_t_amount')) $('r_t_amount').textContent=amtTxt;
    if($('r_t_secured')) $('r_t_secured').textContent=secTxt;
    if($('c_secnote')) $('c_secnote').style.display=secured?'':'none';
    if($('r_secnote')) $('r_secnote').style.display=secured?'':'none';
    // papers kept for another running loan on the same property: say so, not "returned"
    try{ if(typeof secApplyNoc==='function') secApplyNoc(); }catch(e){}
    try{ if(typeof docNocTrack==='function') docNocTrack(); }catch(e){}
  }
  window._certLang='en';
  function applyFirmToDocs(){
    try{
      const f=FIRM();
      document.querySelectorAll('#pageCert .lh-name, #pageRcpt .lh-name').forEach(function(el){ el.textContent=f.name; });
      document.querySelectorAll('#pageCert .lh-addr, #pageRcpt .lh-addr').forEach(function(el){
        el.innerHTML = esc(f.address)+'<br>Mobile: '+esc(f.phones)+'<br>'+(f.gstin?('GSTIN: '+esc(f.gstin)+' &nbsp;|&nbsp; '):'')+'Udyam Reg. No.: '+esc(f.udyam);
      });
    }catch(e){}
  }
  function applyCertLang(){
    try{ if(typeof secNocReset==='function') secNocReset(); }catch(e){}
    const hi=(window._certLang==='hi');
    const pc=$('pageCert'), pr=$('pageRcpt'); if(!pc||!pr) return;
    /* certificate */
    pc.querySelector('.refrow').innerHTML = hi
      ? '<div>संदर्भ संख्या: <span class="v" id="c_ref">______</span></div><div>दिनांक: <span class="v" id="c_date">______</span></div>'
      : '<div>Ref. No.: <span class="v" id="c_ref">______</span></div><div>Date: <span class="v" id="c_date">______</span></div>';
    pc.querySelector('.doc-title').textContent = hi?'अदेयता प्रमाण पत्र':'NO DUES CERTIFICATE';
    pc.querySelector('.body-txt.cert').innerHTML = hi
      ? 'प्रमाणित किया जाता है कि श्री / श्रीमती / कुमारी <span class="fillv" id="c_name"></span><span class="relinline" id="c_rel"></span>, निवासी <span class="fillv" id="c_addr"></span>, ने शिवम एंटरप्राइजेज से ऋण खाता संख्या <span class="fillv" id="c_ref2"></span> के अंतर्गत <span class="fillv" id="c_loan"></span> प्राप्त किया था, जिसका पूर्ण भुगतान <span class="fillv" id="c_mode"></span> द्वारा कर दिया गया है।'
      : 'This is to certify that Shri / Smt. / Km. <span class="fillv" id="c_name"></span><span class="relinline" id="c_rel"></span>, resident of <span class="fillv" id="c_addr"></span>, had availed a <span class="fillv" id="c_loan"></span> from Shivam Enterprises vide Loan A/C No. <span class="fillv" id="c_ref2"></span>, and the same has been fully repaid by <span class="fillv" id="c_mode"></span>.';
    pc.querySelectorAll('.body-txt')[1].textContent = hi
      ? 'ऋण का पूर्ण एवं अंतिम भुगतान प्राप्त हो चुका है तथा ऋण खाता बंद कर दिया गया है। उक्त ऋण के संबंध में उधारकर्ता पर कोई बकाया शेष नहीं है, और प्रतिभूति स्वरूप हमारे पास रखा कोई भी प्रभार अथवा बंधक मुक्त कर दिया गया है।'
      : 'The full and final payment of the loan has been received and the loan account stands closed. The borrower has no outstanding dues against the said loan, and any charge or mortgage held by us as security stands released.';
    pc.querySelector('.sec-h').textContent = hi?'पक्षकार विवरण':'PARTY DETAILS';
    var ck=pc.querySelectorAll('table.details td.k');
    var cl=hi?['उधारकर्ता का नाम','ऋण खाता संख्या','पता','ऋण राशि','प्रतिभूति','भुगतान का माध्यम']
             :['Name of Borrower','Loan A/C No.','Address','Loan Amount','Security','Mode of Payment'];
    ck.forEach(function(td,i){ if(cl[i]) td.textContent=cl[i]; });
    var csn=document.getElementById('c_secnote'); if(csn) csn.textContent=hi
      ? 'यह ऋण एक सुरक्षित / बंधक ऋण था। प्रतिभूति स्वरूप रखे गए मूल संपत्ति / बंधक कागजात एवं स्वामित्व दस्तावेज़ मुक्त कर उधारकर्ता को पूर्णतः लौटा दिए गए हैं।'
      : 'This loan was a secured / mortgaged loan. The original property / mortgage papers and title documents held as security have been released and handed back to the borrower in full.';
    var csig=pc.querySelectorAll('.sigblock .sigcol');
    csig[0].querySelector('.ln').textContent=hi?'ग्राहक की पावती':'Customer Acknowledgement';
    csig[1].querySelector('.regards').innerHTML=hi?'सादर,<br><b>शिवम एंटरप्राइजेज की ओर से</b>':'With Regards,<br><b>For Shivam Enterprises</b>';
    csig[1].querySelector('.ln').textContent=hi?'अधिकृत हस्ताक्षरकर्ता':'Authorised Signatory';
    pc.querySelector('.docfoot').textContent = hi
      ? 'यह शिवम एंटरप्राइजेज द्वारा जारी कंप्यूटर-जनित प्रमाण पत्र है'
      : 'This is a computer-generated certificate issued by Shivam Enterprises';
    /* receipt */
    pr.querySelector('.banner').textContent = hi?'केवल आंतरिक उपयोग हेतु — कार्यालय प्रति':'FOR INTERNAL USE ONLY — OFFICE COPY';
    pr.querySelector('.refrow').innerHTML = hi
      ? '<div>संदर्भ संख्या: <span class="v" id="r_ref">______</span></div><div>दिनांक: <span class="v" id="r_date">______</span></div>'
      : '<div>Ref. No.: <span class="v" id="r_ref">______</span></div><div>Date: <span class="v" id="r_date">______</span></div>';
    pr.querySelector('.doc-title').textContent = hi?'पावती रसीद':'ACKNOWLEDGEMENT RECEIPT';
    pr.querySelector('.doc-sub').textContent = hi?'( अदेयता प्रमाण पत्र जारी करने विषयक )':'( No Dues Certificate Issuance )';
    var rb=pr.querySelectorAll('.body-txt');
    rb[0].innerHTML = hi
      ? 'मैं, <span class="fillv" id="r_name"></span>, <span id="r_rel" class="relinline"></span>, निवासी <span class="fillv" id="r_addr"></span>, एतद्द्वारा स्वीकार करता/करती हूँ कि मुझे शिवम एंटरप्राइजेज से मेरे <span class="fillv" id="r_loan"></span> के संबंध में <b>अदेयता प्रमाण पत्र</b> प्राप्त हो गया है।'
      : 'I, <span class="fillv" id="r_name"></span>, <span id="r_rel" class="relinline"></span>, resident of <span class="fillv" id="r_addr"></span>, hereby acknowledge that I have received the <b>No Dues Certificate</b> from Shivam Enterprises in respect of my <span class="fillv" id="r_loan"></span>.';
    rb[1].textContent = hi
      ? 'मैं पुष्टि करता/करती हूँ कि पूर्ण एवं अंतिम भुगतान कर दिया गया है तथा मेरे खाते में कोई बकाया शेष नहीं है। इस संबंध में शिवम एंटरप्राइजेज के विरुद्ध मेरा कोई दावा शेष नहीं है।'
      : 'I confirm that the full and final payment has been made and no dues are outstanding against my account. I have no further claims against Shivam Enterprises in this regard.';
    pr.querySelector('.sec-h').textContent = hi?'ऋण विवरण':'LOAN DETAILS';
    var rk=pr.querySelectorAll('table.details td.k');
    var rl=hi?['उधारकर्ता का नाम','पता','ऋण का प्रकार','ऋण राशि','प्रतिभूति','प्रमाण पत्र संदर्भ संख्या','भुगतान का माध्यम','प्रमाण पत्र दिनांक']
             :['Name of Borrower','Address','Loan Type','Loan Amount','Security','Certificate Ref. No.','Mode of Payment','Certificate Date'];
    rk.forEach(function(td,i){ if(rl[i]) td.textContent=rl[i]; });
    var rsn=document.getElementById('r_secnote'); if(rsn) rsn.textContent=hi
      ? 'मैं यह भी स्वीकार करता/करती हूँ कि यह एक सुरक्षित / बंधक ऋण था, तथा प्रतिभूति स्वरूप रखे गए मूल संपत्ति / बंधक कागजात एवं स्वामित्व दस्तावेज़ मुझे पूर्णतः लौटा दिए गए हैं।'
      : 'I further acknowledge that this was a secured / mortgaged loan, and that the original property / mortgage papers and title documents held as security have been returned and handed back to me in full.';
    var rsig=pr.querySelectorAll('.sigblock .sigcol');
    rsig[0].querySelector('.ln').textContent=hi?'उधारकर्ता के हस्ताक्षर':'Signature of Borrower';
    var s2=rsig[0].querySelector('.sub2'); if(s2) s2.textContent=hi?'(ग्राहक)':'(Customer)';
    rsig[1].querySelector('.ln').textContent=hi?'अधिकृत हस्ताक्षरकर्ता':'Authorised Signatory';
    pr.querySelector('.docfoot').textContent = hi
      ? 'यह रसीद शिवम एंटरप्राइजेज के आंतरिक अभिलेख हेतु सुरक्षित रखी जानी चाहिए।'
      : 'This receipt must be retained by Shivam Enterprises for internal records.';
    updateCert();
  }
  window.setCertLang=function(v){
    window._certLang=(v==='hi')?'hi':'en';
    var seg=$('certLangSeg'); if(seg){ [...seg.children].forEach(function(b){ b.classList.toggle('active', b.dataset.clang===window._certLang); }); }
    applyCertLang();
  };
  ['f_name','f_relname','f_addr','f_ref'].forEach(id=>$(id).addEventListener('input',updateCert));
  ['f_reltype','f_loan','f_mode','f_date'].forEach(id=>$(id).addEventListener('change',updateCert));
  function setDoc(v){
    document.body.classList.remove('show-both','show-cert','show-receipt'); document.body.classList.add('show-'+v);
    $('pageCert').classList.toggle('doc-hide', v==='receipt'); $('pageRcpt').classList.toggle('doc-hide', v==='cert');
    [...$('docseg').children].forEach(b=>b.classList.toggle('active', b.dataset.doc===v));
  }
  $('docseg').addEventListener('click', e=>{ if(e.target.dataset.doc) setDoc(e.target.dataset.doc); });
  /* Offered after a No Dues Certificate is printed for a loan that is fully
     repaid but still marked Active. Shows the closing position, then marks the
     account Closed. Declining leaves the record exactly as it was. */
  function _offerCloseIfSettled(){
    var id = ($('loadLoan')||{}).value;
    if(!id || typeof loans === 'undefined') return false;
    var l = loans.find(function(x){ return x.id === id; });
    if(!l) return false;
    if(l.status === 'Closed') return false;                       // already done
    if((Number(l.outstanding)||0) > 0.5) return false;            // not actually settled
    var paid = (l.payments||[]).filter(function(p){ return p && p.status==='Cleared'; })
                               .reduce(function(a,p){ return a+(Number(p.amount)||0); },0);
    var chg  = (l.charges||[]).reduce(function(a,c){ return a+(Number(c.amount)||0); },0);
    var pad  = function(t){ while(t.length<26) t+=' '; return t; };
    var msg = '\u2713  LOAN FULLY REPAID\n\n'
      + (l.name||'') + (l.acno ? (' \u2014 A/C ' + l.acno) : '') + '\n\n'
      + pad('Loan amount') + inr(Number(l.principal)||0) + '\n'
      + pad('Total payable') + inr(Number(l.tpay)||0) + '\n'
      + (chg>0 ? (pad('Charges levied') + inr(chg) + '\n') : '')
      + pad('Total received') + inr(paid) + '\n'
      + pad('Outstanding') + inr(0) + '\n\n'
      + 'The account is still marked Active, so it will keep appearing in '
      + 'reports and reminders.\n\nClose it now?';
    if(!confirm(msg)) return false;
    l.status = 'Closed'; l.arrears = 0;
    try { if(typeof save === 'function') save(); } catch(e){}
    try { logAudit('Loan Closed', (l.name||'') + ' (' + (l.acno||'') + ') \u2014 after No Dues Certificate'); } catch(e){}
    try { if(typeof renderLoans === 'function') renderLoans(); } catch(e){}
    try { if(typeof renderDash === 'function') renderDash(); } catch(e){}
    try { toast('\u2713 Loan closed'); } catch(e){}
    return true;
  }
  window._offerCloseIfSettled = _offerCloseIfSettled;

  function printCert(){
    /* A No Dues Certificate states in writing that nothing is owed, and the
       Acknowledgement Receipt has the borrower confirm "full and final payment
       has been made". Issuing either while instalments are outstanding hands
       the borrower a document that contradicts the ledger. Same two-step as
       close/delete: a refusal to show him, then an owner override. */
    try {
      var _cid = ($('loadLoan') || {}).value;
      var _cl = _cid && typeof loans !== 'undefined' ? loans.find(function (x) { return x.id === _cid; }) : null;
      /* A No Dues Certificate states that NOTHING is owed. The dues-to-date
         check below answers a different question — "is he behind on what has
         fallen due so far" — and a brand-new loan with the first instalment
         still in the future passes it while the whole balance is outstanding.
         The certificate would then say, on headed paper, that a borrower who
         owes the entire loan owes nothing. Check the full balance first. */
      if (_cl) {
        var _bal = Math.round(Number(_cl.outstanding) || 0);
        if (_bal > 0) {
          var _arr = Math.round(Number(_cl.arrears) || 0);
          var _msg = '\u26a0  CANNOT ISSUE \u2014 THE LOAN IS NOT SETTLED\n\n'
            + (_cl.name || 'This borrower') + ' (A/C ' + (_cl.acno || '') + ')\n\n'
            + 'Balance still outstanding: ' + inr(_bal) + '\n'
            + (_arr > 0 ? ('Of which overdue now:      ' + inr(_arr) + '\n') : '')
            + '\nA No Dues Certificate and an Acknowledgement Receipt both state in '
            + 'writing that the account is fully repaid and nothing remains owing. '
            + 'They cannot be issued while a balance stands.';
          if (!confirm(_msg + '\n\nIssue them anyway? (not recommended)')) return;
        }
      }
      if (_cl && typeof warnUnpaidEmis === 'function' &&
          !warnUnpaidEmis(_cl, 'issuing these documents anyway', {
            heading: '\u26a0  CANNOT ISSUE \u2014 AMOUNT OUTSTANDING',
            reason: 'A No Dues Certificate states that nothing is owed, and the '
                  + 'Acknowledgement Receipt has the borrower confirm that full and '
                  + 'final payment has been made.\n\n'
                  + 'The full amount due to date must be cleared before these '
                  + 'documents can be issued.'
          })) return;
    } catch (e) {}
    /* The mirror case: the loan IS fully repaid and these documents are being
       issued to close it off — but the record can be left sitting as Active,
       so it keeps appearing in reports and reminders. Offer to close it, with
       the figures, once the documents are on their way to the printer.
       Guarded on l.outstanding (the WHOLE loan repaid), not on dues to date —
       a borrower who is merely up to date still has instalments to come. */
    try { _offerCloseIfSettled(); } catch (e) {}
    var _noc=null; try { if (typeof docNocIssue === 'function') _noc = docNocIssue(); } catch (e) {}
    logAudit('Document Printed','No Dues / Receipt'+(_noc&&_noc.no?(' \u2014 '+_noc.no):'')); window._docTitleBak=document.title;
    /* f_loan is the loan TYPE, not the account number, and both documents were
       called 'Certificate' — so every download arrived under the same name.
       Name it for the document actually being printed, with the real A/C no. */
    (function(){
      var _cl=null; try{ _cl=loans.find(function(x){ return x.id===(($('loadLoan')||{}).value); }); }catch(e){}
      var _nm=(_cl&&_cl.name)||($('f_name')||{}).value||'';
      var _ac=(_cl&&_cl.acno)||($('f_ref')||{}).value||'';
      var _kind=document.body.classList.contains('show-receipt') ? 'Acknowledgement_Receipt'
              : document.body.classList.contains('show-cert')    ? 'No_Dues_Certificate'
              : 'No_Dues_and_Acknowledgement';
      document.title=_docFileName(_nm, _ac, _kind);
    })(); document.body.classList.add('printing-cert'); window.print(); }
