/* Rolling Credits opening animation: a wall of your posters (v105), movie curtains opening, or a clapperboard clapping.
   Plays on the first visit each day on this device (like Shelf Life's books dropping onto a shelf). Tap to skip.
   Settings → Opening animation picks curtains, clapper or off (saved as rc_intro), and can play it again. */
(function () {
  'use strict';
  const g = k => { try { const v = localStorage.getItem(k); return v === null ? '' : JSON.parse(v); } catch (e) { return ''; } };
  const put = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };
  const css = `
#rcspl{position:fixed;inset:0;z-index:9999;overflow:hidden;cursor:pointer;-webkit-tap-highlight-color:transparent;transition:opacity .45s ease,visibility .45s ease;font-family:Inter,Arial,sans-serif}
#rcspl.out{opacity:0;visibility:hidden}
#rcspl .cur{position:absolute;top:0;bottom:0;width:51%;background:
  linear-gradient(180deg,rgba(0,0,0,.35),transparent 18%,transparent 80%,rgba(0,0,0,.45)),
  repeating-linear-gradient(90deg,#5c0b14 0,#8e1726 9%,#b22a37 14%,#8e1726 19%,#5c0b14 26%);
  box-shadow:inset 0 0 40px rgba(0,0,0,.55);transition:transform 1.35s cubic-bezier(.65,0,.3,1)}
#rcspl .cur.l{left:0;transform-origin:left center;border-right:2px solid #3d060c}
#rcspl .cur.r{right:0;transform-origin:right center;border-left:2px solid #3d060c}
#rcspl.open .cur.l{transform:translateX(-96%) scaleX(.55)}
#rcspl.open .cur.r{transform:translateX(96%) scaleX(.55)}
#rcspl .val{position:absolute;left:0;right:0;top:0;height:9vh;min-height:46px;background:
  repeating-linear-gradient(90deg,#6d0f19 0 22px,#9c1f2d 22px 44px);border-bottom:4px solid #f2b544;
  box-shadow:0 6px 18px rgba(0,0,0,.6);border-radius:0 0 50% 50% / 0 0 22% 22%;z-index:2}
#rcspl .sign{position:absolute;left:50%;top:44%;transform:translate(-50%,-50%);z-index:3;text-align:center;max-width:88vw;
  padding:14px 26px;border:2px solid #f2b544;border-radius:6px;background:#140b10;
  box-shadow:0 0 0 5px #140b10,0 0 0 7px rgba(242,181,68,.35),0 0 40px rgba(242,181,68,.35);animation:rcsplin .7s ease both;transition:opacity .5s ease,transform .5s ease}
#rcspl .sign b{display:block;font-family:Anton,Impact,sans-serif;font-weight:400;letter-spacing:.06em;color:#f4e9dc;font-size:clamp(30px,9vw,52px);line-height:1.05;overflow-wrap:anywhere}
#rcspl .sign i{display:block;font-style:normal;color:#b9a79a;font-size:14px;margin-top:6px}
#rcspl.open .val{transform:translateY(-115%);transition:transform .7s ease .6s}
#rcspl.open .sign{opacity:0;transform:translate(-50%,-50%) scale(.92)}
#rcspl.curtains{background:#140b10}
#rcspl.curtains.open{background:transparent;transition:background .6s ease .5s,opacity .45s ease,visibility .45s ease}
@keyframes rcsplin{from{opacity:0;transform:translate(-50%,-40%)}}
/* clapperboard */
#rcspl.clapper{background:#140b10;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:18px}
#rcspl .clap{position:relative;width:min(78vw,340px);animation:rcclapin .5s ease both}
#rcspl .stick{height:44px;border-radius:4px 4px 0 0;background:repeating-linear-gradient(-60deg,#f4e9dc 0 18px,#1a1216 18px 36px);border:3px solid #f4e9dc}
#rcspl .stick.top{transform-origin:6px 100%;transform:rotate(-26deg);animation:rcclap .32s cubic-bezier(.5,0,.9,.6) .75s forwards;position:relative;z-index:2}
#rcspl .stick.bot{border-radius:0;margin-top:-1px;background:repeating-linear-gradient(60deg,#f4e9dc 0 18px,#1a1216 18px 36px)}
#rcspl .slate{background:#1a1216;border:3px solid #f4e9dc;border-top:0;border-radius:0 0 6px 6px;padding:14px 16px 12px;color:#f4e9dc}
#rcspl .slate b{display:block;font-family:Anton,Impact,sans-serif;font-weight:400;letter-spacing:.05em;font-size:clamp(24px,7.5vw,36px);line-height:1.05;text-align:center;color:#f2b544;overflow-wrap:anywhere}
#rcspl .slate .row{display:flex;border-top:2px solid rgba(244,233,220,.6);margin-top:10px;padding-top:8px;font:600 12px Inter,Arial,sans-serif;letter-spacing:.08em;text-transform:uppercase}
#rcspl .slate .row span{flex:1;text-align:center}
#rcspl .slate .row span+span{border-left:2px solid rgba(244,233,220,.6)}
#rcspl .flash{position:absolute;inset:0;background:#fff;opacity:0;pointer-events:none;animation:rcflash .35s ease 1.05s both}
#rcspl.clapper p{margin:0;color:#b9a79a;font-size:15px}
@keyframes rcclap{70%{transform:rotate(2deg)}100%{transform:rotate(0)}}
@keyframes rcclapin{from{opacity:0;transform:scale(.9)}}
@keyframes rcflash{0%{opacity:0}30%{opacity:.18}100%{opacity:0}}
#rcspl.clapper.open{opacity:0;visibility:hidden}
/* posters (v105, Daniel: the year-in-movies poster wall as the opening): a tilted wall of your top posters drops in behind the title */
#rcspl.posters{background:#0E0E0F}
#rcspl .pwall{position:absolute;inset:-14vh -30vw;display:grid;grid-template-columns:repeat(var(--pc,6),1fr);gap:14px;align-content:center;transform:rotate(-12deg);opacity:.42;pointer-events:none}
#rcspl .pwall i{display:block;aspect-ratio:2/3;border-radius:4px;background:#232326 center/cover no-repeat;box-shadow:0 8px 20px rgba(0,0,0,.55);animation:rcpdrop .9s cubic-bezier(.2,.8,.2,1) both;animation-delay:calc(var(--i) * 45ms)}
#rcspl .pfront{position:absolute;left:50%;top:46%;transform:translate(-50%,-50%);z-index:2;text-align:center;width:min(92vw,620px);padding:40px 10px;
  background:radial-gradient(closest-side,rgba(14,14,15,.94),rgba(14,14,15,.65) 70%,transparent);animation:rcpup .7s cubic-bezier(.2,.8,.2,1) .25s both}
#rcspl .pfront b{display:block;font-family:Anton,Impact,sans-serif;font-weight:400;letter-spacing:.04em;text-transform:uppercase;font-size:clamp(44px,13vw,96px);line-height:1;overflow-wrap:anywhere;
  background:linear-gradient(180deg,#FFFFFF 10%,#BDBDBD 60%,#E9B44C 100%);-webkit-background-clip:text;background-clip:text;color:transparent}
#rcspl .pfront i{display:block;font-style:normal;color:#9A9A9E;font-size:13px;font-weight:700;letter-spacing:.16em;text-transform:uppercase;margin-top:12px}
#rcspl.posters.open{opacity:0;visibility:hidden;transition:opacity .5s ease,visibility .5s ease}
#rcspl.posters.open .pwall{transform:rotate(-12deg) scale(1.08);transition:transform .5s ease}
@keyframes rcpdrop{from{opacity:0;transform:translateY(-60px)}to{opacity:1;transform:none}}
@keyframes rcpup{from{opacity:0;transform:translate(-50%,-40%)}to{opacity:1;transform:translate(-50%,-50%)}}
`;
  function play(kind, title, force) {
    if (document.getElementById('rcspl')) return;
    if (!document.getElementById('rcsplcss')) { const st = document.createElement('style'); st.id = 'rcsplcss'; st.textContent = css; document.head.appendChild(st); }
    const el = document.createElement('div'); el.id = 'rcspl'; el.className = kind; el.setAttribute('role', 'status'); el.title = 'Tap to skip';
    if (kind === 'clapper') {
      const d = new Date();
      el.innerHTML = '<div class="clap" aria-hidden="true"><div class="stick top"></div><div class="stick bot"></div><div class="slate"><b></b>'
        + '<div class="row"><span>Scene 1</span><span>Take 1</span><span>' + (d.getMonth() + 1) + '/' + d.getDate() + '</span></div></div></div>'
        + '<p>Now showing…</p><div class="flash"></div>';
    } else if (kind === 'posters') {
      el.innerHTML = '<div class="pwall" aria-hidden="true"></div><div class="pfront"><b></b><i>Now showing…</i></div>';
    } else {
      el.innerHTML = '<div class="cur l"></div><div class="cur r"></div><div class="val"></div><div class="sign"><b></b><i>Now showing…</i></div>';
    }
    el.querySelector('b').textContent = title || 'Rolling Credits';
    document.body.appendChild(el);
    /* the poster wall: posters saved from your last visit (rc_splpost), or, on a first visit, filled in once your movies have loaded */
    const wall = el.querySelector('.pwall'), siteId = posterSite();
    const fillWall = list => { if (!wall || wall.childElementCount || !list || !list.length) return; const n = innerWidth > 700 ? 8 : 5, cnt = n * 6;
      wall.style.setProperty('--pc', n);
      wall.innerHTML = Array.from({ length: cnt }, (_, i) => '<i style="--i:' + i + ';background-image:url(&quot;' + String(list[i % list.length]).replace(/["\\<>]/g, '') + '&quot;)"></i>').join(''); };
    if (wall) { const c = g('rc_splpost'); if (force) fillWall(withPop(livePosters())); else fillWall(withPop(c && c.id === siteId ? c.p : [])); }
    const t0 = Date.now(), MIN = kind === 'clapper' ? 1500 : kind === 'posters' ? 3500 : 1100;   // v108 (Daniel): the poster wall shows for about 4 s in all (3.5 s + 0.5 s fade)
    let ready = !!force, gone = false, opened = false;
    const finish = () => { if (gone) return; gone = true; el.classList.add('out'); setTimeout(() => el.remove(), 1500); };
    const open = () => {
      if (opened) return; opened = true; el.classList.add('open');
      setTimeout(finish, kind === 'clapper' ? 450 : kind === 'posters' ? 500 : 1400);
    };
    const tryOpen = () => { if (ready) setTimeout(open, Math.max(0, MIN - (Date.now() - t0))); };
    el.onclick = open;
    setTimeout(open, kind === 'posters' ? 6000 : 4500);   // never hold the page longer than this
    S.ready = () => { ready = true; if (wall && !wall.childElementCount) fillWall(withPop(livePosters())); tryOpen(); };
    tryOpen();
  }
  /* v108 (Daniel): well-known posters fill the wall for anyone with fewer than 8 of their own (Heat, Dune: Part Two, Groundhog Day, Empire Strikes Back, The Social Network, WALL·E, Blade Runner,
     The Good the Bad and the Ugly, Lawrence of Arabia, No Country for Old Men, Arrival, Oppenheimer, Rocky, Pan's Labyrinth, Close Encounters, The Grand Budapest Hotel, Vertigo,
     Raiders of the Lost Ark, Psycho, 12 Angry Men, North by Northwest, Chinatown, Back to the Future, Jurassic Park, Akira, Casablanca; TMDB paths) */
  const POP = 'umSVjVdbVwtx5ryCA2QXL44Durm 6izwz7rsy95ARzTR3poZ8H6c5pp gCgt1WARPZaXnq523ySQEUKinCs nNAeTmF4CtdSgMDplXTDPOpYzsX n0ybibhJtQ5icDqTp8eRytcIHJx hbhFnRzzg6ZDmm8YAmxBnQpQIPh 63N9uy8nd9j7Eog2axPQ8lbr3Wj bX2xnavhMYjWDoZp1VM6VnU1xwe AiAm0EtDvyGqNpVoieRw4u65vD1 6d5XOczc226jECq0LIX0siKtgHR pEzNVQfdzYDzVK0XqxERIw2x2se 8Gxv8gSFCU0XGDykEGv7zR1n2ua raayaQ9WTUGolsYHPWc2bGonu58 khBQ6nN5FLfg9XgPXIZDkABJjqo dTWvLWur0XM7YezSTSoZxZ7gDfM eWdyYQreja6JGCzqHWXpWHDrrPo 15uOEfqBNTVtDUT7hGBVCka0rZz ceG9VzoRAVGwivFU403Wc3AHRys yz4QVqPx3h1hD1DfqqQkCq3rmxW zhG3vKWyDRaZYoaww1UVAi29T9h kNOFPQrel9YFCVzI0DF8FnCEpCw kZRSP3FmOcq0xnBulqpUQngJUXY vN5B5WgYscRGcQpVhHl6p9DDTP0 oU7Oq2kFAAlGqbU4VoAE36g4hoI neZ0ykEsPqxamsX6o5QNUFILQrz lGCEKlJo2CnWydQj7aamY7s1S7Q'.split(' ').map(x => 'https://image.tmdb.org/t/p/w185/' + x + '.jpg');
  const withPop = l => { l = (l || []).slice(); return l.length >= 8 ? l : l.concat(POP); };
  const posterSite = () => { try { const q = new URLSearchParams(location.search); return q.get('mock') ? 'mock' : ((q.get('s') || '').trim() || g('rc_mine')); } catch (e) { return ''; } };
  /* top-rated posters of the movies on screen (w185 is plenty for a dimmed wall) */
  const livePosters = () => { const M = (window.RCS && RCS.movies) || []; return M.filter(m => m.poster).slice().sort((a, b) => (b.score || 0) - (a.score || 0)).slice(0, 24).map(m => String(m.poster).replace(/\/w\d+\//, '/w185/')); };
  const S = window.RCSPL = { play, ready() {}, savePosters() { const p = livePosters(), id = posterSite(); if (id) put('rc_splpost', { id, p }); } };
  try {
    const q = new URLSearchParams(location.search);
    const id = q.get('mock') ? 'mock' : ((q.get('s') || '').trim() || g('rc_mine'));
    if (!id || q.has('setup') || q.has('nointro')) return;
    /* v105 (b.html only until "push it"): the poster wall is the new default, and Daniel's test page switches to it once */
    if (window.RC_TEST && !g('rc_intro105')) { put('rc_intro105', 1); put('rc_intro', 'posters'); }
    const kind = g('rc_intro') || (window.RC_TEST ? 'posters' : 'curtains');
    if (kind === 'off' || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const d = new Date(), day = d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate();
    /* v107 (Daniel): on b.html it plays on every visit (tap to skip; Off in Settings). The main page keeps once a day until "push it". */
    if (!window.RC_TEST) { if (g('rc_splash') === day) return; put('rc_splash', day); }
    play(kind, (g('rc_titles') || {})[id] || '');
  } catch (e) {}
})();
