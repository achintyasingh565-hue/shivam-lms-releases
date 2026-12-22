  /* ===================== Settings & registers in the cloud =====================
     Loans, expenses, the firm details, the team list and the WhatsApp connection
     already sync. These stores still lived on ONE device only, so the phone app
     and the computer would disagree about them:

       late fee %, bounce fee, grace days, manual overdue interest, "overdue from"
       date, processing-fee %, payers linked by the bank import, message wording
       (WhatsApp / SMS), WhatsApp template names, default-notice wording,
       the GST invoice log, its deletions and its number counter,
       the NOC / RCP / LTR document register and its number counter.

     They now travel in ONE shared row of the existing app_settings table
     (key "kvsync") — no new table, nothing about loans changes.

     How a conflict is settled
       * Every store remembers WHEN it was last changed on this device. The newer
         change wins; on a tie the cloud copy wins.
       * The document register and its counter are MERGED instead (every number
         either device issued is kept; a counter only ever goes up), so a letter
         numbered on the phone and one numbered on the computer both survive.
       * Values already on a computer when this version first runs are offered to
         the cloud as "old" (time 1). A brand-new phone never offers its built-in
         defaults (time 0) — it takes the computer's values instead.
       * A change only counts as new once someone has signed in (or the first
         cloud read has finished), so start-up housekeeping never beats the cloud.

     Reads are cheap: only the row's timestamp is fetched every 30 seconds; the
     data itself is downloaded only when it has changed. */
  (function () {
    if (typeof window === 'undefined' || typeof window.Storage === 'undefined') return;
    var LS; try { LS = window.localStorage; } catch (e) { return; }
    if (!LS) return;

    var CLOUD_KEY = 'kvsync', STAMPS = 'shivam_kvsync_v1', MAX_LEN = 1800000;
    var LWW = ['shivam_latefee_v1', 'shivam_bouncefee_v1', 'shivam_lategrace_v1', 'shivam_ovdint_v1', 'shivam_ovdfrom_v1',
               'shivam_payers_v1', 'shivam_proc_fee_pct_v1', 'shivam_msg_v1', 'shivam_watpl_v1', 'shivam_dn_tpl_v1',
               'shivam_gstlog_v1', 'shivam_gstdel_v1', 'shivam_gstseq_v1'];
    var MERGE = { 'shivam_docreg_v1': _mergeReg, 'shivam_docseq_v1': _mergeSeq };
    var WATCH = {}; LWW.forEach(function (k) { WATCH[k] = 1; }); Object.keys(MERGE).forEach(function (k) { WATCH[k] = 1; });

    var SP = window.Storage.prototype, _get = SP.getItem, _set = SP.setItem, _del = SP.removeItem;
    var _applying = false, _ready = false, _busy = false, _again = false, _timer = null, _lastSeen = null, _pubTimer = null;

    function _android() { try { return !!(window.Capacitor && typeof window.Capacitor.getPlatform === 'function' && window.Capacitor.getPlatform() === 'android'); } catch (e) { return false; } }
    function _read(k) { try { return _get.call(LS, k); } catch (e) { return null; } }
    function _stamps() { try { var o = JSON.parse(_read(STAMPS) || '{}') || {}; if (!o.at || typeof o.at !== 'object') o.at = {}; return o; } catch (e) { return { at: {} }; } }
    function _saveStamps(o) { try { _set.call(LS, STAMPS, JSON.stringify(o)); } catch (e) {} }
    function _json(s, dflt) { if (s == null) return dflt; try { var v = JSON.parse(s); return v == null ? dflt : v; } catch (e) { return dflt; } }

    /* ---- merges (deterministic, so both devices reach the same text) ---- */
    function _mergeReg(local, cloud, cloudNewer) {
      var a = Array.isArray(local) ? local : [], b = Array.isArray(cloud) ? cloud : [], map = {};
      var put = function (r, prefer) { if (!r || !r.no) return; if (!map[r.no] || prefer) map[r.no] = r; };
      a.forEach(function (r) { put(r, !cloudNewer); });
      b.forEach(function (r) { put(r, cloudNewer); });
      return Object.keys(map).map(function (k) { return map[k]; })
        .sort(function (x, y) { return ((Number(x.at) || 0) - (Number(y.at) || 0)) || (String(x.no) < String(y.no) ? -1 : String(x.no) > String(y.no) ? 1 : 0); });
    }
    function _mergeSeq(local, cloud) {
      var a = (local && typeof local === 'object') ? local : {}, b = (cloud && typeof cloud === 'object') ? cloud : {}, out = {};
      Object.keys(a).concat(Object.keys(b)).sort().forEach(function (k) { out[k] = Math.max(Number(a[k]) || 0, Number(b[k]) || 0); });
      return out;
    }

    /* ---- notice local changes (any module, any code path) ---- */
    function _touched(k) {
      var st = _stamps(), cur = Number(st.at[k]) || 0;
      /* a real change: after the first cloud read, or once someone has signed in
         (start-up housekeeping runs before that and must not beat the cloud) */
      var real = _ready || !!(document.body && document.body.classList.contains('unlocked'));
      st.at[k] = real ? Date.now() : (cur || (_android() ? 0 : 1));
      _saveStamps(st);
      if (_ready) { clearTimeout(_pubTimer); _pubTimer = setTimeout(function () { kvSyncNow(); }, 2500); }
    }
    SP.setItem = function (k, v) {
      var watched = this === LS && !_applying && WATCH[k] === 1;
      var old = watched ? _read(k) : null;
      _set.call(this, k, v);
      if (watched && old !== String(v)) _touched(k);
    };
    SP.removeItem = function (k) {
      var watched = this === LS && !_applying && WATCH[k] === 1;
      var had = watched ? _read(k) != null : false;
      _del.call(this, k);
      if (watched && had) _touched(k);
    };

    /* a computer that already has these values offers them as "old" */
    (function seed() {
      if (_android()) return;
      var st = _stamps(), n = 0;
      Object.keys(WATCH).forEach(function (k) { if (!(Number(st.at[k]) > 0) && _read(k) != null) { st.at[k] = 1; n++; } });
      if (n) _saveStamps(st);
    })();

    function _apply(k, v) {
      _applying = true;
      try { if (v == null) _del.call(LS, k); else _set.call(LS, k, String(v)); } catch (e) {}
      _applying = false;
    }
    function _afterApply(keys) {
      if (!keys.length) return;
      try { if (keys.indexOf('shivam_msg_v1') >= 0 && typeof loadTpl === 'function') loadTpl(); } catch (e) {}
      try { if (typeof recomputeAll === 'function') recomputeAll(); } catch (e) {}
      try { if (typeof refreshActiveView === 'function') refreshActiveView(); } catch (e) {}
    }

    /* ---- one round: read the cloud row, merge, write back what is newer here ---- */
    async function _round(force) {
      if (typeof cloudGetSettingEx !== 'function' || typeof cloudSetSetting !== 'function') return false;
      var meta = await cloudGetSettingEx(CLOUD_KEY, 'updated_at');
      if (!meta || !meta.ok) return false;
      var st = _stamps(), dirty = Object.keys(WATCH).some(function (k) { var c = st.pub && st.pub[k]; return (Number(st.at[k]) || 0) > (Number(c) || 0); });
      var seen = meta.row ? String(meta.row.updated_at || '') : '';
      if (_ready && !force && !dirty && seen && seen === _lastSeen) return true;   // nothing new either side

      var full = meta.row ? await cloudGetSettingEx(CLOUD_KEY) : { ok: true, row: null };
      if (!full || !full.ok) return false;
      var keys = (full.row && full.row.data && full.row.data.keys && typeof full.row.data.keys === 'object') ? full.row.data.keys : {};
      var next = {}, changed = [], publish = false;
      Object.keys(keys).forEach(function (k) { next[k] = keys[k]; });

      LWW.forEach(function (k) {
        var c = keys[k], la = Number(st.at[k]) || 0, lv = _read(k);
        var ca = c ? (Number(c.at) || 0) : 0;
        if (c && ca > 0 && ca >= la) {
          var cv = (c.v == null) ? null : String(c.v);
          if (cv !== lv) { _apply(k, cv); changed.push(k); }
          st.at[k] = ca;
        } else if (la > 0 && (lv != null || c)) {
          if (lv != null && lv.length > MAX_LEN) return;               // too large to share; stays on this device
          next[k] = { v: lv, at: la }; publish = true;
        }
      });
      Object.keys(MERGE).forEach(function (k) {
        var c = keys[k], la = Number(st.at[k]) || 0, ca = c ? (Number(c.at) || 0) : 0, lv = _read(k);
        if (!c && (lv == null || lv === '[]' || lv === '{}')) return;   // nothing on either side
        var merged = MERGE[k](_json(lv, null), _json(c && c.v, null), ca >= la);
        var ms = JSON.stringify(merged);
        if (ms !== lv && (lv != null || ms !== '[]' && ms !== '{}')) { _apply(k, ms); changed.push(k); }
        if (!c || ms !== c.v) { var at = Math.max(Date.now(), ca + 1); next[k] = { v: ms, at: at }; st.at[k] = at; publish = true; }
        else st.at[k] = ca;
      });

      if (publish) {
        var w = await cloudSetSetting(CLOUD_KEY, { v: 1, keys: next, at: Date.now() });
        if (!w || !w.ok) { _saveStamps(st); _afterApply(changed); return false; }
        _lastSeen = null;                                               // read our own write's time next round
      } else {
        _lastSeen = seen;
      }
      st.pub = {}; Object.keys(WATCH).forEach(function (k) { st.pub[k] = Number(st.at[k]) || 0; });
      _saveStamps(st);
      _afterApply(changed);
      return true;
    }

    async function kvSyncNow(force) {
      if (_busy) { _again = true; return false; }
      _busy = true;
      var ok = false;
      try { ok = await _round(!!force); } catch (e) { ok = false; }
      if (ok && !_ready) _ready = true;
      _busy = false;
      if (_again) { _again = false; setTimeout(function () { kvSyncNow(); }, 300); }
      return ok;
    }
    window.kvSyncNow = kvSyncNow;
    window.kvSyncStatus = function () { return { ready: _ready, keys: Object.keys(WATCH).slice() }; };
    /* test surface — pure functions only */
    window.__kvSync = { mergeReg: _mergeReg, mergeSeq: _mergeSeq, watched: function () { return Object.keys(WATCH); } };

    /* first round soon after start (retried every 15 s until the cloud answers), then every 30 s */
    function _tick() {
      kvSyncNow().then(function (ok) {
        clearTimeout(_timer);
        _timer = setTimeout(_tick, (ok || _ready) ? 30000 : 15000);
      });
    }
    setTimeout(_tick, 4000);
    document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible') kvSyncNow(); });
  })();
