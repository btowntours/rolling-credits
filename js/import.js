/* Rolling Credits (phone edition): reading the files people bring in the setup wizard.
   Letterboxd's export (the .zip itself, or its diary/reviews/watched/ratings CSVs), an old Rolling Credits sheet
   saved as CSV, any other spreadsheet saved as CSV, or a pasted list. Everything turns into the page's movie objects. */
(function (root) {
  'use strict';
  const D = () => root.RCData;
  const low = s => String(s == null ? '' : s).trim().toLowerCase();

  /* ---------- a small .zip reader (Letterboxd sends a zip; phones can't easily unzip) ---------- */
  async function unzip(buf) {
    const v = new DataView(buf), u8 = new Uint8Array(buf), out = {};
    let e = buf.byteLength - 22; while (e >= 0 && v.getUint32(e, true) !== 0x06054b50) e--;
    if (e < 0) throw new Error('That zip file looks damaged.');
    let p = v.getUint32(e + 16, true); const n = v.getUint16(e + 10, true);
    for (let k = 0; k < n; k++) {
      if (v.getUint32(p, true) !== 0x02014b50) break;
      const method = v.getUint16(p + 10, true), csize = v.getUint32(p + 20, true), nl = v.getUint16(p + 28, true), xl = v.getUint16(p + 30, true), cl = v.getUint16(p + 32, true);
      const off = v.getUint32(p + 42, true), name = new TextDecoder().decode(u8.subarray(p + 46, p + 46 + nl));
      p += 46 + nl + xl + cl;
      if (!/\.csv$/i.test(name)) continue;
      const start = off + 30 + v.getUint16(off + 26, true) + v.getUint16(off + 28, true), data = u8.subarray(start, start + csize);
      let bytes;
      if (method === 0) bytes = data;
      else if (method === 8) bytes = new Uint8Array(await new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
      else continue;
      out[name] = new TextDecoder().decode(bytes);
    }
    return out;
  }

  /* ---------- helpers ---------- */
  const table = text => { const rows = D().parseCSV(String(text).replace(/^﻿/, '')).filter(r => r.some(c => String(c).trim()));
    return { head: (rows[0] || []).map(low), rows: rows.slice(1) }; };
  const col = (head, ...names) => { for (const n of names) { const i = head.indexOf(n); if (i >= 0) return i; } return -1; };
  function when(v) {   // any date -> [ms, "M/D/YYYY"]
    const [ms, t] = D().dateOf(v); return ms ? [ms, t] : [null, ''];
  }
  function movie(o) {
    const [date, dateText] = when(o.date);
    return { date, dateText, title: String(o.title).trim(), score: o.score === undefined ? null : o.score, year: parseInt(o.year, 10) || null,
      director: '', top: '', rated: '', genre: '', plot: '', runtime: null, runtimeText: '', dp: '', cast: '', review: String(o.review || '').trim(),
      priv: String(o.priv || '').trim(), poster: null, tmdbId: o.tmdbId || '', rel: '' };
  }
  const score10 = (v, scale) => { const s = String(v == null ? '' : v).trim().toUpperCase(); if (s === '') return null; if (s === 'DNF') return 0;
    const n = Number(s); return isNaN(n) ? null : Math.max(0, Math.min(10, Math.round(n * scale * 100) / 100)); };
  const key = (t, y) => low(t) + '|' + (parseInt(y, 10) || '');

  /* ---------- Letterboxd ---------- */
  function letterboxd(files) {   // files: { 'diary.csv': text, ... } (any subset)
    const get = n => { const k = Object.keys(files).find(f => f.toLowerCase().replace(/^.*\//, '') === n); return k ? table(files[k]) : null; };
    const diary = get('diary.csv'), reviews = get('reviews.csv'), watched = get('watched.csv'), ratings = get('ratings.csv');
    const out = [], seen = new Set(), rev = {}, rate = {};
    if (reviews) { const h = reviews.head, N = col(h, 'name'), Y = col(h, 'year'), W = col(h, 'watched date'), R = col(h, 'review');
      reviews.rows.forEach(r => { rev[key(r[N], r[Y]) + '|' + (r[W] || '')] = r[R]; rev[key(r[N], r[Y])] = rev[key(r[N], r[Y])] || r[R]; }); }
    if (ratings) { const h = ratings.head, N = col(h, 'name'), Y = col(h, 'year'), R = col(h, 'rating'); ratings.rows.forEach(r => { rate[key(r[N], r[Y])] = r[R]; }); }
    if (diary) { const h = diary.head, N = col(h, 'name'), Y = col(h, 'year'), R = col(h, 'rating'), W = col(h, 'watched date'), A = col(h, 'date');
      diary.rows.forEach(r => { if (!String(r[N] || '').trim()) return; const k = key(r[N], r[Y]), w = r[W] || r[A];
        out.push(movie({ title: r[N], year: r[Y], date: w, score: score10(r[R], 2), review: rev[k + '|' + (r[W] || '')] || '' })); seen.add(k); }); }
    if (watched) { const h = watched.head, N = col(h, 'name'), Y = col(h, 'year');
      watched.rows.forEach(r => { const k = key(r[N], r[Y]); if (!String(r[N] || '').trim() || seen.has(k)) return; seen.add(k);
        out.push(movie({ title: r[N], year: r[Y], date: '', score: score10(rate[k], 2), review: rev[k] || '' })); }); }
    if (!diary && !watched && ratings) ratings.rows.forEach(r => { const h = ratings.head, N = col(h, 'name'), Y = col(h, 'year');
      if (String(r[N] || '').trim()) out.push(movie({ title: r[N], year: r[Y], date: '', score: score10(rate[key(r[N], r[Y])], 2), review: rev[key(r[N], r[Y])] || '' })); });
    return out;
  }

  /* ---------- a CSV: old Rolling Credits sheet, or anything else ---------- */
  function csv(text) {
    const t = table(text), h = t.head;
    // The original Rolling Credits Sheet1: A Date, B Title, C rating, D/E runtime, F Year, G Director ... O Review, P Private, Q TMDB ID, R Released
    if (h[1] === 'title' && /date/.test(h[0]) && (h[6] === 'director' || h.length >= 15)) {
      return { kind: 'rc', name: 'your old Rolling Credits sheet', movies: t.rows.map(r => {
        const a = r.concat(Array(26).fill('')).slice(0, 26); for (let i = 18; i < 26; i++) a[i] = '';
        const m = D().movieOf(a, 1); if (!m) return null; delete m.row; m.priv = String(r[15] || '').trim(); return m; }).filter(Boolean) };
    }
    if (col(h, 'letterboxd uri') >= 0) {
      const name = col(h, 'review') >= 0 ? 'reviews.csv' : col(h, 'watched date') >= 0 ? 'diary.csv' : col(h, 'rating') >= 0 ? 'ratings.csv' : 'watched.csv';
      return { kind: 'letterboxd', name: 'Letterboxd', movies: letterboxd({ [name]: text }) };
    }
    const T = col(h, 'title', 'name', 'movie', 'film', 'movie title', 'film title'), Y = col(h, 'year', 'release year'),
      W = col(h, 'date watched', 'watched date', 'watched', 'date', 'watched on', 'date rated'), R = col(h, 'rating', 'my rating', 'your rating', 'score', 'stars'),
      V = col(h, 'review', 'notes', 'comment', 'comments'), I = col(h, 'tmdb id', 'tmdb', 'tmdbid');
    if (T < 0) throw new Error('Couldn’t find a Title column in that file.');
    const nums = R < 0 ? [] : t.rows.map(r => Number(r[R])).filter(n => !isNaN(n) && String(n) !== ''), max = nums.length ? Math.max(...nums) : 10;
    const scale = max <= 5 ? 2 : max > 10 ? 0.1 : 1;
    return { kind: 'csv', name: 'your spreadsheet', movies: t.rows.filter(r => String(r[T] || '').trim()).map(r => movie({ title: r[T], year: Y < 0 ? '' : r[Y],
      date: W < 0 ? '' : r[W], score: R < 0 ? null : score10(r[R], scale), review: V < 0 ? '' : r[V], tmdbId: I >= 0 && /^\d+$/.test(String(r[I]).trim()) ? String(r[I]).trim() : '' })) };
  }

  /* ---------- a pasted list: "Title (Year)" or "Title, Year" per line ---------- */
  function list(text) {
    return String(text).split(/\r?\n/).map(l => l.trim()).filter(Boolean).map(l => {
      const m = l.match(/^(.*?)[\s,]*\(?((?:19|20)\d\d)\)?\s*$/);
      return movie(m && m[1] ? { title: m[1], year: m[2], date: '' } : { title: l, year: '', date: '' });
    });
  }

  /* ---------- picked files -> { kind, name, movies } ---------- */
  async function fromFiles(fileList) {
    const files = [...fileList]; if (!files.length) throw new Error('Pick a file first.');
    const texts = {};
    for (const f of files) {
      if (/\.zip$/i.test(f.name) || f.type === 'application/zip' || f.type === 'application/x-zip-compressed') Object.assign(texts, await unzip(await f.arrayBuffer()));
      else texts[f.name] = await f.text();
    }
    const names = Object.keys(texts).map(n => n.toLowerCase().replace(/^.*\//, ''));
    let r;
    if (names.some(n => ['diary.csv', 'watched.csv', 'ratings.csv', 'reviews.csv'].includes(n)) && !names.every(n => n.startsWith('rolling'))) {
      const lb = {}; Object.keys(texts).forEach(k => { if (!/\/(likes|deleted|orphaned)\//i.test(k)) lb[k] = texts[k]; });
      r = { kind: 'letterboxd', name: 'Letterboxd', movies: letterboxd(lb) };
    } else {
      const k = Object.keys(texts)[0]; if (!k) throw new Error('There’s no spreadsheet (CSV) in that file.');
      r = csv(texts[k]);
    }
    r.movies.sort((a, b) => (a.date || 0) - (b.date || 0));
    return r;
  }

  function summary(movies) {
    return { total: movies.length, dated: movies.filter(m => m.date).length, rated: movies.filter(m => m.score !== null && m.score !== undefined).length,
      reviews: movies.filter(m => m.review).length, priv: movies.filter(m => m.priv).length, details: movies.filter(m => m.director).length };
  }
  root.RCImport = { unzip, fromFiles, csv, list, letterboxd, summary };
})(this);
