  /* ---------- init ---------- */
  load();
  bootStore();
  try{ migrateStore(); }catch(e){}
  try{ if(typeof recyclePurgeOld==='function') recyclePurgeOld(); }catch(e){}   // clear >30-day recycled records even if the bin is never opened
  /* ---------- global error reporting (errors used to vanish silently) ---------- */
  window._errSeen={}; window._errCount=0;
  function reportError(where, msg, stack){
    try{
      const key=(where+'|'+msg).slice(0,180);
      if(window._errSeen[key]) return;          /* never spam the same fault twice */
      window._errSeen[key]=1;
      if(++window._errCount>25) return;          /* hard ceiling per session */
      logAudit('App Error', (where?where+': ':'')+String(msg).slice(0,300));
      /* rolling diagnostic log (last 50) with stack traces, for support */
      try{ var lg=JSON.parse(localStorage.getItem('shivam_errlog_v1')||'[]'); if(!Array.isArray(lg)) lg=[]; lg.push({at:Date.now(), where:where||'', msg:String(msg).slice(0,300), stack:String(stack||'').slice(0,700)}); localStorage.setItem('shivam_errlog_v1', JSON.stringify(lg.slice(-50))); }catch(_){}
      if(window._errCount<=2) toast('\u26a0 Something went wrong \u2014 recorded in Settings \u203a Maintenance \u203a Diagnostics (and the Audit Log).', 6000);
    }catch(_){}
  }
  window.errorLog=function(){ try{ return JSON.parse(localStorage.getItem('shivam_errlog_v1')||'[]'); }catch(e){ return []; } };
  window.addEventListener('error', function(e){ reportError((e.filename?'':'')+'line '+(e.lineno||'?'), (e.message||'Unknown error'), e.error&&e.error.stack); });
  window.addEventListener('unhandledrejection', function(e){ reportError('async', (e.reason && (e.reason.message||e.reason))||'Unhandled rejection', e.reason&&e.reason.stack); });
  recomputeAll();
  loadTpl();
  try{ autoRemBoot(); }catch(e){}
  $('f_date').value=todayISO();
  setDoc('cert'); updateCert(); updateProp(); updateHP(); renderDash();
  $('loanOverlay').addEventListener('click', e=>{ if(e.target.id==='loanOverlay') closeLoan(); });
  setupPWA();
  if(navigator.userAgent.includes('Electron')){ const ib=document.getElementById('installBtn'); if(ib) ib.style.display='none'; }
  function loadABK(){ try{ return JSON.parse(localStorage.getItem('shivam_autobackup_v1')||'{}'); }catch(e){ return {}; } }
  function saveABK(c){ try{ localStorage.setItem('shivam_autobackup_v1', JSON.stringify(c)); }catch(e){} }
  function snapshotInfo(){ try{ return JSON.parse(localStorage.getItem('shivam_backup_snapshot')||'null'); }catch(e){ return null; } }
  let _abkTimer=null;
  function renderSafetyNudge(){ const el=$('safetyNudge'); if(!el) return; if(!currentUser||currentUser.role!=='admin'){ el.style.display='none'; return; }
    const msgs=[]; let rec=null; try{ rec=JSON.parse(localStorage.getItem('shivam_recovery_v1')||'null'); }catch(e){}
    if(!rec||!rec.hash) msgs.push('No password <b>recovery code</b> is set \u2014 generate one in Settings \u2192 Security &amp; Team so a forgotten password never locks you out.');
    const c=loadABK(); const badPh=(loans||[]).filter(l=>{ const d=String(l.phone||'').replace(/\D/g,''); return d && !((d.length===10 && /^[6-9]/.test(d)) || (d.length===12 && d.slice(0,2)==='91' && /^[6-9]/.test(d[2]))); }); if(badPh.length) msgs.push(badPh.length+' loan record(s) have an <b>invalid phone number</b> (e.g. '+esc(badPh[0].name||badPh[0].acno||'')+') \u2014 WhatsApp cannot deliver to them. Edit the record(s) to fix.'); const stale=!c.lastAt || (Date.now()-c.lastAt > 3*86400000);
    const badDue=(loans||[]).filter(l=>l && l.due && l.disb && l.due < l.disb); if(badDue.length) msgs.push(badDue.length+' loan record(s) have a <b>Next Due Date before the disbursement date</b> (e.g. '+esc(badDue[0].name||badDue[0].acno||'')+') \u2014 open the record and click \u201c\u21bb use schedule\u201d next to the due date to fix it.');
    if(window.isAndroidApp && window.isAndroidApp()){ /* phone app: no backup folder — the cloud keeps the daily copies */ }
    else if(!c.folder) msgs.push('No <b>backup folder</b> chosen \u2014 pick one in the Backup section so your records are saved outside the app.');
    else if(stale) msgs.push('Last backup was '+(c.lastAt?Math.floor((Date.now()-c.lastAt)/86400000)+' day(s) ago':'never')+' \u2014 open the Backup section and run \u201cBack up now\u201d.');
    if(msgs.length){ el.innerHTML='\u26a0\ufe0f '+msgs.join('<br>\u26a0\ufe0f '); el.style.display='block'; } else { el.style.display='none'; } }
  /* ---------------------------------------------------------------------
     Working settings that used to live ONLY on this device.

     Every one of these is read live from localStorage each time it is used
     (getLateFeeRate, getBounceFee, getLateGraceDays, getManualOvdInt,
     getOvdFrom), so writing the key is enough to apply it — there is no
     cached copy to invalidate. That is why restoring them is safe.

     They are stored as raw strings, exactly as the app writes them, so a
     value this version does not understand still round-trips unharmed. */
  var SE_SETTING_KEYS = ['shivam_latefee_v1','shivam_bouncefee_v1','shivam_lategrace_v1',
                         'shivam_ovdint_v1','shivam_ovdfrom_v1','shivam_theme',
                         'shivam_payers_v1'];   // payers linked to borrowers by the bank-statement import
  function collectSettings(){
    var o={};
    try{ SE_SETTING_KEYS.forEach(function(k){ var v=localStorage.getItem(k); if(v!=null) o[k]=v; }); }catch(e){}
    return o;
  }
  function applySettings(o){
    if(!o || typeof o!=='object') return 0;
    var n=0;
    try{
      SE_SETTING_KEYS.forEach(function(k){
        var v=o[k];
        if(v==null) return;                       // absent means "leave mine alone"
        if(v==='') { localStorage.removeItem(k); n++; return; }   // the app clears by removing
        localStorage.setItem(k, String(v)); n++;
      });
    }catch(e){}
    /* The theme is the one setting with a visible side-effect, so repaint it. */
    try{ if(typeof applyTheme==='function') applyTheme(); }catch(e){}
    return n;
  }

  function makeBackupPayload(){
    const grab=k=>{ try{ return JSON.parse(localStorage.getItem(k)||'null'); }catch(e){ return null; } };
    const wc=grab('shivam_wacfg_v1')||{}; const wcSafe=Object.assign({},wc); delete wcSafe.token; delete wcSafe.tokenEnc;
    return JSON.stringify({ app:'ShivamLMS', v:2, schema:SCHEMA_VERSION, at:new Date().toISOString(), count:(loans||[]).length, sum:(typeof _backupChecksum==='function'?_backupChecksum(loans):null), loans:loans, expenses:loadExpenses(), firm:(function(){ try{ return JSON.parse(localStorage.getItem('shivam_firm_v1')||'null'); }catch(e){ return null; } })(),
      recycle:grab('shivam_recycle_v1'), users:grab('shivam_users_v1'), watpl:grab('shivam_watpl_v1'), msgtpl:grab('shivam_msg_v1'), wacfg:wcSafe, audit:grab('shivam_audit_v1'), wahist:grab('shivam_wamsg_v1'),
      settings:collectSettings(),
      /* every tax invoice and credit note — a tax record must outlive the loan it was issued for */
      gstlog:(typeof gstLogLoad==='function'?gstLogLoad():grab('shivam_gstlog_v1')),
      /* register of numbered documents (NOC / RCP / LTR) */
      docreg:(typeof docRegLoad==='function'?docRegLoad():grab('shivam_docreg_v1')) }, null, 2);
  }
  /* Same payload, but as an object so the caller can add the document vault
     before stringifying. Kept separate so the auto-backup path is untouched. */
  function makeBackupObject(){ try{ return JSON.parse(makeBackupPayload()); }catch(e){ return null; } }
  function scheduleAutoBackup(){ clearTimeout(_abkTimer); _abkTimer=setTimeout(()=>checkAutoBackup(false), 1500); }
  async function checkAutoBackup(force){
    const c=loadABK();
    if(!force && c.enabled===false){ renderBackupStatus(); return; }
    const due = force || !c.lastAt || (Date.now()-c.lastAt >= (c.freqDays||1)*86400000);
    if(due && window.electronAPI && window.electronAPI.writeBackup && c.folder){
      try{ const fn='Shivam_Backup_'+todayISO()+'_'+new Date().toTimeString().slice(0,5).replace(':','')+'.json';
        const ok=await window.electronAPI.writeBackup({folder:c.folder, name:fn, content:makeBackupPayload()});
        if(ok){ c.lastAt=Date.now(); saveABK(c); logAudit('Auto Backup','Saved to backup folder'); } }catch(e){}
    }
    renderBackupStatus();
  }
  async function backupNow(){
    const c=loadABK();
    if(window.electronAPI && window.electronAPI.writeBackup && c.folder){
      try{ const fn='Shivam_Backup_'+todayISO()+'_'+new Date().toTimeString().slice(0,5).replace(':','')+'.json';
        const ok=await window.electronAPI.writeBackup({folder:c.folder, name:fn, content:makeBackupPayload()});
        if(ok){ c.lastAt=Date.now(); saveABK(c); logAudit('Backup','Saved to '+c.folder); toast('Backup saved to your folder'); } else toast('Could not write to the folder'); }catch(e){ toast('Backup failed'); }
    } else { exportJSON(); c.lastAt=Date.now(); saveABK(c); }
    renderBackupStatus();
  }
  async function chooseBackupFolder(){
    if(!(window.electronAPI && window.electronAPI.chooseBackupFolder)){ toast('Folder backup is available in the Mac desktop app'); return; }
    try{ const f=await window.electronAPI.chooseBackupFolder(); if(f){ const c=loadABK(); c.folder=f; saveABK(c); toast('Backup folder set'); checkAutoBackup(true); } }catch(e){}
  }
  function setAutoBackup(en){ const c=loadABK(); c.enabled=en; saveABK(c); renderBackupStatus(); if(en) checkAutoBackup(false); }
  function setAutoFreq(v){ const c=loadABK(); c.freqDays=parseInt(v)||1; saveABK(c); renderBackupStatus(); }
  function restoreSnapshot(){ const sn=snapshotInfo(); if(!sn||!sn.data){ toast('No in-app snapshot yet'); return; } if(!confirm('Restore the last in-app snapshot from '+new Date(sn.at).toLocaleString()+'? This replaces current data.')) return; loans=(typeof normalizeLoans==='function')?normalizeLoans(sn.data):sn.data; try{recomputeAll();}catch(e){} save(); logAudit('Snapshot Restored',(sn.data.length||0)+' records'); if(typeof renderLoans==='function') renderLoans(); if(typeof renderDash==='function') renderDash(); toast('Restored from in-app snapshot'); }
  function renderBackupStatus(){
    const c=loadABK(); const sn=snapshotInfo();
    const en=$('bkEnabled'); if(en) en.checked=(c.enabled!==false);
    const fq=$('bkFreq'); if(fq) fq.value=String(c.freqDays||1);
    const isDesktop=!!(window.electronAPI && window.electronAPI.writeBackup);
    const fb=$('bkFolderBtn'); if(fb) fb.style.display=isDesktop?'inline-flex':'none';
    const fi=$('bkFolderInfo'); if(fi) fi.textContent = isDesktop ? (c.folder?('Auto-saving dated backups to: '+c.folder):'Choose a folder to enable silent automatic backups on this Mac.') : 'In the desktop app you can pick a folder for silent automatic backups. In the browser, use “Back up now” to download a copy.';
    const last=c.lastAt?new Date(c.lastAt):null;
    const overdue=(c.enabled!==false) && (!c.lastAt || (Date.now()-c.lastAt >= (c.freqDays||1)*86400000));
    const dot=$('bkStatusDot'); if(dot){ dot.textContent = !c.lastAt?'No backup yet':(overdue?'Backup due':'Up to date'); dot.className='wa-stat '+((!c.lastAt||overdue)?'off':'on'); }
    const st=$('bkStatus'); if(st){ st.innerHTML = (last?('Last backup: <b>'+last.toLocaleDateString('en-GB')+' '+last.toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'})+'</b>'):'You have not made a backup yet.') + (sn?(' &middot; in-app safety snapshot updated '+new Date(sn.at).toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'})):''); }
    const banner=$('bkBanner'); if(banner){ if(isDesktop && !c.folder){ banner.style.display='block'; banner.innerHTML='⚠ <b>Automatic backups are not running yet.</b> Choose a backup folder below so a dated copy of your records is saved silently every day.'; } else if(overdue){ banner.style.display='block'; banner.innerHTML='⚠ '+(!c.lastAt?'You have not backed up your records yet.':'It has been a while since your last backup.')+' Use <b>Back up now</b> to keep them safe.'; } else banner.style.display='none'; }
    if(fb){ fb.classList.toggle('btn-primary', isDesktop && !c.folder); fb.classList.toggle('btn-ghost', !(isDesktop && !c.folder)); }
  }
  function autoBackupBoot(){ const c=loadABK(); if(c.enabled===undefined){ c.enabled=true; c.freqDays=1; saveABK(c); } renderBackupStatus(); checkAutoBackup(false);
    try{ if(window.electronAPI && window.electronAPI.writeBackup && !c.folder && !window._bkNudged){ window._bkNudged=true; setTimeout(function(){ toast('\u26a0 Automatic backups are not set up yet \u2014 choose a backup folder in Settings \u2192 Backup & Data.', 6000); }, 3000); } }catch(_){}
  }
  /* Accounts must be decrypted from the keychain BEFORE the lock screen decides whether
     an account exists - otherwise it would offer 'first-time setup' and lock you out. */
  (async function(){
    try{ await initUsersStore(); }catch(e){}
    initLock();
  })();
  applyTheme();
  autoBackupBoot();
  try{ if(window.electronAPI){ var _ib=document.getElementById('installBtn'); if(_ib) _ib.style.display='none'; } }catch(e){}
  /* ---------- global error safety net (covers the whole app) ---------- */
  (function(){
    var _lastErr=0;
    function notify(msg){ var now=Date.now(); if(now-_lastErr<4000) return; _lastErr=now; try{ if(typeof toast==='function') toast(msg, 8000); }catch(_){ } }
    function shortWhere(src,line){ try{ if(!src) return ''; var f=String(src).split('/').pop().split('?')[0]; return f?(' ['+f+(line?(':'+line):'')+']'):''; }catch(_){ return ''; } }
    function clean(m){ m=String(m||'').replace(/^Uncaught\s*/i,'').replace(/^Error:\s*/i,'').trim(); if(m.length>140) m=m.slice(0,140)+'\u2026'; return m||'Unknown error'; }
    /* This net TELLS the owner something went wrong. It must also RECORD it:
       it used to only toast, so a fault could flash on screen and leave nothing
       in the Audit Log or Diagnostics to look up afterwards. reportError
       de-duplicates, so calling it from both handlers cannot double-log. */
    function record(where, msg, stack){
      try{ if(typeof reportError==='function') reportError(where||'', msg||'', stack||''); }catch(_){ }
    }
    window.addEventListener('error', function(e){
      if(e && e.target && e.target!==window && e.target.tagName) return; /* ignore image/script load errors */
      var detail=clean(e && (e.message||(e.error&&e.error.message)))+shortWhere(e&&e.filename, e&&e.lineno);
      record(shortWhere(e&&e.filename, e&&e.lineno).replace(/^ \[|\]$/g,'') || 'window',
             clean(e && (e.message||(e.error&&e.error.message))), e&&e.error&&e.error.stack);
      notify('\u26a0 Something went wrong: '+detail+'\nIt has been recorded in Settings \u203a Maintenance \u203a Diagnostics. Your saved data is safe.');
    });
    window.addEventListener('unhandledrejection', function(e){
      var r=e&&e.reason; var detail=clean(r&&(r.message||r));
      record('async', detail, r&&r.stack);
      notify('\u26a0 An action could not be completed: '+detail+'\nIt has been recorded in Settings \u203a Maintenance \u203a Diagnostics. Your saved data is safe.');
    });
  })();
  window.addEventListener('afterprint',()=>{ if(window._docTitleBak!=null){ document.title=window._docTitleBak; window._docTitleBak=null; } document.body.classList.remove('printing-cert','printing-proposal','printing-hp','printing-hp-all','printing-fullfile','printing-report'); const ff=$('fullFilePrint'); if(ff) ff.innerHTML=''; const rp=$('reportPrint'); if(rp) rp.innerHTML=''; });
