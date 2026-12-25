/* ===== Document download (custom filename) + WhatsApp ===== */
  function _docClean(x){ return String(x||'').trim().replace(/[^\w\u00C0-\u017F -]/g,'').replace(/\s+/g,'_'); }
  function _docFileName(name, acc, type){ var p=[_docClean(name),_docClean(acc),_docClean(type)].filter(Boolean); return (p.join('_')||'Document'); }
  /* Print a document held in an iframe under the document's OWN title. The
     "Save as PDF" dialog names the file after the app window's title, so an
     invoice or receipt printed from a frame was saved as
     "Shivam Enterprises Loan Management System.pdf" instead of the customer. */
  function printFrameWin(w){
    if(!w) return;
    var old=document.title, t='';
    try{ t=(w.document && w.document.title) || ''; }catch(e){}
    if(t) document.title=t;
    if(window.nativePrintFrame && window.nativePrintFrame(w)){ setTimeout(function(){ try{ document.title=old; }catch(e){} }, 1500); return; }   /* Android phone app */
    try{ w.focus(); w.print(); }catch(e){}
    setTimeout(function(){ try{ document.title=old; }catch(e){} }, 1500);
  }
  window.printFrameWin=printFrameWin;
  function _printAs(name, acc, type, printFn){ var old=document.title; document.title=_docFileName(name,acc,type); try{ printFn(); }catch(e){} setTimeout(function(){ document.title=old; }, 2000); }
  function _waDoc(phone, name, acc, typeLabel){ var p=String(phone||'').replace(/\D/g,''); if(p.length===10) p='91'+p; else if(p.length===11&&p[0]==='0') p='91'+p.slice(1); if(!p){ toast('No phone number for this customer - open the loan to add one'); return; } var msg='Namaste '+(name||'')+', please find your '+(typeLabel||'document')+(acc?(' for account '+acc):'')+' attached.\n\n- Shivam Enterprises'; window.open('https://wa.me/'+p+'?text='+encodeURIComponent(msg), '_blank'); toast('WhatsApp opened - attach the saved PDF and send'); }
  function _certLoan(){ return loans.find(function(x){return x.id===(($('loadLoan')||{}).value);}); }
  function _propLoan(){ return loans.find(function(x){return x.id===(($('loadProp')||{}).value);}); }
  function dlHP(){ var l=(typeof lastDocLoan!=='undefined'&&lastDocLoan)?lastDocLoan:null; _printAs(l?l.name:'', l?l.acno:'', 'Loan_Documents', printHPAll); }
  function waHP(){ var l=(typeof lastDocLoan!=='undefined'&&lastDocLoan)?lastDocLoan:null; _waDoc(l?l.phone:'', l?l.name:'', l?l.acno:'', 'Loan Documents'); }
  window.dlHP=dlHP; window.waHP=waHP;
  /* ===== Repayment Schedule (paid + projected, combined) ===== */
(function(){
  var L=null;
  /* Month arithmetic MUST clamp to month-end (Jan 31 + 1 month = Feb 28, not Mar 3).
     This previously used raw Date rollover, so the printed schedule disagreed with the
     EMI table (which uses repAddMonths) for any loan disbursed on the 29th–31st. */
  function addMonths(iso, n){ var s=repAddMonths(iso||todayISO(), n); var p=s.split('-'); return new Date(+p[0], +p[1]-1, +p[2]); }
  function fmt(d){ return d.toLocaleDateString('en-IN',{day:'2-digit',month:'short',year:'numeric'}); }
  function rupee(n){ return '₹'+(Math.round(n)).toLocaleString('en-IN'); }
  var SCHED_MAX_ROWS=600; /* 50 years — hard cap so a tiny EMI on a big balance can't generate a million rows */
  function build(l){
    /* byaj: interest month by month, not EMIs that pay the principal off */
    var _by=(l && l.interestOnly && typeof byajSchedule==='function') ? byajSchedule(l) : null;
    if(_by){
      var _e=Object.assign({}, l); try{ recomputeLoan(_e); }catch(e){}
      return { l:l, byaj:_by, rows:_by.rows, months:0, emi:_by.monthly, totalPayable:_by.principal, paidSum:_by.got, remaining:Math.max(0,Math.round(Number(_e.outstanding)||0)), charges:0, paidCount:0, capped:false, intCount:0, intIncome:_by.got };
    }
    var emi=Number(l.emi)||0, tpay=Number(l.tpay)||0;
    // Processing/deductions don't reduce what's owed. After a restructure, the schedule runs forward
    // from the new baseline (baseOut over the remaining months) instead of re-deriving from old payments.
    var totalPayable=(l.baseOut!=null)?Math.max(0,Number(l.baseOut)):Math.max(0, tpay);
    var months = emi>0 ? Math.max(1, Math.ceil(totalPayable/emi)) : (Number(l.tenure)||0);
    // Interest-only loans (tenure 0, no amortising EMI): show one balloon row for the full
    // balance rather than silently rendering an empty schedule.
    if(months<=0 && totalPayable>0) months=1;
    var capped=false;
    if(months>SCHED_MAX_ROWS){ months=SCHED_MAX_ROWS; capped=true; }
    var start = l.baseDate || l.disb || l.due || todayISO();
    /* pool of actual payments (date-sorted) to allocate against installments; after restructure only
       payments made AFTER the baseline date count toward the forward schedule */
    var baseD=l.baseDate||'';
    var _isInt=function(p){ if(!p) return false;
    /* byaj: only kind:'principal' repays principal; everything else is
       interest. Without this an untagged byaj interest payment was shown
       as an EMI paid and the modal schedule disagreed with the ledger. */
    if(l && l.interestOnly) return p.kind!=='principal';
    return (p.intOnly===true || p.type==='Interest'); };
    /* Only CLEARED money counts. Without the status check a pending or bounced
       cheque was pooled like cash and ticked instalments as paid on the modal
       schedule and the Welcome Letter — money that never arrived. */
    var allPays=(l.payments||[]).slice().filter(function(p){return p && p.status==='Cleared' && Number(p.amount)>0 && (!baseD || (p.date||'')>baseD);}).sort(function(a,b){return (a.date||'').localeCompare(b.date||'');});
    // Interest-only months service the interest and push the schedule forward — they are shown
    // as their own rows and are NOT used to cover EMIs (they don't reduce principal).
    var intPays=allPays.filter(_isInt);
    var pays=allPays.filter(function(p){return !_isInt(p);});
    var shift=intPays.length, intIncome=intPays.reduce(function(a,p){return a+(Number(p.amount)||0);},0);
    var pool=pays.map(function(p){return {amt:Number(p.amount)||0, date:p.date};});
    var pi=0, carry=0, rows=[], bal=totalPayable, paidCount=0, paidSum=0;
    for(var i=1;i<=months;i++){
      /* Ask the engine for the date, so an EMI day set on the loan moves this
         schedule (and the Welcome Letter built from it) with everything else. */
      var _dIso=(typeof emiDueDate==='function' && (l.baseDate||l.disb)) ? emiDueDate(l, i) : '';
      var due = _dIso ? addMonths(_dIso, shift) : addMonths(start, i + shift);
      var thisEmi = (i===months) ? Math.max(0, totalPayable - emi*(months-1)) : emi;
      if(thisEmi<=0) thisEmi=emi;
      /* try to cover thisEmi from the payment pool */
      var need=thisEmi, covered=0, payDate='';
      while(need>0.5 && (pi<pool.length || carry>0.5)){
        if(carry<=0.5){ carry=pool[pi].amt; payDate=pool[pi].date; pi++; }
        var take=Math.min(carry, need); carry-=take; need-=take; covered+=take;
        if(!payDate && pi>0) payDate=pool[pi-1].date;
      }
      var status, cls;
      if(covered>=thisEmi-0.5){ status='✓ Paid'; cls='pd'; paidCount++; paidSum+=thisEmi; }
      else if(covered>0){ status='Part ('+rupee(covered)+')'; cls='pt'; paidSum+=covered; }
      else { status='Due'; cls='dueb'; }
      bal=Math.max(0, bal-thisEmi);
      rows.push({i:i, _d:due.getTime(), due:fmt(due), emi:thisEmi, bal:bal, status:status, cls:cls, payDate:payDate&&cls==='pd'?fmt(new Date(payDate)):''});
    }
    // Interest-only months shown as their own rows, interleaved by date (no principal, no balance change).
    intPays.forEach(function(p){ var dd=new Date(p.date); rows.push({i:'', _d:dd.getTime(), due:fmt(dd), emi:Number(p.amount)||0, bal:null, status:'Interest paid', cls:'int', payDate:'', isInt:true}); });
    rows.sort(function(a,b){ return (a._d||0)-(b._d||0); });
    /* The ledger's outstanding is `total + charges - paid`, so a schedule that
       left the charges out told the borrower he owed less than the app did.
       A restructure folds the charges into baseOut, so they are only added for
       a loan still on its original plan. */
    var _chgOwed=(l.baseOut!=null) ? 0
      : (Array.isArray(l.charges)?l.charges:[]).reduce(function(a,c){return a+(c?(Number(c.amount)||0):0);},0);
    /* `paidSum` is only the money that landed on an instalment. Anything
       received beyond the instalments — the extra Rs 500 a borrower hands over
       with his last EMI to settle a late fee — never reaches a row, so
       subtracting paidSum alone left that Rs 500 showing as "Remaining" on a
       loan the ledger had closed. Remaining is what the ledger says:
       payable + charges - everything received against this plan. */
    var _recvAll=pays.reduce(function(a,p){ return a+(Number(p.amount)||0); },0);
    var remaining=Math.max(0, totalPayable + _chgOwed - Math.max(paidSum, _recvAll));
    /* A byaj loan's balance has rules this allocation does not model — charges
       settled out of receipts beyond the interest due, interest still owed
       after the principal is returned — so take the ledger's own figure. */
    if(l.interestOnly && typeof recomputeLoan==='function'){
      try{ var _eng=Object.assign({}, l); recomputeLoan(_eng); remaining=Math.max(0, Math.round(Number(_eng.outstanding)||0)); }catch(e){}
    }
    return {l:l, rows:rows, months:months, emi:emi, totalPayable:totalPayable, paidSum:paidSum, remaining:remaining, charges:_chgOwed, paidCount:paidCount, capped:capped, intCount:shift, intIncome:intIncome};
  }
  function _byDate(iso){ return fmt(new Date(String(iso).slice(0,10)+'T00:00:00')); }
  function tableHTML(d, forPrint){
    if(d.byaj){
      var _r=function(v){ return '<td style="text-align:right;">'+v+'</td>'; };
      return '<table class="sched"><thead><tr><th>#</th><th>Due date</th><th>Interest</th><th>Principal owed</th><th>Status</th></tr></thead><tbody>'
        +d.byaj.rows.map(function(x){
          if(x.prin) return '<tr><td>·</td><td>'+_byDate(x.due)+'</td>'+_r('—')+_r(rupee(x.left))+'<td style="color:#4338ca;font-weight:600;">Principal returned '+rupee(x.amt)+'</td></tr>';
          var c=x.st==='Paid'?'#0b7a4b':(x.st==='Overdue'?'#b42318':(x.st==='Upcoming'?'#444':'#b26a00'));
          return '<tr><td>'+x.k+'</td><td>'+_byDate(x.due)+'</td>'+_r(rupee(x.amt))+_r(rupee(x.left))+'<td style="color:'+c+';font-weight:600;">'+x.st+(x.st==='Part-paid'?(' ('+rupee(x.paid)+')'):'')+'</td></tr>';
        }).join('')+'</tbody></table>';
    }
    var r=d.rows.map(function(x){
      if(x.isInt){ return '<tr><td>·</td><td>'+x.due+'</td><td style="text-align:right;">'+rupee(x.emi)+'</td><td style="text-align:right;color:#9aa3b2;">—</td><td style="color:#4338ca;font-weight:600;">Interest paid</td></tr>'; }
      var color = x.cls==='pd'?'#0b7a4b':(x.cls==='pt'?'#b26a00':'#444');
      return '<tr><td>'+x.i+'</td><td>'+x.due+'</td><td style="text-align:right;">'+rupee(x.emi)+'</td><td style="text-align:right;">'+rupee(x.bal)+'</td><td style="color:'+color+';font-weight:600;">'+x.status+(x.payDate?' · '+x.payDate:'')+'</td></tr>';
    }).join('');
    return '<table class="sched"><thead><tr><th>#</th><th>Due date</th><th>EMI</th><th>Balance</th><th>Status</th></tr></thead><tbody>'+r+'</tbody></table>';
  }
  function summaryHTML(d){
    if(d.byaj){
      var _l=function(k,v){ return '<div class="rs-row"><span>'+k+'</span><span style="font-weight:700;">'+v+'</span></div>'; };
      return _l('Principal', rupee(d.byaj.principal))+(d.byaj.returned>0?_l('Principal returned', rupee(d.byaj.returned)):'')
        +_l('Monthly interest', rupee(d.byaj.monthly)+' (on the principal still owed)')
        +_l('Interest due to date', rupee(d.byaj.dueSum))+_l('Interest received', rupee(d.byaj.got))+_l('Outstanding', rupee(d.remaining));
    }
    return '<div class="rs-row"><span>Total payable</span><span>'+rupee(d.totalPayable)+'</span></div>'+
           '<div class="rs-row"><span>Paid so far</span><span style="color:#0b7a4b;font-weight:700;">'+rupee(d.paidSum)+' ('+d.paidCount+' EMIs)</span></div>'+
           ((d.intCount>0)?'<div class="rs-row"><span>Interest-only months serviced</span><span style="color:#4338ca;font-weight:700;">'+d.intCount+' · '+rupee(d.intIncome)+'</span></div>':'')+
           '<div class="rs-row"><span>Remaining</span><span style="font-weight:700;">'+rupee(d.remaining)+'</span></div>'+
           '<div class="rs-row"><span>EMI</span><span>'+rupee(d.emi)+' × '+d.months+' months'+((d.intCount>0)?(' (+'+d.intCount+' interest month'+(d.intCount>1?'s':'')+')'):'')+'</span></div>';
  }
  window.openSchedule=function(id){
    L=loans.find(function(x){return x.id===id;}); if(!L){ toast('Loan not found'); return; }
    var d=build(L); window._schedData=d;
    var _capNote = d.capped ? '<div style="background:#fff7e6;border:1px solid #e7c766;color:#8a6d1a;border-radius:8px;padding:8px 12px;margin-bottom:10px;font-size:12.5px;">This schedule is unusually long and has been capped at '+d.months+' installments (~50 years). Please double-check the EMI against the balance — a very small EMI on a large balance can produce a schedule like this.</div>' : '';
    $('schedBody').innerHTML='<div style="background:var(--field,#f2f5fa);border:1px solid var(--line);border-radius:10px;padding:12px 14px;margin-bottom:12px;font-size:13px;"><b>'+esc(L.name||'')+'</b> &nbsp;·&nbsp; '+esc(L.acno||'')+summaryHTML(d)+'</div>'+_capNote+
      '<style>table.sched{width:100%;border-collapse:collapse;font-size:12.5px;}table.sched th,table.sched td{border:1px solid var(--line);padding:5px 8px;}table.sched th{background:var(--navy,#0b1f4b);color:#fff;text-align:left;}</style>'+tableHTML(d);
    $('schedOverlay').classList.add('show');
  };
  window.closeSchedule=function(){ $('schedOverlay').classList.remove('show'); };
  /* expose the schedule builder so the Welcome Letter shows the exact same EMI plan */
  try{ window._schedBuild=build; }catch(e){}
  function docHTML(d){
    var l=d.l;
    var rows=d.rows.map(function(x){ if(x.isInt){ return '<tr><td>·</td><td>'+x.due+'</td><td style="text-align:right;">₹'+Math.round(x.emi).toLocaleString('en-IN')+'</td><td style="text-align:right;color:#888;">—</td><td style="color:#4338ca;">Interest paid</td></tr>'; } var c=x.cls==='pd'?'#0b7a4b':(x.cls==='pt'?'#b26a00':'#333'); return '<tr><td>'+x.i+'</td><td>'+x.due+'</td><td style="text-align:right;">₹'+Math.round(x.emi).toLocaleString('en-IN')+'</td><td style="text-align:right;">₹'+Math.round(x.bal).toLocaleString('en-IN')+'</td><td style="color:'+c+';">'+x.status+(x.payDate?' · '+x.payDate:'')+'</td></tr>'; }).join('');
    return '<!DOCTYPE html><html><head><meta charset="utf-8"><title>'+_docFileName(l.name,l.acno,'Repayment_Schedule')+'</title><style>'+
      (typeof docBrandCSS==='function'?docBrandCSS():'')+
      'body{font-family:-apple-system,BlinkMacSystemFont,"SF Pro Text","Inter","Segoe UI",Roboto,Helvetica,Arial,sans-serif;color:#141414;margin:32px;line-height:1.6;}'+
      '.name{font-size:24px;font-weight:bold;letter-spacing:1px;text-align:center;color:#0b1f4b;}'+
      '.addr{text-align:center;font-size:11px;color:#444;margin:4px 0 2px;}.rule{border-bottom:2px solid #c8a02a;margin:8px 0 18px;}'+
      'h2{text-align:center;font-size:16px;margin:14px 0;text-decoration:underline;letter-spacing:.5px;}.meta{font-size:12.5px;margin:6px 0;}.meta b{color:#0b1f4b;}'+
      'table{width:100%;border-collapse:collapse;margin-top:12px;font-size:12px;}th,td{border:1px solid #bbb;padding:6px 10px;}th{background:#0b1f4b;color:#fff;text-align:left;}'+
      '.sumbox{border:1px solid #c8a02a;border-radius:6px;padding:8px 12px;margin:10px 0;font-size:12px;background:#fffdf5;}'+
      '.foot{margin-top:22px;font-size:11px;color:#555;font-style:italic;text-align:center;border-top:1px solid #c8a02a;padding-top:6px;}'+
      '</style></head><body>'+
      (typeof docBrandHTML==='function'?docBrandHTML(false):'')+
      '<div class="name">'+esc(FIRM().name)+'</div><div class="addr">'+esc(firmAddrLine())+'<br>'+esc(firmRegLine())+'</div><div class="rule"></div>'+
      '<h2>Loan Repayment Schedule</h2>'+
      '<div class="meta"><b>Borrower:</b> '+(l.name||'')+'</div><div class="meta"><b>Loan A/c:</b> '+(l.acno||'')+'</div><div class="meta"><b>As on:</b> '+new Date().toLocaleDateString('en-IN',{day:'2-digit',month:'long',year:'numeric'})+'</div>'+
      '<div class="sumbox"><b>Total payable:</b> ₹'+Math.round(d.totalPayable).toLocaleString('en-IN')+(d.charges>0?(' &nbsp;|&nbsp; <b>Charges:</b> ₹'+Math.round(d.charges).toLocaleString('en-IN')):'')+' &nbsp;|&nbsp; <b>Paid:</b> ₹'+Math.round(d.paidSum).toLocaleString('en-IN')+' ('+d.paidCount+' EMIs) &nbsp;|&nbsp; <b>Remaining:</b> ₹'+Math.round(d.remaining).toLocaleString('en-IN')+' &nbsp;|&nbsp; <b>EMI:</b> ₹'+Math.round(d.emi).toLocaleString('en-IN')+'</div>'+
      '<table><thead><tr><th>#</th><th>Due date</th><th>EMI</th><th>Balance</th><th>Status</th></tr></thead><tbody>'+rows+'</tbody></table>'+
      '<div class="foot">This is a computer-generated repayment schedule. For Shivam Enterprises.</div></body></html>';
  }
  window.printScheduleDoc=function(){ var d=window._schedData; if(!d) return; var html=docHTML(d);
    var f=document.createElement('iframe'); f.style.position='fixed'; f.style.right='0'; f.style.bottom='0'; f.style.width='0'; f.style.height='0'; f.style.border='0'; document.body.appendChild(f);
    var doc=f.contentWindow.document; doc.open(); doc.write(html); doc.close();
    setTimeout(function(){ printFrameWin(f.contentWindow); setTimeout(function(){ f.remove(); },1500); },350);
  };

  /* ===== Default / Demand Notices ===== */
  function _dnIso(){ return todayISO(); } /* local time, not UTC — keeps notice dates consistent with the rest of the app */
  function _dnDays(dueISO, tISO){ if(!dueISO) return 0; var a=new Date(tISO), b=new Date(dueISO); return Math.floor((a-b)/86400000); }
  function _dnAddDays(iso,n){ var d=new Date(iso); d.setDate(d.getDate()+(Number(n)||0)); return d.toISOString().slice(0,10); }
  function _dnShort(iso){ if(!iso) return '—'; var p=String(iso).split('-'); return p.length===3?(p[2]+'-'+p[1]+'-'+p[0].slice(2)):iso; }
  function _dnLong(iso){ if(!iso) return '—'; try{ return new Date(iso).toLocaleDateString(window._dnLang==='hi'?'hi-IN':'en-IN',{day:'2-digit',month:'long',year:'numeric'}); }catch(e){ return _dnShort(iso); } }
  function _dnOut(l){ var o=Number(l.outstanding); if(o>0) return o; return Math.max(0, (Number(l.tpay)||0)-(Number(l.paid)||0)); }
  function _dnIsDefault(l){ return l && l.status!=='Closed' && (l.status==='Overdue' || (Number(l.arrears)||0)>0); }
  window._dnLang = window._dnLang || 'en';
  window._dnType = window._dnType || 'demand';
  function _dnTitle(type){
    if(window._dnLang==='hi') return type==='final'?'अंतिम मांग सूचना':'मांग सूचना';
    return type==='final'?'FINAL DEMAND NOTICE':'NOTICE OF DEMAND';
  }
  function _dnRelLabel(r){ if(window._dnLang==='hi'){ return r==='daughter of'?'पुत्री':(r==='wife of'?'पत्नी':'पुत्र'); } return r||'S/o'; }
  /* a notice takes its number from the letters series (LTR/26-27/0001); the same
     notice — same loan, type and date — keeps its number when printed again */
  function _dnKey(d){ return 'dn:'+(String(d.acno||'').replace(/\s+/g,'')||String(d.name||'').trim().toLowerCase())+'|'+(d.type||'')+'|'+(d.today||''); }
  function _dnRef(d){
    try{ if(typeof docLtrFor==='function') return docLtrFor(_dnKey(d), d.today); }catch(e){}
    var y=String(d.today).replace(/-/g,'').slice(2); return 'SE/DN/'+((d.acno||'').replace(/\s+/g,'')||'ACC')+'/'+y;
  }
  /* ---- editable, savable notice wording (per type + language) ---- */
  var DN_TPL_STORE='shivam_dn_tpl_v1';
  function _dnDefaultTpl(type,lang){
    /* Numbered paragraphs, the facts first (the loan, the default, the figures),
       then the demand with a date, then the consequence, then the reservation of
       rights. {loan_para} is built from the loan record (amount, date, EMI). */
    if(lang==='hi'){
      var conHi = type==='final'
        ? '4. यह अंतिम सूचना है। निर्धारित अवधि में उक्त राशि का भुगतान न होने पर, ऋण अनुबंध की शर्तों के अनुसार सम्पूर्ण बकाया राशि {outstanding} तत्काल देय हो जाएगी तथा हम आपको बिना किसी अन्य सूचना के उसकी वसूली हेतु विधि अनुसार कानूनी कार्यवाही आरंभ करेंगे{recourse}। इसके समस्त व्यय एवं परिणामों का उत्तरदायित्व आपका होगा।'
        : '4. कृपया ध्यान दें कि निर्धारित अवधि में भुगतान न करने पर हम ऋण अनुबंध की शर्तों के अनुसार सम्पूर्ण बकाया राशि {outstanding} की माँग करने तथा उसकी वसूली हेतु विधि अनुसार उचित कानूनी कार्यवाही आरंभ करने के लिए विवश होंगे{recourse}। इसके समस्त व्यय एवं परिणामों का उत्तरदायित्व आपका होगा।';
      return '{salute},\n\n'
        +'1. {loan_para}\n\n'
        +'2. आपने दिनांक {due} से देय किस्त का भुगतान नहीं किया है, जो उक्त शर्तों का उल्लंघन है, तथा आपका खाता {dpd} दिनों से अतिदेय है। हमारे लेखा अभिलेखों के अनुसार दिनांक {date} को आपके ऋण खाते की स्थिति इस प्रकार है:\n\n{amounts_table}\n\n'
        +'3. अतः आपसे माँग की जाती है कि इस सूचना की तिथि से {days} दिनों के भीतर, अर्थात {deadline} तक, अतिदेय राशि {arrears} का भुगतान कर उक्त ऋण खाते को नियमित करें। भुगतान हमारे कार्यालय में, अपना ऋण खाता संख्या अंकित करते हुए, रसीद के विरुद्ध किया जा सकता है।\n\n'
        +conHi+'\n\n'
        +'5. यदि आप भुगतान पहले ही कर चुके हैं, तो कृपया भुगतान का विवरण हमें उपलब्ध कराएँ, जिससे हमारे अभिलेख अद्यतन किए जा सकें, तथा इस सूचना को निरस्त समझें।\n\n'
        +'यह सूचना ऋण अनुबंध एवं प्रचलित विधि के अंतर्गत हमारे अन्य सभी अधिकारों एवं उपचारों पर प्रतिकूल प्रभाव डाले बिना जारी की जा रही है, जो स्पष्ट रूप से सुरक्षित हैं। किसी भी स्पष्टीकरण अथवा भुगतान व्यवस्था हेतु कृपया हमारे कार्यालय ({firmphone}) से संपर्क करें।';
    }
    var con = type==='final'
      ? '4. This is a FINAL NOTICE. If the said amount is not paid within the period stated above, the entire outstanding amount of {outstanding} shall, in accordance with the terms of the loan agreement, become payable forthwith, and we shall initiate legal proceedings for its recovery without any further notice to you{recourse}, entirely at your risk as to costs and consequences.'
      : '4. Please take notice that if you fail to make the said payment within the period stated above, we shall be constrained, in accordance with the terms of the loan agreement, to recall the entire outstanding amount of {outstanding} and to initiate appropriate legal proceedings for its recovery{recourse}, entirely at your risk as to costs and consequences.';
    return 'Dear {salute},\n\n'
      +'1. {loan_para}\n\n'
      +'2. You have failed to pay the instalment that fell due on {due}, in breach of the said terms, and the account has remained overdue for {dpd} days. As per our books of account, the position of your loan account as on {date} is as follows:\n\n{amounts_table}\n\n'
      +'3. You are therefore hereby called upon to pay the overdue amount of {arrears} within {days} days from the date of this notice, i.e. on or before {deadline}, and to regularise the said loan account. Payment may be made at our office, quoting your loan account number, against a proper receipt.\n\n'
      +con+'\n\n'
      +'5. If you have already made this payment, kindly share the payment details with us so that our records may be updated, and treat this notice as withdrawn.\n\n'
      +'This notice is issued without prejudice to all our other rights and remedies under the loan agreement and applicable law, which are expressly reserved. For any clarification or to discuss repayment, please contact our office at {firmphone}.';
  }
  /* "You had availed a loan of ₹50,000 on 11 September 2025 under Loan A/C …, repayable in 12 monthly instalments of ₹5,416 …" */
  /* "This copy for": offer Co-borrower / Guarantor only when they are on the notice */
  window.dnForSync=function(){
    [['dnCoOn','dnForC','dnCoBox'],['dnGOn','dnForG','dnGBox']].forEach(function(x){
      var box=$(x[2]); if(box && box.style.display==='none' && $(x[0])) $(x[0]).checked=false;   // not on this loan: never included
      var on=!!($(x[0])&&$(x[0]).checked), lab=$(x[1]); if(!lab) return; lab.style.display=on?'':'none'; if(!on){ var i=lab.querySelector('input'); if(i) i.checked=false; } });
  };
  /* what recovery can reach: the security only if the loan is secured, the guarantor only if there is one */
  function _dnRecourse(d){
    var hi=window._dnLang==='hi', sec=!!d.secured, g=!!d.g;
    if(!sec && !g) return '';
    if(hi) return ', जिसमें '+(sec?'प्रतिभूति का प्रवर्तन':'')+(sec&&g?' तथा ':'')+(g?'जमानतदार के विरुद्ध कार्यवाही':'')+' सम्मिलित है';
    return ', including '+(sec?'enforcement of the security':'')+(sec&&g?' and ':'')+(g?'action against the guarantor':'');
  }
  /* ☑ for the options ticked on the form, ☐ for the rest (to tick by hand) */
  function _dnBoxes(on, opts){ on=on||[]; return opts.map(function(o){ return (on.indexOf(o[0])>=0?'☑ ':'☐ ')+o[1]; }).join(' &nbsp;'); }
  /* who else is liable: named in paragraph 1, so the guarantee and the co-borrower's liability are invoked in writing */
  function _dnPartiesLine(d){
    if(!d.co && !d.g) return '';
    var hi=window._dnLang==='hi', co=d.co?esc(d.co.name):'', g=d.g?esc(d.g.name):'';
    if(hi){
      var s=' '+(d.co?(co+' इस ऋण में सह-उधारकर्ता '+(d.g?'हैं तथा ':'हैं')):'')+(d.g?(g+' ने इसके पुनर्भुगतान की जमानत दी है'):'');
      return s+'; अतः उधारकर्ता'+(d.co?', सह-उधारकर्ता':'')+(d.g?' एवं जमानतदार':'')+' इस सूचना में माँगी गई राशि के लिए संयुक्त रूप से एवं पृथक-पृथक उत्तरदायी हैं, तथा यह सूचना आप सभी को संबोधित है।';
    }
    var who=[d.co?(co+' is a co-borrower of the said loan'):'', d.g?(g+' stood as guarantor for its repayment'):''].filter(Boolean).join(', and ');
    return ' '+who+'. The borrower'+(d.co?', the co-borrower':'')+(d.g?' and the guarantor':'')+' are jointly and severally liable for the amounts demanded in this notice, and this notice is addressed to each of you.';
  }
  function _dnLoanPara(d){
    var hi=window._dnLang==='hi', P=Number(d.principal)||0;
    if(d.io){
      return hi ? ('आपने'+(d.disb?(' दिनांक '+_dnLong(d.disb)+' को'):'')+' शिवम एंटरप्राइजेज से ऋण खाता संख्या '+esc(d.acno||'')+' के अंतर्गत '+rupee(P)+' का ऋण लिया था, जिस पर '+rupee(d.mint)+' प्रति माह ब्याज देय है तथा मूलधन एकमुश्त लौटाया जाना है, ऋण वितरण के समय आपके द्वारा स्वीकृत शर्तों के अनुसार।')
        : ('You had availed a loan of '+rupee(P)+' from Shivam Enterprises'+(d.disb?(' on '+_dnLong(d.disb)):'')+' under Loan Account No. '+esc(d.acno||'')+', on which interest of '+rupee(d.mint)+' is payable every month and the principal is repayable in full, as per the terms agreed and accepted by you at the time of disbursal.');
    }
    if(hi){
      return 'आपने'+(d.disb?(' दिनांक '+_dnLong(d.disb)+' को'):'')+' शिवम एंटरप्राइजेज से ऋण खाता संख्या '+esc(d.acno||'')+' के अंतर्गत '+rupee(P)+' का ऋण लिया था'
        +(d.emi?(', जो'+(d.tenure?(' '+d.tenure):'')+' मासिक किस्तों'+' ('+rupee(d.emi)+' प्रति माह)'+' में'):', जो मासिक किस्तों में')
        +' चुकाया जाना था, ऋण वितरण के समय आपके द्वारा स्वीकृत शर्तों के अनुसार।';
    }
    return 'You had availed a loan of '+rupee(P)+' from Shivam Enterprises'+(d.disb?(' on '+_dnLong(d.disb)):'')+' under Loan Account No. '+esc(d.acno||'')
      +', repayable in'+(d.tenure?(' '+d.tenure):'')+' monthly instalments'+(d.emi?(' of '+rupee(d.emi)):'')
      +', as per the terms agreed and accepted by you at the time of disbursal.';
  }
  function _dnLoadTpls(){ try{ return JSON.parse(localStorage.getItem(DN_TPL_STORE)||'{}')||{}; }catch(e){ return {}; } }
  function _dnGetTpl(type,lang){ var all=_dnLoadTpls(); var v=all[type+'_'+lang]; return (v!=null && v!=='')?v:_dnDefaultTpl(type,lang); }
  // The wording EDITOR lives in Administration → Notice Wording and keeps its OWN
  // type/language selection (independent of whichever notice is being prepared on
  // the Default Notice page), so editing the master template never disturbs a
  // notice in progress.
  window._dnTplType = window._dnTplType || 'demand';
  window._dnTplLang = window._dnTplLang || 'en';
  function _dnTplSyncSegs(){
    var ts=$('dnTplTypeSeg'); if(ts){ [].forEach.call(ts.children, function(b){ b.classList.toggle('active', b.dataset.dnt===window._dnTplType); }); }
    var ls=$('dnTplLangSeg'); if(ls){ [].forEach.call(ls.children, function(b){ b.classList.toggle('active', b.dataset.dnl===window._dnTplLang); }); }
  }
  function renderDnTplBox(){ var el=$('dnTplText'); if(el) el.value=_dnGetTpl(window._dnTplType, window._dnTplLang); }
  window.renderDnTplBox=renderDnTplBox;
  window.initDnTplBox=function(){ _dnTplSyncSegs(); renderDnTplBox(); };
  window.setDnTplType=function(v){ window._dnTplType=(v==='final')?'final':'demand'; _dnTplSyncSegs(); renderDnTplBox(); };
  window.setDnTplLang=function(v){ window._dnTplLang=(v==='hi')?'hi':'en'; _dnTplSyncSegs(); renderDnTplBox(); };
  window.saveDnTpl=function(){ var el=$('dnTplText'); if(!el) return; var all=_dnLoadTpls(); all[window._dnTplType+'_'+window._dnTplLang]=el.value; try{ localStorage.setItem(DN_TPL_STORE, JSON.stringify(all)); }catch(e){} try{ logAudit('Notice Wording Saved', (window._dnTplType==='final'?'Final Demand':'Demand')+' / '+(window._dnTplLang==='hi'?'Hindi':'English')); }catch(e){} toast('Default wording saved — '+(window._dnTplType==='final'?'Final Demand':'Demand')+' ('+(window._dnTplLang==='hi'?'हिन्दी':'English')+')'); };
  window.resetDnTpl=function(){ var all=_dnLoadTpls(); delete all[window._dnTplType+'_'+window._dnTplLang]; try{ localStorage.setItem(DN_TPL_STORE, JSON.stringify(all)); }catch(e){} renderDnTplBox(); toast('Wording reset to the built-in default'); };
  function _dnAmountsTable(d){
    var hi=window._dnLang==='hi';
    var L=hi?{principal:'मूलधन वितरित',out:'कुल बकाया राशि',arr:'अतिदेय (बकाया) राशि',missed:'अंतिम चूकी हुई देय तिथि',dpd:'अतिदेय दिवस',days:' दिन'}
            :{principal:'Principal disbursed',out:'Total outstanding',arr:'Overdue (arrears) amount',missed:'Due date last missed',dpd:'Days overdue',days:' day(s)'};
    return '<table class="dn-tbl"><tbody>'
      +'<tr><td>'+L.principal+(d.disb?(hi?(' (दिनांक '+_dnLong(d.disb)+')'):(' on '+_dnLong(d.disb))):'')+'</td><td style="text-align:right;">'+rupee(Number(d.principal)||0)+'</td></tr>'
      +(d.emi?('<tr><td>'+(hi?'मासिक किस्त':'Monthly instalment (EMI)')+'</td><td style="text-align:right;">'+rupee(d.emi)+(d.tenure?(' × '+d.tenure):'')+'</td></tr>'):'')
      +'<tr><td>'+L.out+'</td><td style="text-align:right;">'+rupee(d.out)+'</td></tr>'
      +'<tr><td><b>'+L.arr+'</b></td><td style="text-align:right;"><b>'+rupee(d.arrears)+'</b></td></tr>'
      +'<tr><td>'+L.missed+'</td><td style="text-align:right;">'+(d.due?_dnLong(d.due):'—')+'</td></tr>'
      +'<tr><td>'+L.dpd+'</td><td style="text-align:right;">'+((d.dpd>0?d.dpd:0))+L.days+'</td></tr>'
      +'</tbody></table>';
  }
  function _dnFill(tpl, d){
    var deadline=_dnLong(_dnAddDays(d.today, d.days));
    var map={ '{name}':esc(d.name||''), '{acno}':esc(d.acno||''), '{date}':_dnLong(d.today), '{deadline}':deadline,
      '{days}':String(d.days), '{arrears}':rupee(d.arrears), '{outstanding}':rupee(d.out), '{principal}':rupee(Number(d.principal)||0),
      '{dpd}':String(d.dpd>0?d.dpd:0), '{due}':(d.due?_dnLong(d.due):'—'), '{address}':esc(d.addr||''), '{phone}':esc(d.phone||''),
      '{loan_para}':_dnLoanPara(d)+_dnPartiesLine(d),
      '{recourse}':_dnRecourse(d),
      '{salute}':((d.co||d.g)?(window._dnLang==='hi'?'महोदय/महोदया':'Sir / Madam'):((window._dnLang==='hi'?'महोदय/महोदया ':'')+esc(d.name||''))), '{disb}':(d.disb?_dnLong(d.disb):'—'), '{emi}':(d.emi?rupee(d.emi):'—'), '{tenure}':String(d.tenure||''),
      '{firmphone}':esc(String((FIRM()||{}).phones||'').split(/[,\/]/)[0].trim()) };
    var txt=String(tpl);
    Object.keys(map).forEach(function(k){ txt=txt.split(k).join(map[k]); });
    var parts=txt.split('{amounts_table}'), htmlOut='';
    for(var i=0;i<parts.length;i++){
      parts[i].split(/\n\n+/).forEach(function(par){ if(par.trim()!=='') htmlOut+='<p>'+par.replace(/\n/g,'<br>')+'</p>'; });
      if(i<parts.length-1) htmlOut+=_dnAmountsTable(d);
    }
    return htmlOut;
  }

  function _dnConsequence(type){
    if(window._dnLang==='hi'){
      if(type==='reminder') return 'आपसे अनुरोध है कि न्यायिक कार्यवाही से बचने हेतु अतिदेय राशि का शीघ्र भुगतान करें। यदि भुगतान पहले ही किया जा चुका है, तो कृपया इस स्मरण पत्र को निरस्त समझें।';
      if(type==='final') return 'कृपया इसे अंतिम सूचना समझें। यदि उपर्युक्त अवधि के भीतर बकाया राशि का भुगतान नहीं होता है, तो हमें विधि अनुसार वसूली की कार्यवाही आरंभ करने के लिए विवश होना पड़ेगा।';
      return 'यदि उपर्युक्त अवधि के भीतर बकाया राशि का भुगतान नहीं किया जाता है, तो हमें विधि अनुसार देय राशि की वसूली हेतु न्यायिक कार्यवाही आरंभ करने के लिए विवश होना पड़ेगा।';
    }
    if(type==='reminder') return 'We request you to kindly clear the overdue amount at the earliest to avoid judicial proceedings. If the payment has already been made, please treat this reminder as cancelled.';
    if(type==='final') return 'Please treat this as a FINAL notice. Should the outstanding dues remain unpaid within the period stated above, we shall be constrained to initiate recovery proceedings as per applicable law.';
    return 'In the event the outstanding dues are not cleared within the period stated above, we shall be constrained to initiate judicial proceedings for recovery of the amount due, as per applicable law.';
  }

  /* The list-driven default-notice builder that used to live here was
     superseded by the form-driven one further down (see the marker below).
     Both sets defined the same names, so only the later ones ever ran;
     the dead copies are removed rather than left to mislead. */
  function _dnSig(){
    try{ var im=document.querySelector('#sec-cert .sigcol img'); var src=im&&im.getAttribute('src');
      if(src) return '<br><img src="'+src+'" alt="signature" style="max-height:50px;max-width:150px;display:block;margin:6px 0 2px;">';
    }catch(e){}
    return '<br><br><br>';
  }
  function _dnRenameClasses(html){
    return String(html).replace(/dn-refrow/g,'refrow').replace(/dn-meta/g,'meta').replace(/dn-sub/g,'sub').replace(/dn-tbl/g,'det').replace(/dn-sign/g,'sign');
  }

  function _dnPreview(d){
    return '<style>'
      +'#defBody{color:#1a1a1a;}'
      +'#defBody .dn-hint{font-size:11.5px;color:#7a5b12;background:#fff8e6;border:1px solid #f0dfb0;border-radius:8px;padding:7px 10px;margin-bottom:10px;}'
      +'#defBody .dn-paper{background:#fff;color:#1a1a1a;border:1px solid #e2e6ee;border-radius:8px;padding:22px 24px;box-shadow:0 2px 10px rgba(15,23,42,.08);}'
      +'#defBody .dn-wrap{font-family:-apple-system,BlinkMacSystemFont,"SF Pro Text","Inter","Segoe UI",Roboto,Helvetica,Arial,sans-serif;color:#1a1a1a;line-height:1.6;font-size:13.5px;outline:none;}'
      +'#defBody .dn-wrap:focus{outline:none;}'
      +'#defBody .dn-wp{font-size:10.5px;font-weight:700;letter-spacing:1.2px;color:#555;margin-bottom:6px;}'
      +'#defBody .dn-foot2{display:flex;justify-content:space-between;align-items:flex-end;gap:20px;margin-top:12px;}'
      +'#defBody .dn-foot2 .dn-sign{text-align:center;min-width:170px;}#defBody .dn-foot2 .dn-sign img{margin:6px auto 2px !important;}'
      +'#defBody .dn-dlv{font-size:10.5px;color:#555;margin-bottom:5px;}'
      +'#defBody .dn-np{font-size:12.5px;margin-top:2px;}#defBody .dn-np i{color:#555;font-style:normal;font-weight:600;}'
      +'#defBody .dn-ack{flex:1;max-width:58%;border:1px dashed #999;padding:7px 10px;font-size:11px;color:#333;}#defBody .dn-ack span{display:block;margin-top:14px;}'
      +'#defBody .dn-refrow{display:flex;justify-content:space-between;font-size:12.5px;margin:2px 0 12px;}'
      +'#defBody .dn-meta{margin:6px 0 12px;font-size:13px;}'
      +'#defBody .dn-sub{margin:10px 0 12px;font-size:13.5px;}'
      +'#defBody .dn-tbl{width:100%;border-collapse:collapse;margin:10px 0;font-size:12.5px;}'
      +'#defBody .dn-tbl td{border:1px solid #d9dee7;padding:5px 9px;color:#1a1a1a;}'
      +'#defBody .dn-sign{margin-top:22px;font-size:13px;}'
      +'#defBody p{margin:9px 0;color:#1a1a1a;}'
      +'</style>'
      +'<div class="dn-hint">✎ You can edit any text or figure below (amounts, dates, days) before printing or sending. Changes here apply to the PDF and print — they do not change the loan record.</div>'
      +'<div class="dn-paper"><div style="text-align:center;font-weight:700;text-decoration:underline;letter-spacing:.5px;color:#0b1f4b;margin-bottom:8px;">'+_dnTitle(d.type)+'</div>'
      +'<div class="dn-wrap" id="dnEditable" contenteditable="true" spellcheck="false">'+_dnBody(d)+'</div></div>';
  }

  function defaultDocHTML(d, bodyHTML){
    // The form-driven notice data (window._defData) carries name/acno directly and has
    // no nested `.l` loan object — fall back to `d` itself so printing never crashes.
    var l=d.l||d;
    return '<!DOCTYPE html><html><head><meta charset="utf-8"><title>'+_docFileName(l.name,l.acno,'Default_Notice')+'</title><style>'
      +(typeof docBrandCSS==='function'?docBrandCSS():'')
      +'body{font-family:-apple-system,BlinkMacSystemFont,"SF Pro Text","Inter","Segoe UI",Roboto,Helvetica,Arial,sans-serif;color:#141414;margin:22px 30px;line-height:1.5;}'
      +'.name{font-size:24px;font-weight:bold;letter-spacing:1px;text-align:center;color:#0b1f4b;}'
      +'.addr{text-align:center;font-size:11px;color:#444;margin:4px 0 2px;}.rule{border-bottom:2px solid #c8a02a;margin:8px 0 18px;}'
      +'h2{text-align:center;font-size:16px;margin:8px 0 10px;text-decoration:underline;letter-spacing:.5px;}'
      +'.refrow{display:flex;justify-content:space-between;font-size:12px;margin:2px 0 8px;}'
      +'.meta{font-size:12px;margin:4px 0 8px;line-height:1.45;}.sub{font-size:12.5px;margin:6px 0 8px;}'
      +'p{font-size:12.5px;margin:6px 0;text-align:justify;}'
      +'table.det{width:100%;border-collapse:collapse;margin:8px 0;font-size:12px;}table.det td{border:1px solid #bbb;padding:4px 10px;}'
      +'.sign{margin-top:14px;font-size:12px;}'
      +'.dn-wp{font-size:10.5px;font-weight:700;letter-spacing:1.2px;color:#555;margin:-6px 0 8px;}'
      +'.dn-foot2{display:flex;justify-content:space-between;align-items:flex-end;gap:24px;margin-top:12px;break-inside:avoid;}'
      +'.dn-foot2 .sign{margin-top:0;text-align:center;min-width:190px;}'
      +'.dn-foot2 .sign img{margin:6px auto 2px !important;}'
      +'.dn-dlv{font-size:10.5px;color:#555;margin-bottom:5px;}'
      +'.dn-np{font-size:11.5px;line-height:1.45;margin:2px 0 0 0;}.dn-np i{color:#555;font-style:normal;font-weight:600;}'
      +'.dn-ack span.dn-by{margin-top:6px;font-size:10.5px;}'
      +'.dn-ack{flex:1;max-width:58%;border:1px dashed #999;padding:7px 10px;font-size:11px;color:#333;}.dn-ack span{display:block;margin-top:16px;}'
      +'.foot{margin-top:14px;font-size:11px;color:#555;font-style:italic;text-align:center;border-top:1px solid #c8a02a;padding-top:6px;}'
      +'</style></head><body>'
      +(typeof docBrandHTML==='function'?docBrandHTML(true):'')
      +'<div class="name">'+esc(FIRM().name)+'</div><div class="addr">'+esc(firmAddrLine())+'<br>'+esc(firmRegLine())+'</div><div class="rule"></div>'
      +'<h2>'+_dnTitle(d.type)+'</h2>'
      +_dnRenameClasses(bodyHTML!=null?bodyHTML:_dnBody(d))
      +'<div class="foot">'+(window._dnLang==='hi'?'यह शिवम एंटरप्राइजेज द्वारा जारी कंप्यूटर-जनित सूचना है।':'This is a computer-generated notice issued by Shivam Enterprises.')+'</div>'
      +'</body></html>';
  }


  window.closeDefaultNotice=function(){ $('defOverlay').classList.remove('show'); };

  function _dnEditedBody(){ var el=document.getElementById('dnEditable'); return el?el.innerHTML:(window._defData?_dnBody(window._defData):''); }
  window.printDefaultDoc=function(){ var d=window._defData; if(!d) return;
    /* Show the arrears to date before the notice is issued, so what is posted
       can never contradict the ledger. Informational only — a default notice is
       ABOUT the arrears, so refusing to issue one because money is owed would
       be backwards. */
    try {
      var _dId = ($('defPick')||{}).value;
      var _dL = _dId && typeof loans !== 'undefined' ? loans.find(function(x){ return x.id===_dId; }) : null;
      if (_dL && typeof warnUnpaidEmis==='function' &&
          !warnUnpaidEmis(_dL, '', { single:true,
            heading:'\u2139  ARREARS TO DATE \u2014 CHECK BEFORE ISSUING',
            reason:'Confirm these figures match the notice before it is printed and sent.',
            confirmText:'Print the default notice?' })) return;
    } catch(e) {}
    var _body=_dnEditedBody();
    try{
      if(typeof docLtrIssue==='function'){
        var _shown=_dnRef(d);
        var _lt=docLtrIssue({ date:d.today, key:_dnKey(d), title:(d.type==='final'?'Final demand notice':'Demand notice'), loanId:_dId||'', acno:d.acno||'', name:d.name||'' });
        if(_lt && _lt.no && _lt.no!==_shown) _body=String(_body).split(_shown).join(_lt.no);
      }
    }catch(e){}
    var html=defaultDocHTML(d, _body);
    var f=document.createElement('iframe'); f.style.position='fixed'; f.style.right='0'; f.style.bottom='0'; f.style.width='0'; f.style.height='0'; f.style.border='0'; document.body.appendChild(f);
    var doc=f.contentWindow.document; doc.open(); doc.write(html); doc.close();
    setTimeout(function(){ printFrameWin(f.contentWindow); setTimeout(function(){ f.remove(); },1500); },350);
  };

  /* ===== form-driven notice builder (overrides the list-based version above) ===== */
  function _dnBody(d){
    var hi=window._dnLang==='hi';
    var ref=_dnRef(d);
    var L=hi?{to:'सेवा में,',mob:'मोबाइल: ',refL:'संदर्भ:',dateL:'दिनांक:',sub:'विषय: ',acct:' — ऋण खाता ',forSig:'शिवम एंटरप्राइजेज की ओर से',signer:'अधिकृत हस्ताक्षरकर्ता'}
             :{to:'To,',mob:'Mobile: ',refL:'Ref:',dateL:'Date:',sub:'Subject: ',acct:' — Loan Account No. ',forSig:'For <b>Shivam Enterprises</b>',signer:'Authorised Signatory'};
    var relLine=(d.relname?('<br>'+esc(_dnRelLabel(d.relation))+' '+esc(d.relname)):'');
    var toBlock='<div class="dn-meta"><b>'+L.to+'</b><br>'+esc(d.name||'')+relLine+(d.addr?('<br>'+esc(String(d.addr)).replace(/\n/g,'<br>')):'')+(d.phone?('<br>'+L.mob+esc(d.phone)):'')+'</div>';
    /* with a co-borrower or guarantor, the notice is addressed to each of them, numbered */
    if(d.co||d.g){
      var R=hi?{b:'उधारकर्ता',c:'सह-उधारकर्ता',g:'जमानतदार'}:{b:'Borrower',c:'Co-borrower',g:'Guarantor'};
      var one=function(n,nm,rel,addr,ph,role){ return '<div class="dn-np"><b>'+n+'. '+esc(nm)+'</b>'+(rel?(', '+rel):'')+(addr?(', '+esc(String(addr)).replace(/\n/g,', ')):'')+(ph?(', '+L.mob+esc(ph)):'')+' <i>— '+role+'</i></div>'; };
      var k=1, rows=one(k++, d.name||'', d.relname?(esc(_dnRelLabel(d.relation))+' '+esc(d.relname)):'', d.addr, d.phone, R.b);
      if(d.co) rows+=one(k++, d.co.name, d.co.rel?((hi?'उधारकर्ता के ':'')+esc(d.co.rel)+(hi?'':' of the borrower')):'', d.co.addr, d.co.phone, R.c);
      if(d.g) rows+=one(k++, d.g.name, d.g.relname?((hi?'पिता/पति: ':'father / husband: ')+esc(d.g.relname)):'', d.g.addr, d.g.phone, R.g);
      toBlock='<div class="dn-meta"><b>'+L.to+'</b>'+rows+'</div>';
    }
    return ''
      +'<div class="dn-wp">'+(hi?'बिना पूर्वाग्रह के':'WITHOUT PREJUDICE')+'</div>'
      +'<div class="dn-refrow"><span><b>'+L.refL+'</b> '+esc(ref)+'</span><span><b>'+L.dateL+'</b> '+_dnLong(d.today)+'</span></div>'
      +toBlock
      +'<div class="dn-sub"><b>'+L.sub+(hi?((d.type==='final'?'अंतिम माँग — ':'')+'अतिदेय राशि के भुगतान हेतु माँग'):((d.type==='final'?'Final demand':'Demand')+' for payment of the overdue amount'))+L.acct+esc(d.acno||'')+'</b></div>'
      +_dnFill(_dnGetTpl(d.type, window._dnLang), d)
      /* the borrower's acknowledgement beside the firm's signature: proof of delivery on the same page */
      +'<div class="dn-foot2"><div class="dn-ack"><div class="dn-dlv">'+(hi?'भेजने का माध्यम: ':'Sent by: ')+_dnBoxes(d.sent, hi?[['hand','हस्त प्रदत्त'],['regd','रजिस्टर्ड डाक (ए.डी.)'],['speed','स्पीड पोस्ट'],['wa','व्हाट्सएप']]:[['hand','Hand delivery'],['regd','Regd. Post A.D.'],['speed','Speed Post'],['wa','WhatsApp']])+'</div>'
      +(hi?'<b>प्राप्ति स्वीकृति</b> — मुझे इस सूचना की मूल प्रति प्राप्त हुई।':'<b>Acknowledgement</b> — I have received the original of this notice.')
      +((d.co||d.g||(d.forWho&&d.forWho.length))?('<span class="dn-by">'+(hi?'प्राप्तकर्ता: ':'Received by: ')+_dnBoxes(d.forWho, [['b',hi?'उधारकर्ता':'Borrower']].concat(d.co?[['c',hi?'सह-उधारकर्ता':'Co-borrower']]:[], d.g?[['g',hi?'जमानतदार':'Guarantor']]:[]))+'</span>'):'')
      +'<span>'+(hi?'हस्ताक्षर':'Signature')+' ________________ &nbsp; '+(hi?'दिनांक':'Date')+' __________</span></div>'
      +'<div class="dn-sign">'+L.forSig+_dnSig()+'<br>'+L.signer+'</div></div>';
  }
  function _dnFormData(){
    var t=_dnIso();
    var v=function(id){ var e=$(id); return e?String(e.value):''; };
    var num=function(id){ return Math.round(Number(v(id).replace(/[^0-9.]/g,''))||0); };
    var due=v('dnDue'); var today=v('dnDate')||t;
    var d={ type:window._dnType, today:today, days:Math.max(1, parseInt(v('dnDays'),10)||7),
      name:v('dnName').trim(), relation:v('dnRel')||'son of', relname:v('dnRelname').trim(), addr:v('dnAddr'), phone:v('dnPhone').trim(),
      acno:v('dnAcno').trim(), principal:num('dnPrincipal'), out:num('dnOut'), arrears:num('dnArr'), due:due };
    d.dpd = (v('dnDpd')!=='') ? (parseInt(v('dnDpd'),10)||0) : (due?_dnDays(due, today):0);
    var _on=function(id){ var e=$(id); return !!(e && e.checked); };
    d.co = (_on('dnCoOn') && v('dnCoName').trim()) ? { name:v('dnCoName').trim(), rel:v('dnCoRel').trim(), addr:v('dnCoAddr').trim(), phone:v('dnCoPhone').trim() } : null;
    d.g  = (_on('dnGOn') && v('dnGName').trim()) ? { name:v('dnGName').trim(), relname:v('dnGRel').trim(), addr:v('dnGAddr').trim(), phone:v('dnGPhone').trim() } : null;
    /* delivery: how it was sent, and whose copy this is — ticked ones print as ☑ */
    var _vals=function(cls){ return [].slice.call(document.querySelectorAll('.'+cls)).filter(function(e){ return e.checked; }).map(function(e){ return e.value; }); };
    d.sent=_vals('dnSent'); d.forWho=_vals('dnFor');
    /* the picked loan supplies the facts the notice recites: date of the loan, EMI, tenure */
    try{
      var _lid=v('defPick'), _l=_lid?(loans||[]).find(function(x){ return x.id===_lid; }):null;
      if(_l && (!d.acno || String(_l.acno||'')===d.acno)){
        d.disb=_l.disb||''; d.emi=_l.interestOnly?0:Math.round(Number(_l.emi)||0); d.tenure=_l.interestOnly?0:Math.round(Number(_l.tenure)||0); d.loanId=_l.id;
        d.secured=!!_l.secured;
        d.io=!!_l.interestOnly; d.mint=_l.interestOnly?((typeof monthlyInterestOf==='function')?monthlyInterestOf(_l):Math.round((Number(_l.principal)||0)*(Number(_l.rate)||0)/100)):0;   /* on the principal still owed */
      }
    }catch(e){}
    return d;
  }
  function _dnFillForm(l){
    var t=_dnIso(); var s=function(id,val){ var e=$(id); if(e) e.value=(val==null?'':val); };
    s('dnName', l.name||''); s('dnRel', l.reltype||'son of'); s('dnRelname', l.relname||''); s('dnAddr', l.addr||''); s('dnPhone', l.phone||'');
    s('dnAcno', l.acno||''); s('dnPrincipal', Math.round(Number(l.principal)||0)); s('dnOut', Math.round(_dnOut(l))); s('dnArr', Math.round(Number(l.arrears)||0));
    s('dnDue', l.due||''); s('dnDpd', l.due?_dnDays(l.due,t):0); if($('dnDate')&&!$('dnDate').value) s('dnDate', t);
    /* co-borrower and guarantor from the loan: included by default when the loan has them */
    s('dnCoName', l.coname||''); s('dnCoRel', l.corel||''); s('dnCoAddr', l.coaddr||''); s('dnCoPhone', l.cophone||'');
    s('dnGName', l.gname||''); s('dnGRel', l.grelname||''); s('dnGAddr', l.gaddr||''); s('dnGPhone', l.gphone||'');
    if($('dnCoOn')) $('dnCoOn').checked=!!String(l.coname||'').trim();
    if($('dnGOn')) $('dnGOn').checked=!!String(l.gname||'').trim();
    /* show only who this loan actually has: nothing, the co-borrower, the guarantor, or both */
    var _hasCo=!!String(l.coname||'').trim(), _hasG=!!String(l.gname||'').trim();
    if($('dnCoBox')) $('dnCoBox').style.display=_hasCo?'':'none';
    if($('dnGBox')) $('dnGBox').style.display=_hasG?'':'none';
    if($('dnPartiesSum')) $('dnPartiesSum').textContent=(_hasCo&&_hasG?'Co-borrower & guarantor':(_hasCo?'Co-borrower':'Guarantor'))+' — send '+(_hasCo&&_hasG?'them':(_hasCo?'the co-borrower':'the guarantor'))+' the same notice';
    if($('dnParties')){ $('dnParties').style.display=(_hasCo||_hasG)?'':'none'; $('dnParties').open=(_hasCo||_hasG); }
    window.dnForSync();
    var ps=$('defPick'); if(ps) ps.value=l.id;
  }
  window.defPickBorrower=function(id){ if(!id) return; var l=(loans||[]).find(function(x){return x.id===id;}); if(!l){ toast('Loan not found'); return; } try{ recomputeLoan(l); }catch(e){} _dnFillForm(l); toast('Loaded '+(l.name||'')+' — review, then Preview'); };
  window.defPreview=function(){ var d=_dnFormData(); if(!d.name){ toast('Enter or select a borrower first'); return; } window._defData=d; $('defBody').innerHTML=_dnPreview(d); $('defOverlay').classList.add('show'); };
  window.defReset=function(){ [].forEach.call(document.querySelectorAll('.dnSent,.dnFor'), function(e){ e.checked=false; }); setTimeout(function(){ try{ ['dnCoBox','dnGBox','dnParties'].forEach(function(id){ var e=$(id); if(e) e.style.display='none'; }); window.dnForSync(); }catch(e){} },0); ['dnCoOn','dnGOn'].forEach(function(id){ var e=$(id); if(e) e.checked=false; }); ['dnName','dnRelname','dnAddr','dnPhone','dnAcno','dnPrincipal','dnOut','dnArr','dnDue','dnDpd','dnCoName','dnCoRel','dnCoAddr','dnCoPhone','dnGName','dnGRel','dnGAddr','dnGPhone'].forEach(function(id){ var e=$(id); if(e) e.value=''; }); if($('dnDate')) $('dnDate').value=_dnIso(); if($('dnDays')) $('dnDays').value=7; if($('defPick')) $('defPick').value=''; if($('dnRel')) $('dnRel').value='son of'; };
  window.setDnType=function(val){ window._dnType=(val==='final')?'final':'demand'; var seg=$('defTypeSeg'); if(seg){ [].forEach.call(seg.children, function(b){ b.classList.toggle('active', b.dataset.dnt===window._dnType); }); } if(window._defData && $('defOverlay').classList.contains('show')){ window._defData.type=window._dnType; $('defBody').innerHTML=_dnPreview(window._defData); } };
  // There are two language selectors (the form on the notice page and the one inside
  // the preview modal) — keep BOTH in sync so their highlight never disagrees.
  function _dnSyncLangSegs(){ ['dnLangSeg','dnLangSegModal'].forEach(function(sid){ var seg=$(sid); if(seg){ [].forEach.call(seg.children, function(b){ b.classList.toggle('active', b.dataset.dnl===window._dnLang); }); } }); }
  window.setDnLang=function(val){ window._dnLang=(val==='hi')?'hi':'en'; _dnSyncLangSegs(); if(window._defData && $('defOverlay').classList.contains('show')) $('defBody').innerHTML=_dnPreview(window._defData); };
  window.openDefaultNotice=function(id){ defPickBorrower(id); defPreview(); };
  window.dnLiveHTML=function(){ return defaultDocHTML(_dnFormData()); };   /* the notice as it will print, for the live view beside the form (computer) */
  window.renderDefaults=function(){
    // Refresh every record's arrears/outstanding/status against today before listing,
    // so the overdue table (and the figures loaded into a notice) are never stale.
    try{ (loans||[]).forEach(function(l){ recomputeLoan(l); }); }catch(e){}
    var pick=$('defPick');
    if(pick){ var cur=pick.value; pick.innerHTML='<option value="">— Select a borrower —</option>'+(loans||[]).slice().sort(byName).map(function(l){return '<option value="'+esc(l.id)+'">'+esc(plainName(l.name))+' ('+esc(l.acno||'')+')</option>';}).join(''); pick.value=cur; }
    var seg=$('defTypeSeg'); if(seg){ [].forEach.call(seg.children, function(b){ b.classList.toggle('active', b.dataset.dnt===window._dnType); }); }
    _dnSyncLangSegs();
    var tb=$('defBodyRows'); if(!tb) return;
    var t=_dnIso(); var rows=(loans||[]).filter(_dnIsDefault); rows.sort(function(a,b){ return _dnDays(b.due,t)-_dnDays(a.due,t); });
    if(!rows.length){ tb.innerHTML='<tr><td colspan="7" style="text-align:center;color:var(--grey);padding:22px;">No overdue accounts right now.</td></tr>'; return; }
    tb.innerHTML=rows.map(function(l){ var dpd=l.due?_dnDays(l.due,t):0, out=_dnOut(l), arr=Number(l.arrears)||0;
      return '<tr><td>'+esc(l.name||'')+'</td><td>'+esc(l.acno||'')+'</td><td>'+esc(l.phone||'—')+'</td><td class="right">'+rupee(out)+'</td><td class="right" style="color:var(--bad);font-weight:600;">'+rupee(arr)+'</td><td class="right" style="color:var(--bad);font-weight:600;">'+(dpd>0?dpd:0)+'</td><td class="right"><button class="btn btn-sm btn-notice" onclick="defPickBorrower(\''+l.id+'\')">Load into notice</button></td></tr>'; }).join('');
  };
  window.sendDefaultWA=function(){ var d=window._defData; if(!d) return;
    var phone=(d.phone||'').replace(/\D/g,''); if(phone.length===10) phone='91'+phone; else if(phone.length===11&&phone[0]==='0') phone='91'+phone.slice(1);
    if(!phone){ toast('No phone number for this notice'); return; }
    var deadline=_dnLong(_dnAddDays(d.today, d.days));
    var head=d.type==='final'?'FINAL demand notice':'Demand notice';
    var msg=head+' from Shivam Enterprises for loan account '+(d.acno||'')+'.\n\nDear '+(d.name||'')+', your account is overdue.\nOverdue amount: '+rupee(d.arrears)+'\nTotal outstanding: '+rupee(d.out)+'\nDays overdue: '+(d.dpd>0?d.dpd:0)+'\n\nPlease clear the overdue amount on or before '+deadline+'. The formal notice is attached. — Shivam Enterprises';
    window.open('https://wa.me/'+phone+'?text='+encodeURIComponent(msg), '_blank');
    toast('WhatsApp opened — attach the printed PDF and send');
  };
})();
