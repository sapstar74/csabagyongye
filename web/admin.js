/* Csabagyöngye – admin felület.
   A kérdésbank forrása a repó data/quiz/ mappája (catalog.json + topics/*.json). Az admin a GitHub
   API-n olvassa és írja ezt: a változások egy commitban kerülnek a main ágra, amit a Pages build
   néhány perc alatt közzétesz. A belépéshez egy GitHub-token kell (fine-grained, csak erre a repóra,
   Contents: Read and write); a token csak ebben a böngészőben tárolódik. */
(function () {
  'use strict';

  var DEFAULT = { owner: 'sapstar74', repo: 'csabagyongye', branch: 'main' };
  var DIR = 'data/quiz';
  var CATALOG = DIR + '/catalog.json';
  var MAX_OPTS = 6;
  var UPLOAD_MAX = 25 * 1024 * 1024;

  var root = document.getElementById('adm');
  var cfg = load('cfg', null);
  var S = null;          // betöltött állapot, lásd loadAll()
  var view = { name: 'home' };
  var picked = new Set(); // kijelölt kérdésazonosítók a témakör-nézetben
  var filter = { sub: '*', text: '' };

  /* ---------- segédek ---------- */
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function store(k, v) { try { if (v === null) localStorage.removeItem('cga.' + k); else localStorage.setItem('cga.' + k, JSON.stringify(v)); return true; } catch (e) { return false; } }
  function load(k, d) { try { var v = localStorage.getItem('cga.' + k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } }
  function fmt(v) { return JSON.stringify(v, null, 2) + '\n'; }
  function slug(s) {
    return String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '') || 'tema';
  }
  function toast(msg, ms) {
    var t = document.getElementById('toast');
    t.textContent = msg; t.hidden = false;
    clearTimeout(toast.timer);
    toast.timer = setTimeout(function () { t.hidden = true; }, ms || 3500);
  }
  function utf8b64(str) {
    var bytes = new TextEncoder().encode(str), bin = '';
    for (var i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return btoa(bin);
  }

  /* ---------- GitHub API ---------- */
  function api(path, opts) {
    opts = opts || {};
    var headers = { 'Authorization': 'Bearer ' + cfg.token, 'Accept': opts.raw ? 'application/vnd.github.raw+json' : 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' };
    if (opts.body) headers['Content-Type'] = 'application/json';
    return fetch('https://api.github.com/repos/' + cfg.owner + '/' + cfg.repo + path, {
      method: opts.method || 'GET', headers: headers, cache: 'no-store',
      body: opts.body ? JSON.stringify(opts.body) : undefined
    }).then(function (r) {
      if (!r.ok) {
        return r.text().then(function (t) {
          var msg = t; try { msg = JSON.parse(t).message; } catch (e) { /* szöveg marad */ }
          var err = new Error(r.status + ': ' + msg); err.status = r.status; throw err;
        });
      }
      return opts.raw ? r.text() : r.status === 204 ? null : r.json();
    });
  }
  function encPath(p) { return p.split('/').map(encodeURIComponent).join('/'); }
  function headSha() { return api('/git/ref/heads/' + encodeURIComponent(cfg.branch)).then(function (r) { return r.object.sha; }); }
  // A data/quiz fájljainak blob-azonosítói egy adott committal.
  function quizShas(commit) {
    return Promise.all([
      api('/contents/' + DIR + '?ref=' + commit),
      api('/contents/' + DIR + '/topics?ref=' + commit).catch(function (e) { if (e.status === 404) return []; throw e; })
    ]).then(function (res) {
      var m = {};
      res[0].concat(res[1]).forEach(function (f) { if (f.type === 'file') m[f.path] = f.sha; });
      return m;
    });
  }

  /* ---------- betöltés ---------- */
  // S = { base, shas, catalog, files: {fájlnév: [kérdések]}, orig: {útvonal: szöveg}, dirty: Set(útvonal), deleted: Set(útvonal), uploads: {útvonal: {b64, size}} }
  function loadAll() {
    root.innerHTML = '<p class="loading">Kérdésbank betöltése a GitHubról…</p>';
    var base;
    return headSha().then(function (sha) {
      base = sha;
      return quizShas(sha);
    }).then(function (shas) {
      var paths = Object.keys(shas).filter(function (p) { return /\.json$/.test(p); });
      return Promise.all(paths.map(function (p) { return api('/contents/' + encPath(p) + '?ref=' + base, { raw: true }).then(function (t) { return [p, t]; }); }))
        .then(function (pairs) {
          var orig = {};
          pairs.forEach(function (x) { orig[x[0]] = x[1]; });
          if (!orig[CATALOG]) throw new Error('A ' + CATALOG + ' nem található a repóban.');
          var catalog = JSON.parse(orig[CATALOG]), files = {};
          catalog.topics.forEach(function (t) {
            if (!t.subs) t.subs = [];
            var p = DIR + '/topics/' + t.file;
            files[t.file] = orig[p] ? JSON.parse(orig[p]) : [];
          });
          S = { base: base, shas: shas, catalog: catalog, files: files, orig: orig, dirty: new Set(), deleted: new Set(), uploads: {} };
          restoreDraft();
        });
    });
  }

  /* ---------- piszkozat (mentetlen változások a böngészőben) ---------- */
  function saveDraft() {
    if (!S) return;
    if (!S.dirty.size && !S.deleted.size) { store('draft', null); return; }
    var files = {};
    S.dirty.forEach(function (p) { if (p !== CATALOG) files[p] = S.files[p.slice(DIR.length + 8)] || []; });
    var ok = store('draft', { base: S.base, catalog: S.catalog, files: files, deleted: Array.from(S.deleted), at: Date.now() });
    if (!ok) toast('A piszkozat nem fér el a böngészőben – mentsd minél előbb a változásokat.');
  }
  function restoreDraft() {
    var d = load('draft', null);
    if (!d || !d.catalog) return;
    var when = new Date(d.at).toLocaleString('hu-HU');
    var msg = 'Van egy mentetlen piszkozat (' + when + ').' + (d.base !== S.base ? ' Azóta a repó változott; ütközés esetén a mentés szól.' : '') + ' Visszaállítod?';
    if (!confirm(msg)) { store('draft', null); return; }
    S.catalog = d.catalog;
    S.catalog.topics.forEach(function (t) { if (!S.files[t.file]) S.files[t.file] = []; });
    Object.keys(d.files || {}).forEach(function (p) { S.files[p.slice(DIR.length + 8)] = d.files[p]; S.dirty.add(p); });
    (d.deleted || []).forEach(function (p) { S.deleted.add(p); });
    S.dirty.add(CATALOG);
    toast('Piszkozat visszaállítva.');
  }

  /* ---------- módosítás-követés ---------- */
  function topicPath(t) { return DIR + '/topics/' + t.file; }
  function touch(t) { if (t) { S.dirty.add(topicPath(t)); S.deleted.delete(topicPath(t)); } saveDraft(); }
  function touchCatalog() { S.dirty.add(CATALOG); saveDraft(); }
  function contentOf(p) {
    if (p === CATALOG) return fmt(S.catalog);
    var file = p.slice(DIR.length + 8);
    return fmt(S.files[file] || []);
  }
  // A ténylegesen eltérő fájlok listája (a visszacsinált módosítás nem számít).
  function changes() {
    var out = [];
    S.dirty.forEach(function (p) {
      if (S.deleted.has(p)) return;
      var c = contentOf(p);
      if (c !== S.orig[p]) out.push({ path: p, text: c });
    });
    S.deleted.forEach(function (p) { if (S.orig[p] !== undefined) out.push({ path: p, del: true }); });
    Object.keys(S.uploads).forEach(function (p) { out.push({ path: p, b64: S.uploads[p].b64 }); });
    return out;
  }

  /* ---------- adatmodell ---------- */
  function topicByKey(k) { return S.catalog.topics.filter(function (t) { return t.key === k; })[0] || null; }
  function qs(t) { return S.files[t.file] || (S.files[t.file] = []); }
  function allIds() { var s = new Set(); S.catalog.topics.forEach(function (t) { qs(t).forEach(function (q) { s.add(q.id); }); }); return s; }
  function newId(t) {
    var ids = allIds(), n = 0, pre = t.key + '#';
    ids.forEach(function (id) { if (id.indexOf(pre) === 0) { var x = parseInt(id.slice(pre.length), 10); if (x >= n) n = x + 1; } });
    while (ids.has(pre + n)) n++;
    return pre + n;
  }
  function findQ(id) {
    for (var i = 0; i < S.catalog.topics.length; i++) {
      var t = S.catalog.topics[i], arr = qs(t);
      for (var j = 0; j < arr.length; j++) if (arr[j].id === id) return { t: t, q: arr[j], i: j };
    }
    return null;
  }
  function uniqueTopicKey(name) {
    var k = name.trim(), base = k, n = 2;
    while (topicByKey(k)) k = base + ' ' + n++;
    return k;
  }
  function uniqueFile(key) {
    var used = new Set(S.catalog.topics.map(function (t) { return t.file; }));
    Object.keys(S.orig).forEach(function (p) { if (p.indexOf(DIR + '/topics/') === 0) used.add(p.slice(DIR.length + 8)); });
    var b = slug(key), f = b + '.json', n = 2;
    while (used.has(f)) f = b + '_' + n++ + '.json';
    return f;
  }
  function uniqueSubKey(t, name) {
    var b = slug(name), k = b, n = 2;
    while (t.subs.some(function (s) { return s.key === k; })) k = b + '_' + n++;
    return k;
  }
  function subName(t, key) { var s = t.subs.filter(function (x) { return x.key === key; })[0]; return s ? s.name : ''; }
  function addTopic(name, group, after) {
    var t = { key: uniqueTopicKey(name), name: name.trim(), group: group, file: '', subs: [] };
    t.file = uniqueFile(t.key);
    var i = after ? S.catalog.topics.indexOf(after) + 1 : S.catalog.topics.length;
    S.catalog.topics.splice(i, 0, t);
    S.files[t.file] = [];
    touch(t); touchCatalog();
    return t;
  }
  function removeTopic(t) {
    S.catalog.topics.splice(S.catalog.topics.indexOf(t), 1);
    var p = topicPath(t);
    S.dirty.delete(p);
    if (S.orig[p] !== undefined) S.deleted.add(p);
    delete S.files[t.file];
    touchCatalog();
  }
  // Kérdések áthelyezése (azonosító megmarad). sub: altémakulcs vagy '' (nincs).
  function moveQuestions(ids, target, sub) {
    ids.forEach(function (id) {
      var f = findQ(id);
      if (!f) return;
      if (f.t !== target) {
        qs(f.t).splice(f.i, 1);
        qs(target).push(f.q);
        f.q.topic = target.key;
        touch(f.t);
      }
      if (sub) f.q.sub = sub; else delete f.q.sub;
    });
    touch(target);
  }
  function move(arr, i, d) { var j = i + d; if (j < 0 || j >= arr.length) return false; var x = arr[i]; arr[i] = arr[j]; arr[j] = x; return true; }

  /* ---------- nézetek ---------- */
  function go(v) { view = v; if (v.name !== 'topic') picked.clear(); render(); window.scrollTo(0, 0); }

  function topBar(crumb, back) {
    var n = changes().length;
    return '<div class="top bar">' + (back ? '<button class="btn icon" data-act="back" aria-label="Vissza">‹</button>' : '') +
      '<div class="grow"><div class="crumb">' + esc(crumb) + '</div></div>' +
      (n ? '<button class="btn small danger" data-act="discard">Elvetés</button>' : '') +
      '<button class="btn primary" data-act="save"' + (n ? '' : ' disabled') + '>Mentés' + (n ? ' (' + n + ')' : '') + '</button></div>';
  }

  function render() {
    if (!cfg || !cfg.token) return renderLogin();
    if (!S) return;
    if (view.name === 'topic') { var t = topicByKey(view.key); if (!t) return go({ name: 'home' }); return renderTopic(t); }
    if (view.name === 'edit') return renderEdit();
    renderHome();
  }

  function renderLogin(err, tried) {
    var c = tried || cfg || DEFAULT;
    root.innerHTML =
      '<h1 class="disp">Csabagyöngye admin</h1>' +
      '<div class="card"><p>A kérdésbankot közvetlenül a GitHub-repóban szerkeszted. A belépéshez egy személyes GitHub-token kell, amely csak ebben a böngészőben tárolódik.</p>' +
      '<details><summary>Hogyan kapok tokent?</summary><ol class="steps">' +
      '<li>GitHub → Settings → Developer settings → Personal access tokens → <b>Fine-grained tokens</b> → Generate new token.</li>' +
      '<li>Repository access: <b>Only select repositories</b> → <code>' + esc(c.owner + '/' + c.repo) + '</code>.</li>' +
      '<li>Permissions → Repository permissions → <b>Contents: Read and write</b>.</li>' +
      '<li>A kapott tokent (github_pat_…) másold ide.</li></ol>' +
      '<p class="muted"><a href="https://github.com/settings/personal-access-tokens/new" target="_blank" rel="noopener">Új token létrehozása</a></p></details>' +
      '<form id="login" class="card" style="padding:0;border:0;background:none">' +
      '<label class="field"><span>Token</span><input type="password" id="tok" autocomplete="off" required></label>' +
      '<details><summary>Repó (haladó)</summary><div class="card" style="background:none">' +
      '<label class="field"><span>Tulajdonos</span><input type="text" id="own" value="' + esc(c.owner) + '"></label>' +
      '<label class="field"><span>Repó</span><input type="text" id="rep" value="' + esc(c.repo) + '"></label>' +
      '<label class="field"><span>Ág</span><input type="text" id="br" value="' + esc(c.branch) + '"></label></div></details>' +
      (err ? '<p class="err">' + esc(err) + '</p>' : '') +
      '<button class="btn primary" type="submit">Belépés</button></form></div>' +
      '<p class="muted"><a href="./">Vissza a kvízhez</a></p>';
  }

  function renderHome() {
    var groups = S.catalog.groups.map(function (g, gi) {
      var ts = S.catalog.topics.filter(function (t) { return t.group === g; });
      return '<section class="card"><div class="bar"><h2 class="grow">' + esc(g) + '</h2>' +
        '<button class="btn small icon" data-act="g-up" data-i="' + gi + '" aria-label="Csoport feljebb">↑</button>' +
        '<button class="btn small icon" data-act="g-down" data-i="' + gi + '" aria-label="Csoport lejjebb">↓</button>' +
        '<button class="btn small" data-act="g-ren" data-i="' + gi + '">Átnevezés</button>' +
        (ts.length ? '' : '<button class="btn small danger" data-act="g-del" data-i="' + gi + '">Törlés</button>') + '</div>' +
        '<ul class="list">' + ts.map(function (t) {
          return '<li><button class="row" data-act="open" data-key="' + esc(t.key) + '"><span class="name">' + esc(t.name) + '</span>' +
            (t.subs.length ? '<span class="chip">' + t.subs.length + ' altéma</span>' : '') +
            '<span class="cnt">' + qs(t).length + '</span></button></li>';
        }).join('') + '</ul>' +
        '<button class="btn small" data-act="t-new" data-group="' + esc(g) + '">+ Új témakör</button></section>';
    }).join('');
    var total = S.catalog.topics.reduce(function (n, t) { return n + qs(t).length; }, 0);
    root.innerHTML = topBar('Admin · ' + total + ' kérdés') +
      '<nav class="nav-btns" aria-label="Oldalak"><a class="btn" href="./">Kvíz</a><a class="btn" href="aktivitas.html">Aktivitás</a></nav>' +
      '<div class="bar"><h1 class="disp grow">Témakörök</h1><button class="btn" data-act="g-new">+ Új csoport</button></div>' +
      groups +
      '<p class="muted">A mentés egy commitként kerül a <b>' + esc(cfg.owner + '/' + cfg.repo) + '</b> repó <b>' + esc(cfg.branch) + '</b> ágára; a kvíz oldal kb. 5 perc múlva frissül. ' +
      '<button class="btn small" data-act="logout">Kilépés</button></p>';
  }

  function renderTopic(t) {
    var arr = qs(t), term = filter.text.trim().toLowerCase();
    var shown = arr.filter(function (q) {
      if (filter.sub !== '*' && (q.sub || '') !== filter.sub) return false;
      if (!term) return true;
      return (q.question + ' ' + (q.options || []).join(' ') + ' ' + (q.explanation || '')).toLowerCase().indexOf(term) >= 0;
    });
    var subOpts = '<option value="*">Minden altéma</option>' + t.subs.map(function (s) {
      return '<option value="' + esc(s.key) + '"' + (filter.sub === s.key ? ' selected' : '') + '>' + esc(s.name) + ' (' + arr.filter(function (q) { return q.sub === s.key; }).length + ')</option>';
    }).join('') + (t.subs.length ? '<option value=""' + (filter.sub === '' ? ' selected' : '') + '>Altéma nélkül</option>' : '');
    var groupOpts = S.catalog.groups.map(function (g) { return '<option' + (g === t.group ? ' selected' : '') + '>' + esc(g) + '</option>'; }).join('');
    var subsList = t.subs.map(function (s, i) {
      var n = arr.filter(function (q) { return q.sub === s.key; }).length;
      return '<li><div class="row"><span class="name">' + esc(s.name) + '</span><span class="cnt">' + n + '</span></div><div class="bar" style="padding-bottom:8px">' +
        '<button class="btn small icon" data-act="s-up" data-i="' + i + '" aria-label="Feljebb">↑</button>' +
        '<button class="btn small icon" data-act="s-down" data-i="' + i + '" aria-label="Lejjebb">↓</button>' +
        '<button class="btn small" data-act="s-ren" data-i="' + i + '">Átnevezés</button>' +
        '<button class="btn small" data-act="s-promote" data-i="' + i + '">Önálló témakörré</button>' +
        '<button class="btn small danger" data-act="s-del" data-i="' + i + '">Törlés</button></div></li>';
    }).join('');
    var list = shown.map(function (q) {
      var media = (q.audio_file ? '<span class="chip">hang</span>' : '') + (q.logo_path || q.image_file || q.image_url ? '<span class="chip">kép</span>' : '');
      return '<li class="qitem"><input type="checkbox" data-pick="' + esc(q.id) + '"' + (picked.has(q.id) ? ' checked' : '') + ' aria-label="Kijelölés">' +
        '<button class="qbody" data-act="edit" data-id="' + esc(q.id) + '"><span class="qt">' + esc(q.question) + '</span>' +
        '<span class="qmeta"><span>✓ ' + esc((q.options || [])[q.correct]) + '</span>' + (q.sub ? '<span class="chip acc">' + esc(subName(t, q.sub) || q.sub) + '</span>' : '') + media + '</span></button></li>';
    }).join('');
    root.innerHTML = topBar(t.group + ' › ' + t.name, true) +
      '<div class="bar"><h1 class="disp grow">' + esc(t.name) + '</h1><button class="btn primary" data-act="q-new">+ Új kérdés</button></div>' +
      '<details class="card"><summary>Témakör beállításai</summary>' +
      '<label class="field"><span>Név</span><input type="text" id="t-name" value="' + esc(t.name) + '"></label>' +
      '<label class="field"><span>Csoport</span><select id="t-group">' + groupOpts + '</select></label>' +
      '<div class="bar"><button class="btn small" data-act="t-apply">Név és csoport mentése</button>' +
      '<button class="btn small icon" data-act="t-up" aria-label="Témakör feljebb">↑</button><button class="btn small icon" data-act="t-down" aria-label="Témakör lejjebb">↓</button></div>' +
      '<p class="muted">Belső kulcs: <code>' + esc(t.key) + '</code> · fájl: <code>' + esc(t.file) + '</code></p>' +
      '<div class="bar"><button class="btn small" data-act="t-merge">Beolvasztás másik témakörbe altémaként</button>' +
      '<button class="btn small danger" data-act="t-del">Témakör törlése</button></div></details>' +
      '<details class="card"' + (t.subs.length ? ' open' : '') + '><summary>Altémák (' + t.subs.length + ')</summary>' +
      (t.subs.length ? '<ul class="list">' + subsList + '</ul>' : '<p class="muted">Altémákkal a témakör kérdései a kvízben külön is választhatók. Ami egyik altémába sem tartozik, az „Egyéb” lesz.</p>') +
      '<button class="btn small" data-act="s-new">+ Új altéma</button></details>' +
      '<div class="bar"><input type="search" id="q-search" class="grow" placeholder="Keresés a kérdésekben" value="' + esc(filter.text) + '" style="flex:1">' +
      (t.subs.length ? '<select id="q-sub" style="width:auto">' + subOpts + '</select>' : '') + '</div>' +
      '<div class="bar"><span class="muted grow">' + shown.length + ' / ' + arr.length + ' kérdés</span>' +
      (shown.length ? '<button class="btn small" data-act="pick-all">' + (shown.every(function (q) { return picked.has(q.id); }) ? 'Kijelölés törlése' : 'Mind kijelölése') + '</button>' : '') + '</div>' +
      '<ul class="list">' + list + '</ul>' +
      (picked.size ? '<div class="bulk"><div class="bar"><span class="grow">' + picked.size + ' kijelölve</span>' +
        '<button class="btn" data-act="b-move">Áthelyezés…</button><button class="btn danger" data-act="b-del">Törlés</button></div></div>' : '');
  }

  // Kérdésszerkesztő. view: { name: 'edit', id } vagy { name: 'edit', isNew: true, key }
  function renderEdit() {
    var f = view.isNew ? null : findQ(view.id);
    if (!view.isNew && !f) return go({ name: 'home' });
    var t = f ? f.t : topicByKey(view.key);
    var q = view.draft || (view.draft = f ? JSON.parse(JSON.stringify(f.q)) : { question: '', options: ['', '', '', ''], correct: 0, explanation: '' });
    if (!view.target) view.target = { key: t.key, sub: q.sub || '' };
    var tt = topicByKey(view.target.key) || t;
    var topicOpts = S.catalog.topics.map(function (x) { return '<option value="' + esc(x.key) + '"' + (x === tt ? ' selected' : '') + '>' + esc(x.group + ' › ' + x.name) + '</option>'; }).join('');
    var subOpts = '<option value="">– nincs –</option>' + tt.subs.map(function (s) { return '<option value="' + esc(s.key) + '"' + (view.target.sub === s.key ? ' selected' : '') + '>' + esc(s.name) + '</option>'; }).join('');
    var opts = q.options.map(function (o, i) {
      return '<div class="opt-row"><input type="radio" name="correct" value="' + i + '"' + (q.correct === i ? ' checked' : '') + ' aria-label="' + (i + 1) + '. a helyes">' +
        '<input type="text" data-opt="' + i + '" value="' + esc(o) + '" placeholder="' + (i + 1) + '. válasz">' +
        (q.options.length > 2 ? '<button class="btn small icon" data-act="opt-del" data-i="' + i + '" aria-label="Válasz törlése">×</button>' : '') + '</div>';
    }).join('');
    var img = q.image_url || q.image_file || q.logo_path || '';
    var imgSrc = q.image_url || (S.uploads[img] ? 'data:image/*;base64,' + S.uploads[img].b64 : img ? 'https://raw.githubusercontent.com/' + cfg.owner + '/' + cfg.repo + '/' + cfg.branch + '/' + encPath(img) : '');
    root.innerHTML = topBar(tt.name + ' › ' + (view.isNew ? 'új kérdés' : 'szerkesztés'), true) +
      '<form id="qform" class="card" novalidate>' +
      '<label class="field"><span>Kérdés</span><textarea id="f-q" required>' + esc(q.question) + '</textarea></label>' +
      '<div class="field"><span>Válaszok – jelöld a helyeset</span>' + opts + '</div>' +
      (q.options.length < MAX_OPTS ? '<button class="btn small" type="button" data-act="opt-add">+ Válasz</button>' : '') +
      '<label class="field"><span>Magyarázat (a válasz után jelenik meg)</span><textarea id="f-e">' + esc(q.explanation || '') + '</textarea></label>' +
      '<label class="field"><span>Témakör</span><select id="f-topic">' + topicOpts + '</select></label>' +
      '<label class="field"><span>Altéma</span><select id="f-sub">' + subOpts + '</select></label>' +
      '<label class="field"><span>Nehézség</span><select id="f-diff">' + ['', 'könnyű', 'közepes', 'nehéz'].map(function (d) {
        return '<option value="' + d + '"' + ((q.difficulty || '') === d ? ' selected' : '') + '>' + (d || '– nincs besorolva –') + '</option>';
      }).join('') + '</select></label>' +
      '<details' + (q.audio_file || img || q.accept ? ' open' : '') + '><summary>Média és egyebek</summary><div class="card" style="background:none">' +
      '<label class="field"><span>Hangfájl (útvonal)</span><input type="text" id="f-audio" value="' + esc(q.audio_file || '') + '"></label>' +
      '<label class="field"><span>Hang feltöltése</span><input type="file" id="up-audio" accept="audio/*"></label>' +
      '<label class="field"><span>Dalcím / műcím (felirat)</span><input type="text" id="f-song" value="' + esc(q.song_title || '') + '"></label>' +
      '<label class="field"><span>Kép (útvonal a repóban)</span><input type="text" id="f-img" value="' + esc(q.image_file || q.logo_path || '') + '"></label>' +
      '<label class="field"><span>Kép feltöltése</span><input type="file" id="up-img" accept="image/*"></label>' +
      '<label class="field"><span>Kép webcíme (helyette)</span><input type="url" id="f-url" value="' + esc(q.image_url || '') + '"></label>' +
      (imgSrc ? '<img class="preview" src="' + esc(imgSrc) + '" alt="Előnézet" onerror="this.hidden=true">' : '') +
      '<label class="field"><span>Kép forrása / licence</span><input type="text" id="f-cr" value="' + esc(q.credit || '') + '"></label>' +
      '<label class="field"><span>Forrás linkje</span><input type="url" id="f-cru" value="' + esc(q.credit_url || '') + '"></label>' +
      '<label class="field"><span>Beírós módban elfogadott más alakok (soronként)</span><textarea id="f-acc">' + esc((q.accept || []).join('\n')) + '</textarea></label>' +
      '</div></details>' +
      '<p class="err" id="f-err" role="alert"></p>' +
      '<div class="bar"><button class="btn primary" type="submit">' + (view.isNew ? 'Hozzáadás' : 'Kész') + '</button>' +
      '<button class="btn" type="button" data-act="back">Mégse</button><span class="grow"></span>' +
      (view.isNew ? '' : '<button class="btn danger" type="button" data-act="q-del">Törlés</button>') + '</div>' +
      (view.isNew ? '' : '<p class="muted">Azonosító: <code>' + esc(q.id) + '</code></p>') + '</form>';
  }

  // A szerkesztő mezőit visszaírja a piszkozatba (újrarajzolás előtt, hogy semmi ne vesszen el).
  function readForm() {
    var q = view.draft, v = function (id) { var el = document.getElementById(id); return el ? el.value : ''; };
    q.question = v('f-q');
    q.explanation = v('f-e');
    var ins = root.querySelectorAll('[data-opt]');
    for (var i = 0; i < ins.length; i++) q.options[Number(ins[i].getAttribute('data-opt'))] = ins[i].value;
    var c = root.querySelector('input[name=correct]:checked');
    if (c) q.correct = Number(c.value);
    view.target = { key: v('f-topic') || view.target.key, sub: v('f-sub') };
    setOrDel(q, 'difficulty', v('f-diff'));
    setOrDel(q, 'audio_file', v('f-audio').trim());
    setOrDel(q, 'song_title', v('f-song').trim());
    var img = v('f-img').trim();
    if (q.logo_path !== undefined && !q.image_file) { setOrDel(q, 'logo_path', img); } else { setOrDel(q, 'image_file', img); delete q.logo_path; }
    setOrDel(q, 'image_url', v('f-url').trim());
    setOrDel(q, 'credit', v('f-cr').trim());
    setOrDel(q, 'credit_url', v('f-cru').trim());
    var acc = v('f-acc').split('\n').map(function (s) { return s.trim(); }).filter(Boolean);
    if (acc.length) q.accept = acc; else delete q.accept;
  }
  function setOrDel(o, k, v) { if (v) o[k] = v; else delete o[k]; }

  function commitEdit() {
    readForm();
    var q = view.draft, err = '';
    q.question = q.question.trim();
    q.options = q.options.map(function (o) { return o.trim(); });
    q.explanation = (q.explanation || '').trim();
    if (!q.question) err = 'A kérdés szövege üres.';
    else if (q.options.filter(Boolean).length < 2) err = 'Legalább két kitöltött válasz kell.';
    else if (!q.options[q.correct]) err = 'A helyesnek jelölt válasz üres.';
    else if (new Set(q.options.filter(Boolean)).size !== q.options.filter(Boolean).length) err = 'Két válasz egyforma.';
    if (err) { document.getElementById('f-err').textContent = err; return; }
    // Üres válaszhelyek kihagyása, a helyes index igazításával.
    var right = q.options[q.correct];
    q.options = q.options.filter(Boolean);
    q.correct = q.options.indexOf(right);
    var target = topicByKey(view.target.key);
    var sub = view.target.sub;
    if (view.isNew) {
      q.id = newId(target);
      q.topic = target.key;
      if (sub) q.sub = sub; else delete q.sub;
      var ordered = { id: q.id };
      Object.keys(q).forEach(function (k) { if (k !== 'id') ordered[k] = q[k]; });
      qs(target).push(ordered);
      touch(target);
      toast('Kérdés hozzáadva – a mentéssel kerül a repóba.');
      go({ name: 'edit', isNew: true, key: target.key, target: { key: target.key, sub: sub } });
      return;
    }
    var f = findQ(view.id);
    // A szerkesztett mezők felülírják az eredetit; a többi (pl. régió) megmarad.
    Object.keys(f.q).forEach(function (k) { if (!(k in q)) delete f.q[k]; });
    Object.keys(q).forEach(function (k) { f.q[k] = q[k]; });
    touch(f.t);
    moveQuestions([f.q.id], target, sub);
    var back = target.key;
    go({ name: 'topic', key: back });
  }

  function readUpload(input, kind) {
    var file = input.files && input.files[0];
    if (!file) return;
    if (file.size > UPLOAD_MAX) { toast('A fájl túl nagy (legfeljebb 25 MB).'); input.value = ''; return; }
    var t = topicByKey(view.target.key);
    var clean = file.name.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\w.\- ]+/g, '').replace(/\s+/g, '_');
    var path = (kind === 'audio' ? 'audio_files/uploads/' : 'data/uploads/') + slug(t.key) + '/' + clean;
    var rd = new FileReader();
    rd.onload = function () {
      readForm();
      S.uploads[path] = { b64: String(rd.result).split(',')[1], size: file.size };
      if (kind === 'audio') view.draft.audio_file = path;
      else { view.draft.image_file = path; delete view.draft.logo_path; delete view.draft.image_url; }
      renderEdit();
      toast('Feltöltésre vár: ' + path + ' (a mentéssel kerül a repóba).');
    };
    rd.readAsDataURL(file);
  }

  /* ---------- párbeszédablakok ---------- */
  function ask(title, value) { var v = prompt(title, value || ''); return v === null ? null : v.trim(); }

  // Célválasztó: témakör + altéma (vagy új altéma). cb(target, subKey)
  function pickTarget(title, current, cb, opts) {
    opts = opts || {};
    var box = document.createElement('div');
    box.className = 'dialog';
    var cur = current || S.catalog.topics[0];
    function draw() {
      box.innerHTML = '<div class="card" role="dialog" aria-modal="true" aria-label="' + esc(title) + '"><h2>' + esc(title) + '</h2>' +
        '<label class="field"><span>Témakör</span><select id="d-topic">' + S.catalog.topics.map(function (x) {
          return '<option value="' + esc(x.key) + '"' + (x === cur ? ' selected' : '') + '>' + esc(x.group + ' › ' + x.name) + '</option>';
        }).join('') + (opts.allowNew ? '<option value="__new__">+ Új témakör…</option>' : '') + '</select></label>' +
        (opts.noSub ? '' : '<label class="field"><span>Altéma</span><select id="d-sub"><option value="">– nincs –</option>' + cur.subs.map(function (s) {
          return '<option value="' + esc(s.key) + '">' + esc(s.name) + '</option>';
        }).join('') + '<option value="__new__">+ Új altéma…</option></select></label>') +
        '<div class="bar"><button class="btn primary" data-d="ok">Mehet</button><button class="btn" data-d="cancel">Mégse</button></div></div>';
    }
    draw();
    box.addEventListener('change', function (ev) {
      if (ev.target.id !== 'd-topic') return;
      if (ev.target.value === '__new__') {
        var name = ask('Az új témakör neve:');
        if (!name) { ev.target.value = cur.key; return; }
        cur = addTopic(name, cur.group, cur);
      } else cur = topicByKey(ev.target.value);
      draw();
    });
    box.addEventListener('click', function (ev) {
      var b = ev.target.closest('[data-d]');
      if (!b && ev.target !== box) return;
      if (!b || b.getAttribute('data-d') === 'cancel') { box.remove(); render(); return; }
      var subSel = box.querySelector('#d-sub'), sub = subSel ? subSel.value : '';
      if (sub === '__new__') {
        var sn = ask('Az új altéma neve:');
        if (!sn) return;
        sub = uniqueSubKey(cur, sn);
        cur.subs.push({ key: sub, name: sn });
        touchCatalog();
      }
      box.remove();
      cb(cur, sub);
    });
    document.body.appendChild(box);
    box.querySelector('select').focus();
  }

  /* ---------- mentés ---------- */
  function save() {
    var list = changes();
    if (!list.length) return toast('Nincs mentenivaló.');
    var msg = ask('Commit-üzenet (' + list.length + ' fájl):', 'Kérdésbank szerkesztése az adminból');
    if (msg === null) return;
    msg = msg || 'Kérdésbank szerkesztése az adminból';
    toast('Mentés…', 60000);
    var head, tree, fresh = {};
    headSha().then(function (h) {
      head = h;
      if (h === S.base) return null;
      // Időközben más is módosított: csak akkor mehet, ha a mi fájljainkhoz nem nyúlt.
      return quizShas(h).then(function (now) {
        var clash = list.filter(function (c) { return c.path.indexOf(DIR + '/') === 0 && now[c.path] !== S.shas[c.path]; });
        if (clash.length) throw new Error('Időközben valaki más is módosította ezeket: ' + clash.map(function (c) { return c.path; }).join(', ') + '. Töltsd újra az oldalt (a piszkozat megmarad), és ellenőrizd.');
      });
    }).then(function () {
      return api('/git/commits/' + head);
    }).then(function (c) {
      tree = c.tree.sha;
      return Promise.all(list.map(function (ch) {
        if (ch.del) return { path: ch.path, mode: '100644', type: 'blob', sha: null };
        var body = ch.b64 ? { content: ch.b64, encoding: 'base64' } : { content: utf8b64(ch.text), encoding: 'base64' };
        return api('/git/blobs', { method: 'POST', body: body }).then(function (b) {
          if (ch.text !== undefined) fresh[ch.path] = { text: ch.text, sha: b.sha };
          return { path: ch.path, mode: '100644', type: 'blob', sha: b.sha };
        });
      }));
    }).then(function (entries) {
      return api('/git/trees', { method: 'POST', body: { base_tree: tree, tree: entries } });
    }).then(function (t) {
      return api('/git/commits', { method: 'POST', body: { message: msg, tree: t.sha, parents: [head] } });
    }).then(function (c) {
      return api('/git/refs/heads/' + encodeURIComponent(cfg.branch), { method: 'PATCH', body: { sha: c.sha } }).then(function () { return c; });
    }).then(function (c) {
      S.base = c.sha;
      Object.keys(fresh).forEach(function (p) { S.orig[p] = fresh[p].text; S.shas[p] = fresh[p].sha; });
      S.deleted.forEach(function (p) { delete S.orig[p]; delete S.shas[p]; });
      S.dirty.clear(); S.deleted.clear(); S.uploads = {};
      store('draft', null);
      render();
      toast('Elmentve (' + c.sha.slice(0, 7) + '). A kvíz oldal kb. 5 perc múlva frissül.', 7000);
    }).catch(function (e) {
      toast('A mentés nem sikerült: ' + e.message, 12000);
    });
  }

  /* ---------- események ---------- */
  root.addEventListener('submit', function (ev) {
    ev.preventDefault();
    if (ev.target.id === 'login') {
      cfg = { token: document.getElementById('tok').value.trim(), owner: document.getElementById('own').value.trim() || DEFAULT.owner,
        repo: document.getElementById('rep').value.trim() || DEFAULT.repo, branch: document.getElementById('br').value.trim() || DEFAULT.branch };
      api('').then(function (r) {
        if (!r.permissions || !r.permissions.push) throw new Error('A tokennel nem lehet írni a repóba (Contents: Read and write kell).');
        store('cfg', cfg);
        return loadAll();
      }).then(function () { go({ name: 'home' }); }).catch(function (e) {
        var tried = cfg;
        cfg = null;
        renderLogin(e.status === 401 ? 'Érvénytelen token.' : e.message, tried);
      });
      return;
    }
    if (ev.target.id === 'qform') commitEdit();
  });

  root.addEventListener('change', function (ev) {
    var el = ev.target;
    if (el.hasAttribute('data-pick')) {
      var id = el.getAttribute('data-pick');
      if (el.checked) picked.add(id); else picked.delete(id);
      return render();
    }
    if (el.id === 'q-sub') { filter.sub = el.value; return render(); }
    if (el.id === 'f-topic') { readForm(); view.target = { key: el.value, sub: '' }; return renderEdit(); }
    if (el.id === 'up-audio') return readUpload(el, 'audio');
    if (el.id === 'up-img') return readUpload(el, 'image');
  });

  root.addEventListener('input', function (ev) {
    if (ev.target.id === 'q-search') {
      filter.text = ev.target.value;
      var pos = ev.target.selectionStart;
      render();
      var s = document.getElementById('q-search');
      s.focus(); s.setSelectionRange(pos, pos);
    }
  });

  root.addEventListener('click', function (ev) {
    var b = ev.target.closest('[data-act]');
    if (!b) return;
    var act = b.getAttribute('data-act'), i = Number(b.getAttribute('data-i'));
    var t = view.name === 'topic' ? topicByKey(view.key) : null;
    var groups = S && S.catalog.groups;
    switch (act) {
      case 'save': return save();
      case 'discard':
        if (!confirm('Minden mentetlen változás elvész. Biztos?')) return;
        store('draft', null);
        return loadAll().then(function () { go({ name: 'home' }); });
      case 'logout':
        if (changes().length && !confirm('Mentetlen változásaid vannak (a piszkozat megmarad ebben a böngészőben). Kilépsz?')) return;
        store('cfg', null); cfg = null; S = null; return render();
      case 'back':
        if (view.name === 'edit') { var bk = view.isNew ? view.key : (findQ(view.id) || {}).t; return go(bk ? { name: 'topic', key: typeof bk === 'string' ? bk : bk.key } : { name: 'home' }); }
        return go({ name: 'home' });
      case 'open': filter = { sub: '*', text: '' }; return go({ name: 'topic', key: b.getAttribute('data-key') });

      // csoportok
      case 'g-new': {
        var gn = ask('Az új csoport neve:');
        if (!gn) return;
        if (groups.indexOf(gn) >= 0) return toast('Ilyen csoport már van.');
        groups.push(gn); touchCatalog(); return render();
      }
      case 'g-ren': {
        var old = groups[i], nn = ask('A csoport új neve:', old);
        if (!nn || nn === old) return;
        if (groups.indexOf(nn) >= 0) return toast('Ilyen csoport már van.');
        groups[i] = nn;
        S.catalog.topics.forEach(function (x) { if (x.group === old) x.group = nn; });
        touchCatalog(); return render();
      }
      case 'g-up': case 'g-down': if (move(groups, i, act === 'g-up' ? -1 : 1)) { touchCatalog(); render(); } return;
      case 'g-del': groups.splice(i, 1); touchCatalog(); return render();

      // témakörök
      case 't-new': {
        var tn = ask('Az új témakör neve:');
        if (!tn) return;
        var g = b.getAttribute('data-group');
        var lastInGroup = S.catalog.topics.filter(function (x) { return x.group === g; }).pop();
        var nt = addTopic(tn, g, lastInGroup);
        return go({ name: 'topic', key: nt.key });
      }
      case 't-apply': {
        var name = document.getElementById('t-name').value.trim();
        if (!name) return toast('A név nem lehet üres.');
        t.name = name; t.group = document.getElementById('t-group').value;
        touchCatalog(); toast('Témakör frissítve.'); return render();
      }
      case 't-up': case 't-down': {
        // A csoporton belüli szomszéddal cserél.
        var same = S.catalog.topics.filter(function (x) { return x.group === t.group; }), k = same.indexOf(t);
        var other = same[k + (act === 't-up' ? -1 : 1)];
        if (!other) return;
        var all = S.catalog.topics, a1 = all.indexOf(t), a2 = all.indexOf(other);
        all[a1] = other; all[a2] = t; touchCatalog(); toast('Áthelyezve.'); return render();
      }
      case 't-del':
        if (qs(t).length) return toast('Csak üres témakör törölhető: előbb helyezd át vagy töröld a kérdéseit.');
        if (!confirm('Törlöd a(z) „' + t.name + '” témakört?')) return;
        removeTopic(t); return go({ name: 'home' });
      case 't-merge':
        return pickTarget('„' + t.name + '” beolvasztása – melyik témakör altémája legyen?', S.catalog.topics.filter(function (x) { return x !== t; })[0], function (target) {
          if (target === t) return toast('Önmagába nem olvasztható.');
          var key = uniqueSubKey(target, t.name);
          target.subs.push({ key: key, name: t.name });
          // A beolvasztott témakör saját altémái a cél témakörben „Témakör – altéma” névvel jönnek létre.
          var map = {};
          t.subs.forEach(function (s) { var k2 = uniqueSubKey(target, t.name + ' ' + s.name); target.subs.push({ key: k2, name: t.name + ' – ' + s.name }); map[s.key] = k2; });
          qs(t).slice().forEach(function (q) { moveQuestions([q.id], target, map[q.sub] || key); });
          removeTopic(t);
          toast('Beolvasztva: ' + target.name + ' › ' + t.name);
          go({ name: 'topic', key: target.key });
        }, { noSub: true });

      // altémák
      case 's-new': {
        var sn = ask('Az új altéma neve:');
        if (!sn) return;
        t.subs.push({ key: uniqueSubKey(t, sn), name: sn }); touchCatalog(); return render();
      }
      case 's-ren': {
        var sr = ask('Az altéma új neve:', t.subs[i].name);
        if (!sr) return;
        t.subs[i].name = sr; touchCatalog(); return render();
      }
      case 's-up': case 's-down': if (move(t.subs, i, act === 's-up' ? -1 : 1)) { touchCatalog(); render(); } return;
      case 's-del': {
        var sd = t.subs[i], cnt = qs(t).filter(function (q) { return q.sub === sd.key; }).length;
        if (!confirm('Törlöd a(z) „' + sd.name + '” altémát?' + (cnt ? ' A ' + cnt + ' kérdése a témakörben marad, altéma nélkül.' : ''))) return;
        qs(t).forEach(function (q) { if (q.sub === sd.key) delete q.sub; });
        t.subs.splice(i, 1);
        if (filter.sub === sd.key) filter.sub = '*';
        touch(t); touchCatalog(); return render();
      }
      case 's-promote': {
        var sp = t.subs[i];
        if (!confirm('A(z) „' + sp.name + '” altéma önálló témakör lesz a(z) ' + t.group + ' csoportban, a kérdéseivel együtt.')) return;
        var np = addTopic(sp.name, t.group, t);
        moveQuestions(qs(t).filter(function (q) { return q.sub === sp.key; }).map(function (q) { return q.id; }), np, '');
        t.subs.splice(i, 1);
        touchCatalog();
        return go({ name: 'topic', key: np.key });
      }

      // kérdések
      case 'q-new': return go({ name: 'edit', isNew: true, key: t.key, target: { key: t.key, sub: filter.sub !== '*' ? filter.sub : '' } });
      case 'edit': return go({ name: 'edit', id: b.getAttribute('data-id') });
      case 'pick-all': {
        var vis = root.querySelectorAll('[data-pick]'), allOn = true;
        for (var x = 0; x < vis.length; x++) if (!picked.has(vis[x].getAttribute('data-pick'))) allOn = false;
        for (var y = 0; y < vis.length; y++) { var pid = vis[y].getAttribute('data-pick'); if (allOn) picked.delete(pid); else picked.add(pid); }
        return render();
      }
      case 'b-move':
        return pickTarget(picked.size + ' kérdés áthelyezése', t, function (target, sub) {
          moveQuestions(Array.from(picked), target, sub);
          toast(picked.size + ' kérdés áthelyezve: ' + target.name + (sub ? ' › ' + subName(target, sub) : ''));
          picked.clear(); render();
        }, { allowNew: true });
      case 'b-del':
        if (!confirm(picked.size + ' kérdést törölsz. Biztos?')) return;
        picked.forEach(function (id) { var f = findQ(id); if (f) { qs(f.t).splice(f.i, 1); touch(f.t); } });
        toast(picked.size + ' kérdés törölve.'); picked.clear(); return render();
      case 'q-del': {
        var fq = findQ(view.id);
        if (!fq || !confirm('Törlöd ezt a kérdést?')) return;
        qs(fq.t).splice(fq.i, 1); touch(fq.t);
        return go({ name: 'topic', key: fq.t.key });
      }
      case 'opt-add': readForm(); view.draft.options.push(''); return renderEdit();
      case 'opt-del':
        readForm();
        view.draft.options.splice(i, 1);
        if (view.draft.correct === i) view.draft.correct = 0; else if (view.draft.correct > i) view.draft.correct--;
        return renderEdit();
    }
  });

  window.addEventListener('beforeunload', function (ev) {
    if (S && changes().length) { ev.preventDefault(); ev.returnValue = ''; }
  });

  /* ---------- indulás ---------- */
  if (cfg && cfg.token) {
    loadAll().then(function () { render(); }).catch(function (e) {
      if (e.status === 401) { store('cfg', null); cfg = null; return renderLogin('A token lejárt vagy érvénytelen.'); }
      root.innerHTML = '<p class="err">Nem sikerült betölteni: ' + esc(e.message) + '</p><button class="btn" onclick="location.reload()">Újra</button>';
    });
  } else render();
})();
