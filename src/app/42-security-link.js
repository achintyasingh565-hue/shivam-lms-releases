  /* ===================== One property securing several loans =====================
     A borrower may pledge one property for two loans. When one of them closes,
     the papers are NOT returned — they stay as security for the loan still
     running. The No Dues Certificate and the borrower's acknowledgement must say
     so ("retained for A/C …"), not "returned", and not "unsecured".

     Which running loan holds the papers is found from the records:
       - an explicit link — "Same property as loan …" on the Property tab
         (either loan pointing at the other, or both at a third), or
       - the same borrower, another running SECURED loan, and the same property
         (address / description match).
     The NOC screen shows the result in "Property papers" and can be changed. */
  (function () {
    var _e = function (s) { return (typeof esc === 'function') ? esc(s) : String(s == null ? '' : s); };
    var _el = function (id) { return document.getElementById(id); };
    function _running(l) { return l && !l._test && !/closed|settled|foreclosed/i.test(String(l.status || '')); }
    function _key(l) { try { return (typeof custKeyOf === 'function') ? custKeyOf(l) : ''; } catch (e) { return ''; } }
    function secPropKey(l) {
      var s = String((l && (l.propaddr || l.propdesc)) || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
      return s.length >= 6 ? s : '';
    }
    function secPropText(l) {
      var t = [l && l.propdesc, l && l.propaddr].map(function (x) { return String(x || '').trim(); }).filter(Boolean).join(', ');
      return t || '';
    }
    /* running loans that hold the same property as loan l */
    function secLinkedRunning(l, book) {
      if (!l) return [];
      var k = _key(l), pk = secPropKey(l), root = l.propSameAs || '';
      return (book || []).filter(function (o) {
        if (!o || o.id === l.id || !_running(o)) return false;
        if (o.propSameAs && o.propSameAs === l.id) return true;
        if (l.propSameAs && l.propSameAs === o.id) return true;
        if (root && o.propSameAs === root) return true;
        return !!(o.secured && pk && k && _key(o) === k && secPropKey(o) === pk);
      });
    }
    window.secPropKey = secPropKey; window.secLinkedRunning = secLinkedRunning;

    /* ---------------- No Dues Certificate ---------------- */
    function _certLoan() { var id = (_el('loadLoan') || {}).value; return id ? (loans || []).find(function (x) { return x && x.id === id; }) : null; }
    window.secPapersRender = function (l) {
      var sel = _el('f_papers'); if (!sel) return;
      var linked = l ? secLinkedRunning(l, loans) : [];
      /* every other running loan of this borrower can be the one the papers are
         kept for — the other loan's record is not always marked "secured" */
      var mine = l ? (loans || []).filter(function (o) { return o && o.id !== l.id && _running(o) && _key(o) === _key(l) && linked.indexOf(o) < 0; }) : [];
      var opt = function (o, tag) { return '<option value="' + _e(o.id) + '">Retained for A/C ' + _e(o.acno || '') + (tag ? (' — ' + tag) : '') + '</option>'; };
      sel.innerHTML = '<option value="">Returned to the borrower</option>'
        + linked.map(function (o) { return opt(o, 'same property'); }).join('')
        + mine.map(function (o) { return opt(o, 'other running loan'); }).join('');
      sel.value = linked.length ? linked[0].id : '';
      var h = _el('f_papersHint');
      if (h) h.textContent = linked.length ? ('Found in your records: the same property secures running loan ' + (linked[0].acno || '') + '.') : '';
    };
    /* Every node the three versions change; each keeps its original text so the
       next change starts from the plain certificate. */
    function _nodes() {
      var pc = _el('pageCert'), pr = _el('pageRcpt');
      var rb0 = pr ? pr.querySelectorAll('.body-txt')[0] : null;
      return {
        body: pc ? pc.querySelectorAll('.body-txt')[1] : null,
        csn: _el('c_secnote'), rsn: _el('r_secnote'),
        ctitle: pc ? pc.querySelector('.doc-title') : null,
        rtitle: pr ? pr.querySelector('.doc-title') : null,
        rsub: pr ? pr.querySelector('.doc-sub') : null,
        rgot: rb0 ? rb0.querySelector('b') : null
      };
    }
    window.secNocReset = function () {
      var N = _nodes(); Object.keys(N).forEach(function (k) { if (N[k]) delete N[k].dataset.secOrig; });
    };
    function _set(n, html) { if (!n) return; if (n.dataset.secOrig == null) n.dataset.secOrig = n.innerHTML; n.innerHTML = html; }
    function _restore(n) { if (n && n.dataset.secOrig != null) { n.innerHTML = n.dataset.secOrig; delete n.dataset.secOrig; } }
    /* Three versions:
         unsecured                      → NO DUES CERTIFICATE
         secured, papers returned       → NO DUES & NO OBJECTION CERTIFICATE
         secured, papers kept for a running loan
                                        → NO DUES CERTIFICATE, and the borrower signs
                                          an ACKNOWLEDGEMENT & NO OBJECTION to the
                                          papers being kept */
    window.secApplyNoc = function () {
      var secured = ((_el('f_secured') || {}).value === 'yes');
      var wrap = _el('f_papersWrap'); if (wrap) wrap.style.display = secured ? '' : 'none';
      var lid = secured ? ((_el('f_papers') || {}).value || '') : '';
      var other = lid ? (loans || []).find(function (x) { return x && x.id === lid; }) : null;
      var N = _nodes();
      Object.keys(N).forEach(function (k) { _restore(N[k]); });
      var hi = (window._certLang === 'hi'), l = _certLoan() || {};
      if (!secured) {
        _set(N.body, hi ? 'ऋण का पूर्ण एवं अंतिम भुगतान प्राप्त हो चुका है तथा ऋण खाता बंद कर दिया गया है। उक्त ऋण के संबंध में उधारकर्ता पर कोई बकाया शेष नहीं है।'
                        : 'The full and final payment of the loan has been received and the loan account stands closed. The borrower has no outstanding dues against the said loan.');
        return;
      }
      var prop = secPropText(l) || (other ? secPropText(other) : ''), me = _e(l.acno || ((_el('f_ref') || {}).value || ''));
      var P = prop ? ('<b>' + _e(prop) + '</b>') : (hi ? 'संपत्ति' : 'the property');
      if (!other) {
        _set(N.ctitle, hi ? 'अदेयता एवं अनापत्ति प्रमाण पत्र' : 'NO DUES &amp; NO OBJECTION CERTIFICATE');
        _set(N.rsub, hi ? '( अदेयता एवं अनापत्ति प्रमाण पत्र जारी करने विषयक )' : '( No Dues &amp; No Objection Certificate Issuance )');
        _set(N.rgot, hi ? 'अदेयता एवं अनापत्ति प्रमाण पत्र' : 'No Dues &amp; No Objection Certificate');
        if (hi) {
          _set(N.csn, 'यह ऋण ' + P + ' के बंधक द्वारा सुरक्षित था। प्रतिभूति स्वरूप रखे गए मूल संपत्ति / स्वामित्व दस्तावेज़ मुक्त कर उधारकर्ता को पूर्णतः लौटा दिए गए हैं, तथा <b>शिवम एंटरप्राइजेज को उक्त संपत्ति को बंधक से मुक्त करने</b> एवं उस पर अंकित किसी भी प्रभार को निरस्त करने पर कोई आपत्ति नहीं है।');
          _set(N.rsn, 'मैं यह भी स्वीकार करता/करती हूँ कि यह एक सुरक्षित / बंधक ऋण था, तथा प्रतिभूति स्वरूप रखे गए ' + P + ' के मूल संपत्ति / स्वामित्व दस्तावेज़ मुझे पूर्णतः लौटा दिए गए हैं।');
        } else {
          _set(N.csn, 'This loan was secured by the mortgage of ' + P + '. The original property / title documents held as security have been released and handed back to the borrower in full, and <b>Shivam Enterprises has no objection to the release of the said property from the mortgage</b> and to the cancellation of any charge noted on it.');
          _set(N.rsn, 'I further acknowledge that this was a secured / mortgaged loan, and that the original property / title documents of ' + P + ' held as security have been returned and handed back to me in full.');
        }
        if (_el('c_t_secured')) _el('c_t_secured').textContent = hi ? ('सुरक्षित' + (prop ? (' — ' + prop) : '') + ' (दस्तावेज़ लौटाए गए)') : ('Secured' + (prop ? (' — ' + prop) : '') + ' (papers returned)');
        if (_el('r_t_secured')) _el('r_t_secured').textContent = hi ? 'सुरक्षित — दस्तावेज़ लौटाए गए' : 'Secured — papers returned';
        return;
      }
      var ac = _e(other.acno || '');
      _set(N.rtitle, hi ? 'पावती एवं अनापत्ति' : 'ACKNOWLEDGEMENT &amp; NO OBJECTION');
      _set(N.rsub, hi ? '( अदेयता प्रमाण पत्र · संपत्ति दस्तावेज़ प्रतिधारण )' : '( No Dues Certificate · Retention of Property Papers )');
      if (hi) {
        _set(N.body, 'ऋण का पूर्ण एवं अंतिम भुगतान प्राप्त हो चुका है तथा ऋण खाता बंद कर दिया गया है। उक्त ऋण के संबंध में उधारकर्ता पर कोई बकाया शेष नहीं है।');
        _set(N.csn, 'यह ऋण ' + P + ' के बंधक द्वारा सुरक्षित था। मूल संपत्ति / स्वामित्व दस्तावेज़ उधारकर्ता के चालू ऋण <b>खाता ' + ac + '</b> की प्रतिभूति के रूप में <b>शिवम एंटरप्राइजेज के पास सुरक्षित रखे गए हैं</b>, तथा उस ऋण के पूर्ण भुगतान पर लौटा दिए जाएंगे।');
        _set(N.rsn, 'मैं यह भी स्वीकार करता/करती हूँ कि ऋण खाता ' + me + ' ' + P + ' के बंधक द्वारा सुरक्षित था। <b>मुझे शिवम एंटरप्राइजेज द्वारा मूल संपत्ति / स्वामित्व दस्तावेज़ मेरे ऋण खाता ' + ac + ' की प्रतिभूति के रूप में रखे जाने पर कोई आपत्ति नहीं है</b>, तथा मैं सहमत हूँ कि वे उस ऋण के पूर्ण भुगतान पर ही मुझे लौटाए जाएंगे।');
      } else {
        _set(N.body, 'The full and final payment of the loan has been received and the loan account stands closed. The borrower has no outstanding dues against the said loan.');
        _set(N.csn, 'This loan was secured by the mortgage of ' + P + '. The original property / title documents are <b>retained by Shivam Enterprises</b> as security for the borrower’s other running loan <b>A/C ' + ac + '</b>, and will be returned on full repayment of that loan.');
        _set(N.rsn, 'I further acknowledge that loan A/C ' + me + ' was secured by the mortgage of ' + P + '. <b>I have no objection to Shivam Enterprises retaining the original property / title documents as security for my loan A/C ' + ac + '</b>, and I agree that they will be returned to me only on full repayment of that loan.');
      }
      var cell = (hi ? 'सुरक्षित — दस्तावेज़ खाता ' : 'Secured — papers retained for A/C ') + (other.acno || '');
      if (_el('c_t_secured')) _el('c_t_secured').textContent = (prop ? (hi ? ('सुरक्षित — ' + prop + ' (दस्तावेज़ खाता ' + (other.acno || '') + ' हेतु रखे गए)') : ('Secured — ' + prop + ' (papers retained for A/C ' + (other.acno || '') + ')')) : cell);
      if (_el('r_t_secured')) _el('r_t_secured').textContent = cell;
    };

    /* ---------------- loan form: "Same property as loan …" ---------------- */
    window.secSameFill = function () {
      var sel = _el('m_propsame'); if (!sel) return;
      var cur = sel.value || sel.getAttribute('data-v') || '';
      var me = (typeof editId !== 'undefined') ? editId : null;
      var probe = { name: (_el('m_name') || {}).value || '', phone: (_el('m_phone') || {}).value || '' }, k = _key(probe);
      var list = (loans || []).filter(function (o) { return o && o.id !== me && !o._test && (o.secured || o.id === cur); });
      list.sort(function (a, b) { return ((_key(b) === k) - (_key(a) === k)) || String(a.name || '').localeCompare(String(b.name || '')); });
      sel.innerHTML = '<option value="">— Its own papers —</option>' + list.map(function (o) {
        return '<option value="' + _e(o.id) + '"' + (o.id === cur ? ' selected' : '') + '>' + _e(o.name || '') + ' · ' + _e(o.acno || '') + (_running(o) ? '' : ' (closed)') + '</option>';
      }).join('');
    };
    window.secSamePick = function () {
      var sel = _el('m_propsame'); if (!sel || !sel.value) return;
      var o = (loans || []).find(function (x) { return x && x.id === sel.value; }); if (!o) return;
      var F = [['m_propdesc', 'propdesc'], ['m_propaddr', 'propaddr'], ['m_proparea', 'proparea'], ['m_propvalue', 'propvalue'], ['m_bN', 'bN'], ['m_bS', 'bS'], ['m_bE', 'bE'], ['m_bW', 'bW'], ['m_title', 'title']];
      var empty = F.every(function (f) { var e = _el(f[0]); return !e || !String(e.value || '').trim(); });
      if (empty || confirm('Copy the property details from loan ' + (o.acno || '') + ' into this loan?')) {
        F.forEach(function (f) { var e = _el(f[0]); if (e && o[f[1]] != null) e.value = o[f[1]]; });
      }
      var s = _el('m_secured'); if (s) s.value = 'yes';
    };
  })();
