  /* ---------- loan table ---------- */
  function renderLoans(){
    /* Loan records live inside Customers & Loans: refresh the borrower list and the open profile */
    try{ renderCustomers(); }catch(e){}
    try{
      if(currentCust && buildCustomers().some(function(x){return x.key===currentCust;})) openCustomer(encodeURIComponent(currentCust));
      else custBack();
    }catch(e){}
  }

  /* ---------- Identity documents (unlimited IDs) ----------
     The loan form stores an unlimited list of IDs in `modalIds` (each {t:type, n:number}).
     On save this becomes rec.ids, and we ALSO mirror the primary ID and PAN into the
     legacy idproof/idtype/pan fields so documents, exports and cloud-encryption keep
     working unchanged. Old records (idtype/idproof + pan) are migrated into the list. */
  var modalIds = [];
  var ID_TYPES = ['Aadhaar','PAN','Voter Card','Driving Licence','Passport','Ration Card','Other'];
  function _idNormType(t){ t=String(t||''); if(/pan/i.test(t)) return 'PAN'; if(/aadhaar/i.test(t)) return 'Aadhaar'; if(/voter/i.test(t)) return 'Voter Card'; if(/driv/i.test(t)) return 'Driving Licence'; if(/passport/i.test(t)) return 'Passport'; if(/ration/i.test(t)) return 'Ration Card'; return (ID_TYPES.indexOf(t)>=0)?t:(t?'Other':'Aadhaar'); }
  function _idsFromRecord(f){
    if(f && Array.isArray(f.ids) && f.ids.length){ return f.ids.map(function(x){ return { t:_idNormType(x.t||x.type), n:String(x.n||x.number||'').trim() }; }).filter(function(x){ return x.n!==''; }); }
    var out=[];
    if(f && f.idproof) out.push({ t:_idNormType(f.idtype||'Aadhaar'), n:String(f.idproof).trim() });
    if(f && f.pan) out.push({ t:'PAN', n:String(f.pan).trim() });
    return out;
  }
  function _idPlaceholder(t){ return t==='PAN'?'ABCDE1234F':(t==='Aadhaar'?'12-digit number':'ID number'); }
  function renderIdRows(){
    var host=$('m_idlist'); if(!host) return;
    if(!modalIds.length){ host.innerHTML='<div class="calc-note" style="margin:2px 0 0;color:var(--grey);">No ID added yet — tap “＋ Add ID”.</div>'; return; }
    host.innerHTML=modalIds.map(function(row,i){
      var opts=ID_TYPES.map(function(t){ return '<option'+(t===row.t?' selected':'')+'>'+t+'</option>'; }).join('');
      return '<div class="id-row" style="display:flex;gap:8px;margin-bottom:6px;align-items:center;">'
        +'<select style="max-width:160px;" onchange="idRowType('+i+',this.value)">'+opts+'</select>'
        +'<div class="id-field" style="flex:1;"><input class="id-masked" autocomplete="off" value="'+esc(row.n||'')+'" oninput="idRowNum('+i+',this.value)" placeholder="'+esc(_idPlaceholder(row.t))+'"><button type="button" class="id-eye" title="Show / hide" onclick="toggleIdReveal(this)">👁</button></div>'
        +'<button type="button" class="lnk del" title="Remove this ID" onclick="removeIdRow('+i+')">✕</button>'
        +'</div>';
    }).join('');
  }
  window.addIdRow=function(){ var hasAad=modalIds.some(function(r){return r.t==='Aadhaar';}); var hasPan=modalIds.some(function(r){return r.t==='PAN';}); modalIds.push({ t:(!hasAad?'Aadhaar':(!hasPan?'PAN':'Other')), n:'' }); renderIdRows(); try{ var ins=$('m_idlist').querySelectorAll('.id-row input'); if(ins.length) ins[ins.length-1].focus(); }catch(e){} };
  window.removeIdRow=function(i){ modalIds.splice(i,1); renderIdRows(); };
  window.idRowType=function(i,v){ if(modalIds[i]) modalIds[i].t=_idNormType(v); };
  window.idRowNum=function(i,v){ if(modalIds[i]) modalIds[i].n=v; };
  // Validate + collect the list. Returns {ok:true, ids:[...]} or {ok:false, msg}.
  function _collectIds(){
    var out=[];
    for(var i=0;i<modalIds.length;i++){ var t=_idNormType(modalIds[i].t), raw=String(modalIds[i].n||'').trim(); if(raw==='') continue;
      var v=raw.toUpperCase().replace(/[\s-]/g,'');
      if(t==='PAN' && !/^[A-Z]{5}[0-9]{4}[A-Z]$/.test(v)) return {ok:false, msg:'⚠ PAN should look like ABCDE1234F (5 letters, 4 digits, 1 letter).'};
      if(t==='Aadhaar'){ if(!/^\d{12}$/.test(v)) return {ok:false, msg:'⚠ Aadhaar should be 12 digits.'}; if(/^[01]/.test(v) || /^(\d)\1{11}$/.test(v)) return {ok:false, msg:'⚠ That Aadhaar number does not look valid (it cannot start with 0 or 1, or be the same digit repeated).'}; }
      out.push({ t:t, n:raw });
    }
    return {ok:true, ids:out};
  }
  // Derive the legacy mirror fields (for documents / exports / encryption) from an ID list.
  function _idMirror(ids){
    var aad=null, pan=null; for(var i=0;i<ids.length;i++){ if(!aad && ids[i].t==='Aadhaar') aad=ids[i]; if(!pan && ids[i].t==='PAN') pan=ids[i]; }
    var primary = aad || ids[0] || null;
    return { idproof: primary?primary.n:'', idtype: primary?primary.t:'', pan: pan?pan.n:'' };
  }

  /* Next loan account number — assigned to every NEW loan so it can be written on
     the physical file and the disbursement voucher. It continues AFTER the highest
     existing number (across the whole book), so it can never clash with an old one,
     even if records were deleted. Format: SE-#### (kept at least 4 digits). The
     value is only a default — the user can still edit it before saving. */
  /* The account number now carries the Indian financial year it was issued in, e.g.
     SE-2627-0001 for a loan issued in FY 2026-27 (Apr 2026 - Mar 2027). The 4-digit
     serial resets to 0001 each financial year, and continues after the highest serial
     already used within THIS financial year (so it never clashes even after deletions).
     Older SE-#### numbers stay valid and are simply ignored when picking the next one. */
  function _loanFyCode(d){
    var dt = d ? new Date(d) : new Date();
    var y = dt.getFullYear(), m = dt.getMonth() + 1;         // April = start of the Indian FY
    var start = (m >= 4) ? y : (y - 1);
    return String(start % 100).padStart(2, '0') + String((start + 1) % 100).padStart(2, '0');
  }
  function loanAcnoPrefix(){ return 'SE-' + _loanFyCode() + '-'; }
  function nextLoanAcno(){
    var prefix = loanAcnoPrefix();
    var re = new RegExp('^' + prefix.replace(/-/g, '\\-') + '(\\d+)$', 'i');
    var max = 0;
    (loans||[]).forEach(function(l){
      var m = String((l&&l.acno)||'').match(re);             // only this-FY numbers count toward the serial
      if(m){ var n=parseInt(m[1],10); if(!isNaN(n) && n>max) max=n; }
    });
    var next = max + 1;
    var used = function(a){ return (loans||[]).some(function(l){ return String((l&&l.acno)||'').toLowerCase()===a.toLowerCase(); }); };
    var acno;
    do{
      acno = prefix + String(next).padStart(4, '0');
      next++;
    } while(used(acno));
    return acno;
  }
  window.nextLoanAcno=nextLoanAcno;
  window.loanAcnoPrefix=loanAcnoPrefix;

  /* ---------- modal CRUD ---------- */
  /* ---- Repeat borrower: offer to copy their details ------------------------
     Someone taking a second loan had to have their address, father's name,
     occupation and ID numbers typed again from scratch — slow, and it is how
     the same borrower ends up with three slightly different addresses across
     three records.
     On leaving the Name box in a NEW loan, if the name matches someone already
     in the book, offer to bring their personal details across.
     Deliberately copies IDENTITY ONLY. Nothing about the loan — amount, tenure,
     rate, dates, account number, status, payments, charges — is ever copied;
     carrying those over would silently create a wrong loan. */
  var LOAN_COPY_FIELDS = [
    'reltype','relname','phone','addr','dob','residence','occupation','grelname','gaddr',
    'designation','officeaddr','bgstin','gname','gphone',
    'coname','cophone','corel','coid','coaddr'
  ];
  function _normName(v){ return String(v||'').trim().toLowerCase().replace(/\s+/g,' '); }

  window.loanNameLookup = function(){
    try{
      if(editId) return;                               // editing, not a new loan
      var el=$('m_name'); if(!el) return;
      var want=_normName(el.value); if(want.length<3) return;
      if(window._loanAutofillFor===want) return;       // already offered for this name
      var prior=(loans||[]).filter(function(l){ return l && _normName(l.name)===want; });
      if(!prior.length) return;
      // most recent record wins — latest disbursement, falling back to list order
      prior.sort(function(a,b){ return String(b.disb||'').localeCompare(String(a.disb||'')); });
      var src=prior[0];
      var filled=LOAN_COPY_FIELDS.filter(function(k){ return String(src[k]||'').trim()!==''; });
      var ids=(typeof _idsFromRecord==='function')?(_idsFromRecord(src)||[]):[];
      if(!filled.length && !ids.length) return;
      window._loanAutofillFor=want;
      var msg='\u2139  '+(src.name||'This borrower')+' already has '+prior.length+' loan'+(prior.length>1?'s':'')
        +' on record'+(src.acno?(' (latest A/C '+src.acno+')'):'')+'.\n\n'
        +'Copy their details into this new loan?\n'
        +'  \u2022 '+filled.length+' personal field'+(filled.length===1?'':'s')
        +(ids.length?('\n  \u2022 '+ids.length+' identity document'+(ids.length===1?'':'s')):'')
        +'\n\nNothing about the loan itself is copied \u2014 amount, tenure, rate, dates and '
        +'account number stay as they are.';
      if(!confirm(msg)) return;
      var done=0;
      LOAN_COPY_FIELDS.forEach(function(k){
        var box=$('m_'+k); if(!box) return;
        var v=src[k]; if(v==null||String(v).trim()==='') return;
        if(String(box.value||'').trim()!=='') return;   // never overwrite something typed
        box.value=v; done++;
      });
      if(ids.length && (!modalIds || !modalIds.length)){
        try{ modalIds=JSON.parse(JSON.stringify(ids)); renderIdRows(); done+=ids.length; }catch(e){}
      }
      try{ toast('\u2713 Copied '+done+' detail'+(done===1?'':'s')+' from the earlier record'); }catch(e){}
    }catch(e){}
  };

  /* Processing fee withheld at disbursement, as a percentage of the loan
     amount. Deliberately separate from the interest rate. Stored so it can be
     changed without touching code; defaults to 4%. */
  var PROC_FEE_KEY='shivam_proc_fee_pct_v1';
  function procFeePct(){
    try{
      var v=localStorage.getItem(PROC_FEE_KEY);
      if(v==null||v==='') return 4;
      var n=Number(v);
      return (isFinite(n)&&n>=0&&n<=100)?n:4;
    }catch(e){ return 4; }
  }
  window.procFeePct=procFeePct;
  window.setProcFeePct=function(v){
    var n=Number(v);
    if(!isFinite(n)||n<0||n>100){ try{ toast('Enter a percentage between 0 and 100'); }catch(e){} return false; }
    try{ localStorage.setItem(PROC_FEE_KEY, String(n)); }catch(e){}
    try{ recalc(); }catch(e){}
    return true;
  };

  function openLoan(id){
    editId = id||null;
    window._loanAutofillFor=null;   // a fresh form may offer the copy again
    window._apprDraft=null;          // an appraisal belongs to the form it was done in
    try{ var _db=$('m_deductions'); if(_db&&_db.dataset) delete _db.dataset.autoval; }catch(e){}
    $('modalTitle').textContent = id?'Edit Loan Record':'New Loan Record';
    // ID numbers open masked every time (Aadhaar/PAN privacy) — eye toggle reveals.
    try{ ['m_coid'].forEach(function(x){ var e=$(x); if(e) e.classList.add('id-masked'); }); }catch(_){}
    const f = id ? loans.find(l=>l.id===id) : {};
    // Identity documents: an unlimited list. Load from the record's `ids` array, or
    // migrate a legacy record (idtype/idproof + pan) into the list on the fly.
    modalIds = _idsFromRecord(f);
    renderIdRows();
    $('m_name').value=f.name||''; $('m_acno').value=f.acno||(id?'':nextLoanAcno());
    $('m_reltype').value=f.reltype||'son of'; $('m_relname').value=f.relname||'';
    $('m_phone').value=f.phone||''; $('m_addr').value=f.addr||'';
    $('m_type').value=f.type||'Personal'; if($('m_secured'))$('m_secured').value=f.secured?'yes':'no'; if($('m_intonly'))$('m_intonly').checked=!!f.interestOnly; $('m_principal').value=f.principal||''; $('m_rate').value=f.rate||'';
    $('m_disb').value=f.disb||''; $('m_tenure').value=f.tenure||''; $('m_tint').value=f.tint||''; $('m_tpay').value=f.tpay||'';
    $('m_emi').value=f.emi||''; $('m_due').value=f.due||'';
    // Only treat the Next Due Date as a manual override if this record was explicitly
    // flagged that way. Otherwise the due date auto-follows the disbursement/schedule.
    window._dueUserEdited = !!f.dueManual;
    window._dueTyped=false; window._dueCleared=false;   // nothing typed, nothing cleared, in THIS sitting
    try{ if(typeof apprHint==='function') apprHint(f.appraisal||null); }catch(e){}
    try{ var _ps=$('m_propsame'); if(_ps){ _ps.setAttribute('data-v', f.propSameAs||''); _ps.innerHTML='<option value="">— Its own papers —</option>'; if(f.propSameAs && typeof secSameFill==='function') secSameFill(); } }catch(e){}
    if($('m_gstmode')) $('m_gstmode').value=(f.gstOnFee==='incl')?'incl':'top';   // GST on the processing charge: on top unless this loan says otherwise
    $('m_status').value=f.status||'Active'; $('m_gname').value=f.gname||''; $('m_gphone').value=f.gphone||''; if($('m_coname'))$('m_coname').value=f.coname||''; if($('m_cophone'))$('m_cophone').value=f.cophone||''; if($('m_corel'))$('m_corel').value=f.corel||''; if($('m_coid'))$('m_coid').value=f.coid||''; if($('m_coaddr'))$('m_coaddr').value=f.coaddr||''; $('m_remarks').value=f.remarks||'';
    $('m_dob').value=f.dob||''; if($('m_grelname'))$('m_grelname').value=f.grelname||''; if($('m_gaddr'))$('m_gaddr').value=f.gaddr||''; $('m_residence').value=f.residence||''; $('m_occupation').value=f.occupation||''; $('m_designation').value=f.designation||''; $('m_officeaddr').value=f.officeaddr||''; if($('m_bgstin')) $('m_bgstin').value=f.bgstin||'';
    $('m_caseno').value=f.caseno||''; $('m_refno').value=f.refno||''; $('m_product').value=f.product||''; $('m_dealer').value=f.dealer||''; $('m_downpay').value=f.downpay||''; $('m_officer').value=f.officer||'';
    $('m_deductions').value=(f.deductions!=null?f.deductions:''); $('m_remaining').value=Math.max(0,(Number(f.principal)||0)-(Number(f.deductions)||0)-(Number(f.downpay)||0));
    $('m_propdesc').value=f.propdesc||''; $('m_propaddr').value=f.propaddr||''; $('m_proparea').value=f.proparea||''; $('m_propvalue').value=f.propvalue||''; $('m_bN').value=f.bN||''; $('m_bS').value=f.bS||''; $('m_bE').value=f.bE||''; $('m_bW').value=f.bW||''; $('m_title').value=f.title||'';
    // Manual-override tracking for Total Payable / EMI: if a saved loan's figures don't
    // match the flat-interest formula (hand-entered, or an unknown tenure), keep them as
    // they are instead of letting recalc overwrite them. New loans start fully automatic.
    window._tpayManual=false; window._emiManual=false;
    try{
      if(id){
        var _ct=calcLoanTotals(Number(f.principal)||0, Number(f.rate)||0, Number(f.tenure)||0);
        if(Number(f.tpay)>0 && Number(f.tpay)!==_ct.tpay) window._tpayManual=true;
        if(Number(f.emi)>0  && Number(f.emi)!==_ct.emi)  window._emiManual=true;
      }
    }catch(e){}
    modalPayments = Array.isArray(f.payments)? f.payments.map(p=>({...p})) : [];
    if(!modalPayments.length && Number(f.paid)>0){ modalPayments=[{date:f.disb||todayISO(), mode:'Cash', amount:Number(f.paid), cheque:'', bank:'', status:'Cleared'}]; }
    if($('pay_date')) $('pay_date').value=todayISO();
    if($('pay_mode')){ $('pay_mode').value='Cash'; payModeUI(); }
    renderPayments();
    // Restructure/Prepay lives in the Repayments tab. It's always VISIBLE so the
    // option is discoverable, but it only works on a SAVED loan — so on a brand-new
    // record the button is disabled with a hint telling the user to save first.
    try{
      var _isEdit=!!editId, _b=$('rsInFormBtn'), _h=$('rsInFormHint'), _fc=$('fcInFormBtn'), _sp=$('settlePrincBtn');
      var _isIO=!!(f && f.interestOnly);
      if(_b){ _b.disabled=!_isEdit; _b.style.background=_isEdit?'#0b7a4b':'#9aa3b2'; _b.style.opacity=_isEdit?'1':'.7'; _b.style.cursor=_isEdit?'pointer':'not-allowed'; _b.style.display=_isIO?'none':'inline-flex'; }
      // Interest-only loans use "Principal Returned" instead of Restructure/Foreclose.
      if(_fc){ _fc.disabled=!_isEdit; _fc.style.background=_isEdit?'#7c3aed':'#9aa3b2'; _fc.style.opacity=_isEdit?'1':'.7'; _fc.style.cursor=_isEdit?'pointer':'not-allowed'; _fc.style.display=_isIO?'none':'inline-flex'; }
      if(_sp){ _sp.style.display=(_isEdit && _isIO)?'inline-flex':'none'; }
      if(_h){ _h.textContent=_isEdit ? "Record a lump-sum payment and re-plan this loan's EMI or tenure, or foreclose to settle early (interest on the unpaid months is waived, after 6 EMIs are paid)." : "Save this loan first, then reopen it to record a prepayment, restructure or foreclosure."; }
    }catch(e){}
    // Always open on the first tab; refresh the pinned summary + required-field dots.
    try{ loanTab('borrower'); }catch(e){}
    try{ if(!window._loanDotsWired){ window._loanDotsWired=true; ['m_name','m_acno'].forEach(function(id){ var e=$(id); if(e) e.addEventListener('input', function(){ try{ updateLoanTabDots(); }catch(_){}}); }); } }catch(e){}
    try{ if(window._loanRefresh) window._loanRefresh(); }catch(e){}
    $('loanOverlay').classList.add('show');
  }
  function closeLoan(){ $('loanOverlay').classList.remove('show'); }
  /* Foreclose the loan currently open in the modal (must be saved first). */
  window.forecloseCurrentLoan=function(){
    if(!editId){ toast('Save the loan first, then reopen it to foreclose.'); return; }
    if(typeof forecloseLoan==='function') forecloseLoan(editId);   // opens the foreclosure dialog
  };
  /* Interest-only toggle: recompute the EMI/Total Payable/Outstanding preview live. */
  window.intOnlyToggle=function(){ try{ recalc(); }catch(e){} };
  /* Record the principal returned for the interest-only loan open in the modal. */
  window.settlePrincipalCurrent=function(){
    if(!editId){ toast('Save the loan first, then reopen it to record the principal return.'); return; }
    if(typeof settlePrincipal==='function'){ var d=settlePrincipal(editId); if(d) closeLoan(); }
  };
  /* Aadhaar/PAN privacy: the input holds the REAL value but is visually masked
     (like a password); the eye button toggles reveal. Saving always uses the
     real value, so masking never affects the stored data. */
  window.toggleIdReveal=function(btn){ try{ var inp=btn.parentNode.querySelector('input'); if(inp){ var masked=inp.classList.toggle('id-masked'); btn.textContent = masked ? '👁' : '🙈'; } }catch(e){} };

  /* ---- Loan form tabs (Borrower / Loan Terms / Property / Co-applicant / Repayments) ----
     Pure UI: every field keeps its id, so saving and all EMI/interest maths are unchanged.
     The tabs just decide which group of fields is visible at a time. */
  window.loanTab=function(name){
    try{
      document.querySelectorAll('#loanTabs .loan-tab').forEach(function(b){ b.classList.toggle('active', b.getAttribute('data-ltab')===name); });
      document.querySelectorAll('#loanOverlay .loan-panel').forEach(function(p){ p.classList.toggle('active', p.id==='ltab-'+name); });
      var body=document.querySelector('#loanOverlay .modal-body'); if(body) body.scrollTop=0;
    }catch(e){}
  };
  var LOAN_TAB_OF={ m_name:'borrower',m_acno:'borrower',m_reltype:'borrower',m_relname:'borrower',m_phone:'borrower',m_addr:'borrower',m_idlist:'borrower',m_type:'borrower',m_dob:'borrower',m_residence:'borrower',m_occupation:'borrower',m_designation:'borrower',m_officeaddr:'borrower',m_bgstin:'borrower',
    m_caseno:'terms',m_refno:'terms',m_product:'terms',m_dealer:'terms',m_downpay:'terms',m_officer:'terms',m_principal:'terms',m_deductions:'terms',m_remaining:'terms',m_rate:'terms',m_disb:'terms',m_tenure:'terms',m_tint:'terms',m_tpay:'terms',m_emi:'terms',m_due:'terms',
    m_propdesc:'property',m_propaddr:'property',m_proparea:'property',m_propvalue:'property',m_bN:'property',m_bS:'property',m_bE:'property',m_bW:'property',m_title:'property',
    m_coname:'coapp',m_cophone:'coapp',m_corel:'coapp',m_coid:'coapp',m_coaddr:'coapp',m_gname:'coapp',m_gphone:'coapp',m_remarks:'coapp',
    m_status:'repay' };
  /* saveLoan focuses a field on a validation error — jump to that field's tab first. */
  window.focusLoanField=function(id){ try{ var t=LOAN_TAB_OF[id]; if(t) loanTab(t); var el=$(id); if(el){ setTimeout(function(){ try{ el.focus(); }catch(_){} }, 20); } }catch(e){} };
  /* Pinned summary (visible on every tab) + a red dot on any tab with a missing required field. */
  function updateLoanSummary(){ try{ var emi=Number($('m_emi').value)||0, tpay=Number($('m_tpay').value)||0, paid=Number($('m_paid').value)||0, out=Math.max(0,tpay-paid);
    if($('sum_emi')) $('sum_emi').textContent=inr(emi); if($('sum_tpay')) $('sum_tpay').textContent=inr(tpay); if($('sum_out')) $('sum_out').textContent=inr(out); }catch(e){} }
  function updateLoanTabDots(){ try{
    var bMiss = !((($('m_name')||{}).value||'').trim()) || !((($('m_acno')||{}).value||'').trim());
    var tMiss = !(Number(($('m_principal')||{}).value)>0) || !(Number(($('m_tenure')||{}).value)>0) || ((($('m_rate')||{}).value||'').trim()==='');
    if($('dot-borrower')) $('dot-borrower').classList.toggle('show', !!bMiss);
    if($('dot-terms')) $('dot-terms').classList.toggle('show', !!tMiss);
  }catch(e){} }
  window._loanRefresh=function(){ updateLoanSummary(); updateLoanTabDots(); };
  /* Manual control over Total Payable / Monthly EMI. Typing a value "pins" it so the
     auto-calculator won't overwrite it (useful when the tenure/rate aren't known, or
     the EMI was agreed by hand). Clearing the field hands control back to the formula. */
  window.loanFigEdited=function(which){
    var el=$(which==='emi'?'m_emi':'m_tpay');
    var manual=!!(el && String(el.value).trim()!=='');
    if(which==='emi') window._emiManual=manual; else window._tpayManual=manual;
    // Recompute either way: recalc respects the manual flags (it won't overwrite the
    // field being typed) but DOES flow a hand-set EMI into Total Payable & Outstanding.
    try{ recalc(); }catch(e){}
  };
  function recalc(){
    const p=Number($('m_principal').value)||0, r=Number($('m_rate').value)||0, n=Number($('m_tenure').value)||0;
    var _io = !!(($('m_intonly')||{}).checked);
    if(_io){
      // Interest-only: EMI = monthly interest (principal × rate); Total Payable = principal
      // (the amount to be returned); no fixed total interest.
      /* on the principal still owed — principal already returned lowers the interest */
      var _pBack=(typeof modalPayments!=='undefined' && Array.isArray(modalPayments)) ? modalPayments.filter(function(x){ return x && x.status==='Cleared' && x.kind==='principal'; }).reduce(function(a,x){ return a+(Number(x.amount)||0); },0) : 0;
      var _mi=Math.round(Math.max(0, p-_pBack)*(r>=0?r:0)/100);
      $('m_tint').value=0;
      if(!window._tpayManual) $('m_tpay').value=p;
      if(!window._emiManual)  $('m_emi').value=_mi;
    } else if(p>0 && r>=0 && n>0){
      const _t=calcLoanTotals(p,r,n);
      if(window._tpayManual){
        /* Total Payable was typed by hand. Overwriting Total Interest from the
           rate then showed a figure that did not reconcile with it — the two
           boxes on screen disagreed by the amount of the override. Derive it
           from what the owner actually entered. */
        var _mtp=Number($('m_tpay').value)||0;
        $('m_tint').value=Math.max(0, Math.round(_mtp-p));
      } else {
        $('m_tint').value=_t.tint;
        $('m_tpay').value=_t.tpay;
      }
      if(!window._emiManual)  $('m_emi').value=_t.emi;      // keep a hand-entered Monthly EMI
    }
    // A hand-set EMI drives the Total Payable (= EMI × tenure) unless Total Payable was
    // itself overridden — so the Outstanding reflects the EMI you typed, even with no
    // interest rate entered. (Not for interest-only loans.)
    if(!_io && window._emiManual && !window._tpayManual && n>0){
      var emiV=Number($('m_emi').value)||0;
      if(emiV>0){ var tp=Math.round(emiV*n); $('m_tpay').value=tp; $('m_tint').value=Math.max(0, tp-p); }
    }
    /* ---- Processing / deductions ------------------------------------------
       A flat percentage of the loan amount is withheld at disbursement. It is
       NOT the interest rate — ROI is a separate field and is never touched
       here — it only reduces the cash handed over; the borrower still owes the
       full loan amount.
       Filled in automatically as the loan amount is typed, so the Net Disbursed
       figure is right immediately. A figure typed by hand is never overwritten:
       once the box holds anything other than the percentage of the current
       amount, it is treated as deliberate and left alone. */
    /* Applies to every loan, old or new — the processing fee is standard, so a
       record with the box still blank gets it filled in too. It only populates
       the field; nothing is written until the form is saved. */
    var _dedBox=$('m_deductions');
    if(_dedBox && !_dedBox.readOnly){
      var _pct=procFeePct();
      var _auto=(p>0 && _pct>0) ? Math.round(p*_pct/100) : 0;
      var _cur=String(_dedBox.value||'').trim();
      var _isAuto = (_cur==='') || (_dedBox.dataset && _dedBox.dataset.autoval===_cur);
      if(_isAuto && _auto>0){
        _dedBox.value=_auto;
        if(_dedBox.dataset) _dedBox.dataset.autoval=String(_auto);
      }
      var _hint=$('m_dedHint');
      if(_hint){
        var typed=(!_isAuto && _cur!=='');
        _hint.textContent = _pct>0
          ? (typed ? ('entered by hand \u2014 '+_pct+'% would be '+inr(_auto))
                   : (_pct+'% of the loan amount'))
          : '';
      }
    }
    const ded=Number($('m_deductions').value)||0;
    const dp=Number($('m_downpay').value)||0;
    // Net cash handed to the customer = loan amount, minus the processing fee,
    // minus any adjustment (dues carried over from an earlier loan). NEITHER
    // affects what the borrower owes: the EMI, total payable and interest are
    // all worked out from the loan amount alone (see calcLoanTotals, which takes
    // only principal/rate/months). These two reduce the cash paid out, nothing else.
    /* GST on the processing charge (from the registration date). On top, it is
       kept back with the charge, so the cash handed over falls by the GST; the
       loan amount, EMI and everything owed are untouched, as with the 4%. */
    var _edL = editId ? loans.find(function(l){return l.id===editId;}) : null;
    var _gstProbe={ disb:$('m_disb').value, addr:(($('m_addr')||{}).value||''), officeaddr:(($('m_officeaddr')||{}).value||''), bgstin:(($('m_bgstin')||{}).value||'').replace(/\s+/g,'').toUpperCase(), deductions:ded, gstOnFee:(($('m_gstmode')||{}).value==='incl')?'incl':'top', principal:p, downpay:dp, _test:!!(_edL&&_edL._test) };
    var _withheld=ded;
    if(typeof feeInvoiceQualifies==='function' && feeInvoiceQualifies(_gstProbe)){
      var _gs=feeGstSplit(ded, _gstProbe.gstOnFee); _withheld=_gs.total;
    }
    var _gw=$('m_gstWrap'); if(_gw) _gw.style.display=(typeof gstActive==='function' && gstActive())?'':'none';
    var _gh=$('m_gstHint'); if(_gh) _gh.innerHTML=(typeof gstFormHint==='function')?gstFormHint(_gstProbe, _edL||{}):'';
    $('m_remaining').value=Math.max(0, Math.round((p-_withheld-dp)*100)/100);
    // Build a temp record and run the REAL recomputeLoan so the preview — Next Due Date,
    // status, and outstanding (incl. cheque-bounce fees) — matches exactly what saving
    // will produce. This is what keeps the due date in sync with the disbursement date,
    // and makes the edit-time and saved "overdue" status agree.
    var _ed = editId ? loans.find(function(l){return l.id===editId;}) : null;
    var temp = Object.assign({}, _ed||{}, {
      tpay:Number($('m_tpay').value)||0, emi:Number($('m_emi').value)||0, tenure:n,
      interestOnly:_io, principal:p, rate:r,
      disb:$('m_disb').value, payments:(modalPayments||[]).map(function(x){return Object.assign({},x);}),
      dueManual: !!window._dueUserEdited,
      due: window._dueUserEdited ? $('m_due').value : (_ed?_ed.due:$('m_due').value)
    });
    var _dueMode=_applyDueChoice(temp);   // EMI day / one-off date / back to the schedule — same rule Save uses
    try{ recomputeLoan(temp); }catch(e){}
    if(!window._dueUserEdited && temp.due) $('m_due').value=temp.due;   // due follows the schedule/disbursement
    _dueHintRender(temp, _dueMode);
    const out=Math.max(0, Number(temp.outstanding)||0);
    $('m_out').value=out;
    $('m_status').value=temp.status||'Active';
    updatePaySummary(out);
    try{ if(window._loanRefresh) window._loanRefresh(); }catch(e){}
  }
  window.dueEdited=function(){ window._dueUserEdited=true; window._dueTyped=true; window._dueCleared=false; recalc(); };   // user typed a custom due date
  window.dueUseSchedule=function(){ window._dueUserEdited=false; window._dueTyped=false; window._dueCleared=true; recalc(); };   // "↻ use schedule" — drop the manual override
  /* What the Next Due Date field means, decided in ONE place and applied to
     the preview record and to the saved record alike.
       typed in this sitting, within a month of the schedule date -> EMI day
       typed, further out than that                              -> one-off date
       "use schedule" pressed                                    -> back to the disbursement day
       not touched                                               -> whatever the record already had */
  function _applyDueChoice(r){
    if(window._dueCleared){ if(typeof emiDayClear==='function') emiDayClear(r); return 'schedule'; }
    if(window._dueTyped){
      var dec=(typeof emiDayDecide==='function') ? emiDayDecide(r, ($('m_due')||{}).value||'') : {mode:'oneoff'};
      if(dec.mode==='day' && emiDayApply(r, dec)) return 'day';
      if(dec.mode==='none'){ r.dueManual=false; return 'schedule'; }     // field emptied
      delete r.dueFor;                       // a new typed date: it stands for the instalment unpaid NOW
      r.dueManual=true; return 'oneoff';
    }
    if(r.dueManual) return 'legacy';
    return (typeof emiDayOf==='function' && emiDayOf(r)) ? 'day' : 'schedule';
  }
  /* One quiet line under the field, only when the date is NOT simply following
     the disbursement day — and the way back, which the app's own safety note
     has long told people to click but which was never on the screen. */
  function _dueHintRender(r, mode){
    var el=$('m_dueHint'); if(!el) return;
    var back=' <button type="button" class="lnk" onclick="dueUseSchedule()">\u21bb use schedule</button>';
    var h='';
    if(mode==='day'){
      var d=(typeof emiDayOf==='function') ? emiDayOf(r) : 0;
      h='EMI day: <b>'+(d||'')+'</b> of each month, from this instalment on.'+back;
    } else if(mode==='oneoff'){
      h=(r && r.interestOnly ? 'Hand-set date for this instalment only.' : 'One-off date for this instalment only \u2014 it is outside this instalment\u2019s own month, so later instalments keep their day.')+back;
    } else if(mode==='legacy'){
      var can=(typeof emiDayDecide==='function') && emiDayDecide(r, ($('m_due')||{}).value||'').mode==='day';
      h='Typed by hand, for this instalment only.'+(can?' <button type="button" class="lnk" onclick="dueEdited()">Make it the EMI day</button> \u00b7':'')+back;
    }
    el.innerHTML=h;
  }
  function updatePaySummary(out){
    const cleared=(typeof window._mClearedAll==='number') ? window._mClearedAll : (Number($('m_paid').value)||0);
    const pending=(modalPayments||[]).filter(p=>p.status==='Pending').reduce((a,p)=>a+(Number(p.amount)||0),0);
    if($('m_recv')) $('m_recv').textContent=inr(cleared);
    if($('m_pend')) $('m_pend').textContent=inr(pending);
    if($('m_outTxt')) $('m_outTxt').textContent=inr(out!=null?out:(Number($('m_out').value)||0));
  }
  function payModeUI(){ const m=$('pay_mode').value; const cq=$('pay_chequeRow'); const on=$('pay_onlineRow'); if(cq) cq.style.display=(m==='Cheque')?'flex':'none'; if(on) on.style.display=(m==='Online')?'flex':'none'; }
  function addPayment(){
    const amt=Number($('pay_amt').value)||0;
    if(amt<=0){ toast('Enter a payment amount'); return; }
    const mode=$('pay_mode').value;
    const p={ pid:newPayId(), date:$('pay_date').value||todayISO(), mode, amount:amt,
      cheque: mode==='Cheque'?$('pay_cheqno').value.trim():'',
      bank: mode==='Cheque'?$('pay_bank').value.trim():'',
      ref: mode==='Online'?$('pay_ref').value.trim():'',
      status: mode==='Cheque'?$('pay_status').value:'Cleared' };
    if(mode==='Online' && $('pay_via') && $('pay_via').value) p.via=$('pay_via').value;   // UPI / NEFT / RTGS / IMPS
    if(isDuplicatePayment({payments:modalPayments}, p) && !confirm('An identical payment of '+inr(amt)+' ('+mode+') on '+fmtDate(p.date)+' is already in this list.\n\nAdd it again anyway?')){ toast('Duplicate payment not added'); return; }
    modalPayments.push(p);
    $('pay_amt').value=''; $('pay_cheqno').value=''; $('pay_bank').value=''; if($('pay_ref'))$('pay_ref').value='';
    renderPayments();
  }
  function removePayment(i){ modalPayments.splice(i,1); renderPayments(); }
  function togglePayStatus(i){ const p=modalPayments[i]; if(!p||p.mode!=='Cheque') return; p.status=(p.status==='Cleared')?'Pending':'Cleared'; renderPayments(); }
  function renderPayments(){
    /* `m_paid` is saved as l.paid, which recomputeLoan defines as cleared money
       that REDUCES THE BALANCE. Interest-only receipts are income and leave the
       principal untouched, so counting them here made the modal's Outstanding
       (tpay − paid) lower than the ledger's by every interest payment ever
       taken, until the next recompute silently corrected it. */
    const _io=!!(($('m_intonly')||{}).checked);
    const _isIntM=function(p){ if(!p) return false;
      if(_io) return p.kind!=='principal';
      return (p.intOnly===true || p.type==='Interest'); };
    const _clearedAll=(modalPayments||[]).filter(p=>p.status==='Cleared').reduce((a,p)=>a+(Number(p.amount)||0),0);
    const cleared=(modalPayments||[]).filter(p=>p.status==='Cleared' && !_isIntM(p)).reduce((a,p)=>a+(Number(p.amount)||0),0);
    $('m_paid').value=cleared;
    window._mClearedAll=_clearedAll;   // all money in, for the Received line
    const rows=(modalPayments||[]).map((p,i)=>{
      const chq=p.mode==='Cheque'?` · Chq ${esc(p.cheque||'—')}${p.bank?(' / '+esc(p.bank)):''}`:(p.mode==='Online'?` · ${(typeof payVia==='function'&&payVia(p))?esc(payVia(p))+' · ':''}Ref ${esc(p.ref||'—')}`:'');
      const badge=p.status==='Cleared'?'<span class="pp ok">Cleared</span>':(p.status==='Bounced'?'<span class="pp" style="background:#fde8e8;color:#b42318;">Bounced</span>':'<span class="pp pend">Pending</span>');
      let tog='';
      if(p.mode==='Cheque'){
        if(p.status==='Bounced'){ tog=(p._bounceFee!=null&&!p._bounceCharged)?`<button type="button" class="lnk" onclick="unbouncePay(${i})">undo</button>`:''; }
        else { tog=`<button type="button" class="lnk" onclick="togglePayStatus(${i})">${p.status==='Cleared'?'mark pending':'mark cleared'}</button> <button type="button" class="lnk del" onclick="markPayBounced(${i})">mark bounced</button>`; }
      }
      return `<div class="pay-item"><div class="pay-info"><b>${inr(p.amount)}</b> <span class="muted">${esc(p.mode)}${chq} · ${fmtDate(p.date)}</span></div><div class="pay-act">${badge}${tog}<button type="button" class="lnk del" onclick="removePayment(${i})">remove</button></div></div>`;
    }).join('');
    $('payList').innerHTML = rows || '<div class="pay-empty">No payments recorded yet.</div>';
    recalc();
  }
  /* Total payable / EMI are editable fields. If they are blank or zero (cleared by hand, or
     pasted values that never triggered recalc), fall back to the real formula so a loan can
     never be stored with zero money on it. */
  function _safeTotals(){
    const p=Number($('m_principal').value)||0, r=Number($('m_rate').value)||0, n=Number($('m_tenure').value)||0;
    let tpay=Number($('m_tpay').value)||0, emi=Number($('m_emi').value)||0;
    const calc=calcLoanTotals(p,r,n);
    if(!(tpay>0)) tpay=calc.tpay;
    if(!(emi>0))  emi=calc.emi;
    return {tpay:tpay, emi:emi};
  }
  async function saveLoan(){
    if(typeof can==='function' && !can('edit')){ toast('⚠ You do not have permission to add or edit loans. Ask an administrator.'); return; }
    const name=$('m_name').value.trim(), acno=$('m_acno').value.trim();
    const principal=Number($('m_principal').value)||0;
    if(!name){ toast('\u26a0 Please enter the borrower name.'); focusLoanField('m_name'); return; }
    if(!acno){ toast('\u26a0 Please enter the account number (A/C no.).'); focusLoanField('m_acno'); return; }
    if(loans.some(function(l){ return l.acno && acno && l.acno.toLowerCase()===acno.toLowerCase() && l.id!==editId; })){ toast('\u26a0 Account number "'+acno+'" already belongs to another borrower. Please use a unique A/C number.'); focusLoanField('m_acno'); return; }
    // Each ID is validated against its OWN type (Aadhaar as Aadhaar, PAN as PAN) \u2014
    // the type is chosen per row, so they can never validate against each other.
    var _idres=_collectIds();
    if(!_idres.ok){ toast(_idres.msg); focusLoanField('m_idlist'); return; }
    var _idList=_idres.ids, _idMir=_idMirror(_idList);
    var _ph=normPhone($('m_phone').value||'');
    if(_ph && !/^[6-9]\d{9}$/.test(_ph)){ toast('\u26a0 Phone number should be 10 digits starting with 6-9 (e.g. 9839125800).'); focusLoanField('m_phone'); return; }
    if(!_ph && !confirm('No phone number entered.\n\nWithout it you will not be able to send this borrower reminders or notices on WhatsApp.\n\nSave anyway?')){ focusLoanField('m_phone'); return; }
    var badNum=null;
    [['m_principal','Loan amount'],['m_rate','Interest rate'],['m_tpay','Total payable'],['m_emi','EMI'],['m_tenure','Tenure'],['m_paid','Amount paid'],['m_deductions','Deductions']].forEach(function(f){ var v=($(f[0])?$(f[0]).value:'').trim(); if(v!=='' && isNaN(Number(v)) && !badNum) badNum=f[1]+' ("'+v+'")'; });
    if(badNum){ toast('\u26a0 '+badNum+' is not a valid number. Please enter digits only.'); return; }
    if(principal<=0){ toast('\u26a0 Please enter the loan amount (principal) \u2014 it must be greater than zero.'); focusLoanField('m_principal'); return; }
    var _tenureV=Number($('m_tenure').value)||0;
    // Tenure may be left blank (0) when it isn't known yet \u2014 the loan still saves; you
    // fill the tenure/EMI later. Only a negative or fractional month count is rejected.
    if(_tenureV<0 || (_tenureV>0 && Math.round(_tenureV)!==_tenureV)){ toast('\u26a0 Tenure must be a whole number of months (or leave it blank if it isn\u2019t decided yet).'); focusLoanField('m_tenure'); return; }
    if((Number($('m_rate').value)||0)<0){ toast('\u26a0 Interest rate cannot be negative.'); focusLoanField('m_rate'); return; }
    if((Number($('m_emi').value)||0)<0 || (Number($('m_tpay').value)||0)<0 || (Number($('m_paid').value)||0)<0 || (Number($('m_deductions').value)||0)<0){ toast('\u26a0 Amounts cannot be negative. Please check EMI, total payable, paid and deductions.'); return; }
    /* sensible upper bounds \u2014 catch typos (extra zeros) before they reach the ledger */
    if(principal>1000000000){ toast('\u26a0 The loan amount looks too large \u2014 please check (limit \u20b9100 crore).'); focusLoanField('m_principal'); return; }
    if((Number($('m_rate').value)||0)>100){ toast('\u26a0 The interest rate looks too high \u2014 please check (over 100%).'); focusLoanField('m_rate'); return; }
    if(_tenureV>600){ toast('\u26a0 The tenure looks too long \u2014 please check (over 600 months / 50 years).'); focusLoanField('m_tenure'); return; }
    const out=Math.max(0,(_safeTotals().tpay)-(Number($('m_paid').value)||0));
    // Merge onto the existing record so fields the modal doesn't edit — charges
    // (bounce/late fees), restructure baseline, date of birth, etc. — are NOT lost
    // on edit. The explicit fields below still overwrite whatever the form changed.
    const _prevLoan = editId ? (loans.find(l=>l.id===editId)||{}) : {};
    const rec = Object.assign({}, _prevLoan, {
      id: editId||('L'+Date.now()),
      name, acno, reltype:$('m_reltype').value, relname:$('m_relname').value.trim(),
      phone:normPhone($('m_phone').value), addr:$('m_addr').value.trim(), ids:_idList, idproof:_idMir.idproof, pan:_idMir.pan,
      type:$('m_type').value, secured:(($('m_secured')||{}).value==='yes'), interestOnly:!!(($('m_intonly')||{}).checked), principal:Number($('m_principal').value)||0, rate:Number($('m_rate').value)||0,
      disb:$('m_disb').value, tenure:Number($('m_tenure').value)||0, tint:Number($('m_tint').value)||0,
      tpay:_safeTotals().tpay, emi:_safeTotals().emi, due:$('m_due').value,
      paid:Number($('m_paid').value)||0, outstanding:out, status:$('m_status').value, payments:(modalPayments||[]).map(p=>({...p})),
      gname:$('m_gname').value.trim(), gphone:$('m_gphone').value.trim(), coname:($('m_coname')||{}).value?.trim()||'', cophone:($('m_cophone')||{}).value?.trim()||'', corel:($('m_corel')||{}).value?.trim()||'', coid:($('m_coid')||{}).value?.trim()||'', coaddr:($('m_coaddr')||{}).value?.trim()||'', remarks:$('m_remarks').value.trim(),
      dob:$('m_dob').value, grelname:(($('m_grelname')||{}).value||'').trim(), gaddr:(($('m_gaddr')||{}).value||'').trim(), residence:$('m_residence').value, occupation:$('m_occupation').value.trim(), designation:$('m_designation').value.trim(), officeaddr:$('m_officeaddr').value.trim(), bgstin:(($('m_bgstin')||{}).value||'').replace(/\s+/g,'').toUpperCase(), idtype:_idMir.idtype,
      caseno:$('m_caseno').value.trim(), refno:$('m_refno').value.trim(), product:$('m_product').value.trim(), dealer:$('m_dealer').value.trim(), downpay:Number($('m_downpay').value)||0, deductions:Number($('m_deductions').value)||0, officer:$('m_officer').value.trim(),
      propdesc:$('m_propdesc').value.trim(), propaddr:$('m_propaddr').value.trim(), proparea:$('m_proparea').value.trim(), propvalue:Number($('m_propvalue').value)||0, bN:$('m_bN').value.trim(), bS:$('m_bS').value.trim(), bE:$('m_bE').value.trim(), bW:$('m_bW').value.trim(), title:$('m_title').value.trim(),
      createdAt: editId ? (loans.find(l=>l.id===editId)||{}).createdAt||todayISO() : todayISO(),
      gstOnFee: (($('m_gstmode')||{}).value==='incl')?'incl':'top',
      propSameAs: (($('m_propsame')||{}).value||'')
    });
    // A credit appraisal done in this sitting is kept with the loan (an earlier one
    // rides along via _prevLoan when nothing new was done).
    if(window._apprDraft){ rec.appraisal=window._apprDraft; }
    // Interest-only loans compute the balance differently (interest payments don't reduce
    // the principal) — recompute the record so the stored outstanding/status are correct.
    /* …without letting it touch the Next Due Date: the date just typed is only
       marked as typed further down, so this recompute put the schedule's date
       back and the first date typed on a byaj loan was lost. */
    if(rec.interestOnly){ const _dueKeep=rec.due; try{ recomputeLoan(rec); }catch(e){} rec.due=_dueKeep; }
    const _oldKey = (editId && typeof custKeyOf==='function') ? custKeyOf(_prevLoan) : '';
    // changing the terms of a restructured loan breaks its plan — ask first (49-book-check.js)
    if(editId && typeof bookEditGuard==='function' && !bookEditGuard(_prevLoan, rec)) return;
    /* two-device safety: if this loan was changed on another device since we opened it,
       warn before overwriting instead of silently winning (last-write-wins). */
    if(editId && typeof window.cloudGuardSave==='function'){
      var _g=null; try{ _g=await window.cloudGuardSave(editId); }catch(e){ _g={ok:true}; }
      if(_g && _g.ok===false){
        var _when='recently'; try{ if(_g.at) _when=new Date(_g.at).toLocaleString(); }catch(e){}
        if(!confirm('⚠ This loan was also changed on another device ('+_when+').\n\nSaving now will OVERWRITE that change.\n\nOK = overwrite with your version.\nCancel = keep the other device’s version (it will load in a moment).')){
          try{ if(typeof window.cloudPullNow==='function') window.cloudPullNow(); }catch(e){}
          closeLoan(); toast('Save cancelled — loading the other device’s version.'); return;
        }
      }
    }
    if(editId){ loans = loans.map(l=>l.id===editId?rec:l); } else { loans.unshift(rec); }
    // Apply any freshly-marked cheque bounces: add the bounce fee as a charge on THIS
    // loan so it's added to what the customer owes (see recomputeLoan).
    var _bounceCharge=null;
    (rec.payments||[]).forEach(function(p){
      if(p && Number(p._bounceFee)>0 && !p._bounceCharged){
        if(!Array.isArray(rec.charges)) rec.charges=[];
        _bounceCharge={ id:'C'+Date.now().toString(36)+Math.random().toString(36).slice(2,6), date:todayISO(), type:'Cheque bounce', amount:Number(p._bounceFee)||0, cheque:p.cheque||'', note:'Cheque returned by bank — bounce fee' };
        rec.charges.unshift(_bounceCharge);
        p._bounceCharged=true; delete p._bounceFee;
        try{ logAudit('Cheque Bounce Fee Added', inr(_bounceCharge.amount)+' — '+name+' ('+acno+')'+(p.cheque?(' cheque '+p.cheque):'')); }catch(e){}
      }
    });
    // (c) The Next Due Date is a manual override ONLY when the user typed into that field
    // directly (tracked by window._dueUserEdited). Otherwise it auto-follows the schedule:
    // recomputeLoan advances rec.due to the next unpaid EMI from the disbursement date.
    rec.dueManual = !!window._dueUserEdited;
    var _dueMode=_applyDueChoice(rec);   // sets or clears the EMI day on the record being saved
    recomputeLoan(rec);
    /* A typed date that has already passed, with the next unpaid instalment
       falling after it, is released back to the schedule by recomputeLoan.
       Say so, rather than let the field quietly change on the next open. */
    if((_dueMode==='oneoff' || _dueMode==='legacy') && !rec.dueManual && rec.due){
      toast('Next Due Date set to '+fmtDate(rec.due)+' from the schedule \u2014 the date typed has passed or that instalment is paid.', 5000);
    }
    // Guard (Fix 2): a due date before the disbursement date is almost always a mistake.
    // Only possible now via a manual override; warn so the user can correct it.
    if(rec.dueManual && rec.due && rec.disb && rec.due < rec.disb){
      toast('⚠ Next Due Date ('+rec.due+') is before the disbursement date ('+rec.disb+') — please check.');
    }
    var _gstMsg=''; try{ if(typeof gstOnLoanSave==='function') _gstMsg=gstOnLoanSave(rec)||''; }catch(e){ try{ reportError('gstOnLoanSave', String(e&&e.message||e), e&&e.stack); }catch(_){ } }
    // the borrower's personal details go to his other loans too (blanks filled; changes asked first)
    var _csMsg=''; try{ if(typeof csOnSave==='function') _csMsg=csOnSave(rec)||''; }catch(e){}
    // name or phone corrected: the customer's stored documents follow (they are filed by name + phone)
    try{ if(editId && _oldKey && typeof kycRekey==='function') kycRekey(_oldKey, custKeyOf(rec)); }catch(e){}
    logAudit(editId?'Loan Modified':'Loan Created', name+' ('+acno+')'); save(); closeLoan(); renderLoans(); var _w=[]; var _tp=Number($('m_tpay')?$('m_tpay').value:0)||0, _emi=Number($('m_emi')?$('m_emi').value:0)||0; if(_tp>0 && _tp<principal) _w.push('total payable is less than the loan amount'); if(_emi<=0) _w.push('EMI is zero'); if(!($('m_disb')&&$('m_disb').value)) _w.push('no disbursement date'); if(_w.length) toast('Saved \u2014 but please check: '+_w.join(', ')+'.'+(_gstMsg?(' '+_gstMsg+'.'):''), 6000); else toast((editId?'Record updated':'Loan record added')+(_gstMsg?(' \u2014 '+_gstMsg):'')+_csMsg, (_gstMsg||_csMsg)?6000:undefined);
    if(_bounceCharge){ try{ if(typeof waBounce==='function' && confirm('A bounce fee of '+inr(_bounceCharge.amount)+' was added to '+name+'\u2019s balance.\n\nSend the cheque-bounce notice on WhatsApp now?')) waBounce(rec, _bounceCharge); }catch(e){} }
  }
  function getBounceFee(){ try{ var v=Number(localStorage.getItem('shivam_bouncefee_v1')); return v>0?v:500; }catch(e){ return 500; } }
  function setBounceFee(v){ try{ if(v>0) localStorage.setItem('shivam_bouncefee_v1', String(v)); }catch(e){} }
  function markPayBounced(i){
    var p=modalPayments[i]; if(!p || p.mode!=='Cheque'){ toast('Only cheque payments can bounce'); return; }
    var v=prompt('Cheque bounced. Enter the bounce fee to add to what the customer owes\n(the amount your bank charged you):', String(getBounceFee()));
    if(v===null) return; var fee=Math.round(Number(v)||0); if(fee<0) fee=0; setBounceFee(fee);
    p.status='Bounced'; p._bounceFee=fee; delete p._bounceCharged;
    renderPayments();
    toast('Marked bounced \u2014 \u20b9'+fee+' fee is added when you Save; you can send the notice then.');
  }
  function unbouncePay(i){ var p=modalPayments[i]; if(!p) return; if(p._bounceCharged){ toast('Already recorded \u2014 remove the charge from the Charges screen to reverse it.'); return; } p.status='Pending'; delete p._bounceFee; renderPayments(); }
  function snapBefore(reason){ try{ localStorage.setItem('shivam_backup_snapshot', JSON.stringify({at:Date.now(), reason:reason||'', data:loans})); }catch(e){} }
  const RECYCLE_STORE='shivam_recycle_v1';
  function recycleLoad(){ try{ var a=JSON.parse(localStorage.getItem(RECYCLE_STORE)||'[]'); return Array.isArray(a)?a:[]; }catch(e){ return []; } }
  function recycleSave(arr){ try{ localStorage.setItem(RECYCLE_STORE, JSON.stringify(arr)); }catch(e){} }
  function recyclePurgeOld(){ const cut=Date.now()-30*24*60*60*1000; let arr=recycleLoad(); const keep=arr.filter(x=>(x.deletedAt||0)>=cut); if(keep.length!==arr.length) recycleSave(keep); return keep; }
  function delLoan(id){
    if(typeof can==='function' && !can('delete')){ toast('⚠ Only an administrator can delete loan records.'); return; }
    const l=loans.find(x=>x.id===id);
    // Advisory: flag instalments already due but unpaid. Warns only — never blocks.
    if(typeof warnUnpaidEmis==='function' && !warnUnpaidEmis(l,'deleting this loan')) return;
    /* warnUnpaidEmis asks "is he behind on dues TO DATE". A byaj borrower whose
       interest is fully serviced is not behind on anything, yet the whole
       principal is still out on loan — deleting that record passed silently.
       Anything with a balance now gets named before it leaves the books. */
    var _bal=Math.max(0, Math.round(Number(l&&l.outstanding)||0));
    if(_bal>0 && !(typeof warnUnpaidEmis==='function' && (dueToDate(l).outstanding>0))){
      if(!confirm('⚠  THIS LOAN STILL HAS A BALANCE\n\n'
        +((l&&l.name)||'This borrower')+((l&&l.acno)?(' — A/C '+l.acno):'')+'\n\n'
        +'Outstanding on the books:   '+inr(_bal)+'\n\n'
        +'Deleting the record does not collect the money. Continue?')) return;
    }
    if(confirm('Move loan record for '+ (l?l.name:'this borrower') +' to the Recycle Bin? You can restore it within 30 days from Settings.')){
      snapBefore('Before delete: '+(l?l.acno:''));
      try{ if(l && typeof gstOnLoanDelete==='function') gstOnLoanDelete(l); }catch(e){}
      if(l){ const bin=recyclePurgeOld(); bin.unshift(Object.assign({}, l, {deletedAt:Date.now(), deletedBy:(currentUser&&currentUser.user)||'system'})); recycleSave(bin); }
      logAudit('Loan Deleted (to Recycle Bin)', (l?l.name:'')+' ('+(l?l.acno:'')+')'); loans=loans.filter(x=>x.id!==id); save(); try{ if(typeof cloudDelete==='function') cloudDelete(id, l); }catch(_){ } try{ if(typeof autoQueueDropForLoan==='function') autoQueueDropForLoan(l); }catch(_){ } renderLoans(); if(typeof renderRecycle==='function') renderRecycle(); if(typeof renderDash==='function'){ try{ renderDash(); }catch(_){ } } toast('Moved to Recycle Bin — restorable for 30 days');
    }
  }
  /* The bin used to be purely local, so a loan deleted on the office machine
     could not be restored from the second device. The cloud keeps the whole
     record with deleted=true, so the bin now shows BOTH: this device's bin and
     anything the other device deleted.
     `_cloudBin` is a cache filled in the background — the bin renders instantly
     from local data and fills in when the fetch returns, so it never blocks or
     shows a spinner. */
  var _cloudBin = [];
  const PURGED_STORE = 'shivam_recycle_purged_v1';
  function purgedLoad(){ try{ return JSON.parse(localStorage.getItem(PURGED_STORE)||'[]')||[]; }catch(e){ return []; } }
  function purgedAdd(id){ try{ var a=purgedLoad(); if(a.indexOf(id)<0){ a.push(id); localStorage.setItem(PURGED_STORE, JSON.stringify(a.slice(-500))); } }catch(e){} }

  /* Local bin first (it has the exact deletedAt/deletedBy this device recorded),
     then anything from the cloud that is not already listed, not back in the
     live book, and not something this device chose to purge. */
  function recycleMerged(){
    var local = recyclePurgeOld();
    var seen = {};
    local.forEach(function(x){ if(x && x.id) seen[x.id]=true; });
    var live = {};
    (typeof loans !== 'undefined' ? loans : []).forEach(function(x){ if(x && x.id) live[x.id]=true; });
    var purged = {};
    purgedLoad().forEach(function(id){ purged[id]=true; });
    var cut = Date.now() - 30*24*60*60*1000;
    var extra = (_cloudBin||[]).filter(function(x){
      return x && x.id && !seen[x.id] && !live[x.id] && !purged[x.id] && (x.deletedAt||0) >= cut;
    });
    return local.concat(extra);
  }

  /* Fetch what the other device deleted, then redraw. Failure is silent: the
     bin still shows this device's own deletions. */
  function refreshRecycleFromCloud(){
    if(typeof cloudDeletedLoans !== 'function') return;
    try{
      cloudDeletedLoans().then(function(rows){
        _cloudBin = rows || [];
        try{ renderRecycle(); }catch(e){}
      }).catch(function(){});
    }catch(e){}
  }
  window.refreshRecycleFromCloud = refreshRecycleFromCloud;

  function renderRecycle(){
    const host=$('recycleList'); if(!host) return;
    const bin=recycleMerged();
    if(!bin.length){ host.innerHTML='<p style="color:var(--muted);font-size:13px;margin:6px 0;">Recycle Bin is empty. Deleted loans appear here and can be restored for 30 days.</p>'; return; }
    host.innerHTML=bin.map(function(l){
      const days=Math.max(0, 30-Math.floor((Date.now()-(l.deletedAt||0))/(24*60*60*1000)));
      return '<div style="display:flex;align-items:center;justify-content:space-between;gap:10px;border:1px solid var(--line);border-radius:8px;padding:8px 12px;margin-bottom:6px;">'+
        '<div style="font-size:13px;"><b>'+esc(l.name||'')+'</b> &middot; '+esc(l.acno||'')+' <span style="color:var(--muted);">— deleted '+(l._fromCloud?'on the other device ':'')+new Date(l.deletedAt).toLocaleDateString('en-IN')+', '+days+' day'+(days===1?'':'s')+' left</span></div>'+
        '<div style="display:flex;gap:6px;"><button class="btn btn-sm btn-primary" onclick="restoreFromRecycle(\''+l.id+'\')">Restore</button>'+
        '<button class="btn btn-sm btn-ghost" onclick="purgeFromRecycle(\''+l.id+'\')">Delete forever</button></div></div>';
    }).join('');
  }
  function openRecycleBin(){
    if(currentUser && currentUser.role!=='admin'){ toast('Only an administrator can open the Recycle Bin'); return; }
    go('backup');
    setTimeout(function(){
      try{ renderRecycle(); }catch(e){}
      try{ refreshRecycleFromCloud(); }catch(e){}
      var el=$('recycleList'); if(!el) return;
      try{ el.scrollIntoView({behavior:'smooth', block:'center'}); }catch(e){ try{ el.scrollIntoView(); }catch(_){} }
      el.style.transition='outline-color .3s'; el.style.outline='2px solid var(--accent,#2563EB)'; el.style.outlineOffset='4px'; el.style.borderRadius='8px';
      setTimeout(function(){ el.style.outline='2px solid transparent'; }, 1800);
    }, 140);
  }
  window.openRecycleBin=openRecycleBin;
  function restoreFromRecycle(id){
    let bin=recyclePurgeOld(); let item=bin.find(x=>x.id===id);
    if(!item) item=(_cloudBin||[]).find(x=>x.id===id);   // deleted on the other device
    if(!item){ toast('Not found in Recycle Bin'); return; }
    if(loans.some(x=>x.acno && item.acno && x.acno.toLowerCase()===item.acno.toLowerCase())){ toast('\u26a0 A loan with A/C "'+item.acno+'" already exists. Change or remove it first, then restore.'); return; }
    const clean=Object.assign({}, item); delete clean.deletedAt; delete clean.deletedBy; delete clean._fromCloud;
    /* Cancel any queued delete for this loan and clear its upload hash,
       or the next outbox flush tombstones the record we just restored and
       the restore is skipped as an unchanged upload. */
    try{ if(typeof cloudUndelete==='function') cloudUndelete(id); }catch(e){}
    loans.unshift(clean); try{recomputeAll();}catch(e){} save(); bin=bin.filter(x=>x.id!==id); recycleSave(bin);
    _cloudBin=(_cloudBin||[]).filter(x=>x.id!==id);   // save() already wrote deleted=false upstream
    logAudit('Loan Restored from Recycle Bin', (item.name||'')+' ('+(item.acno||'')+')');
    renderRecycle(); if(typeof renderLoans==='function') renderLoans(); if(typeof renderDash==='function') renderDash(); toast('Loan restored');
  }
  function purgeFromRecycle(id){
    if(!confirm('Permanently delete this record? This cannot be undone.')) return;
    let bin=recyclePurgeOld(); let item=bin.find(x=>x.id===id)||(_cloudBin||[]).find(x=>x.id===id); bin=bin.filter(x=>x.id!==id); recycleSave(bin);
    purgedAdd(id); _cloudBin=(_cloudBin||[]).filter(x=>x.id!==id);   // never list it again on this device
    logAudit('Loan Permanently Deleted', item?((item.name||'')+' ('+(item.acno||'')+')'):id);
    renderRecycle(); toast('Permanently deleted');
  }

