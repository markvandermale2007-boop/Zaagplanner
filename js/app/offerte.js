// Afdrukken voor de klant (begroting): vinkjes Offerte / Specificatiestaat, en per configurator-variant en per houtsoort-optie
// (Houtsoorten vergelijken, "op offerte") een eigen specificatiestaat. Offerte = trap als totaalprijs, extra's (bewerkingen) en
// eigen regels apart, opties als meerprijs, slottekst; zonder uren en kostprijs.
// Data: p.begroting.afdruk {offerte, spec, specUit[sleutels]}, p.begroting.offRegels [{id, oms, bedrag (excl.)}], C().offerte (teksten, zie OFF_STD).
// Teksten: standaard (C().offerte, anders OFF_STD) met invulwoorden {…}; per project aan te passen in p.begroting.offTekst {veld: tekst ('' = weglaten)}.
// Eigen blokken [{id, titel, tekst}]: C().offerte.blokken = standaard, p.begroting.offBlokken = van dit project (kopie zodra je iets wijzigt).
// uit: p.begroting.offUitv === false = geen samenvatting van de uitvoering.
const OFF_STD = {
  onderwerp: '{project}',
  aanhef: 'Geachte heer/mevrouw,',
  intro: 'Naar aanleiding van ons onderhoud bieden wij u geheel vrijblijvend deze offerte aan.',
  regel: 'Voor het {werk} van de {hout} {trap} conform tekening',
  toelichting: 'De {trap} {is} uitgevoerd zoals weergegeven op de bijgevoegde {tekening}.',
  uitgangspunten: '',
  inclusief: 'Controle maatvoering op locatie\n{profiel} in leuning\nLeuningen los geleverd',
  exclusief: 'Montage van de leuningen\nTrapspijltjes & leuningdragers\nInlaat t.b.v. trapspijltjes',
  voorwaarden: '',
  slot: 'Wij vertrouwen erop u hiermee een passende aanbieding te hebben gedaan.',
  groet: 'Met vriendelijke groet,',
  naam: 'Jaap van der Male',
  // kopjes boven de lijsten ('' = lijst zonder kopje)
  kop_uitgangspunten: 'Uitgangspunten',
  kop_inclusief: 'Prijs is inclusief',
  kop_exclusief: 'Prijs is exclusief',
};
// voorbeelden in een leeg veld (staan niet op de offerte)
const OFF_VOORBEELD = { uitgangspunten: 'bv.\nDe trap wordt geplaatst voordat de wanden worden gezet\nHet trapgat is op maat en vrij toegankelijk bij het plaatsen\nVloeren zijn vlak en op hoogte (afgewerkte vloerpeilen bekend)\nDe trap kan via deur of raam naar binnen' };
// [veld, label, regels, lijst]
const OFF_VELDEN = [['onderwerp', 'Onderwerp (achter het offertenummer)', 1], ['aanhef', 'Aanhef', 1], ['intro', 'Inleiding', 2], ['regel', 'Omschrijving bij de prijs', 2],
  ['toelichting', 'Toelichting', 2], ['uitgangspunten', 'Uitgangspunten', 4, 1], ['inclusief', 'Prijs is inclusief', 5, 1], ['exclusief', 'Prijs is exclusief', 5, 1],
  ['voorwaarden', 'Geldigheid en betaling', 2], ['slot', 'Slotzin', 2], ['groet', 'Groet', 1], ['naam', 'Ondertekenaar', 1]];
const offStd = (k) => { const o = C().offerte || {}; return typeof o[k] === 'string' ? o[k] : OFF_STD[k]; };
// invulwoorden uit het project
function offWoorden(p) {
  const B = p.begroting || {}, n = p.stairs.reduce((a, s) => a + P.aantalVan(s), 0), m = n > 1, inc = p.parts.filter(x => x.include !== false);
  const hout = [...new Set(inc.filter(x => x.type === 'trede').map(x => N.materialOf(x, S(), p.typeMaterial || {}) || '').filter(h => h && h !== '(onbekend)'))].map(h => h.toLowerCase()).join('/');
  const L = [...(inc.some(x => x.type === 'leuning') ? [B.leuning || {}] : []), ...(B.leun || [])].map(l => l.profiel).filter(Boolean);
  return { project: p.name, hout, trap: m ? 'trappen' : 'trap', is: m ? 'zijn' : 'is', tekening: m ? 'tekeningen' : 'tekening', werk: B.geenMontage ? 'maken en leveren' : 'maken en plaatsen',
    profiel: [...new Set(L)].join(' en ').replace(/\bSleutelgat profiel/g, 'Sleutelgatprofiel') };
}
// invullen; een regel met een leeg {profiel} valt weg (geen leuning in het project)
function offVul(p, s) {
  const w = offWoorden(p);
  return String(s).split('\n').filter(r => !(/\{profiel\}/.test(r) && !w.profiel)).map(r => r.replace(/\{(\w+)\}/g, (x, k) => (k in w ? w[k] : x)).replace(/ {2,}/g, ' ')).join('\n');
}
const offEigen = (p, k) => { const o = p.begroting.offTekst || {}; return typeof o[k] === 'string'; };
const offVeld = (p, k) => (offEigen(p, k) ? p.begroting.offTekst[k] : offVul(p, offStd(k)));
const offRegels = (s) => String(s || '').split('\n').map(x => x.trim().replace(/^[-•▪*]\s*/, '')).filter(Boolean);
const offBlokken = (p) => p.begroting.offBlokken || (C().offerte || {}).blokken || [];
// spreken de teksten de begroting tegen? (inbegrepen/niet inbegrepen)
function offControle(p, r) {
  const lines = r.secs.flatMap(s => s.lines).filter(l => l.def > 0), heeft = (re) => lines.some(l => re.test(l.key)), uit = [];
  const inc = offRegels(offVeld(p, 'inclusief')), ex = offRegels(offVeld(p, 'exclusief'));
  const leun = heeft(/^ophangen/), dr = heeft(/^drager/) || lines.some(l => /muurleuninghouder/i.test(l.label)), sp = heeft(/^bal(:|meer)/);
  for (const x of ex) {
    if (/montage|monteren|ophangen|plaatsen/i.test(x) && /leuning/i.test(x) && leun) uit.push(`"${x}" staat bij exclusief, maar leuning ophangen zit in de prijs.`);
    if (/leuningdrager|leuninghouder/i.test(x) && dr) uit.push(`"${x}" staat bij exclusief, maar leuningdragers zitten in de prijs.`);
    if (/spijl/i.test(x) && !/inlaat|inlaten/i.test(x) && sp) uit.push(`"${x}" staat bij exclusief, maar een balustrade of spijltjes zitten in de prijs.`);
    if (/trap/i.test(x) && /(plaatsen|montage|zetten|monteren)/i.test(x) && !/leuning|spijl/i.test(x) && heeft(/^zetten/)) uit.push(`"${x}" staat bij exclusief, maar trap zetten zit in de prijs.`);
  }
  for (const x of inc) {
    if (/leuning/i.test(x) && /los/i.test(x) && leun) uit.push(`"${x}" staat bij inclusief, maar leuning ophangen zit ook in de prijs.`);
    if (/^(?=.*leuning)(?=.*(montage|ophangen|monteren))/i.test(x) && !leun) uit.push(`"${x}" staat bij inclusief, maar leuning ophangen zit niet in de prijs.`);
    if (/leuningdrager|leuninghouder/i.test(x) && !dr) uit.push(`"${x}" staat bij inclusief, maar leuningdragers zitten niet in de prijs.`);
  }
  for (const [k, l] of OFF_VELDEN) { const m = offVeld(p, k).match(/\{\w+\}/); if (m) uit.push(`Onbekend invulwoord ${m[0]} bij "${l}".`); }
  if (/\{hout\}/.test(offStd('regel')) && !offEigen(p, 'regel') && !offWoorden(p).hout) uit.push('Er is nog geen houtsoort gekozen voor de treden.');
  return uit;
}
function afdrukKeuze(p) { const B = p.begroting; B.afdruk = Object.assign({ offerte: false, spec: true, specUit: [] }, B.afdruk || {}); return B.afdruk; }

// ---------- specificatiestaten: zoals begroot + andere varianten + houtsoort-opties ----------
function specScenarios(p) {
  const L = [], cfg = p.config, v0 = specVariant(p) || sptVariant(p);
  const bv = bvLijst(p);
  L.push({ key: 'basis', label: bv.length ? 'Variant A' : v0 && cfg && (cfg.varianten || []).length > 1 ? 'Variant ' + v0.naam : 'Zoals begroot' });
  for (const v of bv) L.push({ key: 'bv:' + v.id, label: 'Variant ' + v.naam });
  if (CONFIGURATOR && cfg && !cfg.uit && v0) for (const v of cfg.varianten || []) if (v.id !== v0.id) L.push({ key: 'var:' + v.id, label: 'Variant ' + v.naam });
  const o = p.houtOpties; if (o && o.res && o.res.basis) for (const k of o.offerte || []) L.push({ key: 'ho:' + k, label: 'Optie: ' + hoLabel(k) });
  return L;
}
// kopie van het project met de variant of houtsoort-optie toegepast (onderdelen ondiep gekopieerd: mesh wordt gedeeld, niet gewijzigd)
function specKopie(p, key) {
  if (key === 'basis') return p;
  if (key.startsWith('bv:')) { const v = bvVan(p, key.slice(3)); return v ? bvKopie(p, v) : null; }
  const k = JSON.parse(JSON.stringify(Object.assign({}, p, { parts: [] })));
  k.parts = p.parts.map(x => Object.assign({}, x)); k._kopie = true;
  if (key.startsWith('var:')) {
    const v = (k.config.varianten || []).find(x => x.id === key.slice(4)); if (!v) return null;
    k.config.gekozen = v.id; k.config.actief = v.id; k.config.uit = false;
    try { if (k.parts.length) CF.toepassen(k, v, C(), db.materials); } catch (e) { /* tekening past niet: alleen de keuzes */ }
    k.config.toegepast = Object.assign({}, k.config.toegepast || {}, { variant: v.id, naam: v.naam });
    k._label = 'Variant ' + v.naam;
  } else if (key.startsWith('ho:')) {
    const hk = key.slice(3), i = hk.indexOf('|'), s = hk.slice(0, i), w = hk.slice(i + 1), o = hoState(p), keuze = {};
    const types = s === 'alles' ? hoTypes(o) : (HO_SOORTEN.find(x => x.id === s) || { types: [] }).types;
    for (const t of types) keuze[t] = w;
    k.typeMaterial = hoTypeMat(p, o, keuze); k._label = 'Optie: ' + hoLabel(hk);
  }
  return k;
}
const begrotingVan = (k) => { const pur = purchaseOf(k); return CO.begroting(C(), k, pur, pur ? null : houtSchatting(k)); };
// meerdere trappen in één project: per trap een eigen specificatiestaat (wens gebruiker). Kopie met alleen die trap en zijn onderdelen;
// geen indeling/opstelling mee (de specificatiestaat heeft geen prijzen; de tekening toont dan alleen deze trap).
function specPerTrap(p) {
  if (!p.stairs || p.stairs.length < 2) return [{ p, trap: '' }];
  return p.stairs.map(s => {
    const k = Object.assign({}, p, { stairs: [s], parts: p.parts.filter(x => x.stair === s.id), layouts: {}, opstelling: null, _kopie: true });
    k.begroting = JSON.parse(JSON.stringify(p.begroting || {}));
    // opties van een andere trap horen niet op deze staat (bw.trap; zonder trap = hele project)
    if (k.begroting.bew) k.begroting.bew = k.begroting.bew.filter(bw => !bw.trap || bw.trap === s.id);
    // leuningdrager van deze trap (vinkje "Trappen wijken af"): de kopie heeft één trap, dus de keuze wordt die van het "project"
    const dt = CO.trappenApart(p) && ((p.begroting || {}).dragerTrap || {})[s.id];
    // (id '' = standaard muurleuninghouder; costing rekent de kanten dan toch mee)
    if (dt) { const kb = k.begroting; kb.drager = Object.assign({ deel: 1 }, kb.drager || {});
      if (dt.id) kb.drager.id = dt.id === 'std' ? '' : dt.id;
      if (dt.kanten) kb.drager.kanten = dt.kanten; }
    return { p: k, trap: `Trap ${stairCode(p, s.id)} – ${s.name}` };
  });
}
function specLijst(p, r) {
  const A = afdrukKeuze(p), uit = new Set(A.specUit || []), een = specScenarios(p).length === 1;
  return specScenarios(p).filter(s => !uit.has(s.key)).flatMap(s => {
    const k = specKopie(p, s.key); if (!k) return [];
    const label = s.key === 'basis' && een ? '' : s.label;
    // per groep trappen (boven elkaar gekoppeld = bij elkaar) één tekeningblad, daarna per trap een specificatiestaat;
    // losse trappen krijgen elk een eigen blad. blad = project(kopie) voor het tekeningblad vóór deze staat (null = geen blad hier)
    const perTrap = specPerTrap(k), groepen = ZP.ops.groepen(k), uit = [];
    for (const g of groepen.length ? groepen : [k.stairs]) {
      const bladP = sptGroepKopie(k, g), bladLabel = [k.stairs.length > 1 ? sptGroepNaam(k, g) : '', label].filter(Boolean).join(' · ');
      (k.stairs.length > 1 ? g.map(s => perTrap[k.stairs.indexOf(s)]) : perTrap).forEach((t, i) => { if (!t) return;
        uit.push({ p: t.p, r: t.p === p ? r : begrotingVan(t.p), label: [t.trap, label].filter(Boolean).join(' · '), blad: i === 0 ? bladP : null, bladLabel }); });
    }
    return uit;
  });
}

// ---------- offerte ----------
function offerteBedragen(p, r) {
  const t = r.tot, f = t.sub > 0 ? t.excl / t.sub : 1, lines = r.secs.flatMap(s => s.lines);
  // bewerkingen als eigen regel, behalve "in de trapprijs" (bw.inTrap, Uitvoering): die zitten in het bedrag van de trap
  const extra = lines.filter(l => /^bew(:|$)/.test(l.key) && l.def > 0 && !(l.extra && l.extra.bew && l.extra.bew.inTrap)).map(l => ({ label: l.label, excl: l.def * f }));
  const eigen = (p.begroting.offRegels || []).filter(x => (x.oms || '').trim() || +x.bedrag).map(x => ({ label: x.oms || 'Extra', excl: +x.bedrag || 0, eigen: true }));
  const trap = t.excl - extra.reduce((a, x) => a + x.excl, 0), excl = t.excl + eigen.reduce((a, x) => a + x.excl, 0), btwBedrag = excl * t.btw;
  return { trap, extra, eigen, excl, btw: t.btw, btwBedrag, incl: excl + btwBedrag };
}
// andere configurator-varianten als optie: verschil met de basis (beide met de houtschatting, zodat ze vergelijkbaar zijn)
function offerteVariantOpties(p) {
  const cfg = p.config, v0 = specVariant(p) || sptVariant(p); if (!CONFIGURATOR || !cfg || cfg.uit || !v0 || (cfg.varianten || []).length < 2) return [];
  const t0 = CO.begroting(C(), p, null, houtSchatting(p)).tot, basis = t0.excl, btw = t0.btw;
  return cfg.varianten.filter(v => v.id !== v0.id).map(v => { const k = specKopie(p, 'var:' + v.id); if (!k) return null;
    const d = CO.begroting(C(), k, null, houtSchatting(k)).tot.excl - basis; return Math.abs(d) < 0.5 ? null : { label: 'Optie: variant ' + v.naam, excl: d, incl: d * (1 + btw) }; }).filter(Boolean);
}
function offerteOmschrijving(p, r) {
  const weg = new Set(p.begroting.specWeg || []);
  return specGroepen(p, r).filter(g => !/kant \(naar boven|Speciale opties/.test(g.titel)).map(g => {
    // eigen teksten van de specificatiestaat (specTekst) ook hier
    const rows = g.rows.map(([k, x]) => [k, specTekstVan(p, specSleutel(g, k), String(x == null ? '' : x))]).filter(([k, x]) => !weg.has(specSleutel(g, k)) && x && x !== 'Geen' && x !== 'Nee');
    return rows.length ? `<li><b>${esc(specTekstVan(p, '#' + g.titel, g.titel))}:</b> ${rows.map(([k, x]) => `${esc(k.toLowerCase())} ${esc(x)}`).join('; ')}</li>` : '';
  }).join('');
}
function offertePrint(p, r) {
  const c = C(), K = p.begroting.klant, b = c.bedrijf, O = offerteBedragen(p, r), v = (k) => offVeld(p, k).trim(), tx = (s) => esc(s).replace(/\n/g, '<br>');
  // opties: bewerkingen "alleen als optie" (Uitvoering), varianten B/C …, houtsoort-opties
  const opties = [...(r.opties || []), ...bvOfferteRegels(p), ...offerteVariantOpties(p), ...hoOfferteRegels(p)];
  const rij = (l, w, cls) => `<tr${cls ? ` class="${cls}"` : ''}><td>${l}</td><td class="num">${w}</td></tr>`;
  const al = (k) => (v(k) ? `<p class="op-tekst">${tx(v(k))}</p>` : '');
  const lijst = (titel, s) => { const l = offRegels(s); return l.length ? `<div class="op-lijst">${String(titel || '').trim() ? `<b>${esc(titel)}</b>` : ''}<ul>${l.map(x => `<li>${esc(x)}</li>`).join('')}</ul></div>` : ''; };
  const n = p.stairs.reduce((a, s) => a + P.aantalVan(s), 0), plaats = String(b.plaats || '').replace(/^\s*\d{4}\s*[A-Za-z]{2}\s+/, '');
  const uitv = p.begroting.offUitv === false ? '' : offerteOmschrijving(p, r);
  return `<div class="print-only bprint opprint">
    <div class="op-kop"><p class="bp-klant">${esc(K.naam || '')}<br>${esc(K.adres || '')}<br>${esc(K.plaats || '')}</p>${firmaBlok(b, true)}</div>
    <h1 class="op-titel">Offerte</h1>
    <p class="op-ref"><span>${plaats ? esc(plaats) + ', ' : ''}${new Date().toLocaleDateString('nl-NL', { day: 'numeric', month: 'long', year: 'numeric' })}</span>${K.nr ? `<span>Offertenr: ${esc(K.nr)}</span>` : ''}<span>${esc(v('onderwerp'))}</span></p>
    ${al('aanhef')}${al('intro')}
    ${uitv ? `<ul class="op-oms">${uitv}</ul>` : ''}
    <table class="tbl bp-sum op-prijs"><tr class="ph"><th colspan="2">${n > 1 ? 'TRAPPEN' : 'TRAP'}</th></tr>${rij(tx(v('regel') || 'Trap volgens bijgaande specificatie'), eur(O.trap))}
      ${O.extra.map(x => rij(esc(x.label), eur(x.excl))).join('')}${O.eigen.map(x => rij(esc(x.label), eur(x.excl))).join('')}
      ${rij('Totaal excl. BTW', eur(O.excl), 'sub')}${rij(`${f1(O.btw * 100)}% BTW over ${eur(O.excl)}`, eur(O.btwBedrag))}${rij('<b>Totaal incl. BTW</b>', '<b>' + eur(O.incl) + '</b>', 'grand')}</table>
    ${opties.length ? `<table class="tbl bp-sum bp-opties"><tr class="ph"><th>Opties (meerprijs, niet in het totaal)</th><th class="num">excl. BTW</th><th class="num">incl. BTW</th></tr>${opties.map(o => `<tr><td>${esc(o.label)}</td><td class="num">${hoBedrag(o.excl)}</td><td class="num">${hoBedrag(o.incl)}</td></tr>`).join('')}</table>` : ''}
    ${al('toelichting')}${lijst(v('kop_uitgangspunten'), v('uitgangspunten'))}
    ${lijst(v('kop_inclusief'), v('inclusief'))}${lijst(v('kop_exclusief'), v('exclusief'))}
    ${offBlokken(p).map(x => lijst(x.titel || '', x.tekst)).join('')}
    ${al('voorwaarden')}${al('slot')}
    <div class="op-groet">${tx(v('groet'))}<br><br>${esc(b.naam || '')}<br><br><br><br>${esc(v('naam'))}</div></div>`;
}// alles wat bij "Afdrukken voor de klant" hoort, in volgorde
function pakketPrint(p, r) {
  const A = Object.assign({}, afdrukKeuze(p), ui.printTijdelijk || {}), L = ui.printKopie || [];
  return (A.offerte ? offertePrint(p, r) : '') + (A.spec ? L.map(x => specPrint(x.p, x.r, x.label, x.blad, x.bladLabel)).join('') : '');
}

// ---------- kaarten op het scherm ----------
function afdrukKaart(p) {
  const A = afdrukKeuze(p), sc = specScenarios(p), uit = new Set(A.specUit || []);
  const vink = (bind, k, aan, t, sub) => `<label class="afd-vink${sub ? ' sub' : ''}"><input type="checkbox" data-bind="${bind}" data-v="${esc(k)}" ${aan ? 'checked' : ''}> ${t}</label>`;
  const niets = !A.offerte && !(A.spec && sc.some(s => !uit.has(s.key)));
  return `<section class="card afdkaart no-print"><h3>Afdrukken</h3>
    ${vink('bafdruk', 'offerte', A.offerte, '<b>Offerte</b> <span class="muted small">voor de klant, met prijzen</span>')}
    ${vink('bafdruk', 'spec', A.spec, '<b>Specificatiestaat</b> <span class="muted small">met tekening, zonder prijzen</span>')}
    ${A.spec && sc.length > 1 ? sc.map(s => vink('bafdrukspec', s.key, !uit.has(s.key), esc(s.label), true)).join('') : ''}
    <button class="primary afd-knop" data-act="afdruk" ${niets ? 'disabled' : ''}>Afdrukken / PDF</button></section>`;
}
function offerteCard(p, r) {
  const fk = 'open:offerte';
  const head = `<div class="ml-head">${foldBtn(fk, 'Offerte')}<h3>Offerte voor de klant</h3><span class="muted small">trap als totaalprijs, extra's en eigen regels apart – zonder uren en kostprijs</span></div>`;
  if (folded(fk)) return `<section class="card offcard">${head}</section>`;
  const O = offerteBedragen(p, r), regels = p.begroting.offRegels || [];
  // teksten: van deze offerte, of (knop) de standaardteksten met invulwoorden voor alle offertes
  const std = !!ui.offStd, co = C().offerte || {}, BL = std ? co.blokken || [] : offBlokken(p);
  const val = (k) => (std ? offStd(k) : offVeld(p, k)), isEigen = (k) => (std ? typeof co[k] === 'string' : offEigen(p, k));
  const terug = (k) => (isEigen(k) ? ` <button class="ghost small" data-act="offstdterug" data-v="${k}" title="Terug naar de ${std ? 'begintekst' : 'standaardtekst'}">↺ ${std ? 'begintekst' : 'standaard'}</button>` : '');
  const ta = ([k, t, rows, lijst]) => { const w = val(k), eigen = isEigen(k) || (lijst && isEigen('kop_' + k));
    // lijsten: kopje zelf te wijzigen (leeg = zonder kopje), ✕ = hele blok weglaten
    const kop = lijst ? `<span class="row off-kop"><input data-bind="offtekst" data-k="kop_${k}" value="${esc(val('kop_' + k))}" placeholder="(geen kopje)" aria-label="Kopje boven ${esc(t)}">${val('kop_' + k).trim() ? `<button class="ghost small off-weg" data-act="offweg" data-v="kop_${k}" title="Kopje weghalen (de lijst blijft)">✕</button>` : ''}${terug('kop_' + k)}</span>` : '';
    return `<label class="off-tekst ${eigen ? 'eigen' : ''}"><span>${t}${lijst ? ' <i class="muted small">kopje, en één punt per regel</i>' : ''}${terug(k)}${lijst && w.trim() ? `<button class="ghost small off-weg" data-act="offweg" data-v="${k}" title="Hele blok niet op de offerte">✕</button>` : ''}</span>${kop}<textarea rows="${Math.max(rows, w.split('\n').length)}" data-bind="offtekst" data-k="${k}"${OFF_VOORBEELD[k] ? ` placeholder="${esc(OFF_VOORBEELD[k])}"` : ''}>\n${esc(w)}</textarea></label>`; };
  const blokken = `${BL.map(x => `<div class="off-tekst off-blok" data-id="${x.id}"><div class="row"><input data-bind="offblok" data-id="${x.id}" data-f="titel" value="${esc(x.titel || '')}" placeholder="Titel, bv. Planning" aria-label="Titel van het blok"><button class="ghost small" data-act="offblokdel" data-v="${x.id}" title="Blok weghalen">✕</button></div><textarea rows="${Math.max(3, String(x.tekst || '').split('\n').length)}" data-bind="offblok" data-id="${x.id}" data-f="tekst" placeholder="één punt per regel" aria-label="Tekst van het blok">\n${esc(x.tekst || '')}</textarea></div>`).join('')}
    <div><button class="small" data-act="offblokadd">+ Eigen blok</button>${!std && p.begroting.offBlokken ? ' <button class="ghost small" data-act="offblokterug">↺ standaardblokken</button>' : ''}</div>`;
  const tegen = offControle(p, r);
  // dubbel? eigen regel die (bijna) zo heet als een regel met een bedrag in de begroting (bv. "Trapgat aanpassen" bij Montage)
  const norm = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const bLines = r.secs.flatMap(s => s.lines).filter(l => l.def > 0);
  const dubbel = (x) => { const o = norm(x.oms); if (o.length < 4) return null; return bLines.find(l => { const b = norm(l.label); return b.includes(o) || (b.length >= 10 && o.includes(b)); }) || null; };
  const dubHtml = (x) => { const l = dubbel(x); return l ? `<div class="off-dubbel small">⚠ Staat ook in de begroting: "${esc(l.label)}" (${eur(l.def)}) – telt dan dubbel. Haal één van de twee weg.</div>` : ''; };
  return `<section class="card offcard">${head}
    <table class="tbl compact off-tbl"><tbody>
      <tr><td><b>${esc(offVeld(p, 'regel') || 'Trap volgens bijgaande specificatie')}</b></td><td class="num">${eur(O.trap)}</td><td></td></tr>
      ${O.extra.map(x => `<tr><td>${esc(x.label)} <span class="muted small">(extra, uit de begroting)</span></td><td class="num">${eur(x.excl)}</td><td></td></tr>`).join('')}
      ${regels.map(x => `<tr><td><input class="off-oms" data-bind="offregel" data-id="${x.id}" data-f="oms" value="${esc(x.oms || '')}" placeholder="bv. trapgat aanpassen, plafond afwerken">${dubHtml(x)}</td>
        <td class="num"><input class="w7 num" data-bind="offregel" data-id="${x.id}" data-f="bedrag" value="${x.bedrag ? String(x.bedrag).replace('.', ',') : ''}" placeholder="€ excl."></td>
        <td><button class="ghost small" data-act="offregeldel" data-v="${x.id}" title="Regel weghalen">✕</button></td></tr>`).join('')}
      <tr><td colspan="3"><button class="small" data-act="offregeladd">+ Eigen regel</button> <span class="muted small">alleen op de offerte (niet in de begroting)</span></td></tr>
      <tr class="sub"><td>Totaal excl. BTW</td><td class="num">${eur(O.excl)}</td><td></td></tr>
      <tr><td><b>Totaal incl. BTW</b></td><td class="num"><b>${eur(O.incl)}</b></td><td></td></tr></tbody></table>
    ${(() => { const o = [...(r.opties || []), ...bvOfferteRegels(p)]; return o.length ? `<table class="tbl compact off-tbl"><tbody>${o.map(x => `<tr><td>${esc(x.label)} <span class="muted small">(optie, niet in het totaal)</span></td><td class="num">${hoBedrag(x.excl)}</td><td class="num muted small">incl. ${hoBedrag(x.incl)}</td></tr>`).join('')}</tbody></table>` : ''; })()}
    <p class="muted small">Opties (varianten B, C … en houtsoort-opties "op offerte") komen als meerprijs onder het totaal.</p>
    ${tegen.length ? `<div class="bwarn off-tegen">${tegen.map(w => `<div>⚠ ${esc(w)}</div>`).join('')}</div>` : ''}
    <div class="row wrap off-keuze"><span class="btngroup"><button class="small ${std ? 'ghost' : 'on'}" data-act="offstd" data-v="">Deze offerte</button><button class="small ${std ? 'on' : 'ghost'}" data-act="offstd" data-v="1">Standaard (alle offertes)</button></span>
      ${std ? '' : `<label class="small"><input type="checkbox" data-bind="offuitv" ${p.begroting.offUitv === false ? '' : 'checked'}> samenvatting van de uitvoering vermelden</label>`}</div>
    <p class="muted small">${std ? 'Standaardteksten voor elke offerte waarin je die tekst niet zelf hebt aangepast. De app vult in: {project}, {hout}, {trap} (trap/trappen), {is} (is/zijn), {tekening} (tekening/tekeningen), {werk} (maken en plaatsen, of maken en leveren zonder montage) en {profiel} (leuningprofiel).' : 'Wat je hier wijzigt geldt alleen voor deze offerte. Maak een veld leeg om het weg te laten.'}</p>
    <div class="off-teksten">${OFF_VELDEN.map(ta).join('')}<b>Eigen blokken</b>${blokken}</div></section>`;
}
// afdrukken: eerst de tekeningbladen maken (kan even duren), dan het printvenster
let afdrukBezig = null;
function afdrukStart(p, r, keuze) {
  const A = Object.assign({}, afdrukKeuze(p), keuze || {});
  const lijst = A.spec ? specLijst(p, r) : [];
  // eerst alle plaatjes (logo, 3D-beeld, aanzichten) laden, anders drukt Safari/iPad ze niet af. Terugzetten pas na het afdrukken
  // (afterprint; op de iPad komt window.print meteen terug terwijl het afdrukvenster nog open is), anders bij de volgende klik.
  const druk = async () => {
    if (afdrukBezig) afdrukBezig.stop();   // vorige afdruk niet meer terugzetten (anders wist die deze)
    const mij = { stop: () => { klaar = true; window.removeEventListener('afterprint', terug); document.removeEventListener('click', klik, true); } };
    afdrukBezig = mij;
    let klaar = false;
    const klik = () => setTimeout(terug, 0);
    const terug = () => { if (klaar) return; mij.stop(); if (afdrukBezig === mij) afdrukBezig = null; if (ui.printDoc === 'pakket') { ui.printDoc = null; ui.printKopie = null; ui.printTijdelijk = null; render(); } };
    ui.printKopie = lijst; ui.printDoc = 'pakket'; ui.printTijdelijk = keuze || null; if (!['begroting', 'klant'].includes(ui.screen)) ui.screen = 'klant'; render();
    const imgs = [...document.querySelectorAll('.print-only img')];
    await Promise.race([Promise.all(imgs.map(i => (i.decode ? i.decode() : Promise.resolve()).catch(() => { /* kapot plaatje: toch afdrukken */ }))), new Promise(r => setTimeout(r, 4000))]);
    if (klaar) return;   // intussen een nieuwe afdruk gestart
    window.addEventListener('afterprint', terug);
    window.print();
    setTimeout(() => { if (!klaar) document.addEventListener('click', klik, true); }, 0);
  };
  const k = sptVoorAfdruk(lijst.filter(x => x.blad).map(x => x.blad));
  if (k === true) druk(); else { ui.msg = { text: `Tekening${lijst.length > 1 ? 'en' : ''} voor de specificatiestaat maken…`, kind: 'ok' }; render(); k.then(() => { ui.msg = null; druk(); }); }
}
// de lijst blokken die nu bewerkt wordt: standaard, of die van dit project (eerst een kopie van de standaard)
function offBlokLijst(p) {
  if (ui.offStd) { const o = C().offerte = C().offerte || {}; return (o.blokken = o.blokken || []); }
  return (p.begroting.offBlokken = p.begroting.offBlokken || JSON.parse(JSON.stringify((C().offerte || {}).blokken || [])));
}
CLICK.push(function click_offerte(a, t, v, p) {
  if (!p || !p.begroting) return false;
  switch (a) {
    case 'afdruk': { const c = C(), pur = purchaseOf(p), A = afdrukKeuze(p);
      if (!A.offerte && !A.spec) { ui.msg = { text: 'Vink bij Afdrukken (rechts) de offerte en/of de specificatiestaat aan.', kind: 'err' }; return render(); }
      // controle vóór het afdrukken: bij meldingen eerst vragen (verouderde indeling, geschat hout, prijs zonder norm, geen klant …)
      const rr = CO.begroting(c, p, pur, pur ? null : houtSchatting(p)), let_ = rr.warn.slice();
      if (isStale(p)) let_.unshift('De indeling is verouderd: de houtprijs hoort bij de oude keuzes.');
      if (A.offerte && !(p.begroting.klant || {}).naam) let_.push('Er is nog geen klant ingevuld.');
      if (A.offerte) let_.push(...offControle(p, rr));
      if (let_.length && !confirm('Let op vóór het afdrukken:\n\n• ' + let_.join('\n• ') + '\n\nToch afdrukken?')) return;
      afdrukStart(p, rr); return; }
    case 'offstd': ui.offStd = v === '1'; return render();
    case 'offstdterug': if (ui.offStd) delete (C().offerte || {})[v]; else delete (p.begroting.offTekst || {})[v]; break;
    case 'offweg': if (ui.offStd) (C().offerte = C().offerte || {})[v] = ''; else (p.begroting.offTekst = p.begroting.offTekst || {})[v] = ''; break;
    case 'offblokadd': offBlokLijst(p).push({ id: CO.uid('ob'), titel: '', tekst: '' }); break;
    case 'offblokdel': { const l = offBlokLijst(p), i = l.findIndex(x => x.id === v); if (i >= 0) l.splice(i, 1); break; }
    case 'offblokterug': if (!confirm('De eigen blokken van deze offerte vervangen door de standaardblokken?')) return; delete p.begroting.offBlokken; break;
    case 'offregeladd': (p.begroting.offRegels = p.begroting.offRegels || []).push({ id: CO.uid('or'), oms: '', bedrag: 0 }); break;
    case 'offregeldel': p.begroting.offRegels = (p.begroting.offRegels || []).filter(x => x.id !== v); break;
    default: return false;
  }
  save(); render();
});
CHANGE.push(function change_offerte(b, t, p, part, numv) {
  switch (b) {
    case 'bafdruk': afdrukKeuze(p)[t.dataset.v] = t.checked; break;
    case 'bafdrukspec': { const A = afdrukKeuze(p), k = t.dataset.v; A.specUit = (A.specUit || []).filter(x => x !== k); if (!t.checked) A.specUit.push(k); break; }
    case 'offregel': { const x = (p.begroting.offRegels || []).find(y => y.id === t.dataset.id); if (!x) break; x[t.dataset.f] = t.dataset.f === 'bedrag' ? numv(t.value) : t.value; break; }
    case 'offtekst': {
      const k = t.dataset.k, val = t.value.trim(), std = !!ui.offStd, o = std ? (C().offerte = C().offerte || {}) : (p.begroting.offTekst = p.begroting.offTekst || {});
      if (val === (std ? OFF_STD[k] : offVul(p, offStd(k))).trim()) delete o[k]; else o[k] = val;
      break;
    }
    case 'offblok': { const x = offBlokLijst(p).find(y => y.id === t.dataset.id); if (x) x[t.dataset.f] = t.value; break; }
    case 'offuitv': if (t.checked) delete p.begroting.offUitv; else p.begroting.offUitv = false; break;
    default: return false;
  }
});
