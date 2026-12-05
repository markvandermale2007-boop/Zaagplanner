// Opslag in de browser met automatische back-ups en een back-up naar/van een JSON-bestand.
// Alles blijft op deze pc; er gaat niets naar buiten.
// De gegevens staan in IndexedDB (zaagplanner-data), niet meer in localStorage: dat liep vol bij ±5 miljoen tekens.
// Eerst start() (leest de stand, verhuist één keer uit localStorage), daarna pas de schermen laden: die roepen load() synchroon aan.
ZP.store = (function () {
  const KEY = 'zaagplanner.v1', VERHUISD = 'zaagplanner.verhuisd', DB = 'zaagplanner-data';
  // hoeveel automatische back-ups er per soort blijven staan; 'verhuizing' wordt nooit opgeruimd
  const BEWAAR = { dag: 60, uur: 24, vooraf: 20, venster: 20, beschadigd: 5 };
  let idb = null, tekstBegin = null, gestart = false, modus = 'idb', volg = 0, laatst = null;
  let timer = null, lastError = null, wacht = null, bezig = null, vuil = false;

  // ---------- IndexedDB ----------
  const open = () => new Promise((res, rej) => {
    const t = setTimeout(() => rej(new Error('de opslag reageert niet')), 15000);
    const klaar = (f) => (x) => { clearTimeout(t); f(x); };
    try {
      const r = indexedDB.open(DB, 1);
      r.onupgradeneeded = () => { for (const s of ['stand', 'lijst', 'backup']) r.result.createObjectStore(s); };
      r.onsuccess = klaar(() => res(r.result)); r.onerror = klaar(() => rej(r.error));
    } catch (e) { klaar(rej)(e); }
  });
  // één transactie; fn krijgt (store-kiezer) en geeft eventueel een verzoek terug waarvan het resultaat de uitkomst is
  const tx = (stores, mode, fn) => new Promise((res, rej) => {
    try {
      const t = idb.transaction(stores, mode), out = fn((n) => t.objectStore(n), t);
      t.oncomplete = () => res(out && 'result' in out ? out.result : undefined);
      t.onabort = () => rej(t.error || new Error('opslaan afgebroken')); t.onerror = () => {};
    } catch (e) { rej(e); }
  });
  const leesStand = () => tx(['stand'], 'readonly', s => s('stand').get('db'));

  // ---------- automatische back-ups ----------
  const stroom = async (data, S) => new Response(new Blob([data]).stream().pipeThrough(S));
  const pak = async (tekst) => { try { if (window.CompressionStream) return await (await stroom(tekst, new CompressionStream('gzip'))).arrayBuffer(); } catch (e) { /* ongecomprimeerd */ } return tekst; };
  const uitpak = async (d) => (typeof d === 'string' ? d : (await stroom(d, new DecompressionStream('gzip'))).text());
  let teller = 0;
  async function bewaar(soort, tekst) {
    if (!idb || !tekst) return null;
    const data = await pak(tekst), t = Date.now(), id = t + '-' + (teller++) + '-' + Math.random().toString(36).slice(2, 6);
    let n = null; try { n = (JSON.parse(tekst).projects || []).length; } catch (e) { /* beschadigde stand */ }
    // data en lijstregel in één transactie: allebei of geen van beide
    await tx(['lijst', 'backup'], 'readwrite', s => { s('backup').put(data, id); s('lijst').put({ id, t, soort, n, kB: Math.round((data.byteLength || data.length) / 1024) }, id); });
    await ruimOp(); return id;
  }
  const backups = async () => (idb ? (await tx(['lijst'], 'readonly', s => s('lijst').getAll())).sort((a, b) => b.t - a.t) : []);
  const leesBackup = async (id) => uitpak(await tx(['backup'], 'readonly', s => s('backup').get(id)));
  const weg = (ids) => (ids.length ? tx(['lijst', 'backup'], 'readwrite', s => { for (const id of ids) { s('lijst').delete(id); s('backup').delete(id); } }) : null);
  async function ruimOp() {
    const l = await backups(), ids = [];
    for (const [soort, max] of Object.entries(BEWAAR)) ids.push(...l.filter(x => x.soort === soort).slice(max).map(x => x.id));
    await weg(ids);
  }
  const zelfdeDag = (a, b) => new Date(a).toDateString() === new Date(b).toDateString();
  // per dag de eerste stand, en tijdens het werk elk uur de laatst opgeslagen stand
  async function tijdBackup() {
    const l = await backups(), nu = Date.now();
    if (!l.some(x => x.soort === 'dag' && zelfdeDag(x.t, nu))) return bewaar('dag', laatst);
    const u = l.find(x => x.soort === 'uur' || x.soort === 'dag');
    if (!u || nu - u.t > 36e5) return bewaar('uur', laatst);
  }

  // ---------- starten ----------
  const isDb = (tekst) => { try { const d = JSON.parse(tekst); return !!d && typeof d === 'object' && Array.isArray(d.projects); } catch (e) { return false; } };
  const ls = (f, anders) => { try { return f(localStorage); } catch (e) { return anders; } };
  async function start() {
    const verhuisd = ls(s => s.getItem(VERHUISD), null);
    try { idb = await open(); }
    catch (e) {
      // gegevens staan (ook) in IndexedDB maar zijn nu niet te openen: nooit met een lege Zaagplanner beginnen
      if (verhuisd || ls(s => s.getItem(KEY), null) === null) throw new Error('De opslag van de browser kan niet worden geopend (' + ((e && e.message) || e) + ').');
      modus = 'lokaal'; gestart = true; return;
    }
    idb.onversionchange = () => idb.close();
    let st = await leesStand();
    const oud = ls(s => s.getItem(KEY), null);
    if (!st && oud !== null) {
      if (!isDb(oud)) throw new Error('De opgeslagen gegevens zijn niet leesbaar. Er is niets gewijzigd.');
      // verhuizen; alleen als er intussen niets staat (twee vensters tegelijk), daarna teruglezen en vergelijken
      await bewaar('verhuizing', oud);
      await tx(['stand'], 'readwrite', s => { const g = s('stand').get('db'); g.onsuccess = () => { if (!g.result) s('stand').put({ tekst: oud, volg: 1, t: Date.now() }, 'db'); }; });
      st = await leesStand();
    } else if (st && oud !== null) {
      // een oude versie van de app heeft nog in localStorage geschreven: als back-up bewaren, niet stilletjes overnemen
      if (isDb(oud) && oud !== st.tekst) await bewaar('verhuizing', oud);
    }
    if (!st && verhuisd) {
      const l = await backups(); if (!l.length) throw new Error('De gegevens zijn niet gevonden in de opslag van de browser.');
    }
    // localStorage pas leegmaken als de kopie in IndexedDB teruggelezen en gelijk is (of in de back-ups staat)
    if (oud !== null && st) {
      let veilig = st.tekst === oud;
      if (!veilig) for (const b of (await backups()).filter(x => x.soort === 'verhuizing')) if (await leesBackup(b.id) === oud) { veilig = true; break; }
      if (veilig) ls(s => { if (s.getItem(KEY) === oud) s.removeItem(KEY); });
    }
    if (st) ls(s => s.setItem(VERHUISD, '1'));
    if (st && !isDb(st.tekst) || !st && verhuisd) {
      // stand beschadigd: de nieuwste leesbare back-up gebruiken en de beschadigde stand bewaren
      if (st) { try { await bewaar('beschadigd', st.tekst); } catch (e) { /* */ } }
      let goed = null;
      for (const b of await backups()) { try { const t = await leesBackup(b.id); if (isDb(t)) { goed = { t, b }; break; } } catch (e) { /* volgende */ } }
      if (!goed) throw new Error('De opgeslagen gegevens zijn niet leesbaar en er is geen bruikbare back-up.');
      st = { tekst: goed.t, volg: st ? st.volg : 0 };
      api.melding = 'De opgeslagen gegevens waren niet leesbaar. De automatische back-up van ' + new Date(goed.b.t).toLocaleString('nl-NL', { dateStyle: 'medium', timeStyle: 'short' }) + ' is geopend.';
    }
    if (st) { tekstBegin = laatst = st.tekst; volg = st.volg || 0; }
    gestart = true;
    try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {}); } catch (e) { /* niet beschikbaar */ }
    if (st) tijdBackup().catch(e => console.warn('Automatische back-up mislukt', e));
  }

  function blank() {
    return { version: 1, plankSoortMigrated: true, matExtra: [], subExtra: [], materials: ZP.materials.defaults(), settings: ZP.materials.defaultSettings(), projects: [], current: null };
  }
  function load() {
    if (modus === 'idb' && !gestart) throw new Error('ZP.store.start() is nog niet klaar');
    const raw = modus === 'idb' ? tekstBegin : localStorage.getItem(KEY);
    tekstBegin = null;
    if (!raw) return blank();
    return bijwerken(JSON.parse(raw));
  }
  // oudere gegevens aanvullen (bij openen en bij terugzetten van een back-up)
  function bijwerken(db) {
    db.settings = deepMerge(ZP.materials.defaultSettings(), db.settings || {});
    db.materials = db.materials || ZP.materials.defaults();
    // keepboom is een alternatief voor de trapboom: maten voor trapbomen zijn ook geschikt voor keepbomen
    if (!db.keepboomMigrated) {
      for (const m of db.materials) if (m.types && m.types.includes('trapboom') && !m.types.includes('keepboom')) m.types.splice(m.types.indexOf('trapboom') + 1, 0, 'keepboom');
      db.keepboomMigrated = true;
    }
    // materialenlijst als houtsoort › plank soort › maten (geen onderdelen meer per regel)
    if (!db.plankSoortMigrated) { db.materials = ZP.materials.normalize(db.materials, 'Massief'); db.plankSoortMigrated = true; }
    db.matExtra = db.matExtra || []; // houtsoorten die (nog) geen plank soorten hebben
    db.subExtra = db.subExtra || []; // plank soorten die (nog) geen maten hebben: {material, sub, grossT, netT}
    db.projects = db.projects || [];
    // spillen/balusters die als gebogen waren ingelezen (vierkante spil 90 × 90 werd 95 breed): opnieuw meten uit het 3D-model
    if (ZP.dxfimport && ZP.dxfimport.herstelPaal) for (const p of db.projects) for (const x of p.parts || []) ZP.dxfimport.herstelPaal(x);
    // keepbomen e.d. met de nieuwere StairDesigner-namen ("Linker Keepboom1") die als "Onderdeel #0" waren ingelezen
    if (ZP.parts.herstelNamen) for (const p of db.projects) ZP.parts.herstelNamen(p.parts);
    return db;
  }

  // ---------- opslaan ----------
  // Schrijft na elkaar, steeds de nieuwste stand. Heeft een ander venster intussen opgeslagen, dan gaat die stand eerst naar de back-ups.
  async function schrijf(tekst) {
    for (let i = 0; i < 20; i++) {
      let ander = null;
      await tx(['stand'], 'readwrite', s => {
        const g = s('stand').get('db');
        g.onsuccess = () => {
          const v = (g.result && g.result.volg) || 0;
          if (g.result && v !== volg && g.result.tekst !== tekst) { ander = g.result; return; }
          s('stand').put({ tekst, volg: v + 1, t: Date.now() }, 'db'); volgNieuw = v + 1;
        };
      });
      if (!ander) { volg = volgNieuw; laatst = tekst; return; }
      await bewaar('venster', ander.tekst); volg = ander.volg || 0;
    }
    throw new Error('een ander venster slaat steeds op');
  }
  let volgNieuw = 0;
  async function werk() {
    while (wacht !== null) {
      const tekst = wacht; wacht = null;
      try {
        try { await schrijf(tekst); }
        catch (e) {
          // schijf vol: oudste automatische back-ups opruimen en nog één keer proberen
          if (!e || e.name !== 'QuotaExceededError') throw e;
          await weg((await backups()).filter(x => x.soort !== 'verhuizing').slice(5).map(x => x.id)); await schrijf(tekst);
        }
        ls(s => { if (!s.getItem(VERHUISD)) s.setItem(VERHUISD, '1'); });
        lastError = null; if (wacht === null && !timer) vuil = false;
        tijdBackup().catch(e => console.warn('Automatische back-up mislukt', e));
      } catch (e) { vuil = true; fout(e); if (wacht === null) break; }
    }
  }
  function fout(e) { lastError = e; console.warn('Opslaan mislukt', e); if (api.onError) api.onError(e); }
  let laatsteDb = null;
  function nu() {
    clearTimeout(timer); timer = null;
    if (!laatsteDb) return bezig;
    if (modus === 'lokaal') { try { localStorage.setItem(KEY, serialize(laatsteDb)); lastError = null; vuil = false; } catch (e) { fout(e); } return null; }
    try { wacht = serialize(laatsteDb); } catch (e) { fout(e); return null; }
    if (!bezig) bezig = werk().finally(() => { bezig = null; });
    return bezig;
  }
  function save(db, direct) {
    laatsteDb = db; vuil = true; clearTimeout(timer); timer = null;
    if (direct) nu(); else timer = setTimeout(nu, 300);
  }
  // venster naar de achtergrond of dicht: meteen schrijven; is dat nog niet klaar (of mislukt), dan waarschuwt de browser vóór het sluiten
  if (typeof document !== 'undefined') {
    const snel = () => { if (timer) nu(); };
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') snel(); });
    addEventListener('pagehide', snel);
    addEventListener('beforeunload', (e) => { snel(); if (modus === 'idb' && vuil) { e.preventDefault(); e.returnValue = ''; } });
  }
  // na een mislukte opslag vanzelf opnieuw proberen
  setInterval(() => { if (lastError && laatsteDb && !bezig) nu(); }, 30000);

  // automatische back-up die nooit iets mag tegenhouden (vóór verwijderen/terugzetten): de stand zoals die nu in het geheugen staat
  const vooraf = (db) => (modus === 'idb' && idb ? bewaar('vooraf', serialize(db)) : Promise.resolve(null));

  // Rekenhulpen (polygonen van plaatsingen, verwijzingen) niet opslaan; die worden bij het openen opnieuw opgebouwd.
  function serialize(db) {
    return JSON.stringify(db, function (k, v) {
      if (k === '_pmap') return undefined;
      if (this && this.piece !== undefined && this.key !== undefined && (k === 'pc' || k === 'poly' || k === 'bb' || k === 'v')) return undefined;
      if (k === 'part' && this && this.variants) return undefined;
      return v;
    });
  }
  function deepMerge(base, over) {
    for (const k of Object.keys(over)) {
      if (over[k] && typeof over[k] === 'object' && !Array.isArray(over[k]) && base[k] && typeof base[k] === 'object') base[k] = deepMerge(base[k], over[k]);
      else base[k] = over[k];
    }
    return base;
  }
  function download(name, text, type = 'application/json') {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type }));
    a.download = name; document.body.appendChild(a); a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 60000);
  }
  // ---------- back-up als bestand in een vaste map ----------
  // Map één keer kiezen (Chrome/Edge op een computer); daarna zonder venster. Komt in de submap "Zaagplanner back-ups", hooguit MAX bestanden.
  // De mapverwijzing staat in een eigen IndexedDB, zodat een teruggezette back-up hem niet wijzigt.
  const map = (function () {
    const MAX = 5, SUB = 'Zaagplanner back-ups', NAAM = /^zaagplanner-backup-\d{4}-\d\d-\d\d-\d{6}-\d{3}\.json$/;
    let ouder = null, rij = Promise.resolve();
    const api2 = { MAX, SUB, kan: typeof window !== 'undefined' && !!window.showDirectoryPicker, get gekozen() { return !!ouder; }, get naam() { return ouder ? (ouder.name === SUB ? SUB : ouder.name + ' › ' + SUB) : ''; }, mag: false };
    const kv = (mode, fn) => new Promise((res, rej) => {
      const r = indexedDB.open('zaagplanner-backupmap', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onerror = () => rej(r.error);
      r.onsuccess = () => { const d = r.result, t = d.transaction('kv', mode), q = fn(t.objectStore('kv')); t.oncomplete = () => { d.close(); res(q.result); }; t.onabort = () => { d.close(); rej(t.error); }; };
    });
    const recht = async (vraag) => {
      if (!ouder) return (api2.mag = false);
      let s = ouder.queryPermission ? await ouder.queryPermission({ mode: 'readwrite' }) : 'granted';
      if (s !== 'granted' && vraag) s = await ouder.requestPermission({ mode: 'readwrite' });
      return (api2.mag = s === 'granted');
    };
    api2.recht = recht;
    api2.start = async () => { try { if (api2.kan && modus === 'idb') { ouder = (await kv('readonly', s => s.get('map'))) || null; await recht(false); } } catch (e) { console.warn('Back-upmap niet beschikbaar', e); } };
    // alleen na een klik van de gebruiker
    api2.kies = async () => { await api2.zet(await window.showDirectoryPicker({ id: 'zaagplanner-backup', mode: 'readwrite', startIn: 'documents' })); };
    api2.zet = async (h) => { await kv('readwrite', s => s.put(h, 'map')); ouder = h; await recht(true); };
    api2.schrijf = (tekst) => { const r = rij.then(() => schrijfNu(tekst)); rij = r.catch(() => {}); return r; };
    async function schrijfNu(tekst) {
      if (!await recht(false)) throw new Error('geen toegang tot de back-upmap');
      const dir = ouder.name === SUB ? ouder : await ouder.getDirectoryHandle(SUB, { create: true });
      const d = new Date(), z = (n, l = 2) => String(n).padStart(l, '0');
      const naam = `zaagplanner-backup-${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}-${z(d.getHours())}${z(d.getMinutes())}${z(d.getSeconds())}-${z(d.getMilliseconds(), 3)}.json`;
      const f = await dir.getFileHandle(naam, { create: true }), w = await f.createWritable();
      await w.write(tekst); await w.close();
      // pas opruimen als het nieuwe bestand er echt helemaal staat; alleen eigen bestanden
      if ((await (await f.getFile()).text()) !== tekst) throw new Error('het back-upbestand is niet goed weggeschreven');
      const l = []; for await (const [n, h] of dir.entries()) if (h.kind === 'file' && NAAM.test(n)) l.push(n);
      for (const n of l.sort().reverse().slice(MAX)) if (n !== naam) { try { await dir.removeEntry(n); } catch (e) { console.warn('Oude back-up niet verwijderd', n, e); } }
      return naam;
    }
    return api2;
  })();

  // schermen (js/app) pas laden als de gegevens er zijn; lukt dat niet, dan een duidelijke melding en niets overschrijven
  async function laadApp(basis, namen) {
    try { await start(); }
    catch (e) {
      console.error(e); const el = document.getElementById('app');
      el.innerHTML = '<div style="max-width:560px;margin:12vh auto;padding:24px;font:16px/1.5 system-ui"><h2>De Zaagplanner kan de gegevens niet openen</h2><p></p><p>Er is niets overschreven. Sluit alle vensters van de browser en open de Zaagplanner opnieuw.</p></div>';
      el.querySelector('p').textContent = (e && e.message) || String(e); return;
    }
    for (const n of namen) await new Promise((res, rej) => { const s = document.createElement('script'); s.src = basis + 'js/app/' + n + '.js'; s.onload = res; s.onerror = () => rej(new Error('Bestand ontbreekt: ' + s.src)); document.body.appendChild(s); });
  }
  const api = { start, laadApp, load, save, nu, blank, bijwerken, download, deepMerge, serialize, backups, leesBackup, vooraf, map, onError: null, melding: '',
    // acceptatietest: eigen gegevens niet aanraken (oude opslag, zonder start())
    lokaal() { modus = 'lokaal'; gestart = true; }, get modus() { return modus; }, get lastError() { return lastError; }, get vuil() { return vuil; } };
  return api;
})();