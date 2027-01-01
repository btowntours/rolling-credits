/* Rolling Credits (phone edition): the welcome page and setup wizard, shown when this device has no Rolling Credits yet.
   Sign in with Google -> name and title -> bring your movies -> check -> build the sheet -> your link. */
(function (root) {
  'use strict';
  const $ = id => document.getElementById(id);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmt = n => Number(n).toLocaleString('en-US');
  const D = () => root.RCData, I = () => root.RCImport, S = () => root.RCS;
  const W = { step: 'landing', site: { name: '', title: 'Rolling Credits' }, source: '', movies: null, kind: '', kindName: '', err: '', found: null, id: '' };

  const SOURCES = {
    letterboxd: ['Letterboxd', 'Your diary, ratings and reviews.',
      '<ol><li>Open <a href="https://letterboxd.com/settings/data/" target="_blank" rel="noopener">Letterboxd’s Import &amp; Export page</a> (it opens in a new tab). Sign in if it asks.</li>'
      + '<li>Tap <b>Export your data</b>. Letterboxd downloads a <b>.zip</b> file.</li><li>Come back here, tap <b>Choose file</b> and pick that zip. No need to unzip it.</li></ol>'],
    rc: ['My old Rolling Credits sheet', 'The Google Sheet from the first Rolling Credits.',
      '<ol><li>Open your old Rolling Credits spreadsheet and click the <b>Sheet1</b> tab (the movie list).</li>'
      + '<li>Choose <b>File → Download → Comma-separated values (.csv)</b>.</li><li>Tap <b>Choose file</b> and pick that file. Your old sheet isn’t changed.</li></ol>'],
    csv: ['Another spreadsheet', 'Anything that saves a CSV file, with at least a Title column.',
      '<ol><li>In your spreadsheet, choose <b>File → Download → CSV</b> (Excel: <b>Save As → CSV</b>).</li>'
      + '<li>Pick the file below. Rolling Credits looks for columns like Title, Year, Date watched, Rating and Review.</li></ol>'],
    list: ['Paste a list', 'Type or paste titles, one per line. Add the year to get the right movie.', ''],
    empty: ['Start empty', 'Begin fresh and add movies as you watch them.', '']
  };
  const STEPS = ['signin', 'you', 'movies', 'check'];

  function show(step) {
    if (step) W.step = step;
    let box = $('rcsetup'); if (!box) { box = document.createElement('div'); box.id = 'rcsetup'; document.body.appendChild(box); }
    const b = $('rcboot'); if (b) b.remove();
    document.body.classList.add('rc-setup');
    const v = VIEWS[W.step](), i = STEPS.indexOf(W.step);
    const dots = i >= 0 ? '<div class="wdots" aria-label="Step ' + (i + 1) + ' of ' + STEPS.length + '">' + STEPS.map((s, j) => '<i class="' + (j < i ? 'done' : j === i ? 'on' : '') + '"></i>').join('') + '</div>' : '';
    box.innerHTML = '<div class="wmarquee"><h1>' + esc(W.site.title || 'Rolling Credits') + '</h1></div><div class="wcard">' + dots + (v.h ? '<h2>' + v.h + '</h2>' : '')
      + (W.err ? '<p class="werr" role="alert">' + esc(W.err) + '</p>' : '') + v.body + '</div>'
      + (v.back || v.next ? '<div class="wfoot">' + (v.back ? '<button class="wpill" id="wback">Back</button>' : '<span></span>')
        + (v.next ? '<button class="wpill hot" id="wnext">' + v.next + '</button>' : '') + '</div>' : '');
    if ($('wback')) $('wback').onclick = () => { W.err = ''; show(v.back); };
    if ($('wnext')) $('wnext').onclick = () => { W.err = ''; v.go(); };
    if (v.bind) v.bind();
    if (root.rcFbLine) root.rcFbLine(box, W.step === 'landing' ? 'welcome page' : 'setup: ' + W.step);   // v124: feedback before there's a list
    root.scrollTo(0, 0);
  }

  const GLOGO = '<svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9 3.5l6.7-6.7C35.6 2.4 30.2 0 24 0 14.6 0 6.6 5.4 2.7 13.3l7.8 6C12.4 13.6 17.7 9.5 24 9.5z"/><path fill="#4285F4" d="M46.5 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.7c-.6 3-2.3 5.5-4.8 7.2l7.5 5.8c4.4-4 7.1-10 7.1-17.5z"/><path fill="#FBBC05" d="M10.5 28.7c-.5-1.4-.8-3-.8-4.7s.3-3.3.8-4.7l-7.8-6C1 16.6 0 20.2 0 24s1 7.4 2.7 10.7l7.8-6z"/><path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.5-5.8c-2.1 1.4-4.8 2.3-8.4 2.3-6.3 0-11.6-4.1-13.5-9.8l-7.8 6C6.6 42.6 14.6 48 24 48z"/></svg>';

  const VIEWS = {
    landing: () => ({
      h: '', body: '<p class="wlede">Your movies, on your own website.</p>'
        + '<ul class="wpoints"><li><b>A poster wall of everything you watch,</b> with your ratings and reviews.</li>'
        + '<li><b>Stats, games, filming maps</b> and movie picks made from your own taste.</li>'
        + '<li><b>Bring your history</b> from Letterboxd or a spreadsheet.</li><li><b>It’s yours:</b> your movies live in a Google Sheet in your own Drive.</li></ul>'
        + '<button class="wcta" id="wgo">Start my Rolling Credits</button><p class="wsmall">Takes a couple of minutes, on your phone or a computer.</p>'
        + '<p class="wsmall"><button class="wlink" id="wmine">Already have one? Sign in</button></p>',
      bind: () => { $('wgo').onclick = () => { W.returning = false; show('signin'); }; $('wmine').onclick = () => { W.returning = true; show('signin'); }; }
    }),
    signin: () => ({
      h: W.returning ? 'Sign in to find your Rolling Credits' : 'First, sign in with Google',
      body: '<p>Rolling Credits keeps your movies in a Google Sheet in <b>your own</b> Google Drive, so they’re always yours.</p>'
        + '<p class="wsmall">Google will ask to let Rolling Credits see and edit “only the specific Google Drive files you use with this app.” That means only the spreadsheets it makes for you. It can’t see anything else in your Drive.</p>'
        + '<button class="wgbtn" id="wsign">' + GLOGO + '<span>Sign in with Google</span></button>',
      back: 'landing',
      bind: () => { $('wsign').onclick = async () => {
        $('wsign').disabled = true; $('wsign').lastChild.textContent = 'Waiting for Google…';
        try {
          await D().signIn();
          const found = await D().findSite().catch(() => null);
          if (found) { W.found = found; show('found'); }
          else { if (W.returning) W.err = 'This Google account doesn’t have a Rolling Credits yet. Let’s make one.'; W.returning = false; show('you'); }
        } catch (e) { W.err = e.message; show('signin'); }
      }; }
    }),
    found: () => ({
      h: 'Welcome back', body: '<p>This Google account already has a Rolling Credits: <b>' + esc(W.found.name) + '</b>.</p>'
        + '<p class="wsmall"><button class="wlink" id="wfresh">Make a new one instead</button></p>',
      next: 'Open it', go: () => openSite(W.found.id),
      bind: () => { $('wfresh').onclick = () => show('you'); }
    }),
    you: () => ({
      h: 'About you',
      body: '<label class="wfld">Your name<input id="wnm" autocomplete="given-name" maxlength="40" value="' + esc(W.site.name) + '" placeholder="Your name"><small>Shown under the title as “watched by …”.</small></label>'
        + '<label class="wfld">Your site’s title<input id="wtt" maxlength="40" value="' + esc(W.site.title) + '"><small>The big title in the marquee. Keep it, or make it yours.</small></label>',
      back: 'signin', next: 'Next',
      go: () => { W.site.name = $('wnm').value.trim(); W.site.title = $('wtt').value.trim() || 'Rolling Credits'; show('movies'); }
    }),
    movies: () => {
      const s = SOURCES[W.source], file = s && s[2];
      return {
        h: 'Bring your movies',
        body: '<p>Where are the movies you’ve already watched?</p><div class="wopts">' + Object.entries(SOURCES).map(([k, v]) =>
          '<button class="wopt' + (W.source === k ? ' on' : '') + '" data-src="' + k + '"><b>' + v[0] + '</b><span>' + v[1] + '</span></button>').join('') + '</div>'
          + (file ? '<div class="whow" id="whow"><div class="wh3">How to get your file</div>' + s[2]
            + '<label class="wfile">Choose file<input type="file" id="wfilein" accept=".zip,.csv,text/csv,application/zip"></label><span class="wsmall" id="wfname"></span></div>' : '')
          + (W.source === 'list' ? '<div class="whow" id="whow"><label class="wfld">One movie per line<textarea id="wpaste" rows="8" placeholder="Jaws (1975)&#10;Sinners 2025&#10;The Thing">' + esc(W.paste || '') + '</textarea></label></div>' : ''),
        back: 'you', next: W.source === 'empty' ? 'Next' : W.source === 'list' ? 'Check my list' : null,
        go: () => {
          if (W.source === 'empty') { W.movies = []; W.kind = 'empty'; show('check'); return; }
          W.paste = $('wpaste').value; const L = I().list(W.paste);
          if (!L.length) { W.err = 'Type at least one title.'; show('movies'); return; }
          W.movies = L; W.kind = 'list'; W.kindName = 'your list'; show('check');
        },
        bind: () => {
          document.querySelectorAll('#rcsetup [data-src]').forEach(o => o.onclick = () => { W.source = o.dataset.src; show('movies');
            setTimeout(() => { const h = $('whow'); if (h) h.scrollIntoView({ behavior: 'smooth', block: 'start' }); }, 50); });
          if ($('wfilein')) $('wfilein').onchange = async e => {
            const f = e.target.files; if (!f || !f.length) return;
            $('wfname').textContent = 'Reading ' + f[0].name + '…';
            try {
              const r = await I().fromFiles(f);
              if (!r.movies.length) throw new Error('Couldn’t find any movies in that file.');
              W.movies = r.movies; W.kind = r.kind; W.kindName = r.name; show('check');
            } catch (er) { W.err = er.message || 'Couldn’t read that file.'; show('movies'); }
          };
        }
      };
    },
    check: () => {
      const M = W.movies || [], s = I().summary(M), look = M.length - s.details;
      return {
        h: W.kind === 'empty' ? 'Ready to build' : 'Here’s what I found',
        body: W.kind === 'empty' ? '<p>Your Rolling Credits will start empty. Add movies from your site with <b>+ Add a movie</b>.</p>'
          : '<p>From ' + esc(W.kindName) + ':</p><div class="wtiles">' + [['Movies', s.total], ['With dates', s.dated], ['Rated', s.rated], ['Reviews', s.reviews]].map(t =>
            '<div><b>' + fmt(t[1]) + '</b><span>' + t[0] + '</span></div>').join('') + '</div>'
            + (s.priv ? '<p class="wsmall">' + fmt(s.priv) + (s.priv === 1 ? ' private note goes' : ' private notes go') + ' into a separate private notes file that only you can open.</p>' : '')
            + (look ? '<p class="wsmall">I’ll look up ' + (look === M.length ? 'each movie' : fmt(look) + ' of them') + ' on TMDB for posters, directors, cast and more. That takes about ' + Math.max(1, Math.round(look / 120)) + ' minute' + (Math.round(look / 120) > 1 ? 's' : '') + '. Keep this page open.</p>' : '')
            + (s.dated < s.total ? '<p class="wsmall">' + fmt(s.total - s.dated) + (s.total - s.dated === 1 ? ' has no watch date. It’ll' : ' have no watch date. They’ll') + ' show at the end, and you can add dates in your spreadsheet.</p>' : '')
            + '<div class="wh3">A few of them</div><ul class="wpeek">' + M.slice(-6).reverse().map(m => '<li><b>' + esc(m.title) + '</b>' + (m.year ? ' <span>' + m.year + '</span>' : '')
              + (m.score === 0 ? ' <em>DNF</em>' : m.score ? ' <em>' + m.score + '/10</em>' : '') + (m.dateText ? ' <span>' + esc(m.dateText) + '</span>' : '') + '</li>').join('') + '</ul>',
        back: 'movies', next: W.kind === 'empty' ? 'Build it' : 'Build it with ' + fmt(M.length) + ' movie' + (M.length === 1 ? '' : 's'),
        go: () => build(M)
      };
    },
    building: () => ({ h: 'Building your Rolling Credits', body: '<ul class="wprog" id="wprog"></ul><p class="wsmall">Keep this page open until it’s done.</p>' }),
    done: () => ({
      h: 'It’s ready',
      body: '<p>Here’s your link. Share it with anyone: they can look around, but only you can change your movies.</p>'
        + '<div class="wlinkbox"><input id="wlink" readonly value="' + esc(siteLink(W.id)) + '"><button class="wpill" id="wcopy">Copy</button></div>'
        + '<p class="wsmall">On your phone, open the browser menu and choose <b>Add to Home screen</b> to get an app icon.</p>'
        + '<p class="wsmall">Your movies are in a spreadsheet called <b>' + esc(W.site.title) + (W.site.name ? ' (' + esc(W.site.name) + ')' : '') + '</b> in your Google Drive. '
        + '<a href="' + esc(D().sheetUrl(W.id)) + '" target="_blank" rel="noopener">Open it</a> any time.</p>',
      next: 'Open my Rolling Credits', go: () => openSite(W.id),
      bind: () => { $('wcopy').onclick = () => { const i = $('wlink'); i.select();
        (navigator.clipboard ? navigator.clipboard.writeText(i.value) : Promise.reject()).then(() => { $('wcopy').textContent = 'Copied'; }, () => {}); }; }
    })
  };

  async function build(movies) {
    show('building');
    const prog = $('wprog'), steps = [];
    const step = t => { steps.forEach(li => li.className = 'ok'); const li = document.createElement('li'); li.textContent = t; li.className = 'now'; prog.appendChild(li); steps.push(li); return li; };
    try {
      if (!D().signedIn()) await D().signIn();
      const todo = movies.filter(m => !m.director && m.tmdbId !== 'none');
      if (todo.length) {
        const li = step('Looking up your movies on TMDB'); let n = 0, found = 0;
        await S().pool(todo, 6, async m => {
          const d = await S().lookup(m.title, m.year, m.tmdbId).catch(() => null);
          if (d) { found++; Object.assign(m, { title: d.title || m.title, year: d.year || m.year, director: d.director, top: d.top, rated: d.rated, genre: d.genre, plot: d.plot,
            runtime: d.runtime, runtimeText: d.runtimeText, dp: d.dp, cast: d.cast, poster: d.poster || null, tmdbId: String(d.id), rel: d.rel,
            imdb: d.imdb, lang: d.lang, ctry: d.ctry, writers: d.writers }); }
          li.textContent = 'Looking up your movies on TMDB (' + fmt(++n) + ' of ' + fmt(todo.length) + ')';
        });
        if (found < todo.length) li.textContent += '. ' + fmt(todo.length - found) + ' need a closer look later: Owner mode → Check my matches.';
      }
      W.id = await D().createSite(W.site, movies, step);
      steps.forEach(li => li.className = 'ok');
      try { localStorage.setItem('rc_mine', JSON.stringify(W.id)); } catch (e) {}
      show('done');
    } catch (e) {
      W.err = (e && e.message ? e.message : 'Something went wrong.') + (/sign in/i.test(e && e.message) ? '' : ' Nothing was lost; try again.');
      show('check');
    }
  }
  const siteLink = id => location.origin + location.pathname + '?s=' + encodeURIComponent(id);
  function openSite(id) {
    try { localStorage.setItem('rc_mine', JSON.stringify(id)); } catch (e) {}
    location.href = location.pathname;
  }

  root.RCSetup = { start: () => show('landing'), show, W, SOURCES };
})(this);
