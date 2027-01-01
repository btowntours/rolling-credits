/* Rolling Credits (phone edition) start-up: find which Rolling Credits to show, load it, then run the page.
   ?s=<sheet id> shows anyone's Rolling Credits. With no ?s=, this device's own one (rc_mine) is shown. */
(function () {
  'use strict';
  const D = window.RCData, S = window.RCS;
  const msg = t => { const el = document.getElementById('rcbootmsg'); if (el) el.textContent = t; };
  const VERSION = '124';   // shown in the marquee on the owner's own device; bump with every push (and sw.js CACHE)
  const q = new URLSearchParams(location.search);
  let mine = ''; try { mine = JSON.parse(localStorage.getItem('rc_mine') || '""'); } catch (e) {}
  /* v63 (Daniel, Dec 11: "refresh in Chrome doesn't actually refresh"). New builds take over by themselves:
     - the service worker is checked on every visit (updateViaCache none) and takes over at once (it was already network-first, so no extra reload);
     - version.json is checked (never from a cache) on start and whenever the tab comes back; if a newer build is out the page reloads itself
       (on start) or shows a tap-to-update note (later, so nothing you're typing is lost). After the reload a small "Updated to vN" note shows. */
  const BUILT = +(window.RC_BUILD || 0), SK = 'rc_upd';   // v68: a page with no build stamp is older than v63, so it counts as out of date (a stale copy of the page with fresh boot.js showed v67 but the old menu)
  const note = (t, tap) => { let n = document.getElementById('rcupd'); if (!n) { n = document.createElement('div'); n.id = 'rcupd'; document.body.appendChild(n); }
    n.style.cssText = 'position:fixed;left:50%;top:14px;transform:translateX(-50%);z-index:2000;padding:9px 16px;border-radius:999px;background:#EDEDED;color:#0E0E0F;font:600 14px Inter,Arial,sans-serif;box-shadow:0 4px 18px rgba(0,0,0,.5);' + (tap ? 'cursor:pointer;' : '');
    n.textContent = t; n.onclick = tap ? () => go(tap) : () => n.remove(); if (!tap) setTimeout(() => n.remove(), 4000); };
  const go = v => { try { sessionStorage.setItem(SK, JSON.stringify({ from: BUILT, to: v, t: Date.now() })); } catch (e) {} location.reload(); };
  try { const u = JSON.parse(sessionStorage.getItem(SK) || 'null');
    if (u && BUILT > u.from) { sessionStorage.removeItem(SK); addEventListener('load', () => note('Updated to v' + BUILT)); } } catch (e) {}
  const checkVer = first => fetch((window.RC_TEST ? 'version-b.json' : 'version.json') + '?t=' + Date.now(), { cache: 'no-store' }).then(r => r.ok ? r.json() : null).then(j => {
    const v = j && +j.v; if (!v || v <= BUILT) return;
    let u = null; try { u = JSON.parse(sessionStorage.getItem(SK) || 'null'); } catch (e) {}
    const tried = u && u.to === v && Date.now() - u.t < 60000;   // GitHub can take a minute to publish: don't loop, try again later
    if (first && !tried) go(v); else note('New version v' + v + ' is out. Tap to update.', v);
  }).catch(() => {});
  if (location.protocol === 'https:' || location.hostname === 'localhost') {
    checkVer(true);
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') checkVer(false); });
  }
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost') && !q.has('mock')) {
    addEventListener('load', () => navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then(r => r.update()).catch(() => {}));
  }
  const id = q.get('mock') ? 'mock' : ((q.get('s') || '').trim() || mine);

  function start(data) {
    S.id = id; S.mine = !!mine && mine === id; S.version = VERSION;
    S.movies = data.movies; S.site = data.site || {}; S.skips = data.skips || []; S.watch = data.watch || [];
    window.RC_DATA = { movies: data.movies, recs: { folder: S.watchList(), fresh: data.recs || [], skipped: S.skipList(), friends: [] } };
    if (S.site.title) document.title = S.site.title;
    const main = document.getElementById('rcmain'), s = document.createElement('script');
    s.textContent = main.textContent; main.remove();
    document.getElementById('rcboot').remove();
    document.body.appendChild(s);
    if (S.site.title) { const h = document.querySelector('.htitle h1'); if (h) h.textContent = S.site.title; }
    const by = document.getElementById('byline'); if (by) by.textContent = S.site.name ? 'watched by ' + S.site.name : '';
    try { const t = JSON.parse(localStorage.getItem('rc_titles') || '{}'); if (S.site.title && t[id] !== S.site.title) { t[id] = S.site.title; localStorage.setItem('rc_titles', JSON.stringify(t)); } } catch (e) {}
    if (window.RCSPL) RCSPL.ready();   // the opening animation can open now
    if (S.mine && window.RCData && RCData.preload) RCData.preload();   // Google's sign-in code, ready for the first tap
  }
  function fail(t, again) {
    document.getElementById('rcboot').classList.add('err'); msg(t); if (window.RCSPL) RCSPL.ready();
    if (again) { const b = document.createElement('button'); b.className = 'wlink'; b.textContent = 'Set up or find my Rolling Credits instead';
      b.onclick = () => { try { localStorage.removeItem('rc_mine'); } catch (e) {} location.href = location.pathname; }; document.getElementById('rcboot').appendChild(b); }
    if (window.rcFbLine) rcFbLine(document.getElementById('rcboot'), 'couldn’t load');
  }

  if (q.get('mock')) {   // test mode: sample movies, no Google
    fetch('test/mock.json').then(r => r.json()).then(j => {
      const movies = j.rows.map((r, i) => D.movieOf(r, i + 1)).filter(Boolean);
      D.known[id] = {}; movies.forEach(m => { D.known[id][m.row] = m.title; });
      start({ movies, site: j.site || {}, skips: [], recs: j.recs || [], watch: j.watch ? D.watchOf(j.watch) : [] });
    }).catch(e => fail('Test data didn’t load: ' + e.message));
    return;
  }
  /* v92: a friend's movie recommendation link (?rec=…) opened on a device with no Rolling Credits: show the movie and an invite.
     The pick is kept (rc_pendrec) so it's offered again once they've set up or signed in to their own site. */
  if (!id && (q.has('rec') || q.has('f')) && q.get('t') && !q.has('setup')) {
    const r = { id: q.get('rec') || '', title: q.get('t') || '', year: q.get('y') || '', p: q.get('p') || '', from: q.get('f') || '', note: q.get('n') || '' };
    const e = t => String(t || '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    const box = document.getElementById('rcboot'); box.classList.add('err'); box.classList.add('rcinv');
    box.innerHTML = '<div style="max-width:420px;padding:24px;text-align:center;color:#EDEDED;font-family:Inter,Arial,sans-serif;overflow:auto;max-height:100%">'
      + (r.p ? '<img src="https://image.tmdb.org/t/p/w342' + e(r.p) + '" alt="" style="width:170px;border-radius:8px;box-shadow:0 6px 24px rgba(0,0,0,.6)">' : '')
      + '<div style="margin-top:16px;color:#A3A3A3;font-size:15px">' + e(r.from || 'A friend') + ' thinks you’d like</div>'
      + '<div style="font-size:24px;font-weight:700;margin:4px 0 8px">' + e(r.title) + (r.year ? ' (' + e(r.year) + ')' : '') + '</div>'
      + (r.note ? '<div style="font-style:italic;font-size:16px;margin-bottom:10px">“' + e(r.note) + '”</div>' : '')
      + '<div id="rcinvov" style="color:#CFCFCF;font-size:14px;line-height:1.45;margin-bottom:14px"></div>'
      + (r.id ? '<a href="https://www.themoviedb.org/movie/' + e(r.id) + '" target="_blank" rel="noopener" style="color:#EDEDED;font-size:14px">See it on TMDB ↗</a>' : '')
      + '<div style="margin:22px 0 6px;padding-top:18px;border-top:1px solid #333;font-size:14px;color:#A3A3A3;line-height:1.45">Rolling Credits is a free site for keeping track of the movies you watch, with picks made for your taste.</div>'
      + '<button id="rcinvgo" style="margin-top:10px;background:#EDEDED;color:#0E0E0F;border:0;border-radius:999px;padding:12px 22px;font:700 15px Inter,Arial,sans-serif;cursor:pointer">Start my own Rolling Credits</button>'
      + '<div style="margin-top:12px;font-size:14px;color:#A3A3A3">Already have one? <a href="#" id="rcinvin" style="color:#EDEDED">Sign in</a> and it will be waiting.</div></div>';
    const keep = () => { try { localStorage.setItem('rc_pendrec', JSON.stringify(r)); } catch (x) {} location.href = location.pathname + '?setup=1'; };
    document.getElementById('rcinvgo').onclick = keep; document.getElementById('rcinvin').onclick = ev => { ev.preventDefault(); keep(); };
    if (window.rcFbLine) rcFbLine(box.firstChild, 'friend’s invite');
    if (window.RCSPL) RCSPL.ready();
    if (r.id && window.RCS && RCS.tm) RCS.tm('/movie/' + r.id).then(d => { const o = document.getElementById('rcinvov'); if (o && d && d.overview) o.textContent = d.overview; }).catch(() => {});
    return;
  }
  if (!id || q.has('setup')) { window.RCSetup.start(); return; }
  /* a copy of the last few Rolling Credits looked at, so the site opens without a connection */
  const COPIES = 'rc-copies', copyUrl = k => 'rc-copy/' + encodeURIComponent(k);
  async function saveCopy(data) {
    try { const c = await caches.open(COPIES);
      await c.put(copyUrl(id), new Response(JSON.stringify({ at: Date.now(), movies: data.movies, site: data.site, skips: data.skips, recs: data.recs, watch: data.watch }), { headers: { 'Content-Type': 'application/json' } }));
      let ids = []; try { ids = JSON.parse(localStorage.getItem('rc_copies') || '[]'); } catch (e) {}
      ids = [id].concat(ids.filter(x => x !== id)); for (const old of ids.slice(3)) await c.delete(copyUrl(old));
      localStorage.setItem('rc_copies', JSON.stringify(ids.slice(0, 3))); } catch (e) {}
  }
  async function getCopy() { try { const r = await (await caches.open(COPIES)).match(copyUrl(id)); return r ? await r.json() : null; } catch (e) { return null; } }
  D.loadSite(id).then(data => { start(data); saveCopy(data); }).catch(async e => {
    const copy = !/isn’t shared/.test(e && e.message) || navigator.onLine === false ? await getCopy() : null;
    if (copy) { D.known[id] = {}; copy.movies.forEach(m => { D.known[id][m.row] = m.title; }); start(copy); return; }
    fail(navigator.onLine === false ? 'You’re offline, and this Rolling Credits hasn’t been opened on this device yet.' : 'Couldn’t load this Rolling Credits. ' + (e && e.message ? e.message : ''), id === mine);
  });
})();
