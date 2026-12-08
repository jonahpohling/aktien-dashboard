<script id="pst-js">
/* Prüfstand v1 – Analyse-Layer: Urteil, Limits, Szenarien, Netto nach Steuern */
AK.P = {};
AK.P.obj = (v) => { if (v && typeof v === 'object') return v; if (typeof v === 'string' && /^[\[{]/.test(v.trim())) { try { return JSON.parse(v); } catch (e) {} } return v; };
AK.P.NEST = ['limits', 'teilscores', 'szenarien', 'datencheck', 'naechstes_ereignis', 'quellenbewertung', 'kalibrierung', 'technik', 'limit_historie', 'warnchips', 'ko_kriterien', 'pre_mortem', 'bull_bedingungen', 'kill_kriterien', 'tipp_pruefung', 'dividende', 'negativ_suche'];
AK.P.cache = {src: null, rows: []};
AK.P.rows = () => {
  const d = dash.data('pruefstand');
  if (d.status !== 'ok' || !Array.isArray(d.data)) return [];
  if (AK.P.cache.src !== d.data) { AK.P.cache = {src: d.data, rows: d.data.map((r) => { const o = Object.assign({}, r); for (const k of AK.P.NEST) o[k] = AK.P.obj(o[k]); return o; })}; }
  return AK.P.cache.rows;
};
AK.P.get = (sym) => AK.P.rows().find((x) => x.symbol === sym);
AK.P.stock = (sym) => { const d = dash.data('stocks'); return d.status === 'ok' && Array.isArray(d.data) ? d.data.find((x) => x.symbol === sym) : null; };
AK.P.fx = () => { const d = dash.data('fx'); const r = d.status === 'ok' && Array.isArray(d.data) && d.data[0]; return r ? Number(r.kurs) : null; };
AK.P.el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
AK.P.link = (url, text) => { if (typeof url !== 'string' || !/^https?:\/\//.test(url)) return AK.P.el('span', null, text); const a = AK.P.el('a', null, text); a.href = url; a.target = '_blank'; a.rel = 'noopener noreferrer'; return a; };
AK.P.U = {bestaetigt: ['✓', 'Bestätigt', 'pst-ok'], eingeschraenkt: ['◐', 'Eingeschränkt', 'pst-warn'], widersprochen: ['✕', 'Widersprochen', 'pst-bad'], keine_bewertung: ['?', 'Keine Bewertung', 'pst-none']};
AK.P.badge = (r, withScore = true) => {
  const u = AK.P.U[r.urteil] || AK.P.U.keine_bewertung;
  const b = AK.P.el('span', 'pst-badge ' + u[2], u[0] + ' ' + u[1]);
  b.title = 'Prüfurteil zur Frage „Jetzt kaufen?“';
  if (!withScore) return b;
  const w = AK.P.el('span', 'pst-head'); w.style.gap = '6px';
  w.append(b); if (r.pruefscore != null) w.append(AK.P.el('span', 'pst-score', r.pruefscore + '/100'));
  return w;
};
AK.P.konflikt = (r) => {
  const s = AK.P.stock(r.symbol); const sig = s ? s.signal : r.signal_alt;
  if (['Einstieg denkbar', 'Auf Rücksetzer warten'].includes(sig) && ['widersprochen', 'keine_bewertung'].includes(r.urteil)) return {t: `Achtung: Die Faustregel sagt „${sig}“, der Prüfstand widerspricht.`, cls: ''};
  if (sig === 'Abwarten' && r.urteil === 'bestaetigt') return {t: 'Die Faustregel sagt „Abwarten“, der Prüfstand sieht die Kaufthese bestätigt.', cls: 'pst-chance'};
  return null;
};
// ---------- Einstellungen und Netto-Rechnung
AK.P.DEF = {einsatz: 1000, grund: 4.90, prozent: 0.25, min: 9.90, max: 59.90, boerse_prozent: 0.0025, boerse_min: 2.50, fx_aufschlag: 0, kist: 0, freibetrag: 0};
AK.P.cfg = (() => { try { return Object.assign({}, AK.P.DEF, JSON.parse(localStorage.getItem('ak-pruefstand-cfg') || '{}')); } catch (e) { return Object.assign({}, AK.P.DEF); } })();
AK.P.save = () => { try { localStorage.setItem('ak-pruefstand-cfg', JSON.stringify(AK.P.cfg)); } catch (e) {} };
AK.P.fee = (vol) => { const c = AK.P.cfg; const prov = Math.min(Math.max(+c.grund + vol * c.prozent / 100, +c.min), +c.max); return prov + Math.max(+c.boerse_min, vol * c.boerse_prozent / 100); };
AK.P.taxRate = () => { const k = Number(AK.P.cfg.kist) / 100; const a = 0.25 / (1 + 0.25 * k); return a + a * 0.055 + a * k; };
AK.P.kaufbasis = (r) => {
  const l = r.limits || {};
  if (l.kauflimit_eur) return {eur: l.kauflimit_eur, basis: 'Kauflimit'};
  const s = AK.P.stock(r.symbol);
  const eur = s ? (s.price_eur != null ? s.price_eur : (s.currency === 'EUR' ? s.price : null)) : null;
  return eur ? {eur, basis: 'aktueller Kurs (kein Kauflimit)'} : null;
};
AK.P.netto = (r, s, fxf = 1) => {
  const c = AK.P.cfg; const kb = AK.P.kaufbasis(r); if (!kb) return null;
  const fx = AK.P.fx(); const usd = (r.waehrung || 'USD') === 'USD';
  let ziel = s.kursziel_eur;
  if (usd && s.kursziel_usd != null && fx) ziel = s.kursziel_usd / (fx * fxf);
  if (ziel == null) return null;
  const fxA = usd ? (Number(c.fx_aufschlag) || 0) / 100 : 0;
  const stueck = Math.floor((c.einsatz - AK.P.fee(c.einsatz)) / (kb.eur * (1 + fxA)));
  if (stueck < 1) return {stueck: 0, basis: kb.basis, kauf: kb.eur};
  const vol = stueck * kb.eur; const gebK = AK.P.fee(vol) + vol * fxA; const kaufkosten = vol + gebK;
  const vVol = stueck * ziel; const gebV = AK.P.fee(vVol) + vVol * fxA; const erloes = vVol - gebV;
  const vor = erloes - kaufkosten;
  const steuer = vor > 0 ? Math.max(0, vor - (Number(c.freibetrag) || 0)) * AK.P.taxRate() : 0;
  const nach = vor - steuer;
  return {basis: kb.basis, kauf: kb.eur, ziel, stueck, vol, gebK, kaufkosten, vVol, gebV, erloes, vor, steuer, nach, pct: nach / kaufkosten * 100};
};
AK.P.ew = (r) => { let ev = 0, ok = false; for (const s of r.szenarien || []) { const n = AK.P.netto(r, s); if (n && n.nach != null) { ev += (s.wahrscheinlichkeit || 0) / 100 * n.nach; ok = true; } } return ok ? ev : null; };
AK.P.eur = (v) => v == null ? '–' : AK.f2(v) + ' €';
AK.P.eur0 = (v) => v == null ? '–' : (v > 0 ? '+' : v < 0 ? '−' : '') + AK.loc.format(',.0f')(Math.abs(v)) + ' €';
AK.P.SZ = {tail: 'Extrem', bear: 'Bear', base: 'Base', bull: 'Bull'};
// ---------- Limit-Leiste
AK.P.lbar = (r) => {
  const l = r.limits || {}; const s = AK.P.stock(r.symbol);
  const kurs = s ? (s.price_eur != null ? s.price_eur : s.price) : null;
  const pts = [['Kurs', kurs, 'pst-mk-kurs', 'up'], ['Kauf 1', l.kauflimit_eur, 'pst-mk-kauf', 'dn'], ['Kauf 2', l.tranche_2_eur, 'pst-mk-kauf', 'dn'], ['TP1', l.tp1_eur, 'pst-mk-tp', 'up'], ['TP2', l.tp2_eur, 'pst-mk-tp', 'up'], ['Stopp-Marke', l.invalidierung_eur, 'pst-mk-inv', 'dn']].filter((p) => p[1] != null && p[1] > 0);
  if (pts.length < 2) return null;
  const vs = pts.map((p) => p[1]); const lo = Math.min(...vs), hi = Math.max(...vs); const pad = (hi - lo) * 0.06 || hi * 0.05;
  const x = (v) => ((v - lo + pad) / (hi - lo + 2 * pad)) * 100;
  const box = AK.P.el('div', 'pst-lbar'); box.setAttribute('role', 'img');
  box.setAttribute('aria-label', 'Limit-Leiste: ' + pts.map((p) => p[0] + ' ' + AK.f2(p[1]) + ' €').join(', '));
  box.append(AK.P.el('div', 'pst-lbar-track'));
  if (l.kauflimit_eur && l.tp1_eur) { const z = AK.P.el('div', 'pst-lbar-zone'); z.style.left = x(l.kauflimit_eur) + '%'; z.style.width = (x(l.tp1_eur) - x(l.kauflimit_eur)) + '%'; z.style.background = 'color-mix(in srgb,var(--color-ok) 22%,transparent)'; box.append(z); }
  if (l.invalidierung_eur && (l.tranche_2_eur || l.kauflimit_eur)) { const lo2 = l.tranche_2_eur || l.kauflimit_eur; const z = AK.P.el('div', 'pst-lbar-zone'); z.style.left = x(l.invalidierung_eur) + '%'; z.style.width = (x(lo2) - x(l.invalidierung_eur)) + '%'; z.style.background = 'color-mix(in srgb,var(--color-bad) 18%,transparent)'; box.append(z); }
  const leg = AK.P.el('div', 'pst-facts'); leg.style.marginTop = '2px';
  for (const [name, v, cls] of pts) {
    const m = AK.P.el('span', 'pst-mk ' + cls); m.style.left = x(v) + '%'; m.title = name + ': ' + AK.f2(v) + ' €';
    box.append(m);
    const it = AK.P.el('span'); const dot = AK.P.el('span', 'pst-dot ' + cls); it.append(dot, name + ' ', AK.P.el('b', null, AK.loc.format(v < 10 ? ',.2f' : ',.0f')(v) + ' €')); leg.append(it);
  }
  const w = AK.P.el('div'); w.append(box, leg);
  return w;
};
// ---------- Szenario-Balken (Gewinn nach Steuern in €)
AK.P.szBars = (r) => {
  const sz = (r.szenarien || []).slice().sort((a, b) => (a.kursziel || 0) - (b.kursziel || 0));
  const all = sz.map((s) => ({s, n: AK.P.netto(r, s)}));
  const rows = all.filter((x) => x.n && x.n.nach != null);
  if (!rows.length && all.some((x) => x.n && x.n.stueck === 0)) { const kb = AK.P.kaufbasis(r); return AK.P.el('p', 'pst-k', `Mit ${AK.loc.format(',.0f')(AK.P.cfg.einsatz)} € Einsatz ist keine ganze Aktie drin (1 Stück ≈ ${AK.P.eur(kb && kb.eur)}). Einsatz über ⚙ erhöhen, dann erscheint die Netto-Rechnung.`); }
  if (!rows.length) return null;
  const mx = Math.max(1, ...rows.map((x) => Math.abs(x.n.nach)));
  const g = AK.P.el('div', 'pst-sz');
  for (const {s, n} of rows) {
    const tr = AK.P.el('div', 'pst-sz-track');
    const z = AK.P.el('span', 'pst-sz-zero'); z.style.left = '50%'; tr.append(z);
    const b = AK.P.el('span', 'pst-sz-bar'); const w = Math.abs(n.nach) / mx * 50;
    b.style.width = w + '%'; b.style.left = n.nach >= 0 ? '50%' : (50 - w) + '%'; b.style.background = n.nach >= 0 ? 'var(--color-ok)' : 'var(--color-bad)';
    tr.append(b);
    g.append(AK.P.el('span', 'pst-sz-name', (AK.P.SZ[s.name] || s.name) + ' ' + (s.wahrscheinlichkeit || 0) + ' %'), tr, AK.P.el('span', 'pst-sz-val ' + (n.nach >= 0 ? 'ak-good' : 'ak-bad'), AK.P.eur0(n.nach)));
  }
  const ev = AK.P.ew(r); const kb = AK.P.kaufbasis(r);
  const w = AK.P.el('div');
  const evp = AK.P.el('p', 'pst-ev pst-k'); evp.style.margin = '4px 0 0';
  evp.append('Erwartungswert nach Steuern: ', AK.P.el('b', ev >= 0 ? 'ak-good' : 'ak-bad', AK.P.eur0(ev)), ` · Einsatz ${AK.loc.format(',.0f')(AK.P.cfg.einsatz)} €, Kauf zum ${kb ? kb.basis : '–'}`);
  w.append(g, evp);
  return w;
};
AK.P.facts = (r) => {
  const l = r.limits || {}; const f = AK.P.el('div', 'pst-facts');
  const add = (k, v) => { const s = AK.P.el('span'); s.append(k + ' ', AK.P.el('b', null, v)); f.append(s); };
  if (l.crv != null) add('CRV', AK.loc.format(',.1f')(l.crv));
  if (l.ausfuehrungswahrscheinlichkeit_kauf != null) add('Ausführung in 10 Tagen', l.ausfuehrungswahrscheinlichkeit_kauf < 0.01 ? 'unter 1 %' : AK.loc.format(',.0f')(l.ausfuehrungswahrscheinlichkeit_kauf * 100) + ' %');
  if (l.gueltig_bis && (l.kauflimit_eur || l.kauflimit_usd)) add('gültig bis', AK.date(l.gueltig_bis));
  if (l.nur_halbe_tranche) add('', 'nur halbe Tranche (Termin)');
  if (l.nur_fuer_bestand) add('', 'kein Kauflimit – Marken nur für Bestand');
  return f.childNodes.length ? f : null;
};
// ---------- Kachel-Box
AK.P.cardBox = (sym) => {
  const r = AK.P.get(sym); if (!r) return null;
  const box = AK.P.el('div', 'pst-box');
  const head = AK.P.el('div', 'pst-head'); head.append(AK.P.el('span', 'pst-k', 'Prüfstand'), AK.P.badge(r));
  if (r.analyse_tiefe) head.append(AK.P.el('span', 'pst-k', (r.analyse_tiefe === 'voll' ? 'voll geprüft ' : 'aktualisiert ') + AK.date(r.stand_voll || r.stand)));
  box.append(head);
  const k = AK.P.konflikt(r); if (k) box.append(AK.P.el('p', 'pst-konflikt ' + k.cls, k.t));
  if (r.urteil_kurz) box.append(AK.P.el('p', 'pst-kurz', r.urteil_kurz));
  const wc = (r.warnchips || []).filter(Boolean);
  if (wc.length) { const c = AK.P.el('div', 'pst-chips'); for (const w of wc) c.append(AK.P.el('span', 'pst-chip' + (/Messer|unsicher|widerspr/i.test(w) ? ' pst-chip-bad' : ''), w)); box.append(c); }
  const lb = AK.P.lbar(r); if (lb) box.append(lb);
  const fa = AK.P.facts(r); if (fa) box.append(fa);
  const sz = AK.P.szBars(r); if (sz) box.append(sz);
  return box;
};
// ---------- Nachrichten: Quellen-Tier
AK.P.T1 = /(^|\.)(sec\.gov|bundesanzeiger\.de|fda\.gov|ema\.europa\.eu|defense\.gov|war\.gov|bundestag\.de|bmvg\.de|federalreserve\.gov|ecb\.europa\.eu|bls\.gov|ec\.europa\.eu|europa\.eu)$|^(investor|investors|ir)\./;
AK.P.T2 = /(^|\.)(reuters\.com|bloomberg\.com|ft\.com|wsj\.com|handelsblatt\.com|faz\.net|barrons\.com|cnbc\.com|theinformation\.com|nikkei\.com|boersen-zeitung\.de|economist\.com|apnews\.com|spiegel\.de|sueddeutsche\.de|nytimes\.com|washingtonpost\.com)$/;
AK.P.T3 = /(^|\.)(stockanalysis\.com|marketscreener\.com|finanzen\.net|finanzen\.at|ariva\.de|onvista\.de|boerse\.de|yahoo\.com|investing\.com|marketwatch\.com|benzinga\.com|tipranks\.com|zacks\.com|boerse-frankfurt\.de|deutsche-boerse\.com|euronext\.com|morningstar\.com|morningstar\.de|dpa-afx\.de|businesswire\.com|prnewswire\.com|globenewswire\.com|biospace\.com|fiercepharma\.com|fiercebiotech\.com|statnews\.com|spacenews\.com|defensenews\.com|breakingdefense\.com|trendforce\.com)$/;
AK.P.tierOf = (url) => { let h = ''; try { h = new URL(url).hostname.replace(/^www\./, ''); } catch (e) { return 4; } return AK.P.T1.test(h) ? 1 : AK.P.T2.test(h) ? 2 : AK.P.T3.test(h) ? 3 : 4; };
AK.P.newsOnlyAB = false;
AK.P.newsRow = (url) => { const d = dash.data('webnews'); return d.status === 'ok' && Array.isArray(d.data) ? d.data.find((x) => x.url === url) : null; };
AK.P.decorateNews = (root) => {
  const ul = root.querySelector ? root.querySelector('ul.ak-news') : null;
  if (ul && !ul.parentElement.querySelector('.pst-newsbar')) {
    const bar = AK.P.el('label', 'pst-newsbar');
    const cb = document.createElement('input'); cb.type = 'checkbox'; cb.checked = AK.P.newsOnlyAB;
    cb.addEventListener('change', () => { AK.P.newsOnlyAB = cb.checked; AK.P.decorate(true); });
    bar.append(cb, 'Nur Meldungen mit Konfidenz A/B zeigen (vom Prüfstand bewertet) · Tier 1 = Primärquelle, 2 = Qualitätspresse, 3 = Portal, 4 = Meinung/unbelegt');
    ul.parentElement.insertBefore(bar, ul);
  }
  for (const li of document.querySelectorAll('ul.ak-news-list > li')) {
    const a = li.querySelector('a[href]'); const url = a ? a.getAttribute('href') : null;
    const row = url ? AK.P.newsRow(url) : null;
    const tier = row && row.quelle_tier ? Number(row.quelle_tier) : (url ? AK.P.tierOf(url) : 4);
    const conf = row && row.konfidenz ? String(row.konfidenz) : null;
    li.hidden = AK.P.newsOnlyAB && !(conf === 'A' || conf === 'B');
    if (li.hasAttribute('data-pst')) continue;
    li.setAttribute('data-pst', '1');
    const meta = li.querySelector('.ak-meta'); if (!meta) continue;
    const w = AK.P.el('span', 'pst-newsbadges');
    const t = AK.P.el('span', 'pst-tier', 'Tier ' + tier); t.title = ['', 'Primärquelle', 'Qualitätsjournalismus', 'Portal/Aggregator', 'Meinung, Promotion oder unbekannt'][tier]; w.append(t);
    if (conf) { const c = AK.P.el('span', 'pst-conf pst-conf-' + conf, conf); c.title = 'Konfidenz (A = sehr belastbar … E = schwach)'; w.append(c); }
    if (row && row.eingepreist) w.append(AK.P.el('span', 'pst-tier', 'eingepreist: ' + row.eingepreist));
    meta.append(w);
  }
};
// ---------- Dekorieren (Kacheln, Watchlist, News, Detail)
AK.P.decorate = (force) => {
  if (force) {
    for (const b of document.querySelectorAll('.pst-box, .pst-mini-b')) b.remove();
    for (const e of document.querySelectorAll('[data-pst]')) e.removeAttribute('data-pst');
  }
  const has = AK.P.rows().length > 0;
  if (has) {
    for (const card of document.querySelectorAll('.ak-card[data-sym]:not([data-pst])')) {
      card.setAttribute('data-pst', '1');
      const b = AK.P.cardBox(card.getAttribute('data-sym')); if (b) card.append(b);
    }
    for (const tr of document.querySelectorAll('tr[data-sym]:not([data-pst])')) {
      tr.setAttribute('data-pst', '1');
      if (tr.closest('.pst-tbl')) continue;
      const r = AK.P.get(tr.getAttribute('data-sym')); if (!r) continue;
      const td = tr.lastElementChild; if (!td) continue;
      const b = AK.P.badge(r, false); b.classList.add('pst-mini-b'); b.textContent = (AK.P.U[r.urteil] || AK.P.U.keine_bewertung)[0] + ' ' + (r.pruefscore != null ? r.pruefscore : '');
      td.append(b);
    }
  }
  AK.P.decorateNews(document);
  AK.P.decorateDetail();
};
AK.P.sched = false;
AK.P.kick = () => { if (AK.P.sched) return; AK.P.sched = true; requestAnimationFrame(() => { AK.P.sched = false; AK.P.decorate(false); }); };
try { new MutationObserver(AK.P.kick).observe(document.querySelector('.ak-wrap') || document.body, {childList: true, subtree: true}); } catch (e) {}
// ---------- Kurschart: Limits als Linien (Kurswährung des Charts)
AK.chartLevels = () => {
  const sym = AK.detailSym; if (!sym) return [];
  const r = AK.P.get(sym); const s = AK.P.stock(sym); if (!r || !s) return [];
  const l = r.limits || {}; const inEur = s.price_eur != null || s.currency === 'EUR';
  const v = (k) => inEur ? l[k + '_eur'] : (l[k + '_usd'] != null ? l[k + '_usd'] : l[k + '_eur']);
  return [['Kauf 1', v('kauflimit'), 'var(--color-ok)'], ['Kauf 2', v('tranche_2'), 'var(--color-ok)'], ['TP1', v('tp1'), '#2f7fd8'], ['TP2', v('tp2'), '#2f7fd8'], ['Stopp-Marke', v('invalidierung'), 'var(--color-bad)']]
    .filter((x) => x[1] != null && x[1] > 0).map(([label, val, col]) => ({label, v: val, col}));
};
// ---------- Detailfenster
AK.P.decorateDetail = () => {
  const host = document.querySelector('#ak-detail .ak-modal-in');
  if (!host || !AK.detailSym || host.querySelector('.pst-detail')) return;
  const r = AK.P.get(AK.detailSym); if (!r) return;
  const anchor = host.querySelector('.ak-m-chart'); if (!anchor) return;
  const after = anchor.nextElementSibling && anchor.nextElementSibling.classList.contains('ak-m-src') ? anchor.nextElementSibling : anchor;
  after.after(AK.P.detail(r));
};
AK.P.detail = (r) => {
  const E = AK.P.el; const d = E('details', 'pst-detail'); d.open = true;
  const sm = E('summary'); sm.append('Prüfstand', AK.P.badge(r), E('span', 'pst-k', (r.analyse_tiefe === 'voll' ? 'voll geprüft ' : 'Delta-Prüfung ') + AK.date(r.stand_voll || r.stand) + (r.datencheck && r.datencheck.status ? ' · Daten: ' + r.datencheck.status.replace('eingeschraenkt', 'eingeschränkt') : '')));
  d.append(sm);
  const k = AK.P.konflikt(r); if (k) d.append(E('p', 'pst-konflikt ' + k.cls, k.t));
  if (r.urteil_kurz) d.append(E('p', 'pst-kurz', r.urteil_kurz));
  const sec = (title) => { const s = E('div', 'pst-sec'); s.append(E('h4', null, title)); d.append(s); return s; };
  const list = (items) => { const ul = E('ul', 'pst-list'); for (const t of items || []) ul.append(E('li', null, t)); return ul; };
  // Limits
  const l = r.limits || {}; const sL = sec('Kauf- und Verkaufsmarken');
  const lb = AK.P.lbar(r); if (lb) sL.append(lb);
  const fa = AK.P.facts(r); if (fa) sL.append(fa);
  const usd = (r.waehrung || 'USD') === 'USD';
  const tb = E('table', 'pst-tbl'); const th = E('tr'); for (const h of ['Marke', 'Euro', usd ? 'Dollar' : '']) th.append(E('th', null, h)); tb.append(th);
  for (const [n, key] of [['Kauflimit (Tranche 1)', 'kauflimit'], ['Tranche 2', 'tranche_2'], ['Teilverkauf TP1', 'tp1'], ['Rest TP2', 'tp2'], ['Stopp-Marke (These gebrochen)', 'invalidierung']]) {
    if (l[key + '_eur'] == null && l[key + '_usd'] == null) continue;
    const tr = E('tr'); tr.append(E('td', null, n), E('td', null, AK.P.eur(l[key + '_eur'])), E('td', null, usd && l[key + '_usd'] != null ? AK.f2(l[key + '_usd']) + ' $' : '')); tb.append(tr);
  }
  sL.append(tb);
  const why = []; if (l.kauflimit_grund) why.push(l.kauflimit_grund); if (l.herleitung) why.push(l.herleitung);
  if (l.warnung) why.push(l.warnung);
  why.push('Die Euro-Werte verschieben sich mit dem Wechselkurs. Stopp-Orders können bei Kurslücken deutlich schlechter ausgeführt werden; ob du eine setzt, entscheidest du selbst.');
  if (l.handelbarkeit) why.push('Handelbarkeit: ' + l.handelbarkeit + '.');
  sL.append(list(why));
  // Szenarien mit Netto-Rechnung
  const sS = sec('Szenarien (12 Monate) und Gewinn nach Steuern');
  const bars = AK.P.szBars(r); if (bars) sS.append(bars);
  const sz = (r.szenarien || []).slice().sort((a, b) => (a.kursziel || 0) - (b.kursziel || 0));
  if (sz.length) {
    const wrap = E('div', 'pst-scroll'); const t = E('table', 'pst-tbl pst-netto');
    const hr = E('tr'); hr.append(E('th', null, '')); for (const s of sz) hr.append(E('th', null, (AK.P.SZ[s.name] || s.name) + ' · ' + s.wahrscheinlichkeit + ' %')); t.append(hr);
    const ns = sz.map((s) => AK.P.netto(r, s));
    const AN = {eps: 'Gewinn je Aktie', eps_ntm: 'Gewinn je Aktie (12 M.)', eps_2028: 'Gewinn je Aktie 2028', umsatz_wachstum: 'Umsatzwachstum', multiple: 'Bewertung', marge: 'Marge', marge_pct: 'Marge %', umsatz_mrd: 'Umsatz Mrd.', umsatz_2028_mrd: 'Umsatz 2028 Mrd.', umsatz_mio: 'Umsatz Mio.', verwaesserung: 'Verwässerung'};
    const ann = (s) => Object.entries(s.annahmen || {}).filter(([k]) => k !== 'eurusd').map(([k, v]) => (AN[k] || k.replace(/_/g, ' ')) + ': ' + (typeof v === 'number' ? AK.loc.format(',')(v) : v)).join(' · ');
    const rowsDef = [
      ['Annahmen', (s) => ann(s)], ['Auslöser', (s) => s.ausloeser || ''],
      ['Kursziel', (s) => (s.kursziel_usd != null ? AK.f2(s.kursziel_usd) + ' $ · ' : '') + AK.P.eur(s.kursziel_eur)],
      ['Stück', (s, n) => n ? String(n.stueck) : '–'], ['Kaufkosten inkl. Gebühren', (s, n) => n && n.stueck ? AK.P.eur(n.kaufkosten) : '–'],
      ['Verkaufserlös nach Gebühren', (s, n) => n && n.stueck ? AK.P.eur(n.erloes) : '–'], ['Gewinn vor Steuern', (s, n) => n && n.stueck ? AK.P.eur0(n.vor) : '–'],
      ['Steuer', (s, n) => n && n.stueck ? (n.vor > 0 ? AK.P.eur(n.steuer) : 'keine – verrechenbarer Verlust (Aktientopf)') : '–'],
      ['Gewinn nach Steuern', (s, n) => n && n.stueck ? AK.P.eur0(n.nach) + ' (' + AK.pct(n.pct) + ')' : '–'],
    ];
    if (usd) {
      rowsDef.push(['… wenn der Euro 10 % steigt', (s) => { const n = AK.P.netto(r, s, 1.1); return n && n.stueck ? AK.P.eur0(n.nach) : '–'; }]);
      rowsDef.push(['… wenn der Euro 10 % fällt', (s) => { const n = AK.P.netto(r, s, 0.9); return n && n.stueck ? AK.P.eur0(n.nach) : '–'; }]);
    }
    for (const [lab, fn] of rowsDef) {
      const tr = E('tr'); tr.append(E('td', null, lab));
      sz.forEach((s, i) => { const c = E('td', null, fn(s, ns[i])); if (lab === 'Annahmen' || lab === 'Auslöser') { c.style.whiteSpace = 'normal'; c.style.textAlign = 'left'; c.style.minWidth = '150px'; } tr.append(c); });
      t.append(tr);
    }
    wrap.append(t); sS.append(wrap);
    const kb = AK.P.kaufbasis(r); const worst = ns.filter((n) => n && n.stueck).reduce((m, n) => Math.min(m, n.nach), Infinity);
    const notes = [`Rechnung mit ${AK.loc.format(',.0f')(AK.P.cfg.einsatz)} € Einsatz, Kauf zum ${kb ? kb.basis + ' (' + AK.P.eur(kb.eur) + ')' : '–'}, Gebühren und Steuersatz ${AK.loc.format(',.2f')(AK.P.taxRate() * 100)} % laut Einstellungen.`];
    if (isFinite(worst)) notes.push('Größter plausibler Verlust nach Steuereffekt: ' + AK.P.eur0(worst) + '.');
    if (l.ausfuehrungswahrscheinlichkeit_kauf != null && l.ausfuehrungswahrscheinlichkeit_kauf < 0.3) notes.push('Das Kauflimit wird in den nächsten 10 Handelstagen voraussichtlich nicht erreicht (Wahrscheinlichkeit ' + (l.ausfuehrungswahrscheinlichkeit_kauf < 0.01 ? 'unter 1 %' : AK.loc.format(',.0f')(l.ausfuehrungswahrscheinlichkeit_kauf * 100) + ' %') + ').');
    const kal = r.kalibrierung || {};
    if (kal.jahresvola_pct != null) notes.push(`Kalibrierung: Jahresschwankung ${AK.f1(kal.jahresvola_pct)} %, Szenario-Spanne ${kal.spanne_in_sigma != null ? AK.loc.format(',.2f')(kal.spanne_in_sigma) + ' σ' : '–'}${kal.ok === false ? ' – enger als die Schwankung. ' + (r.kalibrierung_begruendung || '') : '.'}`);
    if (r.fair_value_gewichtet != null) notes.push('Wahrscheinlichkeitsgewichteter Kurs: ' + AK.f2(r.fair_value_gewichtet) + (usd ? ' $' : ' €') + '. Alle Kursziele und Wahrscheinlichkeiten sind Schätzungen von Claude.');
    const dv = r.dividende; if (dv && dv.hinweis) notes.push('Dividende: ' + dv.hinweis);
    sS.append(list(notes));
  }
  // Teilscores
  const sT = sec('Red-Team-Prüfung: ' + (r.pruefscore != null ? r.pruefscore + ' von 100 Punkten' : 'kein Score'));
  const NM = {p1_trend: 'Trend und Technik', p2_bewertung: 'Bewertung', p3_qualitaet_bilanz: 'Qualität und Bilanz', p4_revisionen_news: 'Schätzungen und Nachrichten', p5_makro_sektor: 'Makro und Sektor', p6_ereignisrisiko: 'Ereignisrisiko', p7_datenlage: 'Datenlage und Quellen'};
  const g = E('div', 'pst-ts');
  for (const [key, name] of Object.entries(NM)) {
    const t = (r.teilscores || {})[key]; if (!t) continue;
    const left = E('div'); left.append(E('b', null, name), E('div', 'pst-k', (t.punkte != null ? t.punkte : '–') + ' / ' + t.max));
    const bar = E('div', 'pst-ts-bar'); const f = E('span', 'pst-ts-fill'); const q = t.max ? (t.punkte || 0) / t.max : 0;
    f.style.width = q * 100 + '%'; f.style.background = q >= 0.7 ? 'var(--color-ok)' : q >= 0.45 ? 'var(--color-warn)' : 'var(--color-bad)'; bar.append(f);
    const right = E('div'); right.append(bar, E('p', null, t.begruendung || ''));
    const qs = AK.P.obj(t.quellen) || []; if (qs.length) { const p = E('p'); qs.forEach((u, i) => p.append(AK.P.link(u, 'Quelle ' + (i + 1) + ' ↗'))); right.append(p); }
    g.append(left, right);
  }
  sT.append(g);
  if ((r.ko_kriterien || []).length) { const s = sec('K.-o.-Kriterien (kein Kauflimit)'); s.append(list(r.ko_kriterien)); }
  const cols = E('div', 'pst-cols');
  const col = (title, items) => { if (!items || !items.length) return; const c = E('div'); c.append(E('h4', null, title), typeof items === 'string' ? E('p', 'pst-kurz', items) : list(items)); cols.append(c); };
  col('Pre-Mortem: Was wäre schiefgegangen?', r.pre_mortem); col('Was für das Bull-Szenario eintreten muss', r.bull_bedingungen);
  col('Stärkstes Gegenargument', r.gegenthese); col('Kill-Kriterien: Hier kippt das Urteil', r.kill_kriterien);
  col('Langfristige Perspektive', r.langfrist); col('Bias-Check', r.bias_check);
  const sC = sec('Gegenprüfung'); sC.append(cols);
  const tp = r.tipp_pruefung; if (tp && tp.these_status) sC.append(E('p', 'pst-kurz', 'Geheimtipp-These: ' + tp.these_status + ' – ' + (tp.kommentar || '')));
  // Datencheck
  const dc = r.datencheck || {}; if ((dc.hinweise || []).length) { const s = sec('Datencheck: ' + String(dc.status || '').replace('eingeschraenkt', 'eingeschränkt')); s.append(list(dc.hinweise)); }
  // Quellen
  const qb = r.quellenbewertung || [];
  if (qb.length) {
    const s = sec('Quellen und ihre Belastbarkeit');
    for (const q of qb) {
      const it = E('div', 'pst-q'); const top = E('div', 'pst-q-top');
      top.append(E('span', 'pst-conf pst-conf-' + q.konfidenz, q.konfidenz), E('span', 'pst-tier', 'Tier ' + q.quelle_tier), E('span', 'pst-tier', String(q.aussage_typ || '').replace(/_/g, ' ')), AK.P.link(q.url, q.titel || q.url));
      if (q.eingepreist) top.append(E('span', 'pst-k', 'eingepreist: ' + q.eingepreist));
      it.append(top, E('span', null, q.kernaussage || ''), E('span', 'pst-k', 'Dagegen: ' + (q.gegenargument || '–')));
      s.append(it);
    }
    if ((r.negativ_suche || []).length) s.append(E('p', 'pst-k', 'Gezielt nach Negativem gesucht: ' + r.negativ_suche.join(' · ')));
  }
  const lh = r.limit_historie || [];
  if (lh.length) {
    const s = sec('Limit-Historie');
    const fm = (o) => Object.entries(o || {}).filter(([k]) => /_eur$/.test(k) || (!o[k.replace('_usd', '_eur')] && /_usd$/.test(k))).map(([k, v]) => k.replace(/_(eur|usd)$/, '').replace('_', ' ') + ' ' + AK.f2(v)).join(', ') || '–';
    s.append(list(lh.slice().reverse().map((h) => AK.date(h.datum) + ': ' + h.grund + ' – neu: ' + fm(h.neu) + (h.alt && Object.keys(h.alt).length ? ' (vorher: ' + fm(h.alt) + ')' : ''))));
  }
  if (r.selbstkritik) { const s = sec('Selbstkritik'); s.append(E('p', 'pst-kurz', r.selbstkritik)); }
  d.append(E('p', 'pst-hinweis', 'Einschätzung von Claude auf Basis öffentlich verfügbarer Informationen. Keine Anlageberatung, keine Garantie. Limits vor jeder Order mit aktuellem Kurs im Depot prüfen.'));
  const cfg = E('button', 'pst-cfgbtn', '⚙ Einsatz, Gebühren, Steuer'); cfg.type = 'button'; cfg.setAttribute('data-pst-cfg', ''); cfg.style.marginTop = '8px'; d.append(cfg);
  return d;
};
// ---------- Übersicht
AK.P.sort = {key: 'pruefscore', dir: -1};
AK.P.closes = (sym) => {
  const hd = dash.data('historie'); const vl = dash.data('verlauf');
  const h = (hd.status === 'ok' && Array.isArray(hd.data) ? hd.data : []).find((x) => x.symbol === sym) || {};
  const snaps = (vl.status === 'ok' && Array.isArray(vl.data) ? vl.data : []).filter((v) => v.symbol === sym && v.price != null).map((v) => [v.stand, v.price]);
  return AK.merge(AK.arr(h.d), snaps);
};
AK.P.verlauf = () => { const d = dash.data('pruefstand_verlauf'); return d.status === 'ok' && Array.isArray(d.data) ? d.data.map((x) => Object.assign({}, x, {p: AK.P.obj(x.p), ziele: AK.P.obj(x.ziele)})) : []; };
dash.draw('pst-uebersicht', (el) => {
  const E = AK.P.el; const d = dash.data('pruefstand');
  el.classList.toggle('dash-skeleton', d.status === 'loading');
  if (d.status === 'error') { el.replaceChildren(E('p', 'ak-muted', 'Prüfstand-Daten konnten nicht geladen werden.')); return; }
  const rows = AK.P.rows();
  if (!rows.length) { el.replaceChildren(E('p', 'ak-muted', d.status === 'loading' ? 'Lädt …' : 'Noch keine Prüfung vorhanden.')); return; }
  const data = rows.map((r) => {
    const s = AK.P.stock(r.symbol) || {}; const l = r.limits || {};
    const kurs = s.price_eur != null ? s.price_eur : s.price; const k = l.kauflimit_eur;
    return {r, s, name: s.name || r.symbol, pruefscore: r.pruefscore, crv: l.crv, ew: AK.P.ew(r), abstand: k && kurs ? (kurs / k - 1) * 100 : null, kurs};
  });
  const cnt = (u) => rows.filter((r) => r.urteil === u).length;
  const kp = E('div', 'pst-kpis');
  const kpi = (lab, val, cls) => { const b = E('div', 'pst-kpi'); b.append(E('span', 'pst-k', lab), E('b', cls, String(val))); kp.append(b); };
  kpi('Geprüfte Werte', rows.length); kpi('Bestätigt', cnt('bestaetigt'), 'ak-good'); kpi('Eingeschränkt', cnt('eingeschraenkt'), 'ak-warn'); kpi('Widersprochen', cnt('widersprochen'), 'ak-bad');
  kpi('Aktive Kauflimits', rows.filter((r) => r.limits && r.limits.kauflimit_eur).length);
  const out = [kp];
  const open = (sym) => { const a = E('a', null, ''); a.href = '#'; a.addEventListener('click', (ev) => { ev.preventDefault(); AK.openDetail(sym); }); return a; };
  const conf = data.filter((x) => AK.P.konflikt(x.r));
  const reach = data.filter((x) => x.abstand != null && x.abstand <= 3 && ['bestaetigt', 'eingeschraenkt'].includes(x.r.urteil) && (x.r.limits.crv || 0) >= 2 && !(x.r.naechstes_ereignis && x.r.naechstes_ereignis.typ === 'Quartalszahlen' && x.r.naechstes_ereignis.tage <= 5));
  const cols = E('div', 'pst-cols');
  const box = (title, items, empty) => { const c = E('div'); c.append(E('h3', 'ak-h3', title)); if (!items.length) c.append(E('p', 'ak-muted', empty)); else { const ul = E('ul', 'pst-list'); for (const [sym, txt] of items) { const li = E('li'); const a = open(sym); a.textContent = (AK.P.stock(sym) || {}).name || sym; li.append(a, ' – ' + txt); ul.append(li); } c.append(ul); } cols.append(c); };
  box('Signal und Prüfurteil widersprechen sich', conf.map((x) => [x.r.symbol, AK.P.konflikt(x.r).t]), 'Keine Widersprüche bei den geprüften Werten.');
  box('Kauflimit in Reichweite (≤ 3 % entfernt)', reach.map((x) => [x.r.symbol, `Kurs ${AK.P.eur(x.kurs)}, Limit ${AK.P.eur(x.r.limits.kauflimit_eur)}, CRV ${AK.loc.format(',.1f')(x.r.limits.crv)}`]), 'Derzeit liegt kein Kurs nahe an seinem Kauflimit.');
  // Änderungen seit dem letzten Lauf
  const vrows = AK.P.verlauf(); const stands = [...new Set(vrows.map((v) => v.stand))].sort();
  const ch = [];
  if (stands.length >= 2) {
    const a = stands[stands.length - 2], b = stands[stands.length - 1];
    const prev = new Map(vrows.filter((v) => v.stand === a).map((v) => [v.symbol, v]));
    for (const v of vrows.filter((x) => x.stand === b)) {
      const o = prev.get(v.symbol); if (!o) continue;
      if (o.urteil !== v.urteil) ch.push([v.symbol, `Urteil ${o.urteil} → ${v.urteil}`]);
      if (!o.kauflimit && v.kauflimit) ch.push([v.symbol, 'neues Kauflimit ' + AK.f2(v.kauflimit)]);
      if (o.kauflimit && !v.kauflimit) ch.push([v.symbol, 'Kauflimit gestrichen']);
      if (o.kauflimit && v.kurs != null && v.kurs <= o.kauflimit) ch.push([v.symbol, 'Kurs hat das Kauflimit berührt']);
      if (o.tp1 && v.kurs != null && v.kurs >= o.tp1) ch.push([v.symbol, 'Kurs hat TP1 erreicht']);
    }
  }
  box('Seit dem letzten Prüflauf', ch, stands.length >= 2 ? 'Keine Urteils- oder Limitänderungen.' : 'Vergleich ab dem zweiten Prüflauf.');
  out.push(cols);
  // Tabelle
  const wrap = E('div', 'pst-scroll'); const t = E('table', 'pst-tbl');
  const H = [['name', 'Aktie'], ['urteil', 'Urteil'], ['pruefscore', 'Score'], ['signal', 'Faustregel'], ['kurs', 'Kurs'], ['kauf', 'Kauflimit'], ['abstand', 'Abstand'], ['crv', 'CRV'], ['ew', 'Erwartungswert n. St.'], ['stand', 'Geprüft']];
  const hr = E('tr');
  for (const [k, lab] of H) { const h = E('th', null, lab + (AK.P.sort.key === k ? (AK.P.sort.dir > 0 ? ' ▲' : ' ▼') : '')); if (['name', 'pruefscore', 'crv', 'ew', 'abstand'].includes(k)) { h.setAttribute('data-psort', k); h.addEventListener('click', () => { AK.P.sort = {key: k, dir: AK.P.sort.key === k ? -AK.P.sort.dir : (k === 'name' || k === 'abstand' ? 1 : -1)}; dash.draw('pst-uebersicht'); }); } hr.append(h); }
  t.append(hr);
  const sk = AK.P.sort.key;
  data.sort((A, B) => { const x = A[sk], y = B[sk]; if (x == null && y == null) return 0; if (x == null) return 1; if (y == null) return -1; return (typeof x === 'string' ? x.localeCompare(y, 'de') : x - y) * AK.P.sort.dir; });
  for (const x of data) {
    const tr = E('tr'); tr.setAttribute('data-sym', x.r.symbol); tr.setAttribute('data-pst', '1');
    const l = x.r.limits || {};
    const bd = E('td'); bd.append(AK.P.badge(x.r, false));
    tr.append(E('td', null, x.name), bd, E('td', null, x.r.pruefscore != null ? String(x.r.pruefscore) : '–'), E('td', null, x.s.signal || x.r.signal_alt || '–'),
      E('td', null, AK.P.eur(x.kurs)), E('td', null, l.kauflimit_eur ? AK.P.eur(l.kauflimit_eur) : '–'), E('td', null, x.abstand != null ? AK.pct(x.abstand) : '–'),
      E('td', null, l.crv != null ? AK.loc.format(',.1f')(l.crv) : '–'), E('td', x.ew == null ? 'ak-muted' : x.ew >= 0 ? 'ak-good' : 'ak-bad', x.ew == null ? 'Einsatz < 1 Aktie' : AK.P.eur0(x.ew) + (l.kauflimit_eur ? '' : ' ¹')), E('td', null, AK.date(x.r.stand_voll || x.r.stand) + (x.r.analyse_tiefe === 'voll' ? '' : ' (Δ)')));
    t.append(tr);
  }
  wrap.append(t); out.push(E('h3', 'ak-h3', 'Alle geprüften Werte'), wrap, E('p', 'pst-k', 'Abstand = wie weit der Kurs über dem Kauflimit liegt. Erwartungswert = wahrscheinlichkeitsgewichteter Gewinn nach Steuern für den eingestellten Einsatz; ¹ = ohne Kauflimit zum aktuellen Kurs gerechnet (nur zum Vergleich). Klick auf eine Zeile öffnet die Details.'));
  // Wie gut war der Prüfstand? (C4)
  const perf = E('div', 'pst-sec'); perf.append(E('h3', 'ak-h3', 'Wie gut war der Prüfstand?'));
  const firstLim = new Map();
  for (const v of vrows.slice().sort((a, b) => String(a.stand).localeCompare(String(b.stand)))) if (v.kauflimit && !firstLim.has(v.symbol + '|' + v.kauflimit)) firstLim.set(v.symbol + '|' + v.kauflimit, v);
  let gesetzt = 0, ausg = 0, tpVor = 0, invVor = 0;
  for (const v of firstLim.values()) {
    gesetzt++;
    const c = AK.P.closes(v.symbol).filter(([dd]) => dd > v.stand).map(([, x]) => x);
    const st = AK.P.stock(v.symbol); const k = st && st.currency !== 'EUR' && st.price && st.price_eur ? 1 : 1;
    const i = c.findIndex((x) => x <= v.kauflimit * k); if (i < 0) continue; ausg++;
    const rest = c.slice(i); const a = rest.findIndex((x) => v.tp1 && x >= v.tp1), b = rest.findIndex((x) => v.invalidierung && x <= v.invalidierung);
    if (a >= 0 && (b < 0 || a < b)) tpVor++; else if (b >= 0) invVor++;
  }
  const tage = stands.length;
  const pl = E('ul', 'pst-list');
  pl.append(E('li', null, `Prüfläufe bisher: ${tage} (seit ${stands.length ? AK.date(stands[0]) : '–'}).`));
  pl.append(E('li', null, `Kauflimits gesetzt: ${gesetzt}, davon ausgeführt (Schlusskurs am oder unter dem Limit): ${ausg}${ausg ? `; danach zuerst TP1 erreicht: ${tpVor}, zuerst Stopp-Marke: ${invVor}` : ''}.`));
  pl.append(E('li', null, 'Entwicklung je Urteilsklasse nach 1, 3, 6 und 12 Monaten, Szenario-Trefferquote und der Vergleich mit dem reinen 200-Tage-Signal erscheinen hier, sobald die ersten Zeiträume abgelaufen sind.'));
  perf.append(pl, E('p', 'pst-k', 'Aussagekräftig erst nach mehreren Monaten und vielen Fällen. Hinweis zu Dollar-Werten: Limits und Kurse werden in der Börsenwährung verglichen.'));
  out.push(perf);
  el.replaceChildren(...out);
});
// ---------- Einstellungen-Dialog
AK.P.openCfg = () => {
  const dlg = document.getElementById('pst-cfg'); if (!dlg) return;
  for (const i of dlg.querySelectorAll('[data-cfg]')) i.value = AK.P.cfg[i.getAttribute('data-cfg')];
  try { dlg.showModal(); } catch (e) { dlg.setAttribute('open', ''); }
};
AK.P.redraw = () => { dash.draw('pst-uebersicht'); for (const e of document.querySelectorAll('.pst-detail')) e.remove(); AK.P.decorate(true); };
document.addEventListener('click', (ev) => { const t = ev.target instanceof Element ? ev.target.closest('[data-pst-cfg]') : null; if (t) { ev.preventDefault(); ev.stopPropagation(); AK.P.openCfg(); } }, true);
for (const dlg of document.querySelectorAll('#pst-cfg')) {
  for (const i of dlg.querySelectorAll('[data-cfg]')) i.addEventListener('input', () => { const v = Number(i.value); if (!isNaN(v)) { AK.P.cfg[i.getAttribute('data-cfg')] = v; AK.P.save(); AK.P.redraw(); } });
  for (const b of dlg.querySelectorAll('[data-cfg-reset]')) b.addEventListener('click', () => { AK.P.cfg = Object.assign({}, AK.P.DEF); AK.P.save(); for (const i of dlg.querySelectorAll('[data-cfg]')) i.value = AK.P.cfg[i.getAttribute('data-cfg')]; AK.P.redraw(); });
  dlg.addEventListener('click', (ev) => { if (ev.target === dlg) dlg.close(); });
}
// Neu dekorieren, sobald die Prüfstand-Daten (nach)geladen sind
dash.draw('pst-hook', () => { AK.P.decorate(true); });
</script>
