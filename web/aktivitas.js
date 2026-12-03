/* Csabagyöngye – aktivitás (admin). A játék által a Supabase-be küldött bejegyzéseket mutatja
   (stats.js, supabase/setup.sql). Olvasni csak bejelentkezve lehet: a belépés a Supabase-ben
   létrehozott admin felhasználó e-mail-címével és jelszavával történik. */
(function () {
  'use strict';

  var CFG = window.CG_STATS || {};
  var BASE = (CFG.url || '').replace(/\/+$/, '');
  var root = document.getElementById('adm');
  var MODES = { kviz: 'Kvíz', kviz_beiros: 'Kvíz · 3. blokk', np: '9+1', ov: 'Összeolvasva' };
  var PERIODS = [['7', '7 nap'], ['30', '30 nap'], ['90', '90 nap'], ['all', 'Mind']];
  var st = { period: load('period', '30'), who: '*', rows: null, qtext: null };

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function store(k, v) { try { if (v === null) localStorage.removeItem('cgs.' + k); else localStorage.setItem('cgs.' + k, JSON.stringify(v)); } catch (e) { /* nem baj */ } }
  function load(k, d) { try { var v = localStorage.getItem('cgs.' + k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } }
  function pct(ok, n) { return n ? Math.round(100 * ok / n) : 0; }
  function pad2(n) { return n < 10 ? '0' + n : String(n); }
  function day(d) { return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()); }
  function when(iso) {
    var d = new Date(iso);
    return d.getFullYear() + '. ' + pad2(d.getMonth() + 1) + '. ' + pad2(d.getDate()) + '. ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes());
  }
  function ipStr(ip) { return String(ip || '').replace(/\/(32|128)$/, ''); }
  function cut(s, n) { s = String(s); return s.length > n ? s.slice(0, n - 1).replace(/\s+\S*$/, '') + '…' : s; }
  function dur(s) { if (s == null) return ''; s = Math.round(s); return s < 60 ? s + ' mp' : Math.floor(s / 60) + ' p ' + pad2(s % 60) + ' mp'; }

  /* ---------- Supabase: belépés és lekérdezés ---------- */
  function auth(body, grant) {
    return fetch(BASE + '/auth/v1/token?grant_type=' + grant, {
      method: 'POST', headers: { 'apikey': CFG.key, 'Content-Type': 'application/json' }, body: JSON.stringify(body)
    }).then(function (r) {
      return r.json().then(function (j) {
        if (!r.ok) throw new Error(j.error_description || j.msg || j.message || ('HTTP ' + r.status));
        var s = { token: j.access_token, refresh: j.refresh_token, exp: Date.now() + (j.expires_in - 60) * 1000, email: (j.user || {}).email };
        store('session', s);
        return s;
      });
    });
  }
  function session() {
    var s = load('session', null);
    if (!s) return Promise.resolve(null);
    if (s.exp > Date.now()) return Promise.resolve(s);
    return auth({ refresh_token: s.refresh }, 'refresh_token').catch(function () { store('session', null); return null; });
  }
  function fetchRows(s) {
    var since = st.period === 'all' ? null : new Date(Date.now() - Number(st.period) * 86400000).toISOString();
    var out = [], PAGE = 1000;
    function page(from) {
      var q = '/rest/v1/events?select=*&order=created_at.desc' + (since ? '&created_at=gte.' + encodeURIComponent(since) : '');
      return fetch(BASE + q, {
        headers: { 'apikey': CFG.key, 'Authorization': 'Bearer ' + s.token, 'Range-Unit': 'items', 'Range': from + '-' + (from + PAGE - 1) }
      }).then(function (r) {
        if (r.status === 401) { store('session', null); throw new Error('A belépés lejárt, lépj be újra.'); }
        if (!r.ok) return r.text().then(function (t) { throw new Error('Lekérdezési hiba: ' + t); });
        return r.json();
      }).then(function (rows) {
        out = out.concat(rows);
        return rows.length === PAGE && out.length < 50000 ? page(from + PAGE) : out;
      });
    }
    return page(0);
  }
  // A hibás kérdések szövege: a kvíznél a kérdésbankból, a 9+1-nél és az Összeolvasvánál a játékból.
  function loadTexts() {
    if (st.qtext) return Promise.resolve(st.qtext);
    var m = {};
    return Promise.all([
      fetch('data/questions.json').then(function (r) { return r.json(); }).then(function (d) {
        d.questions.forEach(function (q) { m[q.id] = q.q; });
      }).catch(function () {}),
      fetch('data/kilenc_plusz_egy.json').then(function (r) { return r.json(); }).then(function (d) {
        d.games.forEach(function (g) {
          var items = g.closer ? g.items.concat([g.closer]) : g.items;
          items.forEach(function (it, i) {
            var lab = g.closer && i === g.items.length ? '+1' : pad2(i + 1);
            m[g.id + '/' + lab] = (g.word ? g.word + ' · ' : '') + it.q;
          });
          m['game:' + g.id] = g.word || g.title || g.id;
        });
      }).catch(function () {})
    ]).then(function () { st.qtext = m; return m; });
  }

  /* ---------- nézetek ---------- */
  function who(r) { return r.nick ? 'n:' + r.nick.trim().toLowerCase() : 'd:' + r.device; }
  function whoName(r) { return r.nick ? r.nick.trim() : 'Névtelen · ' + String(r.device).slice(0, 4); }

  function renderSetup() {
    root.innerHTML = '<div class="bar"><h1 class="disp grow">Aktivitás</h1><a href="admin.html">Admin</a></div>' +
      '<section class="card"><p>Az aktivitásnapló még nincs beállítva: a <b>web/stats-config.js</b> fájlban üres a Supabase címe vagy kulcsa. ' +
      'A beállítás lépései a repó <b>supabase/README.md</b> fájljában vannak.</p></section>';
  }
  function renderLogin(msg) {
    root.innerHTML = '<div class="bar"><h1 class="disp grow">Aktivitás</h1><a href="admin.html">Admin</a></div>' +
      '<form class="card" id="login"><p>Belépés a Supabase-ben létrehozott admin felhasználóval.</p>' +
      '<label class="field"><span>E-mail</span><input type="text" id="em" autocomplete="username" inputmode="email" required></label>' +
      '<label class="field"><span>Jelszó</span><input type="password" id="pw" autocomplete="current-password" required></label>' +
      (msg ? '<p class="err">' + esc(msg) + '</p>' : '') +
      '<div class="bar"><button class="btn primary" type="submit">Belépés</button></div></form>';
  }
  function renderLoading() { root.innerHTML = '<p class="loading">Betöltés…</p>'; }

  function aggregate(rows) {
    var players = {}, modes = {}, days = {}, wrong = {}, okSum = 0, nSum = 0;
    rows.forEach(function (r) {
      var k = who(r), p = players[k];
      if (!p) p = players[k] = { name: whoName(r), named: !!r.nick, games: 0, ok: 0, n: 0, last: r.created_at, first: r.created_at, modes: {}, devices: {} };
      if (r.ip && !p.ip) p.ip = ipStr(r.ip);
      p.games++; p.ok += r.ok; p.n += r.n; p.modes[r.mode] = (p.modes[r.mode] || 0) + 1; p.devices[r.device] = 1;
      if (r.created_at > p.last) p.last = r.created_at;
      if (r.created_at < p.first) p.first = r.created_at;
      var m = modes[r.mode] || (modes[r.mode] = { games: 0, ok: 0, n: 0 });
      m.games++; m.ok += r.ok; m.n += r.n;
      var d = day(new Date(r.created_at));
      days[d] = (days[d] || 0) + 1;
      (r.wrong || []).forEach(function (id) { wrong[id] = (wrong[id] || 0) + 1; });
      okSum += r.ok; nSum += r.n;
    });
    return { players: players, modes: modes, days: days, wrong: wrong, pct: pct(okSum, nSum) };
  }

  function daysHTML(days) {
    var n = st.period === 'all' ? Math.min(90, Math.max(7, Object.keys(days).length ? Math.ceil((Date.now() - new Date(Object.keys(days).sort()[0]).getTime()) / 86400000) + 1 : 7)) : Number(st.period);
    var list = [], max = 1;
    for (var i = n - 1; i >= 0; i--) {
      var d = day(new Date(Date.now() - i * 86400000)), c = days[d] || 0;
      list.push([d, c]); if (c > max) max = c;
    }
    return '<div class="days" role="img" aria-label="Játékok naponta">' + list.map(function (x) {
      return '<i title="' + x[0] + ': ' + x[1] + ' játék" style="height:' + (x[1] ? Math.max(6, Math.round(100 * x[1] / max)) : 2) + '%"></i>';
    }).join('') + '</div><div class="bar muted"><span class="grow">' + list[0][0] + '</span><span>ma</span></div>';
  }

  function render() {
    var all = st.rows, rows = st.who === '*' ? all : all.filter(function (r) { return who(r) === st.who; });
    var A = aggregate(all), F = st.who === '*' ? A : aggregate(rows);
    var plist = Object.keys(A.players).map(function (k) { var p = A.players[k]; p.key = k; return p; })
      .sort(function (a, b) { return b.last < a.last ? -1 : 1; });
    var tx = st.qtext || {};
    var periodBtns = PERIODS.map(function (p) {
      return '<button class="btn small' + (st.period === p[0] ? ' primary' : '') + '" data-period="' + p[0] + '">' + p[1] + '</button>';
    }).join('');
    var whoSel = '<select id="who"><option value="*">Mindenki (' + plist.length + ')</option>' + plist.map(function (p) {
      return '<option value="' + esc(p.key) + '"' + (st.who === p.key ? ' selected' : '') + '>' + esc(p.name) + ' (' + p.games + ')</option>';
    }).join('') + '</select>';
    var named = plist.filter(function (p) { return p.named; }).length;
    var summary = '<div class="kpis">' +
      '<div><b class="disp">' + rows.length + '</b><span>játék</span></div>' +
      (st.who === '*' ? '<div><b class="disp">' + plist.length + '</b><span>játékos · ' + named + ' becenévvel</span></div>' : '') +
      '<div><b class="disp">' + F.pct + '%</b><span>helyes válasz</span></div></div>';
    var modeRows = Object.keys(MODES).filter(function (m) { return F.modes[m]; }).map(function (m) {
      var x = F.modes[m];
      return '<tr><td>' + MODES[m] + '</td><td class="num">' + x.games + '</td><td class="num">' + pct(x.ok, x.n) + '%</td></tr>';
    }).join('');
    var players = st.who !== '*' ? '' : '<section class="card"><h2>Játékosok</h2><table class="tbl"><thead><tr><th>Név</th><th class="num">Játék</th><th class="num">Helyes</th><th>Utoljára</th><th>IP</th></tr></thead><tbody>' +
      plist.map(function (p) {
        return '<tr><td><button class="link" data-who="' + esc(p.key) + '">' + esc(p.name) + '</button></td><td class="num">' + p.games + '</td><td class="num">' + pct(p.ok, p.n) + '%</td><td>' + when(p.last) + '</td><td class="ip">' + esc(p.ip || '') + '</td></tr>';
      }).join('') + '</tbody></table><p class="muted">Becenév nélkül eszközönként számol; ugyanaz a becenév több eszközről egy játékosnak számít.</p></section>';
    var wl = Object.keys(F.wrong).map(function (id) { return [id, F.wrong[id]]; }).sort(function (a, b) { return b[1] - a[1]; }).slice(0, 25);
    var wrong = '<section class="card"><h2>Legtöbbször elrontott kérdések</h2>' + (wl.length ? '<ol class="wl">' + wl.map(function (w) {
      return '<li><span class="cnt">' + w[1] + '×</span> ' + esc(cut(tx[w[0]] || w[0], 160)) + ' <span class="muted">' + esc(w[0]) + '</span></li>';
    }).join('') + '</ol>' : '<p class="muted">Nincs hibás válasz az időszakban.</p>') + '</section>';
    var recent = '<section class="card"><h2>Legutóbbi játékok</h2><ul class="list">' + rows.slice(0, 60).map(function (r) {
      var what = r.game ? (tx['game:' + r.game] || r.game) : (r.topics || []).join(', ');
      return '<li class="ev"><div class="bar"><b class="grow">' + esc(whoName(r)) + '</b><span class="chip">' + esc(MODES[r.mode] || r.mode) + '</span><b>' + r.ok + '/' + r.n + '</b></div>' +
        '<div class="muted">' + when(r.created_at) + (r.secs != null ? ' · ' + dur(r.secs) : '') + (r.ip ? ' · ' + esc(ipStr(r.ip)) : '') + (what ? ' · ' + esc(what) : '') + '</div></li>';
    }).join('') + '</ul>' + (rows.length > 60 ? '<p class="muted">Az utolsó 60 látszik a ' + rows.length + ' közül.</p>' : '') + '</section>';

    root.innerHTML =
      '<div class="top"><div class="bar"><span class="crumb grow">Csabagyöngye · Aktivitás</span><a href="admin.html">Admin</a>' +
      '<button class="btn small" id="reload">Frissítés</button><button class="btn small" id="logout">Kilépés</button></div></div>' +
      '<div class="bar"><h1 class="disp grow">Aktivitás</h1></div>' +
      '<div class="bar">' + periodBtns + '</div><div class="bar">' + whoSel + '</div>' +
      summary +
      (rows.length ? '<section class="card"><h2>Játékok naponta</h2>' + daysHTML(F.days) + '</section>' +
        '<section class="card"><h2>Játéktípusok</h2><table class="tbl"><thead><tr><th>Típus</th><th class="num">Játék</th><th class="num">Helyes</th></tr></thead><tbody>' + modeRows + '</tbody></table></section>' +
        players + wrong + recent
        : '<section class="card"><p class="muted">Ebben az időszakban még nincs játék.</p></section>');
  }

  function refresh() {
    renderLoading();
    return session().then(function (s) {
      if (!s) return renderLogin();
      return Promise.all([fetchRows(s), loadTexts()]).then(function (res) {
        st.rows = res[0];
        if (st.who !== '*' && !st.rows.some(function (r) { return who(r) === st.who; })) st.who = '*';
        render();
      });
    }).catch(function (e) { renderLogin(e.message); });
  }

  root.addEventListener('submit', function (ev) {
    if (ev.target.id !== 'login') return;
    ev.preventDefault();
    var em = document.getElementById('em').value.trim(), pw = document.getElementById('pw').value;
    renderLoading();
    auth({ email: em, password: pw }, 'password').then(refresh).catch(function (e) {
      renderLogin(/invalid/i.test(e.message) ? 'Hibás e-mail-cím vagy jelszó.' : e.message);
    });
  });
  root.addEventListener('click', function (ev) {
    var t = ev.target.closest('button');
    if (!t) return;
    if (t.id === 'reload') return refresh();
    if (t.id === 'logout') { store('session', null); return renderLogin(); }
    if (t.hasAttribute('data-period')) { st.period = t.getAttribute('data-period'); store('period', st.period); return refresh(); }
    if (t.hasAttribute('data-who')) { st.who = t.getAttribute('data-who'); render(); window.scrollTo(0, 0); }
  });
  root.addEventListener('change', function (ev) {
    if (ev.target.id === 'who') { st.who = ev.target.value; render(); }
  });

  try { document.documentElement.setAttribute('data-pal', JSON.parse(localStorage.getItem('cg.pal')) || 'green'); } catch (e) { /* alap */ }
  if (!BASE || !CFG.key) renderSetup(); else refresh();
})();
