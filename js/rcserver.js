/* Rolling Credits (phone edition): the page's old Apps Script server calls, done in the browser.
   The page still calls google.script.run.withSuccessHandler(..).withFailureHandler(..).someName(args...);
   this file answers those calls with TMDB (through the Rolling Credits Worker, which holds the key),
   Wikidata, and the owner's Google Sheet (RCData). Return values match the old server (mostly JSON strings). */
(function (root) {
  'use strict';
  const TM = 'https://rc-tmdb.djhobby.workers.dev/3', IMG = 'https://image.tmdb.org/t/p/';
  const S = root.RCS = { id: '', mine: false, owner: false, notesId: '', movies: [], site: {}, skips: [], watch: [] };
  const D = () => root.RCData;

  /* ---------- TMDB ---------- */
  const mem = {};
  const wait = ms => new Promise(r => setTimeout(r, ms));
  /* TMDB limits how fast one address can ask, and the relay shares its address with other sites, so it often answers
     429 "Too many requests". All TMDB calls go through one gate: at most 2 at a time, spaced out, and when TMDB says
     slow down, everything pauses for a few seconds and the call is tried again (up to 6 times). */
  /* Two lanes. Front = something the person just clicked (wheel, links, actor card, details): it always goes first,
     background lookups wait while any front call is queued or running, and a background slow-down doesn't hold it up. */
  const GATE = { busy: 0, next: 0, bgNext: 0, q: [], fq: [], fbusy: 0 };
  function gateRun() {
    while (GATE.busy < 2 && (GATE.fq.length || GATE.q.length)) {
      const now = Date.now(), front = GATE.fq.length > 0;
      if (!front && GATE.fbusy) return;
      const at = front ? GATE.next : Math.max(GATE.next, GATE.bgNext);
      if (now < at) { clearTimeout(GATE.t); GATE.t = setTimeout(gateRun, at - now); return; }
      GATE.next = now + 150; GATE.busy++; if (front) GATE.fbusy++;
      const job = (front ? GATE.fq : GATE.q).shift();
      job().finally(() => { GATE.busy--; if (front) GATE.fbusy--; gateRun(); });
    }
  }
  const gated = (fn, front) => new Promise((res, rej) => { (front ? GATE.fq : GATE.q).push(() => fn().then(res, rej)); gateRun(); });
  function tm(path, tries, front) {
    tries = tries || 0;
    /* v74: while something you clicked is waiting on TMDB, background lookups (posters, picks) stay quiet for a few seconds, so they don't use up the relay's turn */
    if (front) GATE.bgNext = Math.max(GATE.bgNext, Date.now() + 8000);
    return tm1(path, front).catch(e => {
      if (tries >= (front ? 5 : 6) || !/TMDB (429|5\d\d)|reach TMDB|didn’t answer/.test(e.message)) throw e;
      /* a clicked call retries quickly; background lookups back off hard so they leave room for it */
      const pause = front ? 900 + 700 * tries + Math.random() * 300 : Math.min(20000, 2000 * Math.pow(2, tries)) + Math.random() * 1000;
      if (/429/.test(e.message) && !front) GATE.bgNext = Math.max(GATE.bgNext, Date.now() + pause);
      return wait(pause).then(() => tm(path, tries + 1, front));
    });
  }
  function tm1(path, front) {
    if (mem[path]) return mem[path];
    const p = gated(() => {
      const ac = new AbortController(), t = setTimeout(() => ac.abort(), 15000);
      return fetch(TM + path, { signal: ac.signal }).then(r => { clearTimeout(t); return r.ok ? r.json() : (r.status === 404 ? null : Promise.reject(new Error('TMDB ' + r.status))); },
        e => { clearTimeout(t); throw new Error(e && e.name === 'AbortError' ? 'TMDB didn’t answer. Try again.' : 'Couldn’t reach TMDB. Check your connection.'); });
    }, front);
    mem[path] = p; p.catch(() => { delete mem[path]; });
    return p;
  }
  const tmSafe = p => tm(p).catch(() => null);
  S.tm = p => tm(p, 0, true);   // for the page's person card (src/person.js)
  const yearOf = m => parseInt(String((m && m.release_date) || ''), 10) || '';
  const plainTitle = t => String(t || '').replace(/\s*\(\d{4}\)\s*$/, '').trim();
  const titleKey = t => String(t || '').normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .replace(/&/g, ' and ').replace(/[^a-z0-9 ]/g, ' ').replace(/^\s*(the|a|an)\s+/, '').replace(/\s+/g, '');
  function nearSame(title, year, r) {
    if (!r || !year || Math.abs((yearOf(r) || 0) - Number(year)) > 1) return false;
    const a = titleKey(plainTitle(title)); return [r.title, r.original_title].some(t => titleKey(t) === a);
  }
  function sameMovie(title, year, r) {
    if (!r || !year || yearOf(r) !== Number(year)) return false;
    const a = titleKey(plainTitle(title));
    return [r.title, r.original_title].some(t => { const b = titleKey(t); return b && (a === b || (a.length >= 5 && b.length >= 5 && (a.startsWith(b) || b.startsWith(a)))); });
  }
  const byYear = (list, y) => list.slice().sort((a, b) => { const d = r => { const ry = yearOf(r); return ry ? Math.abs(ry - y) : 99; }; return d(a) - d(b); });
  const cand = (r, dirs) => ({ id: r.id, title: r.title, year: yearOf(r), director: dirs || '', poster: r.poster_path ? IMG + 'w185' + r.poster_path : '', overview: String(r.overview || '').slice(0, 220) });
  const search = (q, y) => tm('/search/movie?query=' + encodeURIComponent(q) + (y ? '&year=' + y : '')).then(j => (j && j.results) || []);
  async function findId(title, year) {
    const t = plainTitle(title);
    let L = await search(t, year); let hit = L.find(r => sameMovie(t, year, r)) || (year ? null : L[0]);
    if (!hit && year) { const all = await search(t, ''); hit = all.find(r => nearSame(t, year, r)) || all.find(r => sameMovie(t, year, r)); }
    return hit ? hit.id : 0;
  }
  const genresOf = m => (m.genres || []).map(g => g.name === 'Science Fiction' ? 'Sci-Fi' : g.name).filter(g => g !== 'TV Movie');
  const runtimeText = n => { n = parseInt(n, 10); return n ? Math.floor(n / 60) + 'h ' + (n % 60) + 'm' : ''; };
  function writersOf(d) {
    const crew = ((d && d.credits && d.credits.crew) || []).filter(c => c.department === 'Writing' && c.name);
    const rank = j => ({ Screenplay: 0, Writer: 0, Teleplay: 1, Story: 2, 'Screen Story': 2, 'Original Story': 2, Novel: 3, Book: 3, Author: 3 }[j] ?? 4);
    crew.sort((a, b) => rank(a.job) - rank(b.job)); const out = [];
    crew.forEach(c => { if (out.indexOf(c.name) < 0 && out.length < 6) out.push(c.name); }); return out;
  }
  /* Everything a log row needs for one exact movie (the Apps Script version also asked OMDb; this one is TMDB only) */
  async function details(id) {
    const m = await tm('/movie/' + id + '?append_to_response=credits,release_dates,external_ids');
    if (!m) throw new Error('TMDB doesn’t know that movie.');
    const crew = (m.credits && m.credits.crew) || [], cast = ((m.credits && m.credits.cast) || []).sort((a, b) => a.order - b.order).map(c => c.name);
    const us = ((m.release_dates && m.release_dates.results) || []).find(x => x.iso_3166_1 === 'US');
    const cert = us ? ((us.release_dates || []).map(x => x.certification).find(Boolean) || '') : '';
    const dps = [...new Set(crew.filter(c => c.job === 'Director of Photography').map(c => c.name))];
    return { raw: m, id: Number(id), title: m.title, year: yearOf(m), runtime: m.runtime || null, runtimeText: runtimeText(m.runtime),
      director: crew.filter(c => c.job === 'Director').map(c => c.name).join(', '), top: cast.slice(0, 3).join(', '), rated: cert || 'Not Rated',
      genre: genresOf(m).join(', '), plot: m.overview || '', dp: dps.length ? dps.join(' / ') : 'N/A', cast: cast.length ? cast.join(', ').slice(0, 45000) : 'No cast listed',
      poster: m.poster_path ? IMG + 'w342' + m.poster_path : '', rel: /^\d{4}-\d{2}-\d{2}$/.test(m.release_date || '') ? m.release_date : '',
      imdb: m.imdb_id || (m.external_ids && m.external_ids.imdb_id) || '', lang: m.original_language || '',
      ctry: (m.production_countries || []).map(c => [c.iso_3166_1, c.name]), writers: writersOf(m) };
  }

  /* ---------- Wikidata: filming places and the country pin ---------- */
  const pointOf = w => { const m = /Point\(\s*([-0-9.eE]+)\s+([-0-9.eE]+)\s*\)/.exec(String(w || '')); return m ? [Math.round(m[2] * 1e4) / 1e4, Math.round(m[1] * 1e4) / 1e4] : null; };
  const wdLabel = (b, k) => { const v = b[k] && b[k].value; return v && !/^Q\d+$/.test(v) ? v : ''; };
  async function wdRows(q) {
    const r = await fetch('https://query.wikidata.org/sparql?format=json&query=' + encodeURIComponent(q), { headers: { Accept: 'application/sparql-results+json' } });
    if (!r.ok) throw new Error('Wikidata ' + r.status); return (await r.json()).results.bindings;
  }
  async function wdPlaces(ids) {
    const out = {}; ids.forEach(i => { out[i] = { locs: [], pin: null }; }); if (!ids.length) return out;
    const vals = ids.map(i => '"' + i + '"').join(' ');
    (await wdRows('SELECT ?imdb ?loc ?locLabel ?coord WHERE { VALUES ?imdb { ' + vals + ' } ?film wdt:P345 ?imdb ; wdt:P915 ?loc . ?loc wdt:P625 ?coord . SERVICE wikibase:label { bd:serviceParam wikibase:language "en". } }'))
      .forEach(b => { const i = b.imdb && b.imdb.value, p = pointOf(b.coord && b.coord.value), n = wdLabel(b, 'locLabel'); if (out[i] && p && n && !out[i].locs.some(x => x[0] === n)) out[i].locs.push([n, p[0], p[1]]); });
    (await wdRows('SELECT ?imdb ?c ?cLabel ?coord WHERE { VALUES ?imdb { ' + vals + ' } ?film wdt:P345 ?imdb ; wdt:P495 ?c . ?c wdt:P625 ?coord . SERVICE wikibase:label { bd:serviceParam wikibase:language "en". } }'))
      .forEach(b => { const i = b.imdb && b.imdb.value, p = pointOf(b.coord && b.coord.value), n = wdLabel(b, 'cLabel'); if (out[i] && p && n && !out[i].pin) out[i].pin = [n, p[0], p[1]]; });
    return out;
  }

  /* ---------- the owner's sheet ---------- */
  /* Google's sign-in only lasts about an hour. If it ran out while Owner mode is on, sign in again right here (we're inside the tap that saves),
     so nothing typed is lost. If the browser blocks that, the page offers a Sign in button (b.html, src/watch.js adFail). */
  async function needOwner() {
    /* S.ownerDevice (b.html): this device belongs to the owner, so their buttons show even before this visit's Google sign-in */
    if (!S.owner && !S.ownerDevice) throw new Error('Owner mode is locked. Open Owner mode and sign in with Google.');
    if (!D().signedIn()) {
      try { await D().signIn(); }
      catch (e) { throw new Error('Your Google sign-in ran out. Sign in with Google again, then save. (' + e.message + ')'); }
    }
    if (!S.owner && S.ownerDevice) S.owner = true;
  }
  function rowFor(title, dateText) {
    const m = S.movies.find(x => x.title === String(title).trim() && x.dateText === String(dateText));
    if (!m || !m.row) throw new Error('Couldn’t find that movie in the sheet. Refresh the page and try again.'); return m;
  }
  const exCells = (x, d) => ({ col: 'T', values: [x.imdb || '', x.lang || '', JSON.stringify(x.ctry || []), JSON.stringify(x.locs || []), x.pin ? JSON.stringify(x.pin) : '', JSON.stringify(x.writers || []), d] });
  const today = () => D().isoOf(new Date());
  async function extrasFor(d) {   // details + Wikidata places for one movie
    let w = null; try { w = d.imdb ? (await wdPlaces([d.imdb]))[d.imdb] : { locs: [], pin: null }; } catch (e) { w = null; }
    return { imdb: d.imdb, lang: d.lang, ctry: d.ctry, writers: d.writers, locs: w ? w.locs : [], pin: w ? w.pin : null, retry: !w };
  }
  /* Posters found for visitors are saved by the owner's page only (a quiet background save) */
  const PQ = new Map(); let pT = 0;
  function queuePoster(m, url) {
    if (!S.owner || !m.row) return; PQ.set(m.row, { m, url });
    clearTimeout(pT); pT = setTimeout(() => { const ups = [...PQ.values()].map(x => ({ row: x.m.row, col: 'S', values: [x.url || 'none'] })); PQ.clear();
      D().saveCells(S.id, ups).catch(() => {}); }, 3000);
  }

  /* ---------- Coming Attractions: the taste model and "Something new" (ported from Recomender.gs) ---------- */
  const SHRINK = 2, DISLIKE = 3;
  const norm = s => String(s || '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/&/g, 'and').replace(/[^a-z0-9]+/g, ' ').trim();
  const split = s => String(s || '').split(/\s*[,/]\s*/).map(x => x.trim()).filter(Boolean);
  function taste() {
    const watched = new Set(), list = [], rated = [];
    S.movies.forEach(m => {
      const title = plainTitle(m.title); watched.add(norm(m.title)); watched.add(norm(title)); list.push({ t: norm(title), y: m.year || 0 });
      if (m.score === null || m.score === undefined) return;
      const castSrc = m.cast && !/^Not found|^No cast/.test(m.cast) ? m.cast : m.top;
      rated.push({ title, year: String(m.year || ''), score: Math.min(10, m.score), director: m.director, onTmdb: m.tmdbId !== 'none',
        feats: [].concat(split(m.director).map(x => 'd:' + x), split(castSrc).slice(0, 8).map(x => 'a:' + x),
          split(m.dp).filter(x => !/^(N\/A|Unknown|Who Cares)$/i.test(x)).map(x => 'p:' + x), split(m.genre).map(x => 'g:' + x)) });
    });
    S.skips.filter(s => s.kind === 'disliked' && s.taste).forEach(s => { let t = {}; try { t = JSON.parse(s.taste); } catch (e) {}
      watched.add(norm(s.title)); list.push({ t: norm(s.title), y: parseInt(s.year, 10) || 0 });
      rated.push({ title: s.title, year: s.year, score: DISLIKE, onTmdb: false, feats: [].concat((t.directors || []).map(x => 'd:' + x), (t.cast || []).slice(0, 8).map(x => 'a:' + x), (t.dps || []).map(x => 'p:' + x), (t.genres || []).map(x => 'g:' + x)) }); });
    /* the Picking Hat (b.html taste quiz): movies rated in the quiz count like watched ones (kind "rated:<score>") */
    S.skips.filter(s => /^rated:/.test(s.kind || '') && s.taste).forEach(s => { let t = {}; try { t = JSON.parse(s.taste); } catch (e) {}
      const sc = parseFloat(String(s.kind).slice(6)); if (isNaN(sc)) return;
      watched.add(norm(s.title)); list.push({ t: norm(s.title), y: parseInt(s.year, 10) || 0 });
      rated.push({ title: s.title, year: s.year, score: sc, director: (t.directors || []).join(', '), onTmdb: true, id: s.id,
        feats: [].concat((t.directors || []).map(x => 'd:' + x), (t.cast || []).slice(0, 8).map(x => 'a:' + x), (t.dps || []).map(x => 'p:' + x), (t.genres || []).map(x => 'g:' + x)) }); });
    const mean = rated.length ? rated.reduce((a, m) => a + m.score, 0) / rated.length : 7, feat = {};
    rated.forEach(m => m.feats.forEach(f => { const k = f.slice(0, 2) + norm(f.slice(2)), e = feat[k] || (feat[k] = { name: f.slice(2), sum: 0, n: 0 }); e.sum += m.score; e.n++; }));
    Object.values(feat).forEach(e => { e.avg = e.sum / e.n; e.eff = (e.sum - e.n * mean) / (e.n + SHRINK); });
    return { mean, n: rated.length, feat, watched, list, favorites: rated.filter(m => m.score >= 8.5 && m.onTmdb).sort((a, b) => b.score - a.score) };
  }
  function predict(T, info) {
    const look = (p, names) => names.map(n => T.feat[p + norm(n)]).filter(e => e && e.n >= 1);
    const dirs = look('d:', info.directors || []), acts = look('a:', (info.cast || []).slice(0, 8)).filter(e => e.n >= 2), dps = look('p:', info.dps || []), gens = look('g:', info.genres || []);
    const parts = [];
    dirs.forEach(e => parts.push({ e, w: 1 / dirs.length, label: e.name })); acts.forEach(e => parts.push({ e, w: .5 / Math.max(2, acts.length), label: e.name }));
    dps.forEach(e => parts.push({ e, w: .5 / dps.length, label: e.name + ' (cinematographer)' })); gens.forEach(e => parts.push({ e, w: .8 / gens.length, label: e.name }));
    const delta = Math.max(-3, Math.min(3, parts.reduce((t, p) => t + p.e.eff * p.w, 0)));
    let raw = T.mean + delta;
    /* small logs: lean on the crowd (TMDB rating) at first, and on your own taste as your log grows. Big logs (60+) are left as they were. */
    if (root.RC_B && T.n < 60 && info.rating > 0) { const k = T.n / (T.n + 20); raw = k * raw + (1 - k) * info.rating; }
    const pred = Math.round(Math.max(0, Math.min(10, raw)) * 10) / 10;
    const fmt = p => p.label + ' (you avg ' + (Math.round(p.e.avg * 10) / 10) + ' over ' + p.e.n + ')';
    const good = parts.filter(p => p.e.eff * p.w > .05 && p.e.n >= 2).sort((a, b) => b.e.eff * b.w - a.e.eff * a.w).slice(0, 3).map(fmt);
    const bad = parts.filter(p => p.e.eff * p.w < -.1 && p.e.n >= 2).sort((a, b) => a.e.eff * a.w - b.e.eff * b.w).slice(0, 1).map(p => 'but ' + fmt(p));
    let why = good.length ? good.join(', ') : (dirs.length || acts.length ? 'Mixed track record' : 'Nobody you know yet. A wild card');
    if (bad.length) why += '; ' + bad[0];
    return { pred, why };
  }
  function isWatched(T, title, year) {
    if (!title) return false; const t = norm(title);
    if (T.watched.has(t) || T.watched.has(norm(title + ' ' + year))) return true;
    const y = parseInt(year, 10) || 0; if (!y) return false;
    return T.list.some(w => w.y && Math.abs(w.y - y) <= 1 && w.t.length >= 6 && t.length >= 6 && (t.startsWith(w.t) || w.t.startsWith(t)));
  }
  async function info(id, front) {
    const m = await tm('/movie/' + id + '?append_to_response=credits', 0, front).catch(() => null); if (!m) return null;
    const crew = (m.credits && m.credits.crew) || [], cast = ((m.credits && m.credits.cast) || []).sort((a, b) => a.order - b.order).map(c => c.name);
    return { id, title: m.title, year: (m.release_date || '').slice(0, 4), directors: crew.filter(c => c.job === 'Director').map(c => c.name),
      dps: [...new Set(crew.filter(c => c.job === 'Director of Photography').map(c => c.name))], cast: cast.slice(0, 12), genres: genresOf(m),
      overview: m.overview || '', poster: m.poster_path ? IMG + 'w185' + m.poster_path : '', runtime: m.runtime || '', lang: m.original_language || '', rating: m.vote_count >= 50 ? m.vote_average : 0 };
  }
  const pool = async (items, n, fn) => { const out = []; let i = 0; await Promise.all(Array.from({ length: n }, async () => { while (i < items.length) { const k = i++; out[k] = await fn(items[k]); } })); return out; };
  async function refreshRecs() {
    const T = taste(), seen = new Set(), favs = T.favorites.filter(f => { const d = norm(f.director) || norm(f.title); if (seen.has(d)) return false; seen.add(d); return true; }).slice(0, 30);
    const skipped = new Set(S.skips.filter(s => s.until === 'Forever' || s.until > today() || s.kind).map(s => s.id)), c = {};
    const byTitle = {}; S.movies.forEach(m => { if (/^\d+$/.test(m.tmdbId || '')) byTitle[plainTitle(m.title) + '|' + m.year] = m.tmdbId; });
    await pool(favs, 4, async f => {
      const id = f.id || byTitle[f.title + '|' + f.year] || await findId(f.title, f.year).catch(() => 0); if (!id) return;
      const recs = ((await tmSafe('/movie/' + id + '/recommendations')) || {}).results || [];
      recs.forEach(m => {
        if (!m || (m.vote_count || 0) < 300 || (m.vote_average || 0) < 6.4) return;
        const y = (m.release_date || '').slice(0, 4);
        if (isWatched(T, m.title, y) || isWatched(T, m.original_title, y) || skipped.has(String(m.id))) return;
        const e = c[m.id] || (c[m.id] = { id: m.id, count: 0, because: [], pop: m.vote_average || 0 }); e.count++; if (e.because.length < 3) e.because.push(f.title);
      });
    });
    const top = Object.values(c).sort((a, b) => b.count - a.count || b.pop - a.pop).slice(0, 90);
    const out = (await pool(top, 4, async x => { const i = await info(x.id); if (!i) return null; const p = predict(T, i);
      return { rank: p.pred + .01 * Math.min(x.count, 5), r: { id: String(x.id), title: i.title, year: i.year, director: i.directors.join(', '), genre: i.genres.join(', '), pred: p.pred, why: p.why,
        because: x.because.join(', '), overview: i.overview, poster: i.poster, runtime: Number(i.runtime) || null, lang: i.lang } }; })).filter(Boolean);
    if (!out.length) return null;
    return out.sort((a, b) => b.rank - a.rank).slice(0, 60).map(o => o.r);
  }
  /* The owner's page refreshes "Something new" about every 3 days (the Apps Script version did it nightly) */
  S.maybeRefreshRecs = async function () {
    if (!S.owner || !S.movies.length) return;
    const at = Date.parse(S.site.recsAt || '') || 0; if (Date.now() - at < 3 * 864e5) return;
    const list = await refreshRecs().catch(() => null); if (!list) return;
    try { await D().saveRecs(S.id, list); await D().setSetting(S.id, 'recsAt', new Date().toISOString()); S.site.recsAt = new Date().toISOString(); } catch (e) {}
    if (root.RC_DATA && root.RC_DATA.recs) { root.RC_DATA.recs.fresh = list; if (typeof root.renderRecs === 'function') try { root.renderRecs(); } catch (e) {} }
  };
  const skipList = () => S.skips.filter(s => s.until === 'Forever' || s.until > today()).map(s => ({ id: s.id, title: s.title, year: s.year, poster: s.poster,
    until: s.until === 'Forever' ? Date.UTC(9999, 11, 31) : Date.parse(s.until + 'T12:00'), kind: s.kind }));
  S.skipList = skipList;

  /* ---------- Coming Attractions "To watch": the owner's own list (Coming Attractions tab in the sheet) ---------- */
  const tasteOf = i => JSON.stringify({ directors: i.directors, cast: (i.cast || []).slice(0, 8), dps: i.dps, genres: i.genres });
  S.watchList = function () {
    const T = taste();
    /* on the owner's hard drive: the folder sync wrote a file name on this row, or on another row for the same movie */
    const dkey = w => plainTitle(w.title).toLowerCase() + '|' + (w.year || ''), onDrive = new Set(S.watch.filter(w => w.file).map(dkey));
    return S.watch.filter(w => !isWatched(T, w.title, w.year)).map(w => {
      let t = null; try { t = w.taste ? JSON.parse(w.taste) : null; } catch (e) {}
      const p = t ? predict(T, t) : null;
      return { id: w.id, row: w.row, title: w.title, year: w.year, director: w.director, genre: w.genre, runtime: w.runtime, poster: w.poster, overview: w.overview, lang: w.lang,
        added: w.added, from: w.from, note: w.note, pred: p ? p.pred : null, why: p ? p.why : '', drive: !!w.file || /^my folder$/i.test(w.from || '') || onDrive.has(dkey(w)) };
    });
  };
  function watchPush() { if (root.RC_DATA && root.RC_DATA.recs) { root.RC_DATA.recs.folder = S.watchList(); if (typeof root.renderRecs === 'function') try { root.renderRecs(); } catch (e) {} } }
  S.watchPush = watchPush;
  const fillWatch = (w, i) => Object.assign(w, { oldTitle: w.title, title: i.title || w.title, year: i.year || w.year, id: String(i.id), director: i.directors.join(', '), genre: i.genres.join(', '),
    runtime: Number(i.runtime) || '', poster: i.poster, overview: String(i.overview || '').slice(0, 600), lang: i.lang, taste: tasteOf(i) });
  /* rows added by hand in the sheet or by a script (title and year only) get their TMDB details the next time the owner opens the site */
  S.maybeFillWatch = async function () {
    if (!S.owner || S.fillingWatch) return; S.fillingWatch = true;
    try {
      if (!S.watch.length) await D().ensureWatchTab(S.id).catch(() => {});   // so the PC folder sync has a tab to write to
      for (let k = 0; k < 12; k++) if (!(await fillWatchBatch())) break;
      await mergeWatchDupes();
    } catch (e) { console.warn('RC to-watch fill', e); } finally { S.fillingWatch = false; }
  };
  async function fillWatchBatch() {
    {
      const todo = S.watch.filter(w => !w.taste && w.id !== 'none' && !w.tried).slice(0, 25); if (!todo.length) return false;
      const done = (await pool(todo, 3, async w => {
        w.tried = true; let id; try { id = /^\d+$/.test(w.id) ? w.id : await findId(w.title, w.year); } catch (e) { return null; }   // network trouble: try again next visit
        if (!id) { w.oldTitle = w.title; w.id = 'none'; return w; }
        const i = await info(id); return i ? fillWatch(w, i) : null;
      })).filter(Boolean);
      await D().saveWatchRows(S.id, done); done.forEach(w => { delete w.oldTitle; }); watchPush();
      return true;
    }
  }
  /* the same movie twice (you added it on the site, and the folder sync found it on your drive too): keep one row.
     The kept row is the one you added (it has your date and note); it takes the drive's file name in column N, so it gets the
     "On my drive" tag. The folder's copy is cleared except column N, the same way Remove works, so the sync never adds it back. */
  async function mergeWatchDupes() {
    const tk = w => plainTitle(w.title).toLowerCase() + '|' + (w.year || ''), byT = {};
    S.watch.forEach(w => { if (/^\d+$/.test(w.id || '')) byT[tk(w)] = byT[tk(w)] || 'id' + w.id; });
    const key = w => /^\d+$/.test(w.id || '') ? 'id' + w.id : (byT[tk(w)] || 't' + tk(w));
    const groups = {}; S.watch.forEach(w => { (groups[key(w)] = groups[key(w)] || []).push(w); });
    const drop = [], files = [];
    Object.values(groups).filter(g => g.length > 1).forEach(g => {
      const keep = g.find(w => !/^my folder$/i.test(w.from || '')) || g[0];
      g.forEach(w => { if (w === keep) return; if (w.file && !keep.file) { keep.file = w.file; files.push(keep); } drop.push(w); });
    });
    if (!drop.length) return;
    if (files.length) await D().setWatchFiles(S.id, files);
    const n = await D().saveWatchRows(S.id, drop, true);
    if (n) { S.watch = S.watch.filter(w => drop.indexOf(w) < 0); watchPush(); }
  }
  /* after a movie goes into the log, take it off the to-watch list */
  async function dropWatched(tmdbId) {
    const gone = S.watch.filter(w => w.id && w.id === String(tmdbId)); if (!gone.length) return;
    S.watch = S.watch.filter(w => gone.indexOf(w) < 0);
    try { await D().saveWatchRows(S.id, gone, true); } catch (e) {}
    watchPush();
  }

  /* ---------- the calls the page makes ---------- */
  const SERVER = {
    async movieLinks(title, year, tid) {
      const out = { poster: '', tmdb: '', imdb: '', wiki: '' };
      try {
        const id = /^[0-9]+$/.test(String(tid || '')) ? Number(tid) : await findId(title, year);
        if (id) { const m = await tm('/movie/' + id + '?append_to_response=external_ids', 0, true), x = (m && m.external_ids) || {};
          out.tmdb = 'https://www.themoviedb.org/movie/' + id; if (m && m.poster_path) out.poster = IMG + 'w342' + m.poster_path;
          if ((m && m.imdb_id) || x.imdb_id) out.imdb = 'https://www.imdb.com/title/' + (m.imdb_id || x.imdb_id) + '/';
          if (x.wikidata_id) out.wiki = 'https://www.wikidata.org/wiki/Special:GoToLinkedPage/enwiki/' + x.wikidata_id; }
      } catch (e) {}
      if (!out.wiki) out.wiki = 'https://en.wikipedia.org/w/index.php?search=' + encodeURIComponent(title + ' ' + (year || '') + ' film');
      return JSON.stringify(out);
    },
    async gridPosters(list) {
      const out = {}, key = (t, y) => String(t).trim().toLowerCase() + '|' + (parseInt(y, 10) || '');
      await pool((list || []).slice(0, 30), 3, async ([t, y]) => {
        const m = S.movies.find(x => key(x.title, x.year) === key(t, y)); if (!m) return;
        if (m.poster) { out[key(t, y)] = m.poster; return; }
        try {
          let url = '';
          if (/^\d+$/.test(m.tmdbId || '')) { const d = await tm('/movie/' + m.tmdbId); url = d && d.poster_path ? IMG + 'w342' + d.poster_path : ''; }
          else { const q = plainTitle(t), yy = parseInt(y, 10) || ''; let L = await search(q, yy); let r = L[0];
            if (!L.length && yy) r = (await search(q, '')).find(x => x.release_date && Math.abs(parseInt(x.release_date, 10) - yy) <= 1);
            url = r && r.poster_path ? IMG + 'w342' + r.poster_path : ''; }
          out[key(t, y)] = url; queuePoster(m, url);
        } catch (e) {}
      });
      return JSON.stringify(out);
    },
    notesStatus() { return { hasPass: true }; },
    async notesUnlock(pass, auto) {
      if (!S.id) throw new Error('No Rolling Credits is open.');
      if (!D().signedIn()) { if (auto) throw new Error('Not signed in.'); await D().signIn(); }
      if (!(await D().canWrite(S.id))) { S.owner = false; throw new Error('The Google account ' + (D().whoAmI() || '') + ' can’t edit this Rolling Credits. Only its owner can.'); }
      S.owner = true; S.mine = true; try { localStorage.setItem('rc_mine', JSON.stringify(S.id)); } catch (e) {}
      S.notesId = await D().findNotes(S.id).catch(() => '');
      const notes = S.notesId ? await D().loadNotes(S.notesId).catch(() => ({})) : {}, out = {};
      S.movies.forEach(m => { if (notes[m.row]) out[m.title + '|' + m.dateText] = notes[m.row]; });
      setTimeout(() => S.maybeRefreshRecs(), 4000); setTimeout(() => S.maybeFillWatch(), 2500); setTimeout(() => S.maybeBackup(), 9000);
      return JSON.stringify(out);
    },
    async saveMovieEdit(pass, title, dateText, rating, review, priv) {
      await needOwner(); const m = rowFor(title, dateText);
      let sc = String(rating == null ? '' : rating).trim().toUpperCase();
      if (sc !== 'DNF' && sc !== '') { const n = Number(sc); if (isNaN(n) || n < 0 || n > 10) throw new Error('Your rating should be 0 to 10, or DNF.'); sc = n; }
      await D().saveCells(S.id, [{ row: m.row, col: 'C', values: [sc] }, { row: m.row, col: 'O', values: [String(review || '').trim()] }]);
      const p = String(priv || '').trim();
      if (p || m.priv) { if (!S.notesId) S.notesId = await D().makeNotes(S.id, S.site.title || 'Rolling Credits'); await D().saveNotes(S.notesId, [{ row: m.row, m, text: p }]); }
      return 'ok';
    },
    async skipRec(pass, id, title, year, poster, months) {
      await needOwner(); id = String(id || '').trim(); months = Number(months);
      if (!/^\d+$/.test(id)) throw new Error('That suggestion is missing its movie ID.');
      let tasteJ = '';
      if (months === -2) { const i = await info(id); if (i) tasteJ = JSON.stringify({ directors: i.directors, cast: i.cast.slice(0, 8), dps: i.dps, genres: i.genres }); }
      const until = new Date(); if (months > 0) until.setMonth(until.getMonth() + months);
      const sk = { id, title: String(title || '').slice(0, 200), year: String(year || '').slice(0, 4), poster: /^https:\/\/image\.tmdb\.org\//.test(String(poster || '')) ? poster : '',
        until: months > 0 ? D().isoOf(until) : 'Forever', on: today(), kind: months === -1 ? 'never' : months === -2 ? 'disliked' : '', taste: tasteJ };
      await D().saveSkip(S.id, sk, months === 0);
      S.skips = S.skips.filter(s => s.id !== id); if (months !== 0) S.skips.push(sk);
      return JSON.stringify(skipList());
    },
    async searchMovies(query, year) {
      query = String(query || '').trim().slice(0, 120); if (!query) return '[]';
      const y = parseInt(year, 10) || '';
      let list = await search(query, y);
      if (y) { const all = await search(query, ''); list = list.concat(byYear(all, y).filter(r => !list.some(x => x.id === r.id))); }
      list = list.slice(0, 6);
      const cr = await pool(list, 6, r => tmSafe('/movie/' + r.id + '/credits'));
      return JSON.stringify(list.map((r, i) => cand(r, ((cr[i] && cr[i].crew) || []).filter(c => c.job === 'Director').map(c => c.name).join(', '))));
    },
    friendAdd() { throw new Error('Friends’ picks aren’t in the phone edition yet. They’re coming in a later version.'); },
    friendRemove() { return '[]'; },
    async triviaPoster(title, year, tid) {
      const out = { clue: '', kind: '', poster: '' };
      try {
        const id = /^[0-9]+$/.test(String(tid || '')) ? Number(tid) : await findId(title, year);
        const m = id ? await tm('/movie/' + id + '?append_to_response=images&include_image_language=null') : null;
        if (m) { const best = l => (l || []).slice().sort((a, b) => (b.vote_average - a.vote_average) || (b.vote_count - a.vote_count))[0];
          const im = m.images || {}, tp = best(im.posters), bd = best(im.backdrops);
          if (m.poster_path) out.poster = IMG + 'w342' + m.poster_path;
          if (tp) { out.clue = IMG + 'w342' + tp.file_path; out.kind = 'poster'; } else if (bd) { out.clue = IMG + 'w780' + bd.file_path; out.kind = 'still'; }
          else if (m.backdrop_path) { out.clue = IMG + 'w780' + m.backdrop_path; out.kind = 'still'; } }
      } catch (e) {}
      return JSON.stringify(out);
    },
    async trailerFor(id, title, year) {
      try {
        const tid = /^[0-9]+$/.test(String(id || '')) ? Number(id) : await findId(title, year);
        const v = tid ? await tm('/movie/' + tid + '/videos?include_video_language=en,null') : null;
        const sc = x => (x.type === 'Trailer' ? 4 : x.type === 'Teaser' ? 2 : 0) + (x.official ? 2 : 0) + (x.iso_639_1 === 'en' ? 1 : 0);
        const yt = ((v && v.results) || []).filter(x => x.site === 'YouTube' && x.key).sort((a, b) => sc(b) - sc(a));
        return yt.length && sc(yt[0]) >= 2 ? yt[0].key : '';
      } catch (e) { return ''; }
    },
    async framedStills(id) {
      if (!/^\d+$/.test(String(id || ''))) return '[]';
      try {
        const r = await tm('/movie/' + id + '/images?include_image_language=null');
        const b = ((r && r.backdrops) || []).filter(x => x.file_path && (x.iso_639_1 === null || x.iso_639_1 === undefined));
        if (b.length < 4) return '[]';
        b.sort((x, y) => (y.vote_count || 0) - (x.vote_count || 0) || (y.vote_average || 0) - (x.vote_average || 0));
        const best = b[0], rest = b.slice(1);
        for (let i = rest.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [rest[i], rest[j]] = [rest[j], rest[i]]; }
        return JSON.stringify(rest.slice(0, 5).concat([best]).map(x => x.file_path));
      } catch (e) { return '[]'; }
    },
    async addMovie(pass, id, dateStr, rating, review, priv) {
      await needOwner(); id = String(id || '').trim(); if (!/^\d+$/.test(id)) throw new Error('Pick a movie first.');
      const p = String(dateStr || '').match(/^(\d{4})-(\d{2})-(\d{2})$/); if (!p) throw new Error('Pick the date you watched it.');
      let sc = String(rating == null ? '' : rating).trim().toUpperCase(), score;
      if (sc === 'DNF') score = 0; else if (sc === '') score = null; else { score = Number(sc); if (isNaN(score) || score < 0 || score > 10) throw new Error('Your rating should be 0 to 10, or DNF.'); }
      const d = await details(id), ex = await extrasFor(d);
      const m = { date: new Date(+p[1], p[2] - 1, +p[3]).getTime(), dateText: +p[2] + '/' + +p[3] + '/' + p[1], title: d.title, score, year: d.year, director: d.director, top: d.top,
        rated: d.rated, genre: d.genre, plot: d.plot, runtime: d.runtime, runtimeText: d.runtimeText, dp: d.dp, cast: d.cast, review: String(review || '').trim(),
        priv: String(priv || '').trim(), poster: d.poster || '', tmdbId: String(d.id), rel: d.rel, lang: ex.lang, ctry: ex.ctry, locs: ex.locs, pin: ex.pin, writers: ex.writers, imdb: ex.imdb,
        exAt: ex.retry ? 'retry' : today() };
      m.row = await D().addMovieRow(S.id, m);
      if (m.priv) { if (!S.notesId) S.notesId = await D().makeNotes(S.id, S.site.title || 'Rolling Credits'); await D().saveNotes(S.notesId, [{ row: m.row, m, text: m.priv }]); }
      dropWatched(m.tmdbId);
      return JSON.stringify(m);
    },
    /* The wheel (b.html, Dec 11): a truly random movie from all of TMDB, not the same 100 popular ones. A random page of a random slice
       (genre from the wheel, random decade, sometimes a random language, a random sort), with a quality floor. About 3 TMDB calls a spin. */
    /* the wheel, step by step: the decade and genre rings are already decided; this finds up to 12 real movies in that slice
       for the outer ring (random sort + random page of TMDB discover, skipping watched / Watch List / skipped) */
    async spinList(o) {
      o = o || {}; const T = taste();
      const inWatch = new Set(S.watch.map(w => String(w.id))), skipped = new Set(S.skips.map(x => String(x.id)));
      const floor = { safe: [800, 6.6], mixed: [150, 6.3], deep: [25, 6.0] }[o.wild] || [150, 6.3];
      const base = ['include_adult=false', 'include_video=false', 'without_genres=10770', 'vote_count.gte=' + floor[0], 'vote_average.gte=' + floor[1]];
      if (/^\d+$/.test(String(o.genre || ''))) base.push('with_genres=' + o.genre);
      const dec = parseInt(o.decade, 10); if (dec) base.push('primary_release_date.gte=' + dec + '-01-01', 'primary_release_date.lte=' + (dec + 9) + '-12-31');
      if (/^[a-z]{2}$/.test(String(o.lang || ''))) base.push('with_original_language=' + o.lang);
      /* if the slice is thin (or you've seen it all), loosen one thing at a time: language, then the obscurity floor, then no floor, then the decade */
      const noLang = base.filter(x => !/original_language/.test(x)), noFloor = x => !/vote_(count|average)/.test(x);
      const tries = [[base, ''], [noLang, 'lang'], [noLang.filter(noFloor).concat('vote_count.gte=25', 'vote_average.gte=5.8'), 'floor'],
        [noLang.filter(noFloor).concat('vote_count.gte=5'), 'floor']].concat(o.keepDecade ? [] : [[noLang.filter(x => !/release_date/.test(x)), 'decade']]);   // a locked decade is never dropped
      const seenQ = new Set();
      for (const [q, why] of tries) {
        const key = q.join('&'); if (seenQ.has(key)) continue; seenQ.add(key);
        const sort = ['popularity.desc', 'vote_average.desc', 'primary_release_date.desc', 'vote_count.desc', 'revenue.desc'][Math.floor(Math.random() * 5)];
        const qs = '/discover/movie?' + q.concat('sort_by=' + sort).join('&');
        /* a TMDB error stops the spin right away with a clear message, instead of grinding through every step */
        const busy = () => { throw new Error('TMDB is busy right now and didn’t answer. Give it a few seconds and spin again.'); };
        const first = await tm(qs + '&page=1', 0, true).catch(busy);
        if (!first || !first.total_results) continue;
        const ok = r => r.poster_path && !inWatch.has(String(r.id)) && !skipped.has(String(r.id)) && !isWatched(T, r.title, (r.release_date || '').slice(0, 4));
        const pg = 1 + Math.floor(Math.random() * Math.min(first.total_pages || 1, 500));
        const d = pg === 1 ? first : await tm(qs + '&page=' + pg, 0, true).catch(busy);
        let c = ((d && d.results) || []).filter(ok); if (!c.length && d !== first) c = (first.results || []).filter(ok);
        if (!c.length) continue;
        for (let i = c.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [c[i], c[j]] = [c[j], c[i]]; }
        return JSON.stringify({ relaxed: why,
          list: c.slice(0, 12).map(r => ({ id: String(r.id), title: r.title, year: (r.release_date || '').slice(0, 4), votes: r.vote_count, rating: r.vote_average,
            poster: r.poster_path ? IMG + 'w342' + r.poster_path : '', overview: r.overview || '' })) });   // v72: poster + overview too, so a busy TMDB still leaves a full-looking card
      }
      throw new Error('You’ve seen everything TMDB has in that slice. Spin again.');
    },
    async spinInfo(id) {
      const i = await info(String(id), true); if (!i) throw new Error('TMDB didn’t answer. Try again.');
      const p = predict(taste(), i);
      return JSON.stringify({ id: String(id), title: i.title, year: i.year, director: i.directors.join(', '), genre: i.genres.join(', '), runtime: i.runtime,
        poster: String(i.poster || '').replace('/w185/', '/w342/'), overview: i.overview, pred: p.pred, why: p.why, lang: i.lang });
    },
    async watchAdd(pass, id, note, from) {   // v92: from = a friend's name when the movie came from their recommendation link
      await needOwner(); id = String(id || '').trim(); if (!/^\d+$/.test(id)) throw new Error('Pick a movie first.');
      if (S.watch.some(w => w.id === id)) throw new Error('That one is already in your Coming Attractions.');
      const i = await info(id); if (!i) throw new Error('TMDB doesn’t know that movie.');
      const w = fillWatch({ added: today(), from: String(from || '').trim().slice(0, 40) || 'Me', note: String(note || '').trim().slice(0, 300) }, i); delete w.oldTitle;
      w.row = await D().addWatchRow(S.id, w);
      S.watch.push(w); watchPush();
      return JSON.stringify({ title: w.title, year: w.year });
    },
    /* Fix match on a Coming Attractions card: point the row at the movie the owner picked */
    async watchFix(pass, row, id) {
      await needOwner(); id = String(id || '').trim(); if (!/^\d+$/.test(id)) throw new Error('Pick a movie first.');
      const w = S.watch.find(x => x.row === Number(row)); if (!w) throw new Error('Couldn’t find that movie. Reload the page and try again.');
      const i = await info(id); if (!i) throw new Error('TMDB doesn’t know that movie.');
      const before = Object.assign({}, w); fillWatch(w, i);
      const n = await D().saveWatchRows(S.id, [w]).catch(e => { Object.assign(w, before); throw e; });
      if (!n) { Object.assign(w, before); throw new Error('Your spreadsheet changed since this page opened. Reload the page and try again.'); }
      delete w.oldTitle; watchPush();
      return JSON.stringify({ title: w.title, year: w.year });
    },
    async watchRemove(pass, row) {
      await needOwner(); const w = S.watch.find(x => x.row === Number(row)); if (!w) return 'ok';
      const n = await D().saveWatchRows(S.id, [w], true);
      if (!n) throw new Error('Your spreadsheet changed since this page opened. Reload the page and try again.');
      S.watch = S.watch.filter(x => x !== w); watchPush();
      return 'ok';
    },
    async fixMatch(pass, title, dateText, id, refill) {
      await needOwner(); const none = String(id) === 'none', m = rowFor(title, dateText);
      if (!none && !/^\d+$/.test(String(id || ''))) throw new Error('Pick a movie first.');
      if (none) { await D().saveCells(S.id, [{ row: m.row, col: 'Q', values: ['none'] }]); return JSON.stringify({ tmdbId: 'none' }); }
      const d = await details(id), ex = await extrasFor(d), ups = [{ row: m.row, col: 'Q', values: [String(d.id), d.rel, d.poster || 'none'] }, { row: m.row, ...exCells(ex, ex.retry ? 'retry' : today()) }];
      if (refill) ups.push({ row: m.row, col: 'D', values: [d.runtimeText, d.runtime || '', d.year, d.director, d.top, d.rated, d.genre, d.plot] }, { row: m.row, col: 'M', values: [d.dp, d.cast] });
      await D().saveCells(S.id, ups);
      const out = { tmdbId: String(d.id), poster: d.poster, rel: d.rel, lang: ex.lang, ctry: ex.ctry, locs: ex.locs, pin: ex.pin, writers: ex.writers };
      if (refill) Object.assign(out, { year: d.year, director: d.director, top: d.top, rated: d.rated, genre: d.genre, plot: d.plot, runtime: d.runtime, runtimeText: d.runtimeText, dp: d.dp, cast: d.cast });
      return JSON.stringify(out);
    },
    /* Works through the log 30 rows at a time: clear matches get their TMDB ID saved, the rest come back with up to 3 candidates */
    async checkMatches(pass, startRow) {
      await needOwner();
      const L = S.movies.filter(m => m.row).sort((a, b) => a.row - b.row), from = Math.max(2, parseInt(startRow, 10) || 2);
      const todo = L.filter(m => m.row >= from && (!m.tmdbId || (/^\d+$/.test(m.tmdbId) && !m.rel)));
      const batchL = todo.slice(0, 30), ups = [], uncertain = []; let assigned = 0;
      await pool(batchL, 5, async m => {
        if (/^\d+$/.test(m.tmdbId || '')) { const d = await tmSafe('/movie/' + m.tmdbId); if (d && d.release_date) { m.rel = d.release_date; ups.push({ row: m.row, col: 'R', values: [d.release_date] }); } return; }
        const t = plainTitle(m.title), list = await search(t, m.year || '').catch(() => []);
        const hit = list.find(x => sameMovie(m.title, m.year, x));
        const take = h => { m.tmdbId = String(h.id); m.rel = h.release_date || ''; const v = [String(h.id), h.release_date || ''];
          if (!m.poster && h.poster_path) { m.poster = IMG + 'w342' + h.poster_path; v.push(m.poster); } ups.push({ row: m.row, col: 'Q', values: v }); assigned++; };
        if (hit) return take(hit);
        let all = list.concat((await search(t, '').catch(() => [])).filter(r => !list.some(y => y.id === r.id)));
        const near = all.filter(r => nearSame(m.title, m.year, r)); if (near.length === 1) return take(near[0]);
        if (m.year) all = byYear(all, m.year);
        uncertain.push({ title: m.title, year: m.year, dateText: m.dateText, cands: all.slice(0, 3).map(r => cand(r, '')) });
      });
      if (ups.length) await D().saveCells(S.id, ups);
      const rest = todo.slice(30), next = rest.length ? rest[0].row : 0;
      return JSON.stringify({ next, assigned, uncertain, total: L.length });
    },
    /* Languages, countries, writers and map places for every matched movie, 20 movies a call */
    async fillExtras() {
      await needOwner();
      const ids = [...new Set(S.movies.filter(m => /^\d+$/.test(m.tmdbId || '')).map(m => m.tmdbId))];
      const doneId = id => S.movies.some(m => m.tmdbId === id && m.exDone);
      S.movies.forEach(m => { if (m.writers && m.lang !== undefined && !m.exRetry) m.exDone = true; });
      const todo = ids.filter(id => !doneId(id)), batchL = todo.slice(0, 20);
      const det = await pool(batchL, 5, id => tmSafe('/movie/' + id + '?append_to_response=credits,external_ids'));
      const rows = batchL.map((id, k) => { const d = det[k] || {}; return { id, imdb: d.imdb_id || (d.external_ids || {}).imdb_id || '', lang: d.original_language || '',
        ctry: (d.production_countries || []).map(c => [c.iso_3166_1, c.name]), writers: writersOf(d) }; });
      let wd = null; try { wd = await wdPlaces(rows.map(r => r.imdb).filter(Boolean)); } catch (e) { wd = null; }
      const ups = [];
      rows.forEach(r => { const w = wd && r.imdb ? wd[r.imdb] : null, x = { ...r, locs: w ? w.locs : [], pin: w ? w.pin : null }, stamp = wd || !r.imdb ? today() : 'retry';
        S.movies.filter(m => m.tmdbId === r.id).forEach(m => { Object.assign(m, { lang: x.lang, ctry: x.ctry, locs: x.locs, pin: x.pin, writers: x.writers, exDone: true, exRetry: stamp === 'retry' }); ups.push({ row: m.row, ...exCells(x, stamp) }); }); });
      if (ups.length) await D().saveCells(S.id, ups);
      return JSON.stringify({ total: ids.length, done: ids.length - todo.length + batchL.length, more: todo.length > batchL.length });
    },
  };
  /* For the setup wizard: find one imported movie on TMDB and return its details (null if no sure match) */
  S.lookup = async function (title, year, tmdbId) {
    if (/^\d+$/.test(String(tmdbId || ''))) return details(tmdbId).catch(() => null);
    const t = plainTitle(title), list = await search(t, year || '').catch(() => []);
    let hit = list.find(x => sameMovie(title, year, x));
    if (!hit) { const all = list.concat((await search(t, '').catch(() => [])).filter(r => !list.some(y => y.id === r.id)));
      const near = all.filter(r => nearSame(title, year, r)); if (near.length === 1) hit = near[0]; }
    return hit ? details(hit.id).catch(() => null) : null;
  };
  S.pool = pool;
  /* Backups: when the owner opens their site, copy the sheet + private notes to a "Rolling Credits backups" folder if one is due */
  S.maybeBackup = async function () {
    if (!S.owner || S.backingUp) return;
    const f = String(S.site.backup || 'weekly').toLowerCase(), days = { daily: 1, weekly: 7, monthly: 30 }[f];
    if (!days) return;
    S.backingUp = true;
    try { const r = await D().backupNow(S.id, S.notesId, S.site.title, days * 864e5 - 36e5);
      if (r.made) await D().setSetting(S.id, 'lastbk', new Date(r.at).toLocaleString('en-US')).catch(() => {}); }
    catch (e) { console.warn('RC backup', e); } finally { S.backingUp = false; }
  };
  /* the Picking Hat (b.html): save quiz ratings (score 0 = haven't seen, clears an earlier answer), then rebuild Picked for You */
  SERVER.quizInfo = async function (ids) {
    const out = await pool(String(ids || '').split(',').filter(x => /^\d+$/.test(x)), 3, async id => { const m = await tm('/movie/' + id, 0, true).catch(() => null);
      return m ? { id: String(id), title: m.title, year: (m.release_date || '').slice(0, 4), poster: m.poster_path ? IMG + 'w342' + m.poster_path : '' } : null; });
    return JSON.stringify(out.filter(Boolean));
  };
  SERVER.quizSave = async function (pass, json, noRefresh) {   // v87: Bob saves one answer at a time; noRefresh skips the Recommendations rebuild until he's done
    await needOwner(); let items = []; try { items = JSON.parse(json) || []; } catch (e) {}
    for (const it of items) {
      const id = String(it.id || ''); if (!/^\d+$/.test(id)) continue;
      const score = Number(it.score) || 0, had = S.skips.find(x => x.id === id);
      if (!score) { if (had && /^rated:/.test(had.kind || '')) { await D().saveSkip(S.id, { id }, true); S.skips = S.skips.filter(x => x.id !== id); } continue; }
      if (had && !/^rated:/.test(had.kind || '')) continue;   // already skipped/disliked on purpose: leave it
      const i = await info(id, true); if (!i) continue;
      const sk = { id, title: String(i.title || it.title || '').slice(0, 200), year: String(i.year || '').slice(0, 4), poster: i.poster || '', until: '', on: today(), kind: 'rated:' + score,
        taste: JSON.stringify({ directors: i.directors, cast: i.cast.slice(0, 8), dps: i.dps, genres: i.genres }) };
      await D().saveSkip(S.id, sk, false);
      S.skips = S.skips.filter(x => x.id !== id); S.skips.push(sk);
    }
    if (noRefresh) return 'ok';
    S.site.recsAt = ''; setTimeout(() => S.maybeRefreshRecs(), 100);
    return 'ok';
  };
  root.RCServer = SERVER;

  /* google.script.run, the way the page uses it */
  function runner(ok, fail) {
    return new Proxy({}, { get(t, k) {
      if (k === 'withSuccessHandler') return f => runner(f, fail);
      if (k === 'withFailureHandler') return f => runner(ok, f);
      return (...args) => {
        const fn = SERVER[k]; if (!fn) { if (fail) setTimeout(() => fail(new Error('Not available.')), 0); return; }
        Promise.resolve().then(() => fn(...args)).then(v => { if (ok) ok(v); }, e => { console.warn('RC ' + k, e); if (fail) fail(e instanceof Error ? e : new Error(String(e))); });
      };
    } });
  }
  root.google = root.google || {};
  root.google.script = { run: runner(null, null) };
})(this);
