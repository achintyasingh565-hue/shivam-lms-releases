  /* ---------------- EMI SCHEDULE ---------------- */
  function repSchedule(){
    var opts=loans.slice().sort(byName)
      .map(l=>'<option value="'+esc(l.id)+'">'+esc(plainName(l.name))+' &mdash; '+esc(l.acno||'')+'</option>').join('');
    $('repBody').innerHTML =
      '<div class="panel"><div class="panel-head"><div class="t"><h3>EMI Schedule</h3>'
      +'<p>Month-by-month installment plan for one loan &mdash; due date, EMI, running balance and payment status.</p></div>'
      +'<div class="actions"><button class="btn" onclick="repScheduleCSV()">Export CSV</button>'
      +'<button class="btn btn-primary" onclick="repSchedulePrint()">Print</button></div></div>'
      +'<div class="form-grid" style="grid-template-columns:420px; margin-bottom:14px;">'
      +'<div class="fg"><label>Borrower / Loan A/C</label><select id="scLoan" onchange="repScheduleFill()">'
      +'<option value="">&mdash; Select a borrower &mdash;</option>'+opts+'</select></div></div>'
      +'<div id="scBody"></div></div>';
    repScheduleFill();
  }
  function repScheduleLoan(){ var id=($('scLoan')||{}).value; if(!id) return null; return loans.find(l=>String(l.id)===String(id))||null; }
  function repScheduleData(l){
    /* a byaj loan has no instalments, even when a tenure was typed on it —
       with one, the principal returned was shown as future EMIs "paid" */
    var n=(l && l.interestOnly) ? 0 : Math.max(0,Math.round(Number(l.tenure)||0));
    var emi=Math.round(Number(l.emi)||0);
    var paidBase=Number(l.paidBase)||0;
    var total=(l.baseOut!=null)?Math.max(0,Number(l.baseOut)):(Number(l.tpay)>0?Number(l.tpay):emi*n); // true amount payable (forward of any restructure)
    var _isInt=function(p){
      if(!p) return false;
      /* On a byaj loan the principal only moves for a payment tagged kind:'principal'
         — that is what _recomputeInterestOnly counts. The schedule used to look only
         at intOnly/type, so an ordinary monthly interest payment entered without the
         tick was treated as principal here and the schedule showed the principal
         coming down while the ledger (correctly) did not. */
      if(l && l.interestOnly) return p.kind!=='principal';
      return (p.intOnly===true || p.type==='Interest');
    };
    /* Only CLEARED money counts — same rule as recomputeLoan. Interest-only payments are
       excluded (they service the month's interest, not the EMI/principal). */
    var cleared=Math.max(0,(l.payments||[]).filter(p=>p.status==='Cleared' && !_isInt(p)).reduce((a,p)=>a+(Number(p.amount)||0),0)-paidBase);
    // Interest-only months push the whole schedule forward and show as their own rows.
    /* Same rule as recomputeLoan and 17-restructure: interest serviced before
       the restructure belongs to the old plan and must not shift the new
       schedule or appear as a row in it. */
    var _afterBaseS=function(p){ return !l.baseDate || String(p.date||'') > String(l.baseDate); };
    var intPays=(l.payments||[]).filter(function(p){return p.status==='Cleared' && _isInt(p) && _afterBaseS(p) && (Number(p.amount)||0)>0;}).slice().sort(function(a,b){return String(a.date||'').localeCompare(String(b.date||''));});
    var shift=intPays.length;
    var t=todayISO();
    var _mkE=function(iso){ return (typeof _ymKey==='function')?_ymKey(iso):(String(iso||'').slice(0,7)||null); };
    // Charges are mapped to the CALENDAR MONTH they belong to (by their date, or the EMI month
    // they were tagged with). This means a charge added by hand from the Payments page — a late
    // fee on any date, even after the tenure — shows on the right month row and is carried in the
    // balance, exactly like the one-click charges. Late fees also show in the Late Fee column;
    // ALL charge types accrue into the running balance so it matches the loan's outstanding.
    // Charges are attached to the installment they belong to. Auto charges carry an emiIdx, so we
    // map those BY INSTALLMENT NUMBER — that stays correct even when interest-only payments defer
    // (shift) the schedule. Charges added by hand (no emiIdx) map by their calendar month instead.
    var lateByIdx={}, intByIdx={}, bncByIdx={}, chgByIdx={};
    var lateByMonth={}, intByMonth={}, bncByMonth={}, chgByMonth={}, totalLate=0, totalInt=0, totalBnc=0, totalChg=0, latestChargeKey=null, latestChargeIdx=0;
    (l.charges||[]).forEach(function(c){
      if(!c) return; var amt=Number(c.amount)||0; if(!amt) return;
      totalChg+=amt;
      if(c.type==='Late fee') totalLate+=amt;
      if(c.type==='Overdue interest') totalInt+=amt;
      if(c.type==='Cheque bounce') totalBnc+=amt;
      if(c.emiIdx){
        var ix=c.emiIdx; if(ix>latestChargeIdx) latestChargeIdx=ix;
        if(c.type==='Late fee') lateByIdx[ix]=(lateByIdx[ix]||0)+amt;
        if(c.type==='Overdue interest') intByIdx[ix]=(intByIdx[ix]||0)+amt;
        if(c.type==='Cheque bounce') bncByIdx[ix]=(bncByIdx[ix]||0)+amt;
        chgByIdx[ix]=(chgByIdx[ix]||0)+amt;
      } else {
        var mk=_mkE(c.date);
        if(c.type==='Late fee'){ if(mk) lateByMonth[mk]=(lateByMonth[mk]||0)+amt; }
        if(c.type==='Overdue interest'){ if(mk) intByMonth[mk]=(intByMonth[mk]||0)+amt; }
        if(c.type==='Cheque bounce'){ if(mk) bncByMonth[mk]=(bncByMonth[mk]||0)+amt; }
        if(mk){ chgByMonth[mk]=(chgByMonth[mk]||0)+amt; if(latestChargeKey==null||mk>latestChargeKey) latestChargeKey=mk; }
      }
    });
    var lateAt=function(i,mk){ return (lateByIdx[i]||0)+(mk?(lateByMonth[mk]||0):0); };
    var intAt=function(i,mk){ return (intByIdx[i]||0)+(mk?(intByMonth[mk]||0):0); };
    var bncAt=function(i,mk){ return (bncByIdx[i]||0)+(mk?(bncByMonth[mk]||0):0); };
    var chgAt=function(i,mk){ return (chgByIdx[i]||0)+(mk?(chgByMonth[mk]||0):0); };
    var _mk=_mkE, todayKey=_mkE(t);
    var grace=(typeof getLateGraceDays==='function')?getLateGraceDays():7;
    var _dl=function(iso){ return (typeof _lfAddDays==='function')?_lfAddDays(iso,grace):iso; };
    /* The running balance on every row, defined ONCE so the schedule can never drift from the
       outstanding shown elsewhere. It is deliberately the same arithmetic recomputeLoan() uses:
           outstanding = max(0, total payable + charges − everything paid)
       i.e. one pot — money received pays down BOTH the instalments and the fees. (The older form
       `max(0,total−cumPaid)+cumChg` capped the EMI part at zero separately, so on an overpaid loan
       the fees could never be cleared and the last row disagreed with the outstanding.) */
    var _bal=function(){ return Math.max(0, total + cumChg - cumPaid); };
    var rows=[]; var paidCount=0; var intIncome=0; var cumPaid=0; var cumChg=0; var carry=0; var extCount=0; var emisPlaced=0;
    /* Expected interest for one deferral month — the SAME figure the Payments screen prefills
       when "interest-only" is ticked (total interest / tenure), so the two can never disagree.
       An interest row used to be built purely from what came in, which meant a short month
       (₹2,000 against ₹2,400 due) rendered as fully settled and the gap was invisible.
       intExp/intShort below are for DISPLAY ONLY — intIncome, cumPaid and every balance stay
       keyed to money actually received, so no figure elsewhere in the app moves. */
    var _intExp=(typeof monthlyInterestOf==='function') ? (Number(monthlyInterestOf(l))||0) : 0;
    var intShortTotal=0;
    var _intRow=function(o){
      o.intExp=_intExp;
      o.intShort=(_intExp>0)?Math.max(0, Math.round(_intExp-(Number(o.paid)||0))):0;
      intShortTotal+=o.intShort;
      return o;
    };

    /* Restructured loans (a reset baseline) keep the simple in-place schedule — no auto-defer. */
    if(paidBase>0){
      var allocR=(typeof emiPaidByIndex==='function')?emiPaidByIndex(l):null;
      for(var ri=1;ri<=n;ri++){
        var dR=emiDueDate(l,ri); if(dR&&shift) dR=repAddMonths(dR,shift);
        var teR=(ri<n)?emi:Math.max(0,total-emi*(n-1));
        var alR=allocR?Math.round(allocR[ri]||0):0; cumPaid+=alR;
        var rkR=_mk(dR); cumChg+=chgAt(ri,rkR);
        var stR=(alR>=teR-0.5&&teR>0)?'Paid':(alR>0?'Partial':(dR&&dR<t?'Overdue':(dR&&repDaysBetween(t,dR)<=7?'Due soon':'Upcoming')));
        if(stR==='Paid') paidCount++;
        rows.push({i:ri,due:dR,emi:teR,paid:alR,lateFee:lateAt(ri,rkR),intFee:intAt(ri,rkR),bncFee:bncAt(ri,rkR),charge:chgAt(ri,rkR),bal:_bal(),st:stR,dueAmt:Math.max(0,teR-alR)});
      }
      intPays.forEach(function(p){ var a=Number(p.amount)||0; intIncome+=a; rows.push(_intRow({i:'',due:(p.date||''),emi:a,paid:a,lateFee:0,intFee:0,charge:0,bal:null,st:'Interest',isInt:true})); });
      /* Charges are attached to the instalment they belong to, so a charge dated
         outside rows 1..n — typically a fee raised after the final due date —
         was never added to cumChg and this schedule closed BELOW l.outstanding.
         Reconcile whatever is left onto its own row so the printed schedule and
         the ledger agree. */
      var _allChgR=(Array.isArray(l.charges)?l.charges:[]).reduce(function(a,c){return a+(c?(Number(c.amount)||0):0);},0);
      var _leftChgR=Math.round(_allChgR-cumChg);
      if(_leftChgR>0.5){
        var _lastDt='';
        (Array.isArray(l.charges)?l.charges:[]).forEach(function(c){ if(c&&c.date&&String(c.date)>_lastDt) _lastDt=String(c.date); });
        cumChg+=_leftChgR;
        rows.push({i:'',due:_lastDt,emi:0,paid:0,lateFee:0,intFee:0,bncFee:0,charge:_leftChgR,bal:_bal(),st:'Charge',chargeOnly:true,dueAmt:_leftChgR});
      }
      if(shift) rows.sort(function(a,b){return String(a.due||'').localeCompare(String(b.due||''));});
      var advR=Math.max(0,Math.round(cleared-cumPaid));
      return {rows:rows,emi:emi,n:n,total:total,cleared:cleared,paidCount:paidCount,totalLate:totalLate,totalInt:totalInt,totalBnc:totalBnc,totalChg:totalChg,intCount:intPays.length,intIncome:intIncome,advance:advR,extCount:0};
    }

    /* ---- MONTH-BY-MONTH SIMULATION (the lender's deferral model) ----
       Walk the calendar from disbursement. Each month is exactly ONE row:
        • EMI paid (full/partial)      -> an installment is consumed (Paid / Partial).
        • interest-only paid           -> DEFERRED: interest is income, the EMI moves forward.
        • nothing paid & past grace    -> DEFERRED: only interest + late fee are charged, EMI moves forward.
        • a future month with nothing  -> the next installment falls due here (Upcoming / Due soon).
       So there are always exactly `tenure` EMIs; deferrals simply push them to later months, and the
       tenure visibly extends by the number of deferred months. Once all EMIs are placed, any further
       months accrue interest only until the balance is cleared. */
    var emiPayByMonth={}, intOnlyByMonth={};
    (l.payments||[]).forEach(function(p){ if(!p||p.status!=='Cleared')return; if(_isInt(p)&&!_afterBaseS(p))return;   /* pre-restructure interest belongs to the old plan */ var a=Number(p.amount)||0; if(a<=0)return; var k=_mk(p.date); if(!k)return; if(_isInt(p)) intOnlyByMonth[k]=(intOnlyByMonth[k]||0)+a; else emiPayByMonth[k]=(emiPayByMonth[k]||0)+a; });
    /* Money received BEFORE the first installment falls due — paid on the disbursement day, or an
       advance — belongs to no month the walk below visits, so it used to disappear from the
       schedule entirely and the last balance came out too high. Credit it against the first
       installment instead; the Payments register still shows it on its true date. */
    var _firstKey=_mk(emiDueDate(l,1));
    if(_firstKey){
      var _early=0;
      Object.keys(emiPayByMonth).forEach(function(k){ if(k<_firstKey){ _early+=emiPayByMonth[k]; delete emiPayByMonth[k]; } });
      if(_early>0) emiPayByMonth[_firstKey]=(emiPayByMonth[_firstKey]||0)+_early;
      var _earlyInt=0;
      Object.keys(intOnlyByMonth).forEach(function(k){ if(k<_firstKey){ _earlyInt+=intOnlyByMonth[k]; delete intOnlyByMonth[k]; } });
      if(_earlyInt>0) intOnlyByMonth[_firstKey]=(intOnlyByMonth[_firstKey]||0)+_earlyInt;
    }
    var kk=0, SAFETY=n+480;
    // Phase 1 — place all n EMIs (deferrals push them forward).
    while(emisPlaced<n && kk<SAFETY){
      kk++;
      var dueD=emiDueDate(l,kk); var key=_mk(dueD);
      var io=intOnlyByMonth[key]||0, ep=emiPayByMonth[key]||0;
      var chgM=chgAt(kk,key), lfM=lateAt(kk,key), intM=intAt(kk,key);
      if(io>0){
        /* Servicing the interest defers this month's instalment. A REGULAR payment
           received in the same calendar month used to be dropped entirely by the
           `continue` below -- it never reached the balance, so the schedule's
           closing figure disagreed with l.outstanding. Carry it forward instead:
           it becomes an advance against the instalment this deferral pushes out,
           and `carry` is consumed by both the payment and upcoming branches. */
        if(ep>0.5) carry+=ep;
        intIncome+=io; cumChg+=chgM;
        rows.push(_intRow({i:'',due:dueD,emi:io,paid:io,lateFee:lfM,intFee:intM,bncFee:bncAt(kk,key),charge:chgM,bal:_bal(),st:'Interest',isInt:true,defer:true}));
        continue;
      }
      var future=( _dl(dueD) >= t );
      if(ep>0.5){
        // A payment received this month — it reduces the balance NOW and pays down as many
        // installments as it covers (a lump sum clears several at once), all shown on this row.
        var _carryIn=carry;                    // money carried here from an interest-only month
        var avail=ep+carry; carry=0;
        var firstI=emisPlaced+1, teSum=0, lastShort=0;
        do {
          var te=(emisPlaced+1<n)?emi:Math.max(0,total-emi*(n-1));
          if(te<=0){ emisPlaced++; break; }
          var pay=Math.min(te,avail);
          emisPlaced++; teSum+=te; cumPaid+=pay; avail-=pay; lastShort=te-pay;
          if(pay < te-0.5) break;              // this installment only partly covered → stop here
        } while(emisPlaced<n && avail>0.5);
        carry=Math.max(0,avail);               // anything beyond all installments = advance/overpay
        cumChg+=chgM;
        var covered=emisPlaced-firstI+1, full=(lastShort<=0.5);
        var stp=full?'Paid':'Partial';
        paidCount += full?covered:Math.max(0,covered-1);
        var iLbl=(covered>1)?(firstI+'–'+emisPlaced):String(firstI);
        /* The Paid cell is what was APPLIED on this row. A regular payment made in
           a month that was serviced by interest is carried to here; it reached the
           balance and the shortfall but not this cell, so the Paid column added up
           to less than the "Received" figure printed above it. Anything left
           over once every instalment is covered is not applied here — it is the
           "Advance / unscheduled" figure — so Paid cells + advance = received. */
        rows.push({i:iLbl,due:dueD,emi:teSum,paid:Math.max(0,ep+_carryIn-carry),lateFee:lfM,intFee:intM,bncFee:bncAt(kk,key),charge:chgM,bal:_bal(),st:stp,dueAmt:Math.max(0,Math.round(lastShort)),multi:(covered>1)});
      } else if(future){
        // an upcoming installment (not yet due / within grace); apply any carried advance
        emisPlaced++;
        var te2=(emisPlaced<n)?emi:Math.max(0,total-emi*(n-1));
        var al2=Math.min(te2,carry); carry-=al2; cumPaid+=al2; cumChg+=chgM;
        var st2=(al2>=te2-0.5&&te2>0)?'Paid':(al2>0?'Partial':(dueD&&repDaysBetween(t,dueD)<=7?'Due soon':'Upcoming'));
        if(st2==='Paid') paidCount++;
        rows.push({i:emisPlaced,due:dueD,emi:te2,paid:al2,lateFee:lfM,intFee:intM,bncFee:bncAt(kk,key),charge:chgM,bal:_bal(),st:st2,dueAmt:Math.max(0,te2-al2)});
      } else {
        // missed & past grace → deferral (interest + late fee only), EMI pushed forward
        cumChg+=chgM;
        rows.push({i:'',due:dueD,emi:0,paid:0,lateFee:lfM,intFee:intM,bncFee:bncAt(kk,key),charge:chgM,bal:_bal(),st:'Deferred',defer:true,missed:true,dueAmt:Math.max(0,Math.round(chgM))});
      }
    }
    // Phase 2 — interest-accrual months after the last EMI, up to today / last payment / last charge.
    var horizonKey=todayKey;
    Object.keys(emiPayByMonth).forEach(function(k){ if(k>horizonKey) horizonKey=k; });
    Object.keys(intOnlyByMonth).forEach(function(k){ if(k>horizonKey) horizonKey=k; });
    if(latestChargeKey && latestChargeKey>horizonKey) horizonKey=latestChargeKey;
    while(kk<SAFETY){
      kk++;
      var dD=emiDueDate(l,kk); var mKey=_mk(dD);
      if(mKey && horizonKey && mKey>horizonKey && kk>latestChargeIdx) break;
      var io2=intOnlyByMonth[mKey]||0, ep2=emiPayByMonth[mKey]||0;
      var chg2=chgAt(kk,mKey), lf2=lateAt(kk,mKey), int2=intAt(kk,mKey);
      var owedNow=_bal();
      if(owedNow<=0.5 && !(io2>0) && !(ep2>0) && !(chg2>0)){ if(mKey&&horizonKey&&mKey>=horizonKey&&kk>=latestChargeIdx) break; else continue; }
      if(io2>0){
        /* Same trap as the main loop: a regular payment landing in the same month
           as an interest-only one was skipped by this `continue`, so it never
           reached the balance and the schedule closed above the ledger. Credit it
           here — past tenure there is no later instalment to carry it to. */
        if(ep2>0.5){ cumPaid+=ep2; }
        intIncome+=io2; cumChg+=chg2;
        rows.push(_intRow({i:'',due:dD,emi:io2,paid:io2+(ep2>0.5?ep2:0),lateFee:lf2,intFee:int2,bncFee:bncAt(kk,mKey),charge:chg2,bal:_bal(),st:'Interest',isInt:true,defer:true}));
        extCount++; continue;
      }
      // This month's charge is owed before the money is applied, so a payment can settle fees too.
      cumChg+=chg2;
      var owed2=_bal();
      var got=ep2+carry; var cr=Math.min(got,owed2); carry=Math.max(0,got-owed2);
      cumPaid+=cr;
      var bal2=_bal();
      var st2=bal2<=0.5?'Paid':(ep2>0?'Partial':(chg2>0?'Overdue':(dD&&dD<t?'Overdue':'Upcoming')));
      // No instalment number here — these are accrual months AFTER the last EMI. Numbering them
      // restarted the count on the customer's copy ("…12, 11 ext, 12 ext"), which read as an error.
      rows.push({i:'',due:dD,emi:0,paid:cr,lateFee:lf2,intFee:int2,bncFee:bncAt(kk,mKey),charge:chg2,bal:bal2,st:st2,dueAmt:Math.max(0,Math.round(chg2-ep2)),ext:true,accrual:true});
      extCount++;
      if(mKey&&horizonKey&&mKey>=horizonKey&&kk>=latestChargeIdx) break;
    }
    // Safety: fold any charge that never landed on a row into the final balance so it reconciles.
    var _lostChg=Math.round(totalChg-cumChg);
    /* Both safeties correct the last instalment row AND every interest row
       after it: those later rows carry a balance too, and leaving them at the
       old figure meant the schedule's final line could still disagree with the
       ledger by the amount just folded in. */
    var _foldInto=function(delta){
      for(var z=rows.length-1; z>=0; z--){ if(!rows[z].isInt){ for(var y=z; y<rows.length; y++){ if(rows[y].bal!=null) rows[y].bal=Math.max(0,(Number(rows[y].bal)||0)+delta); } return z; } }
      return -1;
    };
    if(_lostChg>0){ _foldInto(_lostChg); cumChg+=_lostChg; }
    /* The same safety for money. An instalment that was only part-paid is
       passed over, and a later lump that covers the instalments after it can
       leave something in `carry` — an "advance" — while the part-paid one is
       still short. It may be Rs 2 of EMI rounding or several thousand; either
       way it has been received and the ledger has taken it off the balance,
       so the schedule's closing figure must not stand above the ledger's. */
    if(carry>0){
      var _stillOwed=_bal(), _use=Math.min(carry,_stillOwed);
      if(_use>0){
        cumPaid+=_use; carry-=_use;
        var zj=_foldInto(-_use); if(zj>=0) rows[zj].paid=(Number(rows[zj].paid)||0)+_use;
      }
    }
    /* ---- Projected balance on instalments still to come ---------------------
       The balance column is `total payable + charges − money received`, so on a
       row where nothing has been received and no charge falls, it cannot move:
       every future instalment repeated the same figure, which read as a fault
       and told the borrower nothing.
       Those rows now carry a PROJECTION — what the balance becomes if each
       remaining instalment is paid as scheduled — walking down to zero on the
       last row. It is written to `projBal`, never to `bal`, so the actual
       arithmetic is untouched and the schedule still reconciles exactly with
       the outstanding shown everywhere else. Rows that have already happened
       (paid, partial, deferred, interest-serviced, post-tenure accrual) are
       left alone: their balance is history, not a forecast. */
    (function(){
      /* Each forecast is the row's real balance less everything still owed on
         the instalments up to it. Carrying the previous forecast forward
         instead missed money received on a later row, so after a part-payment
         the last instalment did not come down to what is really left. */
      var owedSoFar = 0;
      for(var pi=0; pi<rows.length; pi++){
        var r=rows[pi];
        if(r.isInt || r.missed || r.accrual || r.ext) continue;   // not a forecastable instalment
        if(!r.i) continue;                                        // unnumbered marker rows
        var owed = (r.dueAmt==null) ? 0 : (Number(r.dueAmt)||0);
        if(owed<=0.5) continue;                                   // settled: its balance is history
        owedSoFar += owed;
        r.projBal = Math.max(0, Math.round((Number(r.bal)||0) - owedSoFar));
        r.projected = true;
      }
    })();
    /* Byaj: close on the ledger's own figure.
       The walk above keeps a byaj balance as principal + charges - principal
       returned. The ledger knows two things it does not: money received beyond
       the interest due has settled charges, and interest that had fallen due
       before the principal came back is still owed afterwards. Without them
       this schedule closed Rs 500 above a borrower who had paid his late fee,
       and at nil for one who returned the principal with months of interest
       unserviced. The ledger is the single source of truth, so ask it, and say
       on a line of its own what the difference is. */
    if(l.interestOnly && typeof recomputeLoan==='function'){
      try{
        var _eng=Object.assign({}, l); recomputeLoan(_eng);
        var _engOut=Math.max(0, Math.round(Number(_eng.outstanding)||0));
        var _lastBal=null, _lastDue='';
        for(var q=rows.length-1; q>=0; q--){ if(rows[q].bal!=null){ _lastBal=Number(rows[q].bal)||0; break; } }
        if(_lastBal==null) _lastBal=_bal();
        rows.forEach(function(r){ if(r.due && String(r.due)>_lastDue) _lastDue=String(r.due); });
        var _gap=_engOut-Math.round(_lastBal);
        if(_gap>0.5) rows.push({i:'',due:t,emi:0,paid:0,lateFee:0,intFee:0,bncFee:0,charge:_gap,bal:_engOut,st:'Interest unpaid',chargeOnly:true,dueAmt:_gap});
        else if(_gap<-0.5) rows.push({i:'',due:(_lastDue||t),emi:0,paid:0,lateFee:0,intFee:0,bncFee:0,charge:0,bal:_engOut,st:'Charges settled',chargeOnly:true,dueAmt:0});
      }catch(e){}
    }
    var advance=Math.max(0, Math.round(carry));
    var deferCount=rows.filter(function(r){return r.missed;}).length;
    return {rows:rows,emi:emi,n:n,total:total,cleared:cleared,paidCount:paidCount,totalLate:totalLate,totalInt:totalInt,totalBnc:totalBnc,totalChg:totalChg,intCount:intPays.length,intIncome:intIncome,advance:advance,extCount:extCount,deferCount:deferCount,intExp:_intExp,intShortTotal:intShortTotal};
  }
  /* ---- Instalments already due but not fully received -----------------------
     Shared by the advisory shown before a loan is deleted or closed. Counts only
     NUMBERED instalment rows whose due date has already passed — interest-only
     months, deferral markers and post-tenure accrual rows are not instalments
     and are skipped. dueAmt is the schedule's own "still owed on this row"
     figure, so this can never disagree with what the schedule displays. */
  function emiDueTillToday(l){
    /* emiAmount/intAmount are kept apart so the advisory can itemise them —
       "₹3,400 instalments + ₹800 interest" is far harder for a borrower to
       argue with than a single lump figure. amount/count are the totals. */
    var out={count:0,amount:0,lastDue:'',emiCount:0,emiAmount:0,intCount:0,intAmount:0};
    try{
      if(!l) return out;
      var D=repScheduleData(l), t=todayISO(), sEmi=Number(D.emi)||0;
      (D.rows||[]).forEach(function(r){
        if(r.accrual||r.ext) return;                   // post-tenure accrual, not owed instalments
        if(!r.due || String(r.due)>t) return;          // not due yet
        /* An interest-only month that was under-serviced — ₹2,000 against
           ₹2,400 — leaves real money uncollected just as a short EMI does. */
        if(r.isInt){
          var ishort=Number(r.intShort)||0;
          if(ishort>0.5){ out.intCount++; out.intAmount+=ishort; out.lastDue=r.due; }
          return;
        }
        /* A deferred month is an EMI that should have been collected and was
           moved forward instead. Its row carries emi 0 and no dueAmt, so without
           this branch a borrower who has paid NOTHING would raise no warning at
           all — the exact case the advisory exists for. Charge the month the
           scheduled EMI. No double count: the instalment it was moved into is
           future-dated and excluded by the date test above. */
        if(r.missed){
          if(sEmi>0.5){ out.emiCount++; out.emiAmount+=sEmi; out.lastDue=r.due; }
          return;
        }
        if(!r.i) return;                               // numbered instalments only
        var short=Number(r.dueAmt)||0;
        if(short>0.5){ out.emiCount++; out.emiAmount+=short; out.lastDue=r.due; }
      });
      out.emiAmount=Math.round(out.emiAmount);
      out.intAmount=Math.round(out.intAmount);
      out.amount=out.emiAmount+out.intAmount;
      out.count=out.emiCount+out.intCount;
    }catch(e){}
    return out;
  }
  window.emiDueTillToday=emiDueTillToday;
  /* ---- Gross position to date ----------------------------------------------
     The owner's own test when a borrower asks to close and roll the principal
     into a fresh loan: by month N he should have paid N full EMIs — interest
     AND principal — so whatever he has actually handed over, short of that, is
     still owed.
     Deliberately ignores the deferral machinery. emiDueTillToday() reports the
     schedule's view, where an interest-serviced month legitimately moves its
     EMI forward and only the interest is owed. That view is right for running
     the account, but it is NOT the question being asked at closing time, when
     a deferred EMI is money not yet collected like any other. */
  function dueToDate(l){
    var out={elapsed:0,expected:0,emiExpected:0,charges:0,received:0,outstanding:0};
    try{
      if(!l) return out;
      var t=todayISO();
      /* Nothing is owed at all — say so. Math.round(tpay/n) can make n*emi exceed
         tpay by a rupee or two, so a borrower who has paid the loan off in full
         looked ₹2 short and the No Dues guard refused to print. */
      if((Number(l.outstanding)||0)<=0) return out;
      /* A byaj loan has no instalments (tenure 0), so the loop below produced
         "nothing due" however much principal and accrued interest were owed —
         warnUnpaidEmis then waved it through. Report the real position. */
      if(l.interestOnly){
        /* Report the real months and the real receipts. Hardcoding elapsed:0
           and received:0 made the dialog's own arithmetic contradict itself —
           it printed "Installments to date (0) ... Received to date ₹0" next to
           a "STILL TO PAY" figure, so the owner could not check the number he
           was being asked to override. */
        var _anchor=l.baseDate||l.disb||'';
        var _mo=0;
        if(_anchor){
          var _a=new Date(_anchor+'T00:00:00'), _b=new Date(t+'T00:00:00');
          _mo=(_b.getFullYear()-_a.getFullYear())*12+(_b.getMonth()-_a.getMonth());
          if(_b.getDate()<_a.getDate()) _mo--;
          _mo=Math.max(0,_mo);
        }
        out.elapsed=_mo;
        out.charges=Math.round((l.charges||[])
          .filter(function(c){ return c && (!c.date || String(c.date)<=t); })
          .reduce(function(a,c){ return a+(Number(c.amount)||0); },0));
        /* interest on the principal still owed each month (part-returned principal lowers it) */
        out.emiExpected=(typeof byajInterestDue==='function') ? byajInterestDue(l, _mo) : Math.round(Math.max(0,Number(l.principal)||0)*Math.max(0,Number(l.rate)||0)/100*_mo);
        out.expected=out.emiExpected+out.charges;
        /* Only kind:'principal' repays principal on a byaj loan; everything
           else services interest, which is what is being measured here. */
        out.received=Math.round((l.payments||[])
          .filter(function(p){ return p && p.status==='Cleared' && p.kind!=='principal' && (!p.date || String(p.date)<=t); })
          .reduce(function(a,p){ return a+(Number(p.amount)||0); },0));
        out.outstanding=Math.max(0, out.expected-out.received);
        return out;
      }
      var n=Math.max(0,Math.round(Number(l.tenure)||0));
      var emi=Number(l.emi)||0, k=0;
      /* An interest-only month serviced on an EMI loan pushes every later
         instalment forward by a month — recomputeLoan counts it that way, so
         this must too. Without it the closing advisory said one more instalment
         had fallen due than the ledger did, for every such month. */
      var _base=l.baseDate||'';
      var _sh=(l.payments||[]).filter(function(p){ return p && p.status==='Cleared' && (p.intOnly===true || p.type==='Interest') && (!_base || String(p.date||'')>String(_base)); }).length;
      for(var i=1;i<=n;i++){
        var d=(typeof emiDueDate==='function')?emiDueDate(l,i):'';
        if(d && _sh && typeof repAddMonths==='function') d=repAddMonths(d,_sh);
        if(d && String(d)<=t) k++; else break;        // due dates run in order
      }
      out.elapsed=k;
      out.emiExpected=Math.round(k*emi);
      /* Late fees and bounce charges already levied are money owed just as much
         as an instalment, and `received` below counts every rupee that came in
         — including anything paid against a fee. Leaving charges out of the
         expected side therefore understated the position: a borrower carrying a
         ₹500 bounce fee looked ₹500 better off than he is. Only charges dated on
         or before today count; a charge with no date is treated as already
         levied, which is how the schedule treats it too. This mirrors the
         schedule's own one-pot arithmetic (total + charges − received). */
      out.charges=Math.round((l.charges||[])
        .filter(function(c){ return c && (!c.date || String(c.date)<=t); })
        .reduce(function(a,c){ return a+(Number(c.amount)||0); },0));
      /* Never expect more than the loan is actually worth: rounding the EMI can
         push n*emi a rupee or two past tpay. */
      var totalFwd=(l.baseOut!=null)?Math.max(0,Number(l.baseOut)||0):(Number(l.tpay)||0);
      if(n>0 && totalFwd>0) out.emiExpected=Math.min(out.emiExpected, Math.round(totalFwd));
      out.expected=out.emiExpected+out.charges;
      /* Interest-only payments service the month's interest; they do not pay
         down an instalment, so counting them here masked real arrears. On a
         restructured loan the pre-restructure receipts belong to the old plan
         (paidBase), and counting them again hid arrears on the new one. */
      out.received=Math.round((l.payments||[])
        .filter(function(p){ return p && p.status==='Cleared' && !(p.intOnly===true || p.type==='Interest'); })
        .reduce(function(a,p){ return a+(Number(p.amount)||0); },0));
      if((Number(l.paidBase)||0)>0) out.received=Math.max(0, out.received-Math.round(Number(l.paidBase)||0));
      out.outstanding=Math.max(0, out.expected-out.received);
    }catch(e){}
    return out;
  }
  window.dueToDate=dueToDate;
  /* Two-step on purpose.
     Step 1 is written to be turned around and shown to the borrower who wants
     his loan closed and the principal rolled into a fresh one while instalments
     are still outstanding. It states the position as the system's, has a single
     OK button, and offers no visible way through — so the owner is not the one
     saying no.
     Step 2 is the owner's override, which the borrower never sees coming. The
     function therefore advises firmly but never actually blocks: returning true
     lets the caller proceed.
     `verb` is a gerund phrase, e.g. 'deleting this loan'. */
  function warnUnpaidEmis(l,verb,opts){
    opts = opts || {};   // {heading, reason, single, confirmText}
    /* `single` is for places where a refusal would be nonsense — a default
       notice is ABOUT the arrears, so telling the owner he may not issue one
       because money is owed would be backwards. There it shows the figures
       once, as information, with a plain Continue. */
    var g=dueToDate(l);
    if(!(g.outstanding>0)) return true;
    var d=emiDueTillToday(l);
    var who=((l&&l.name)||'This borrower')+((l&&l.acno)?(' — A/C '+l.acno):'');
    var _pad=function(t){ while(t.length<34) t+=' '; return t; };  // line the three amounts up
    var _body = (opts.heading || '⚠  CANNOT CLOSE — AMOUNT OUTSTANDING')+'\n\n'
      +who+'\n\n'
      +_pad('Installments to date ('+g.elapsed+')')+inr(g.emiExpected)+'\n'
      +(g.charges>0 ? (_pad('Charges levied')+inr(g.charges)+'\n') : '')
      +_pad('Payable to date')+inr(g.expected)+'\n'
      +_pad('Received to date')+inr(g.received)+'\n'
      +_pad('STILL TO PAY')+inr(g.outstanding)+'\n\n'
      +'This covers both interest and principal.'
      +(d.lastDue?('\nLatest unpaid due date: '+fmtDate(d.lastDue)):'')+'\n\n'
      +(opts.reason || ('The full amount due to date must be cleared before this loan can be '
                        +'closed, or its principal carried into a new loan.'));
    if(opts.single) return confirm(_body+'\n\n'+(opts.confirmText || 'Continue?'));
    alert(_body);
    return confirm('Administrator override\n\nThe borrower has been shown the outstanding amount.\n\nProceed with '+verb+' anyway?');
  }
  window.warnUnpaidEmis=warnUnpaidEmis;
  /* A plain-language legend + reconciliation so a customer can understand the schedule at a glance.
     `pr` = print styling (smaller, letterhead colours) vs on-screen styling. */
  function repSchedLegend(D, l, pr){
    var monthInt = (typeof overdueMonthlyInterest==='function') ? overdueMonthlyInterest(l) : 0;
    var cleared = Number(D.cleared)||0, out=Number(l.outstanding)||0;
    var C = pr ? {wrap:'margin-top:9px;font-size:8.8px;line-height:1.38;color:#333;border-top:1px solid #c8a02a;padding-top:6px;',
                  h:'font-weight:700;color:#0b1f4b;font-size:10px;margin:0 0 3px;', b:'#0b1f4b',
                  sum:'margin-top:6px;padding:6px 9px;background:#faf7ef;border:1px solid #efe4c6;border-radius:6px;font-size:9px;'}
                : {wrap:'margin-top:16px;font-size:12.5px;line-height:1.6;color:var(--muted,#475467);',
                  h:'font-weight:700;color:var(--bnavy,#0b1f4b);font-size:13.5px;margin:0 0 6px;', b:'var(--bnavy,#0b1f4b)',
                  sum:'margin-top:10px;padding:10px 13px;background:#faf7ef;border:1px solid #efe4c6;border-radius:9px;font-size:12.5px;color:#3a2f10;'};
    var pt=function(term,desc){ return '<div style="margin:'+(pr?'1px':'2px')+' 0;"><b style="color:'+C.b+';">'+term+'</b> &mdash; '+desc+'</div>'; };
    var body=''
      + (l && l.interestOnly
        ? pt('Monthly interest', 'the byaj of '+inr(D.emi)+' a month on the principal of '+inr(Number(l.principal)||0)+'. There is no fixed number of instalments — the interest is payable every month until the principal is returned, and the principal itself does not reduce.')
        : pt('EMI', 'the fixed monthly instalment of '+inr(D.emi)+'. This loan has '+D.n+' EMIs, '+inr(D.total)+' in all.'))
      + pt('Paid / Partial', 'the instalment for that month was received in full / in part.')
      + pt('Deferred &middot; EMI moved forward', 'nothing was paid that month, so only that month&rsquo;s interest'+(monthInt>0?(' ('+inr(monthInt)+')'):'')+' and a late fee were added, and the instalment was pushed to a later month &mdash; the loan simply takes longer to close.')
      + pt('Upcoming / Due soon', 'an instalment that is still to fall due.')
      + pt('Charges column', 'shows two things for a month: <b>Late fee</b> &mdash; a flat penalty for a missed/late month; and <b>Interest</b> &mdash; that month&rsquo;s byaj on the balance. Both are added to the balance.')
      + pt('Balance', 'the total amount still owed after that month.');
    var sum = '<div style="'+C.sum+'"><b>How the outstanding of '+inr(out)+' is reached:</b><br>'
      + 'Total of '+D.n+' instalments '+inr(D.total)
      + (D.totalLate>0?(' &nbsp;+&nbsp; late fees '+inr(D.totalLate)):'')
      + (D.totalInt>0?(' &nbsp;+&nbsp; overdue interest '+inr(D.totalInt)):'')
      /* Cheque-bounce fees and any other charge were left out of this line, so
         the arithmetic shown to the borrower did not add up to the outstanding
         printed beside it. */
      + (D.totalBnc>0?(' &nbsp;+&nbsp; cheque bounce '+inr(D.totalBnc)):'')
      + (function(){ var o=Math.round((Number(D.totalChg)||0)-(Number(D.totalLate)||0)-(Number(D.totalInt)||0)-(Number(D.totalBnc)||0));
                     return o>0?(' &nbsp;+&nbsp; other charges '+inr(o)):''; })()
      + ' &nbsp;&minus;&nbsp; amount paid '+inr(cleared)
      + ' &nbsp;=&nbsp; <b>Outstanding '+inr(out)+'</b>.'
      + (D.deferCount>0?('<br><span style="opacity:.85;">'+D.deferCount+' month'+(D.deferCount>1?'s were':' was')+' deferred, so the schedule runs beyond the original '+D.n+' months.</span>'):'')
      + '</div>';
    return '<div style="'+C.wrap+'"><div style="'+C.h+'">How to read this schedule</div>'+body+sum+'</div>';
  }
  /* ---- Byaj loans: interest month by month (shared by screen, CSV, print) ---- */
  function _byajSchedMeta(l, B){
    return [['Principal',inr(B.principal)]].concat(B.returned>0?[['Principal returned',inr(B.returned)]]:[],
      [['Monthly interest now',inr(B.monthly)],['Interest due to date',inr(B.dueSum)],['Interest received',inr(B.got)],['Outstanding',inr(Number(l.outstanding)||0)]]);
  }
  function _byajSchedRow(r, td){
    var st=r.prin ? ('Principal returned — '+inr(r.amt)) : (r.st+(r.short>0 && r.late ? (' — '+inr(r.short)+' due') : ''));
    var c=r.prin?'#4338ca':(r.st==='Paid'?'#0b7a4b':(r.st==='Overdue'?'#b42318':(r.st==='Upcoming'?'inherit':'#b26a00')));
    return '<tr><td>'+(r.prin?'&middot;':r.k)+'</td><td>'+fmtDate(r.due)+'</td><td class="'+td+'">'+(r.prin?'&mdash;':inr(r.amt))+'</td><td class="'+td+'">'+(r.prin||!(r.paid>0)?'&mdash;':inr(r.paid))+'</td><td class="'+td+'">'+inr(r.left)+'</td><td style="color:'+c+';font-weight:600;">'+st+'</td></tr>';
  }
  function _byajSchedTable(B, td, cls){
    return '<table class="'+cls+'"><thead><tr><th>#</th><th>Due Date</th><th class="'+td+'">Interest</th><th class="'+td+'">Paid</th><th class="'+td+'">Principal owed</th><th>Status</th></tr></thead><tbody>'+B.rows.map(function(r){ return _byajSchedRow(r,td); }).join('')+'</tbody></table>';
  }
  function repScheduleFill(){
    var l=repScheduleLoan(); var host=$('scBody'); if(!host) return;
    if(!l){ host.innerHTML='<p style="color:var(--grey);">Select a borrower to view their EMI schedule.</p>'; return; }
    var B=(l.interestOnly && typeof byajSchedule==='function') ? byajSchedule(l) : null;
    if(B){
      host.innerHTML='<div style="font-weight:600; margin-bottom:8px;">'+esc(l.name)+' &mdash; A/C '+esc(l.acno||'')+' &middot; interest-only</div>'
        +'<div class="pay-tiles" style="margin-bottom:14px;">'+_byajSchedMeta(l,B).map(function(m){ return repTile(m[0],m[1]); }).join('')+'</div>'
        +'<div class="table-wrap">'+_byajSchedTable(B,'right','data')+'</div>'
        +'<div style="margin-top:8px;font-size:12px;color:var(--muted,#667085);"><i>Interest is payable every month until the principal is returned. The next three months are shown.</i></div>';
      return;
    }
    if(l.interestOnly){ host.innerHTML='<p style="color:var(--grey);">This interest-only loan has no interest rate or disbursement date recorded, so a schedule cannot be generated.</p>'; return; }
    var D=repScheduleData(l);
    if(!D.n){ host.innerHTML='<p style="color:var(--grey);">This loan has no tenure set, so a schedule cannot be generated.</p>'; return; }
    var paidCount=D.paidCount;
    var tiles='<div class="pay-tiles" style="margin-bottom:14px;">'
      +repTile('EMI',inr(D.emi))+repTile('Tenure',D.n+' months')
      +repTile('Total of installments',inr(D.total))
      +(D.totalLate>0?repTile('Late fees',inr(D.totalLate),'bad'):'')
      +(D.totalInt>0?repTile('Overdue interest',inr(D.totalInt),'bad'):'')
      +(D.totalBnc>0?repTile('Cheque bounce',inr(D.totalBnc),'bad'):'')
      +((D.intCount>0)?repTile('Interest serviced',D.intCount+' mo · '+inr(D.intIncome)):'')
      +((D.advance>0)?repTile('Advance / unscheduled',inr(D.advance)):'')
      +((D.extCount>0)?repTile('Beyond tenure',D.extCount+' month'+(D.extCount>1?'s':''),'bad'):'')
      +((D.intShortTotal>0)?repTile('Interest short',inr(D.intShortTotal),'bad'):'')
      +repTile('Paid / scheduled',paidCount+' / '+D.n,'ok')+'</div>';
    var chgCell=function(r){
      if(!(r.charge>0)) return '&mdash;';
      var parts=[];
      if(r.lateFee>0) parts.push('<span style="color:#8a5a00;">Late fee '+inr(r.lateFee)+'</span>');
      if(r.intFee>0) parts.push('<span style="color:#3f3d8f;">Interest '+inr(r.intFee)+'</span>');
      if(r.bncFee>0) parts.push('<span style="color:#9b2c2c;">Cheque bounce '+inr(r.bncFee)+'</span>');
      /* Anything left really is uncategorised — a Foreclosure charge, say.
         Cheque bounce used to land here and read as "Other", which told the
         borrower nothing about what he was being charged for. */
      var extra=(r.charge-(r.lateFee||0)-(r.intFee||0)-(r.bncFee||0)); if(extra>0.5) parts.push('Other charge '+inr(extra));
      return '<span style="font-size:11.5px;line-height:1.35;">'+parts.join('<br>')+'</span>';
    };
    var body=D.rows.map(function(r){
      if(r.isInt){
        /* EMI column = interest DUE for the month, Paid = what actually came in. These used to be
           the same number, so a short month looked settled. When short, say so in the status. */
        var iDue=(r.intExp>0)?r.intExp:r.emi;
        var iSt=(r.intShort>0)
          ? '<span style="color:#b26a00;font-weight:600;white-space:nowrap;">Interest part-paid &middot; '+inr(r.intShort)+' short</span>'
          : '<span style="color:#4338ca;font-weight:600;">Interest paid &middot; EMI deferred</span>';
        return '<tr'+(r.intShort>0?' style="background:#fff7ed;"':'')+'><td>·</td><td>'+(r.due?fmtDate(r.due):'&mdash;')+'</td><td class="right">'+inr(iDue)+'</td><td class="right">'+inr(r.paid)+'</td><td class="right">'+(r.charge>0?chgCell(r):'&mdash;')+'</td><td class="right" style="color:#9aa3b2;">'+inr(r.bal)+'</td><td>'+iSt+'</td></tr>';
      }
      if(r.missed) return '<tr style="background:#fff7ed;"><td>·</td><td>'+(r.due?fmtDate(r.due):'&mdash;')+'</td><td class="right">&mdash;</td><td class="right">&mdash;</td><td class="right" style="color:'+(r.charge>0?'#b26a00':'inherit')+';">'+chgCell(r)+'</td><td class="right">'+inr(r.bal)+'</td><td style="color:#b26a00;font-weight:600;white-space:nowrap;">Deferred &middot; EMI moved forward</td></tr>';
      var stTxt=r.st+(((r.st==='Partial'||r.st==='Overdue') && r.dueAmt>0)?(' &middot; <span style="font-weight:600;">'+inr(r.dueAmt)+' due</span>'):'');
      var numCell=r.ext?'<span style="font-size:10px;color:#b26a00;font-weight:600;">ext</span>':r.i;
      var rowStyle=r.ext?' style="background:#fbf6e8;"':'';
      // projected rows show the forecast balance in muted italics, so it can never
      // be read as money actually received
      var balCell = (r.projected && r.projBal!=null)
        ? '<td class="right" style="color:#9aa3b2;font-style:italic;">'+inr(r.projBal)+'</td>'
        : '<td class="right">'+inr(r.bal)+'</td>';
      return '<tr'+rowStyle+'><td>'+numCell+'</td><td>'+(r.due?fmtDate(r.due):'&mdash;')+'</td><td class="right">'+(r.emi>0?inr(r.emi):'&mdash;')+'</td><td class="right">'+(r.paid>0?inr(r.paid):'&mdash;')+'</td><td class="right" style="color:'+(r.charge>0?'#b26a00':'inherit')+';">'+chgCell(r)+'</td>'+balCell+'<td style="color:'+repStColor(r.st)+';font-weight:600;white-space:nowrap;">'+stTxt+'</td></tr>';
    }).join('');
    var extNote=repSchedLegend(D,l,false);
    var coName=(l.gname||l.coborrower||'').toString().trim();
    var coLine=coName?('<div style="font-size:12.5px;color:var(--muted,#64748b);margin:-4px 0 8px;">Co-applicant / Guarantor: <b style="color:var(--bnavy,#0b1f4b);">'+esc(coName)+'</b></div>'):'';
    host.innerHTML = '<div style="font-weight:600; margin-bottom:8px;">'+esc(l.name)+' &mdash; A/C '+esc(l.acno||'')+'</div>'+coLine+tiles
      +'<div class="table-wrap"><table class="data"><thead><tr><th>#</th><th>Due Date</th>'
      +'<th class="right">EMI</th><th class="right">Paid</th><th class="right">Charges</th><th class="right">Balance After</th><th>Status</th></tr></thead><tbody>'+body+'</tbody></table></div>'+(((D.rows||[]).some(function(r){return r.projected;}))  ? '<div style="margin-top:8px;font-size:12px;color:var(--muted,#667085);"><i>Balances in grey italics are projections \u2014 what the balance becomes if each remaining installment is paid as scheduled. Every other figure is the actual outstanding.</i></div>'  : '')+extNote;
  }
  function repScheduleCSV(){
    var l=repScheduleLoan(); if(!l){ toast('Select a borrower first'); return; }
    var B=(l.interestOnly && typeof byajSchedule==='function') ? byajSchedule(l) : null;
    if(B){ repCSV('Interest_Schedule_'+(l.acno||l.name||'loan')+'.csv', ['Month','Due Date','Interest','Paid','Principal Owed','Status'], B.rows.map(function(r){ return [r.prin?'':r.k, fmtDate(r.due), r.prin?'':r.amt, r.prin?'':r.paid, r.left, r.prin?('Principal returned '+r.amt):r.st]; })); return; }
    var D=repScheduleData(l); if(!D.n){ toast('No tenure set'); return; }
    var data=D.rows.map(r=>[r.isInt?'·':(r.ext?'ext':r.i),fmtDate(r.due),(r.isInt&&r.intExp>0?r.intExp:r.emi),(r.isInt?r.paid:r.paid),(r.isInt?0:(r.lateFee||0)),(r.isInt?0:(r.intFee||0)),(r.isInt?0:(r.bncFee||0)),(r.isInt?(r.intShort>0?r.intShort:'—'):(r.dueAmt||0)),(r.isInt?'—':((r.projected&&r.projBal!=null)?r.projBal:r.bal)),r.isInt?(r.intShort>0?'Interest part-paid':'Interest paid'):r.st]);
    repCSV('EMI_Schedule_'+(l.acno||l.name||'loan')+'.csv', ['Installment','Due Date','EMI','Paid','Late Fee','Overdue Interest','Cheque Bounce','Due','Balance After (future = projected)','Status'], data);
  }
  function repSchedulePrint(){
    var l=repScheduleLoan(); if(!l){ toast('Select a borrower first'); return; }
    var B=(l.interestOnly && typeof byajSchedule==='function') ? byajSchedule(l) : null;
    if(B){ printReport('Interest Schedule', l.name+'  (A/C '+(l.acno||'')+')', _byajSchedMeta(l,B), _byajSchedTable(B,'r','sched-tbl')+'<p style="font-size:11px;margin-top:8px;">Interest is payable every month until the principal is returned. The next three months are shown.</p>', _docFileName(l.name,l.acno,'Interest_Schedule')); return; }
    var D=repScheduleData(l); if(!D.n){ toast('No tenure set'); return; }
    var _chg=function(r){ var parts=[]; if(r.lateFee>0) parts.push('Late fee '+inr(r.lateFee)); if(r.intFee>0) parts.push('Interest '+inr(r.intFee)); if(r.bncFee>0) parts.push('Cheque bounce '+inr(r.bncFee)); var extra=(Number(r.charge)||0)-(Number(r.lateFee)||0)-(Number(r.intFee)||0)-(Number(r.bncFee)||0); if(extra>0.5) parts.push('Other charge '+inr(extra)); return parts.length?parts.join('<br>'):'&mdash;'; };
    var t='<table class="sched-tbl"><thead><tr><th>#</th><th>Due Date</th><th class="r">EMI</th><th class="r">Paid</th><th class="r">Charges (late fee / interest)</th><th class="r">Balance</th><th>Status</th></tr></thead><tbody>'
      + D.rows.map(function(r){
          if(r.isInt) return '<tr class="r-int"><td>&middot;</td><td>'+(r.due?fmtDate(r.due):'-')+'</td><td class="r">'+((r.intShort>0&&r.intExp>0)?inr(r.intExp):'&mdash;')+'</td><td class="r">'+inr(r.paid)+'</td><td class="r">'+_chg(r)+'</td><td class="r">'+inr(r.bal)+'</td><td>'+(r.intShort>0?('Interest part-paid ('+inr(r.intShort)+' short)'):'Interest paid (EMI deferred)')+'</td></tr>';
          if(r.missed) return '<tr class="r-def"><td>&middot;</td><td>'+(r.due?fmtDate(r.due):'-')+'</td><td class="r">&mdash;</td><td class="r">&mdash;</td><td class="r">'+_chg(r)+'</td><td class="r">'+inr(r.bal)+'</td><td>Deferred (moved forward)</td></tr>';
          var stx=r.st+((r.dueAmt>0&&(r.st==="Partial"||r.st==="Overdue"))?(' — '+inr(r.dueAmt)+' due'):'');
          var cls=(r.st==='Paid')?'r-paid':((r.st==='Overdue')?'r-od':'');
          return '<tr'+(cls?(' class="'+cls+'"'):'')+'><td>'+r.i+(r.ext?'e':'')+'</td><td>'+(r.due?fmtDate(r.due):'-')+'</td><td class="r">'+(r.emi>0?inr(r.emi):'-')+'</td><td class="r">'+(r.paid>0?inr(r.paid):'-')+'</td><td class="r">'+_chg(r)+'</td><td class="r"'+((r.projected&&r.projBal!=null)?' style="color:#777;font-style:italic;"':'')+'>'+inr((r.projected&&r.projBal!=null)?r.projBal:r.bal)+'</td><td>'+stx+'</td></tr>'; }).join('')
      + '</tbody></table>';
    // Fit everything on ONE page: shrink the table's type & row padding as the number of rows grows.
    var nRows=D.rows.length;
    var fs, pad;
    if(nRows<=16){ fs='11px'; pad='5px 9px'; }
    else if(nRows<=24){ fs='9.6px'; pad='3px 8px'; }
    else if(nRows<=34){ fs='8.4px'; pad='2.5px 7px'; }
    else if(nRows<=46){ fs='7.4px'; pad='2px 6px'; }
    else { fs='6.4px'; pad='1.5px 5px'; }
    var fit='<style>#reportPrint .sched-tbl{table-layout:fixed;width:100%;border-collapse:collapse;}'
      +'#reportPrint .sched-tbl th,#reportPrint .sched-tbl td{font-size:'+fs+'!important;padding:'+pad+'!important;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}'
      +'#reportPrint .sched-tbl tbody tr:nth-child(even){background:#faf7ef;}'
      +'#reportPrint .sched-tbl tr.r-def td{color:#8a6d1f;background:#fbf4e0;font-style:italic;}'
      +'#reportPrint .sched-tbl tr.r-int td{color:#3f3d8f;background:#eef0fb;}'
      +'#reportPrint .sched-tbl tr.r-paid td:last-child{color:#0b7a4b;font-weight:600;}'
      +'#reportPrint .sched-tbl tr.r-od td:last-child{color:#b42318;font-weight:600;}'
      +'#reportPrint .sched-tbl td:nth-child(1),#reportPrint .sched-tbl th:nth-child(1){width:6%;}'
      +'#reportPrint .sched-tbl td:nth-child(2),#reportPrint .sched-tbl th:nth-child(2){width:13%;}'
      +'#reportPrint .sched-tbl td:nth-child(3),#reportPrint .sched-tbl th:nth-child(3){width:13%;}'
      +'#reportPrint .sched-tbl td:nth-child(4),#reportPrint .sched-tbl th:nth-child(4){width:13%;}'
      +'#reportPrint .sched-tbl td:nth-child(5),#reportPrint .sched-tbl th:nth-child(5){width:18%;white-space:normal;}'
      +'#reportPrint .sched-tbl td:nth-child(6),#reportPrint .sched-tbl th:nth-child(6){width:14%;}'
      +'#reportPrint .sched-tbl td:nth-child(7),#reportPrint .sched-tbl th:nth-child(7){width:23%;white-space:normal;}'
      +'@page{size:A4 portrait;margin:0;}</style>';
    var paidCount=D.paidCount;
    var coName=(l.gname||l.coborrower||'').toString().trim();
    var meta=[];
    if(coName) meta.push(['Co-applicant / Guarantor',coName]);
    meta.push(['EMI',inr(D.emi)],['Tenure',D.n+' months'],['Total of installments',inr(D.total)],['Paid / scheduled',paidCount+' / '+D.n]);
    if(D.totalLate>0) meta.push(['Late fees',inr(D.totalLate)]);
    if(D.totalInt>0) meta.push(['Overdue interest',inr(D.totalInt)]);
    if(D.totalBnc>0) meta.push(['Cheque bounce',inr(D.totalBnc)]);
    if(D.extCount>0) meta.push(['Beyond tenure',D.extCount+' mo']);
    meta.push(['Outstanding',inr(Number(l.outstanding)||0)]);
    printReport('EMI Schedule', l.name+'  (A/C '+(l.acno||'')+')', meta, fit+t+repSchedLegend(D,l,true), _docFileName(l.name,l.acno,'EMI_Schedule'));
  }

