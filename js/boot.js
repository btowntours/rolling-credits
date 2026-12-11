/* Rolling Credits (phone edition) start-up: find which Rolling Credits to show, load it, then run the page.
   ?s=<sheet id> shows anyone's Rolling Credits. With no ?s=, this device's own one (rc_mine) is shown. */
(function () {
  'use strict';
  const D = window.RCData, S = window.RCS;
  const msg = t => { const el = document.getElementById('rcbootmsg'); if (el) el.textContent = t; };
  const VERSION = '86';   // shown in the marquee on the owner's own device; bump with every push (and sw.js CACHE)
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
  }

  if (q.get('mock')) {   // test mode: sample movies, no Google
    fetch('test/mock.json').then(r => r.json()).then(j => {
      const movies = j.rows.map((r, i) => D.movieOf(r, i + 1)).filter(Boolean);
      D.known[id] = {}; movies.forEach(m => { D.known[id][m.row] = m.title; });
      start({ movies, site: j.site || {}, skips: [], recs: j.recs || [], watch: j.watch ? D.watchOf(j.watch) : [] });
    }).catch(e => fail('Test data didn’t load: ' + e.message));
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
