/* Rolling Credits (phone edition) data: Google sign-in and the owner's own Rolling Credits spreadsheet in their Drive.
   Based on Shelf Life v37's data.js. Only the drive.file permission is used, so the site sees only files it made.
   Visitors read the sheet through its "anyone with the link can view" CSV export, so looking never needs a sign-in.
   Private notes live in a second, unshared spreadsheet: row N of its Notes tab belongs to row N of the Movies tab. */
(function (root) {
  'use strict';
  const CLIENT_ID = '59084944237-nbg5od5d71fgejkdab9kdberjhnba0vq.apps.googleusercontent.com';   // Rolling Credits Cloud project (djhobby)
  const SCOPE = 'https://www.googleapis.com/auth/drive.file';
  const SHEETS = 'https://sheets.googleapis.com/v4/spreadsheets', DRIVE = 'https://www.googleapis.com/drive/v3/files';
  /* A to R match the original Rolling Credits Sheet1, so an old log copies straight in. S onward = what the Apps Script
     version kept in its Posters and Extras tabs. P is not used: private notes are in the private notes file. */
  const MOVIE_COLS = ['Date watched', 'Title', 'Rating (0-10 or DNF)', 'Runtime', 'Minutes', 'Year', 'Director', 'Top actors', 'Rated', 'Genre',
    'Plot', '', 'Cinematographer', 'Full cast', 'Review (public)', '(private notes are in your private notes file)', 'TMDB ID', 'Released',
    'Poster', 'IMDb ID', 'Language', 'Countries', 'Filming locations', 'Country pin', 'Writers', 'Extras updated'];
  const LASTCOL = 'Z';
  const TABS = { movies: 0, settings: 1, skipped: 2, recs: 3, watch: 4 };
  const SETTING_ROWS = [['Your name', 'name'], ['Site title', 'title'], ['Google account', 'email'], ['Backups', 'backup'], ['Last backup', 'lastbk'], ['Recs updated', 'recsAt'], ['Watch goal', 'goal']];
  const HELP = { name: 'Shown on your site.', title: 'The big title at the top of your site.', email: 'The Google account this sheet belongs to.',
    backup: 'How often your site copies this sheet and your private notes to a “Rolling Credits backups” folder: off, daily, weekly or monthly (blank = weekly).',
    lastbk: 'Filled in by the site.', recsAt: 'When Coming Attractions was last refreshed (filled in by the site).',
    goal: 'Your yearly watch goal, year:movies, newest first, like 2027:150,2026:120 (set it from the site).' };
  const SKIP_COLS = ['TMDB ID', 'Title', 'Year', 'Poster', 'Skip until', 'Skipped on', 'Kind', 'Taste'];
  /* Coming Attractions tab: the owner's to-watch list. Only Title is needed (a script on the owner's PC can add Title + Year + From),
     the owner's page fills in the rest from TMDB. Taste = directors/cast/cinematographers/genres for the "you'd likely give it" guess. */
  const WATCH_COLS = ['Title', 'Year', 'TMDB ID', 'Added', 'From', 'Note', 'Director', 'Genres', 'Runtime (min)', 'Poster', 'Overview', 'Language', 'Taste'];
  const RECS_COLS = ['Title', 'Year', 'TMDB ID', 'Director', 'Genres', 'Predicted', 'Why', 'Because you liked', 'Overview', 'Poster', 'Runtime (min)', 'Language'];

  let token = null, tokenExp = 0, gisReady = null, email = '';
  try { email = JSON.parse(localStorage.getItem('rc_email') || '""'); } catch (e) {}
  const TOK = 'rc_tok';
  function keepToken() { try { localStorage.setItem(TOK, JSON.stringify({ t: token, exp: tokenExp })); } catch (e) {} }
  function forgetToken() { token = null; tokenExp = 0; try { localStorage.removeItem(TOK); } catch (e) {} }
  try { const k = JSON.parse(localStorage.getItem(TOK) || 'null');
    if (k && k.t && k.exp > Date.now()) { token = k.t; tokenExp = k.exp; } else if (k) localStorage.removeItem(TOK); } catch (e) {}

  function loadGIS() {
    if (gisReady) return gisReady;
    gisReady = new Promise((res, rej) => {
      const s = document.createElement('script'); s.src = 'https://accounts.google.com/gsi/client'; s.async = true;
      s.onload = () => res(); s.onerror = () => { gisReady = null; rej(new Error('Couldn’t reach Google. Check your connection and try again.')); };
      document.head.appendChild(s);
    });
    return gisReady;
  }
  /* Must be called from a tap or click, or the browser blocks Google's sign-in window */
  function signIn(hint) {
    return loadGIS().then(() => new Promise((res, rej) => {
      const tc = google.accounts.oauth2.initTokenClient({
        client_id: CLIENT_ID, scope: SCOPE, login_hint: hint || email || undefined,
        callback: r => {
          if (r.error) return rej(new Error(r.error === 'access_denied' ? 'Sign-in was cancelled.' : 'Google sign-in didn’t work (' + r.error + ').'));
          if (!google.accounts.oauth2.hasGrantedAllScopes(r, SCOPE)) return rej(new Error('Rolling Credits needs the Google Drive permission to make your spreadsheet. Please tick the box and try again.'));
          token = r.access_token; tokenExp = Date.now() + (r.expires_in - 60) * 1000; keepToken();
          fetch(DRIVE.replace('/files', '/about') + '?fields=user(emailAddress)', { headers: { Authorization: 'Bearer ' + token } })
            .then(x => x.ok ? x.json() : null).then(j => { const e = j && j.user && j.user.emailAddress; if (e) { email = e; try { localStorage.setItem('rc_email', JSON.stringify(e)); } catch (er) {} } })
            .catch(() => {}).finally(() => res(token));
        },
        error_callback: e => rej(new Error(e && e.type === 'popup_closed' ? 'The Google window was closed before signing in.' : 'Google sign-in was blocked. If your browser blocks pop-ups, allow them for this site.'))
      });
      tc.requestAccessToken({ prompt: '' });
    }));
  }
  const signedIn = () => { if (token && Date.now() >= tokenExp) forgetToken(); return !!token; };
  function signOut() {
    const t = token; forgetToken();
    try { if (t && root.google && google.accounts && google.accounts.oauth2) google.accounts.oauth2.revoke(t, () => {}); } catch (e) {}
  }
  async function api(url, opt) {
    if (!signedIn()) throw new Error('Please sign in again.');
    opt = opt || {};
    const r = await fetch(url, { ...opt, headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json', ...(opt.headers || {}) } });
    if (r.status === 401) { forgetToken(); throw new Error('Your Google sign-in ran out. Please try again.'); }
    if (!r.ok) {
      let m = ''; try { m = (await r.json()).error.message; } catch (e) {}
      const er = new Error('Google said: ' + (m || r.status));
      if (/quota|storage/i.test(m) && !/rate|per minute|per user/i.test(m)) er.full = true;
      throw er;
    }
    return r.status === 204 ? null : r.json();
  }
  const put = (id, range, values) => api(SHEETS + '/' + id + '/values/' + encodeURIComponent(range) + '?valueInputOption=RAW', { method: 'PUT', body: JSON.stringify({ values }) });
  const batch = (id, data) => api(SHEETS + '/' + id + '/values:batchUpdate', { method: 'POST', body: JSON.stringify({ valueInputOption: 'RAW', data }) });
  const getRange = async (id, range) => ((await api(SHEETS + '/' + id + '/values/' + encodeURIComponent(range))).values || []);

  /* ---------- CSV (RFC 4180; blank rows kept so row numbers match the sheet) ---------- */
  function parseCSV(t) {
    const rows = []; let row = [], f = '', q = false;
    for (let i = 0; i < t.length; i++) {
      const c = t[i];
      if (q) { if (c === '"') { if (t[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c; }
      else if (c === '"') q = true;
      else if (c === ',') { row.push(f); f = ''; }
      else if (c === '\n' || c === '\r') { if (c === '\r' && t[i + 1] === '\n') i++; row.push(f); rows.push(row); row = []; f = ''; }
      else f += c;
    }
    if (f !== '' || row.length) { row.push(f); rows.push(row); }
    return rows;
  }
  async function csvTab(id, gid) {
    const r = await fetch('https://docs.google.com/spreadsheets/d/' + encodeURIComponent(id) + '/export?format=csv&gid=' + gid + '&t=' + Date.now());
    const type = r.headers.get('content-type') || '';
    if (!r.ok || !/csv/.test(type)) throw new Error('This Rolling Credits isn’t shared, or the link is wrong.');
    return parseCSV(await r.text());
  }

  /* ---------- rows <-> movies (the page's movie objects, same shape the Apps Script doGet made) ---------- */
  const isoOf = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  const mdy = iso => { const p = String(iso).split('-'); return p.length === 3 ? Number(p[1]) + '/' + Number(p[2]) + '/' + p[0] : ''; };
  function dateOf(v) {   // a watched date as the sheet shows it -> [ms at local midnight, "M/D/YYYY"]
    v = String(v || '').trim(); if (!v) return [null, ''];
    let m = v.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/); if (m) return [new Date(+m[3], m[1] - 1, +m[2]).getTime(), +m[1] + '/' + +m[2] + '/' + m[3]];
    m = v.match(/^(\d{4})-(\d{2})-(\d{2})/); if (m) return [new Date(+m[1], m[2] - 1, +m[3]).getTime(), +m[2] + '/' + +m[3] + '/' + m[1]];
    const d = new Date(v); return isNaN(d) ? [null, v] : [new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime(), mdy(isoOf(d))];
  }
  const js = (v, d) => { try { return v ? JSON.parse(v) : d; } catch (e) { return d; } };
  function movieOf(r, i) {
    const g = k => (r[k] == null ? '' : String(r[k]).trim());
    if (!g(1)) return null;
    const [date, dateText] = dateOf(g(0)), sc = g(2).toUpperCase();
    const score = sc === 'DNF' ? 0 : (sc === '' || isNaN(Number(sc)) ? null : Number(sc));
    const tid = g(16);
    const m = { row: i + 1, date, dateText, title: g(1), score, year: parseInt(g(5), 10) || null, director: g(6), top: g(7), rated: g(8), genre: g(9), plot: g(10),
      runtime: parseInt(g(4), 10) || null, runtimeText: g(3) || g(4), dp: g(12), cast: g(13), review: g(14),
      poster: /^https:\/\//.test(g(18)) ? g(18) : (g(18) === 'none' ? '' : null),
      tmdbId: /^[0-9]+$/.test(tid) || tid === 'none' ? tid : '', rel: /^\d{4}-\d{2}-\d{2}$/.test(g(17)) ? g(17) : '', priv: '' };
    if (g(25)) Object.assign(m, { lang: g(20), ctry: js(g(21), []), locs: js(g(22), []), pin: js(g(23), null), writers: js(g(24), []), imdb: g(19) });
    return m;
  }
  function rowOf(m) {   // a full A:Z row for a new movie
    const sc = m.score === 0 ? 'DNF' : (m.score == null ? '' : m.score);
    return [m.dateText || '', m.title, sc, m.runtimeText || '', m.runtime || '', m.year || '', m.director || '', m.top || '', m.rated || '', m.genre || '',
      m.plot || '', '', m.dp || '', m.cast || '', m.review || '', '', m.tmdbId || '', m.rel || '', m.poster || '', m.imdb || '', m.lang || '',
      m.ctry ? JSON.stringify(m.ctry) : '', m.locs ? JSON.stringify(m.locs) : '', m.pin ? JSON.stringify(m.pin) : '', m.writers ? JSON.stringify(m.writers) : '', m.exAt || ''];
  }

  /* ---------- reading a site ---------- */
  const known = {};   // sheet id -> { row: title } for the save safety check
  async function loadSite(id) {
    const [mt, st, kt, rt, wt] = await Promise.all([csvTab(id, TABS.movies), csvTab(id, TABS.settings).catch(() => []), csvTab(id, TABS.skipped).catch(() => []), csvTab(id, TABS.recs).catch(() => []), csvTab(id, TABS.watch).catch(() => [])]);
    const movies = mt.slice(1).map((r, i) => movieOf(r, i + 1)).filter(Boolean);
    known[id] = {}; movies.forEach(m => { known[id][m.row] = m.title; });
    const site = {};
    st.slice(1).forEach(r => { const k = String(r[0] || '').trim().toLowerCase(), v = String(r[1] || '').trim();
      const s = SETTING_ROWS.find(x => x[0].toLowerCase() === k); if (s && v) site[s[1]] = v; });
    return { movies, site, skips: skipsOf(kt), recs: recsOf(rt), watch: watchOf(wt) };
  }
  function skipsOf(rows) {
    if (!rows.length || String(rows[0][0]).trim() !== 'TMDB ID') return [];
    return rows.slice(1).map((r, i) => ({ row: i + 2, id: String(r[0] || '').trim(), title: String(r[1] || ''), year: String(r[2] || ''), poster: String(r[3] || ''),
      until: String(r[4] || ''), on: String(r[5] || ''), kind: String(r[6] || ''), taste: String(r[7] || '') })).filter(x => /^\d+$/.test(x.id));
  }
  function watchOf(rows) {
    if (!rows.length || String(rows[0][0]).trim() !== 'Title') return [];
    return rows.map((r, i) => ({ row: i + 1, title: String(r[0] || '').trim(), year: String(r[1] || '').trim(), id: String(r[2] || '').trim(), added: String(r[3] || ''), from: String(r[4] || ''),
      note: String(r[5] || ''), director: String(r[6] || ''), genre: String(r[7] || ''), runtime: Number(r[8]) || null, poster: /^https:\/\//.test(String(r[9] || '')) ? String(r[9]) : '',
      overview: String(r[10] || ''), lang: String(r[11] || ''), taste: String(r[12] || ''), file: String(r[13] || '').trim() })).slice(1).filter(x => x.title);
  }
  const watchRow = w => [w.title, w.year || '', w.id || '', w.added || '', w.from || '', w.note || '', w.director || '', w.genre || '', w.runtime || '', w.poster || '', w.overview || '', w.lang || '', w.taste || ''];
  /* add one movie to the bottom of the Coming Attractions tab; returns its row */
  async function addWatchRow(id, w) {
    await ensureWatchTab(id);
    const col = await getRange(id, "'Coming Attractions'!A:N"), row = Math.max(2, col.length + 1);   // N = File (the PC folder sync's)
    const tab = await tabRows(id, 'Coming Attractions'), have = (tab && tab.properties.gridProperties || {}).rowCount || 0;
    if (row > have) await api(SHEETS + '/' + id + ':batchUpdate', { method: 'POST', body: JSON.stringify({ requests: [
      { appendDimension: { sheetId: TABS.watch, dimension: 'ROWS', length: 100 } }] }) });
    await put(id, "'Coming Attractions'!A" + row + ':M' + row, [watchRow(w)]);
    return row;
  }
  const ensureWatchTab = id => ensureTab(id, TABS.watch, 'Coming Attractions', WATCH_COLS.concat(['File']));
  /* rewrite rows (after TMDB fill-in) or clear them (removed / watched). Checks the title is still on that row first. */
  async function saveWatchRows(id, list, clear) {
    if (!list.length) return;
    const col = await getRange(id, "'Coming Attractions'!A:A");
    const ok = list.filter(w => { const t = String((col[w.row - 1] || [])[0] || '').trim(); return t === String(w.oldTitle || w.title).trim() || t === String(w.title).trim(); });   // either: a slow earlier save may already be in
    if (!ok.length) return;
    await batch(id, ok.map(w => ({ range: "'Coming Attractions'!A" + w.row + ':M' + w.row, values: [clear ? WATCH_COLS.map(() => '') : watchRow(w)] })));
    return ok.length;
  }
  /* write column N (File) on rows: used when two rows are the same movie and the site keeps one */
  async function setWatchFiles(id, list) {
    if (!list.length) return;
    await batch(id, list.map(w => ({ range: "'Coming Attractions'!N" + w.row, values: [[w.file || '']] })));
  }
  function recsOf(rows) {
    if (!rows.length || String(rows[0][0]).trim() !== 'Title') return [];
    return rows.slice(1).filter(r => String(r[0] || '').trim()).map(r => ({ id: String(r[2] || ''), title: r[0], year: r[1], director: r[3], genre: r[4],
      pred: Number(r[5]) || 0, why: r[6], because: r[7], overview: r[8], poster: r[9], runtime: Number(r[10]) || null, lang: r[11] || '' }));
  }

  /* ---------- writing (owner, signed in) ---------- */
  async function checkRows(id, rows) {
    const K = known[id];
    if (!K) throw new Error('Reload the page with a connection, then try again. Nothing was saved.');
    rows = [...new Set(rows)].filter(r => r > 1); if (!rows.length) return;
    const got = await getRange(id, 'Movies!B1:B' + Math.max(...rows));
    const t = r => String((got[r - 1] || [])[0] || '').trim(), bad = rows.find(r => t(r) !== String(K[r] || '').trim());
    if (bad) throw new Error('Your spreadsheet changed since this page opened (row ' + bad + ' isn’t “' + (K[bad] || '') + '” any more). Nothing was saved. Reload the page and try again.');
  }
  /* updates = [{ row, col: 'C', values: [...] }] on the Movies tab */
  async function saveCells(id, updates) {
    if (!updates.length) return;
    await checkRows(id, updates.map(u => u.row));
    await batch(id, updates.map(u => ({ range: 'Movies!' + u.col + u.row, values: [u.values] })));
  }
  async function tabRows(id, title) {
    const meta = await api(SHEETS + '/' + id + '?fields=sheets(properties(sheetId,title,gridProperties))');
    return (meta.sheets || []).find(x => x.properties.title === title);
  }
  async function addMovieRow(id, m) {
    const tab = await tabRows(id, 'Movies');
    const used = await getRange(id, 'Movies!A:B');
    const row = Math.max(2, used.length + 1), have = (tab.properties.gridProperties || {}).rowCount || 0;
    if (row > have) await api(SHEETS + '/' + id + ':batchUpdate', { method: 'POST', body: JSON.stringify({ requests: [
      { appendDimension: { sheetId: tab.properties.sheetId, dimension: 'ROWS', length: 200 } }] }) });
    await put(id, 'Movies!A' + row + ':' + LASTCOL + row, [rowOf(m)]);
    (known[id] = known[id] || {})[row] = m.title;
    return row;
  }
  async function ensureTab(id, gid, title, cols) {
    const meta = await api(SHEETS + '/' + id + '?fields=sheets(properties(sheetId,title))');
    if ((meta.sheets || []).some(x => x.properties.sheetId === gid)) return;
    await api(SHEETS + '/' + id + ':batchUpdate', { method: 'POST', body: JSON.stringify({ requests: [
      { addSheet: { properties: { sheetId: gid, title, gridProperties: { frozenRowCount: 1 } } } }] }) });
    await put(id, "'" + title + "'!A1", [cols]);
  }
  /* Skipped tab: one row per TMDB ID. months: 0 = bring back (row cleared) */
  async function saveSkip(id, sk, clear) {
    await ensureTab(id, TABS.skipped, 'Skipped', SKIP_COLS);
    const col = await getRange(id, 'Skipped!A:A');
    let row = col.findIndex((r, i) => i && String((r || [])[0]) === String(sk.id)) + 1;
    if (!row && clear) return;
    if (!row) row = Math.max(2, col.length + 1);
    await put(id, 'Skipped!A' + row + ':H' + row, [clear ? ['', '', '', '', '', '', '', ''] : [sk.id, sk.title, sk.year, sk.poster, sk.until, sk.on, sk.kind, sk.taste || '']]);
  }
  async function saveRecs(id, list) {
    await ensureTab(id, TABS.recs, 'Recs', RECS_COLS);
    const rows = list.map(r => [r.title, r.year, r.id, r.director, r.genre, r.pred, r.why, r.because, r.overview, r.poster, r.runtime || '', r.lang || '']);
    await api(SHEETS + '/' + id + '/values/' + encodeURIComponent('Recs!A2:L1000') + ':clear', { method: 'POST', body: '{}' });
    if (rows.length) await put(id, 'Recs!A2:L' + (rows.length + 1), rows);
  }
  async function setSetting(id, k, val) {
    const i = SETTING_ROWS.findIndex(x => x[1] === k); if (i < 0) throw new Error('Unknown setting');
    const col = (await getRange(id, 'Settings!A1:A100')).map(r => String((r || [])[0] || '').trim().toLowerCase());
    let row = col.indexOf(SETTING_ROWS[i][0].toLowerCase()) + 1;
    if (!row) row = col.length + 1;
    await put(id, 'Settings!A' + row + ':C' + row, [[SETTING_ROWS[i][0], val, HELP[k] || '']]);
  }

  /* ---------- making a new site (setup wizard) ---------- */
  async function createSite(site, movies, step) {
    step = step || (() => {});
    step('Making your spreadsheet');
    const ss = await api(SHEETS, { method: 'POST', body: JSON.stringify({
      properties: { title: (site.title || 'Rolling Credits') + (site.name ? ' (' + site.name + ')' : '') },
      sheets: [{ properties: { sheetId: TABS.movies, title: 'Movies', gridProperties: { frozenRowCount: 1, rowCount: Math.max(1000, movies.length + 200), columnCount: MOVIE_COLS.length } } },
               { properties: { sheetId: TABS.settings, title: 'Settings', gridProperties: { frozenRowCount: 1, rowCount: 50, columnCount: 3 } } }]
    }) });
    const id = ss.spreadsheetId;
    step('Adding your movies');
    site = { ...site, email: site.email || email };
    await batch(id, [{ range: 'Movies!A1', values: [MOVIE_COLS].concat(movies.map(rowOf)) },
      { range: 'Settings!A1', values: [['Setting', 'Value', 'What it’s for']].concat(SETTING_ROWS.map(([l, k]) => [l, site[k] || '', HELP[k]])) }]);
    const priv = movies.map((m, i) => ({ row: i + 2, m, text: String(m.priv || '').trim() })).filter(x => x.text);
    if (priv.length) { step('Putting your private notes in your private notes file'); await saveNotes(await makeNotes(id, site.title), priv); }
    step('Tidying it up');
    await api(SHEETS + '/' + id + ':batchUpdate', { method: 'POST', body: JSON.stringify({ requests: [
      { repeatCell: { range: { sheetId: TABS.movies, startRowIndex: 0, endRowIndex: 1 }, cell: { userEnteredFormat: { textFormat: { bold: true }, backgroundColor: { red: .58, green: .77, blue: .49 } } }, fields: 'userEnteredFormat(textFormat,backgroundColor)' } },
      { repeatCell: { range: { sheetId: TABS.settings, startRowIndex: 0, endRowIndex: 1 }, cell: { userEnteredFormat: { textFormat: { bold: true } } }, fields: 'userEnteredFormat.textFormat' } },
      { updateDimensionProperties: { range: { sheetId: TABS.movies, dimension: 'COLUMNS', startIndex: 1, endIndex: 2 }, properties: { pixelSize: 240 }, fields: 'pixelSize' } }
    ] }) });
    step('Opening it to people with your link');
    await api(DRIVE + '/' + id + '?fields=id', { method: 'PATCH', body: JSON.stringify({ appProperties: { rollingcredits: 'site' }, description: 'Your Rolling Credits movie log. Your site reads this sheet.' }) });
    await api(DRIVE + '/' + id + '/permissions', { method: 'POST', body: JSON.stringify({ role: 'reader', type: 'anyone' }) });
    return id;
  }
  async function findSite() {
    const q = encodeURIComponent("appProperties has { key='rollingcredits' and value='site' } and trashed=false");
    const r = await api(DRIVE + '?q=' + q + '&fields=files(id,name,modifiedTime)&orderBy=modifiedTime desc&pageSize=5');
    return (r.files || [])[0] || null;
  }
  /* Is this sheet one the signed-in account can write to? (drive.file: only files this site made for them) */
  async function canWrite(id) {
    try { const f = await api(DRIVE + '/' + encodeURIComponent(id) + '?fields=capabilities(canEdit)'); return !!(f.capabilities && f.capabilities.canEdit); }
    catch (e) { return false; }
  }

  /* ---------- private notes ---------- */
  const NOTE_COLS = ['Movies row', 'Title', 'Date watched', 'Private note', 'Updated'], noteRows = {};
  async function findNotes(siteId) {
    const q = encodeURIComponent("appProperties has { key='rollingcredits' and value='notes' } and appProperties has { key='site' and value='" + String(siteId).replace(/'/g, '') + "' } and trashed=false");
    const r = await api(DRIVE + '?q=' + q + '&fields=files(id)&pageSize=1');
    return ((r.files || [])[0] || {}).id || '';
  }
  async function makeNotes(siteId, title) {
    const ss = await api(SHEETS, { method: 'POST', body: JSON.stringify({
      properties: { title: 'Private notes' + (title ? ' for ' + title : '') + ' (Rolling Credits)' },
      sheets: [{ properties: { sheetId: 0, title: 'Notes', gridProperties: { frozenRowCount: 1, rowCount: 2000, columnCount: NOTE_COLS.length } } }] }) });
    const id = ss.spreadsheetId; noteRows[id] = 2000;
    await put(id, 'Notes!A1:E1', [NOTE_COLS]);
    await api(DRIVE + '/' + id + '?fields=id', { method: 'PATCH', body: JSON.stringify({ appProperties: { rollingcredits: 'notes', site: siteId },
      description: 'Private notes for your Rolling Credits. This file is not shared: only you can see it.' }) });
    return id;
  }
  async function loadNotes(id) {   // { moviesRow: text }
    const out = {};
    (await getRange(id, 'Notes!A1:E')).forEach((x, i) => { if (i && x[3] && String(x[3]).trim()) out[i + 1] = String(x[3]); });
    return out;
  }
  async function saveNotes(id, items) {   // items = [{ row, m, text }]
    if (!items.length) return;
    const top = Math.max(...items.map(x => x.row)), when = isoOf(new Date());
    if (!noteRows[id]) { const m = await api(SHEETS + '/' + id + '?fields=sheets(properties(gridProperties))'); noteRows[id] = (((m.sheets || [])[0] || {}).properties || {}).gridProperties.rowCount || 0; }
    if (top > noteRows[id]) { await api(SHEETS + '/' + id + ':batchUpdate', { method: 'POST', body: JSON.stringify({ requests: [
      { appendDimension: { sheetId: 0, dimension: 'ROWS', length: top - noteRows[id] + 500 } }] }) }); noteRows[id] = top + 500; }
    for (let i = 0; i < items.length; i += 300)
      await batch(id, items.slice(i, i + 300).map(x => ({ range: 'Notes!A' + x.row + ':E' + x.row, values: [x.text ? [x.row, x.m.title || '', x.m.dateText || '', x.text, when] : ['', '', '', '', '']] })));
  }

  /* ---------- backups (same as Shelf Life v22) ---------- */
  const BK_KEEP = 4, sid = id => String(id).replace(/[^\w-]/g, '');
  async function backupList(siteId) {
    const q = encodeURIComponent("appProperties has { key='rollingcredits' and value='backup' } and appProperties has { key='site' and value='" + sid(siteId) + "' } and trashed=false");
    const r = await api(DRIVE + '?q=' + q + '&fields=files(id,name,createdTime,appProperties,parents)&orderBy=createdTime desc&pageSize=100');
    const sets = {}; let folder = '';
    (r.files || []).forEach(f => { const p = f.appProperties || {}, k = p.set || String(f.createdTime).slice(0, 16), at = Date.parse(f.createdTime) || 0;
      const s = sets[k] || (sets[k] = { set: k, at: 0, files: [] }); s.at = Math.max(s.at, at); s.files.push({ id: f.id, kind: p.kind || '', name: f.name });
      if (!folder && f.parents && f.parents[0]) folder = f.parents[0]; });
    if (!folder) folder = await backupFolder(siteId, false);
    return { folder, sets: Object.values(sets).sort((a, b) => b.at - a.at) };
  }
  async function backupFolder(siteId, make) {
    const q = encodeURIComponent("appProperties has { key='rollingcredits' and value='backups' } and appProperties has { key='site' and value='" + sid(siteId) + "' } and mimeType='application/vnd.google-apps.folder' and trashed=false");
    const got = (((await api(DRIVE + '?q=' + q + '&fields=files(id)&pageSize=1')).files || [])[0] || {}).id || '';
    if (got || !make) return got;
    return (await api(DRIVE + '?fields=id', { method: 'POST', body: JSON.stringify({ name: 'Rolling Credits backups', mimeType: 'application/vnd.google-apps.folder',
      appProperties: { rollingcredits: 'backups', site: sid(siteId) }, description: 'Backup copies of your Rolling Credits spreadsheet and private notes. The newest ' + BK_KEEP + ' are kept.' }) })).id;
  }
  async function backupNow(siteId, notesId, title, minAge) {
    let L = await backupList(siteId);
    if (minAge && L.sets[0] && Date.now() - L.sets[0].at < minAge) return { at: L.sets[0].at, folder: L.folder, made: false, count: L.sets.length };
    const folder = L.folder || await backupFolder(siteId, true), d = new Date(), day = isoOf(d);
    const set = day + 'T' + String(d.getHours()).padStart(2, '0') + String(d.getMinutes()).padStart(2, '0') + '-' + d.getTime().toString(36);
    const copy = (id, kind, name) => api(DRIVE + '/' + encodeURIComponent(id) + '/copy?fields=id,createdTime', { method: 'POST', body: JSON.stringify({ name, parents: [folder],
      appProperties: { rollingcredits: 'backup', site: sid(siteId), kind, set }, description: 'A backup made by Rolling Credits on ' + day + '. Not shared.' }) });
    await copy(siteId, 'site', (title || 'Rolling Credits') + ' backup ' + day);
    if (notesId) await copy(notesId, 'notes', 'Private notes backup ' + day);
    L = await backupList(siteId);
    for (const old of L.sets.slice(BK_KEEP)) for (const f of old.files) { try { await api(DRIVE + '/' + encodeURIComponent(f.id), { method: 'DELETE' }); } catch (e) {} }
    return { at: (L.sets[0] || {}).at || Date.now(), folder: L.folder || folder, made: true, count: Math.min(L.sets.length, BK_KEEP) };
  }

  const sheetUrl = id => 'https://docs.google.com/spreadsheets/d/' + id + '/edit' + (email ? '?authuser=' + encodeURIComponent(email) : '');
  root.RCData = { preload: () => loadGIS().catch(() => {}), signIn, signedIn, signOut, whoAmI: () => email, loadSite, createSite, findSite, canWrite, saveCells, addMovieRow, saveSkip, saveRecs, setSetting, addWatchRow, saveWatchRows, setWatchFiles, watchOf, ensureWatchTab,
    findNotes, makeNotes, loadNotes, saveNotes, backupNow, backupList, sheetUrl, parseCSV, movieOf, rowOf, dateOf, isoOf, mdy, MOVIE_COLS, getRange, known };
})(this);
