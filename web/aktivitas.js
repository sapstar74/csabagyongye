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
  var WSORTS = [['n', 'Hibák száma'], ['cat', 'Kategória']];
  var st = { period: load('period', '30'), wsort: load('wsort', 'n') === 'cat' ? 'cat' : 'n', who: '*', rows: null, qtext: null, ipinfo: {}, lookup: null };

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
        if (!r.ok) {
          var err = new Error(j.error_description || j.msg || j.message || ('HTTP ' + r.status));
          err.status = r.status;
          throw err;
        }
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
    // Csak akkor léptet ki, ha a szerver tényleg elutasította a megújítást; hálózati vagy szerverhibánál
    // (nincs net, 429, 5xx) a belépés megmarad, és újra lehet próbálni.
    return auth({ refresh_token: s.refresh }, 'refresh_token').catch(function (e) {
      if (e.status === 400 || e.status === 401 || e.status === 403) { store('session', null); return null; }
      throw e;
    });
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
  // A hibás kérdések adatai { q: kérdés, a: helyes válasz, c: kategória, id }: a kvíznél a kérdésbankból,
  // a 9+1-nél a játékból. Az Összeolvasva kérdései a bankból valók, ezért annak az azonosítóját kapják.
  function loadTexts() {
    if (st.qtext) return Promise.resolve(st.qtext);
    var m = {};
    return Promise.all([
      fetch('data/questions.json').then(function (r) { return r.json(); }).then(function (d) {
        var names = {};
        d.topics.forEach(function (t) { names[t.key] = t.name; });
        d.questions.forEach(function (q) { m[q.id] = { q: q.q, a: q.o[q.c], c: names[q.t] || q.t, id: q.id }; });
      }).catch(function () {}),
      fetch('data/kilenc_plusz_egy.json').then(function (r) { return r.json(); }).then(function (d) {
        d.games.forEach(function (g) {
          var items = g.closer ? g.items.concat([g.closer]) : g.items;
          items.forEach(function (it, i) {
            var lab = g.closer && i === g.items.length ? '+1' : pad2(i + 1);
            m[g.id + '/' + lab] = { q: it.q, a: it.a[0], id: it.id || g.id + '/' + lab,
              c: it.id ? it.src : g.word ? 'Összeolvasva · a +1 kérdés' : '9+1 · ' + g.type };
          });
          m['game:' + g.id] = g.word || g.title || g.id;
        });
      }).catch(function () {})
    ]).then(function () { st.qtext = m; return m; });
  }

  /* ---------- IP-cím → hely és szolgáltató ----------
     Minden IP-címet egyszer kérdez le: a Supabase ip-lookup függvényén át az IPGeolocation.io-tól,
     tartalékként az ipwho.is-től (majd a freeipapi.com-tól). Az eredmény az ip_info táblába kerül,
     így a következő megnyitáskor már az adatbázisból jön. */
  function rest(s, path, opt) {
    opt = opt || {};
    var h = { 'apikey': CFG.key, 'Authorization': 'Bearer ' + s.token };
    if (opt.body) { h['Content-Type'] = 'application/json'; h['Prefer'] = 'resolution=merge-duplicates,return=minimal'; }
    return fetch(BASE + '/rest/v1/' + path, { method: opt.method || 'GET', headers: h, body: opt.body ? JSON.stringify(opt.body) : undefined })
      .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return opt.body ? null : r.json(); });
  }
  function loadIpInfo(s) {
    return rest(s, 'ip_info?select=*').then(function (rows) {
      rows.forEach(function (r) { st.ipinfo[ipStr(r.ip)] = r; });
    }).catch(function () { /* a tábla nélkül is működik */ });
  }
  function isPublicIp(ip) {
    return ip && !/^(10\.|127\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|169\.254\.|::1$|f[cd]|fe80)/i.test(ip);
  }
  function geoFetch(ip) {
    return fetch('https://ipwho.is/' + encodeURIComponent(ip)).then(function (r) { return r.json(); }).then(function (j) {
      if (!j || j.success === false) throw new Error((j && j.message) || 'ipwho.is hiba');
      var c = j.connection || {};
      return { country: j.country, country_code: j.country_code, region: j.region, city: j.city, isp: c.isp || null, org: c.org || null, source: 'ipwho.is' };
    }).catch(function () {
      return fetch('https://free.freeipapi.com/api/json/' + encodeURIComponent(ip)).then(function (r) {
        if (!r.ok) throw new Error('HTTP ' + r.status); return r.json();
      }).then(function (j) {
        return { country: j.countryName, country_code: j.countryCode, region: j.regionName, city: j.cityName,
          isp: j.asnOrganization || j.isp || null, org: null, source: 'freeipapi.com' };
      });
    });
  }
  // Elsőként a Supabase ip-lookup függvénye (IPGeolocation.io, titkos kulccsal), ami el is menti az
  // eredményt; ha nem érhető el vagy nincs kulcs, az ipwho.is közvetlenül a böngészőből.
  function serverLookup(s, ips) {
    return fetch(BASE + '/functions/v1/ip-lookup', {
      method: 'POST', headers: { 'apikey': CFG.key, 'Authorization': 'Bearer ' + s.token, 'Content-Type': 'application/json' },
      body: JSON.stringify({ ips: ips })
    }).then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); });
  }
  function lookupMissing(s) {
    var seen = {}, todo = [];
    st.rows.forEach(function (r) {
      var ip = ipStr(r.ip);
      if (isPublicIp(ip) && !st.ipinfo[ip] && !seen[ip]) { seen[ip] = 1; todo.push(ip); }
    });
    todo = todo.slice(0, 150);
    if (!todo.length) return;
    st.lookup = { done: 0, total: todo.length, failed: 0 };
    var timer = null, rest_ = [];
    function paint() { if (!timer) timer = setTimeout(function () { timer = null; render(); }, 400); }
    function batches(k) {
      if (k >= todo.length) return Promise.resolve();
      var part = todo.slice(k, k + 25);
      return serverLookup(s, part).then(function (res) {
        Object.keys(res.results || {}).forEach(function (ip) { st.ipinfo[ip] = res.results[ip]; st.lookup.done++; });
        rest_ = rest_.concat(res.failed || []);
      }).catch(function () { rest_ = rest_.concat(part); })
        .then(function () { paint(); return batches(k + 25); });
    }
    var i = 0;
    function fallback() {
      if (i >= rest_.length) { st.lookup = null; return render(); }
      var ip = rest_[i++];
      geoFetch(ip).then(function (g) {
        g.ip = ip; g.looked_up_at = new Date().toISOString();
        st.ipinfo[ip] = g;
        return rest(s, 'ip_info', { method: 'POST', body: [g] }).catch(function () { /* mentés nélkül is látszik */ });
      }).catch(function () { st.lookup.failed++; })
        .then(function () { st.lookup.done++; paint(); setTimeout(fallback, 250); });
    }
    batches(0).then(fallback);
  }
  function place(ip, withIsp) {
    var g = st.ipinfo[ipStr(ip)];
    if (!g) return '';
    var loc = [g.city, g.country].filter(Boolean).filter(function (x, k, a) { return a.indexOf(x) === k; }).join(', ');
    var isp = withIsp ? (g.isp || g.org || '') : '';
    return [loc, isp].filter(Boolean).join(' · ');
  }
  function ipCell(ip) {
    if (!ip) return '';
    var pl = place(ip, true);
    return esc(ipStr(ip)) + (pl ? '<br><span class="pl">' + esc(pl) + '</span>' : '');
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
  // Van mentett belépés, de most nem érhető el a szerver: nem kér jelszót, csak újrapróbálást.
  function renderRetry(msg) {
    root.innerHTML = '<div class="bar"><h1 class="disp grow">Aktivitás</h1><a href="admin.html">Admin</a></div>' +
      '<div class="card"><p>Most nem sikerült betölteni az adatokat. A belépésed megmaradt.</p>' +
      '<p class="err">' + esc(/fetch|network|load failed/i.test(msg) ? 'Nincs kapcsolat a szerverrel.' : msg) + '</p>' +
      '<div class="bar"><button class="btn primary" type="button" id="reload">Újra</button>' +
      '<button class="btn" type="button" id="logout">Kilépés</button></div></div>';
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

  function placesHTML(rows) {
    var c = {}, unknown = 0;
    rows.forEach(function (r) {
      var g = r.ip && st.ipinfo[ipStr(r.ip)];
      if (!g) { unknown++; return; }
      var k = [g.city, g.country].filter(Boolean).join(', ') || 'ismeretlen';
      c[k] = (c[k] || 0) + 1;
    });
    var list = Object.keys(c).map(function (k) { return [k, c[k]]; }).sort(function (a, b) { return b[1] - a[1]; });
    var status = st.lookup ? '<p class="muted">IP-címek lekérdezése: ' + st.lookup.done + '/' + st.lookup.total + (st.lookup.failed ? ', ' + st.lookup.failed + ' sikertelen' : '') + '…</p>' : '';
    if (!list.length && !status) return '';
    return '<section class="card"><h2>Helyek (IP alapján)</h2>' + status +
      (list.length ? '<table class="tbl"><thead><tr><th>Település, ország</th><th class="num">Játék</th></tr></thead><tbody>' +
        list.slice(0, 30).map(function (x) { return '<tr><td>' + esc(x[0]) + '</td><td class="num">' + x[1] + '</td></tr>'; }).join('') +
        '</tbody></table>' : '') +
      (unknown && !st.lookup ? '<p class="muted">' + unknown + ' játéknál nincs helyadat (hiányzó vagy nem lekérdezhető IP-cím).</p>' : '') +
      '<p class="muted">Az IP-alapú hely tájékoztató jellegű: mobilnetnél gyakran a szolgáltató központja (pl. Budapest) látszik.</p></section>';
  }

  // Az elrontott kérdések görgethető táblázatban (egyszerre 20 sor látszik), a hibák száma szerint
  // vagy kategóriánként (elöl a legtöbb hibájú kategória, azon belül a hibák száma szerint):
  // a helyes válasz (amit nem találtak el) és a hibák száma; a sorra koppintva megjelenik a kérdés.
  function wrongHTML(wrong, tx) {
    var byId = {}, cats = {};
    Object.keys(wrong).forEach(function (id) {
      var t = tx[id] || { q: id, a: 'Törölt vagy átnevezett kérdés', c: 'Egyéb', id: id };
      (byId[t.id] = byId[t.id] || { t: t, n: 0 }).n += wrong[id];
    });
    var list = Object.keys(byId).map(function (id) { return byId[id]; });
    list.forEach(function (w) { cats[w.t.c] = (cats[w.t.c] || 0) + w.n; });
    list.sort(function (a, b) {
      var ca = a.t.c, cb = b.t.c;
      return (st.wsort === 'cat' ? cats[cb] - cats[ca] || ca.localeCompare(cb, 'hu') : 0) ||
        b.n - a.n || ca.localeCompare(cb, 'hu') || String(a.t.a).localeCompare(String(b.t.a), 'hu');
    });
    var trs = list.map(function (w) {
      var c = esc(w.t.c), a = esc(w.t.a);
      return '<tr class="wq"><td title="' + c + '">' + c + '</td><td><button class="link" aria-expanded="false" title="' + a + '">' + a + '</button></td>' +
        '<td class="num">' + w.n + '</td></tr><tr class="wt" hidden><td colspan="3"><span class="muted">' + c + '</span><br><b>' + a + '</b> · ' + esc(w.t.q) + '</td></tr>';
    }).join('');
    var sorter = '<div class="bar" role="group" aria-label="Rendezés"><span class="muted">Rendezés:</span>' + WSORTS.map(function (o) {
      var on = st.wsort === o[0];
      return '<button class="btn small' + (on ? ' primary' : '') + '" data-wsort="' + o[0] + '" aria-pressed="' + on + '">' + o[1] + '</button>';
    }).join('') + '</div>';
    return trs && sorter + '<div class="wbox" tabindex="0" role="region" aria-label="Elrontott kérdések"><table class="tbl wtbl"><thead><tr><th>Kategória</th><th>Válasz</th><th class="num">Hiba</th></tr></thead><tbody>' +
      trs + '</tbody></table></div><p class="muted">' + Object.keys(byId).length + ' kérdés. A sorra koppintva megjelenik a kérdés.</p>';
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
    var players = st.who !== '*' ? '' : '<section class="card"><h2>Játékosok</h2><table class="tbl"><thead><tr><th>Név</th><th class="num">Játék</th><th class="num">Helyes</th><th>Utoljára</th><th>IP · hely</th></tr></thead><tbody>' +
      plist.map(function (p) {
        return '<tr><td><button class="link" data-who="' + esc(p.key) + '">' + esc(p.name) + '</button></td><td class="num">' + p.games + '</td><td class="num">' + pct(p.ok, p.n) + '%</td><td>' + when(p.last) + '</td><td class="ip">' + ipCell(p.ip) + '</td></tr>';
      }).join('') + '</tbody></table><p class="muted">Becenév nélkül eszközönként számol; ugyanaz a becenév több eszközről egy játékosnak számít.</p></section>';
    var wrong = '<section class="card"><h2>Legtöbbször elrontott kérdések</h2>' + (wrongHTML(F.wrong, tx) || '<p class="muted">Nincs hibás válasz az időszakban.</p>') + '</section>';
    var recent = '<section class="card"><h2>Legutóbbi játékok</h2><ul class="list">' + rows.slice(0, 60).map(function (r) {
      var what = r.game ? (tx['game:' + r.game] || r.game) : (r.topics || []).join(', ');
      return '<li class="ev"><div class="bar"><b class="grow">' + esc(whoName(r)) + '</b><span class="chip">' + esc(MODES[r.mode] || r.mode) + '</span><b>' + r.ok + '/' + r.n + '</b></div>' +
        '<div class="muted">' + when(r.created_at) + (r.secs != null ? ' · ' + dur(r.secs) : '') + (r.ip ? ' · ' + esc(ipStr(r.ip)) + (place(r.ip, true) ? ' (' + esc(place(r.ip, true)) + ')' : '') : '') + (what ? ' · ' + esc(what) : '') + '</div></li>';
    }).join('') + '</ul>' + (rows.length > 60 ? '<p class="muted">Az utolsó 60 látszik a ' + rows.length + ' közül.</p>' : '') + '</section>';

    root.innerHTML =
      '<div class="top"><div class="bar"><span class="crumb grow">Csabagyöngye · Aktivitás</span><a href="admin.html">Admin</a>' +
      '<button class="btn small" id="reload">Frissítés</button><button class="btn small" id="logout">Kilépés</button></div></div>' +
      '<div class="bar"><h1 class="disp grow">Aktivitás</h1></div>' +
      '<div class="bar">' + periodBtns + '</div><div class="bar">' + whoSel + '</div>' +
      summary +
      (rows.length ? '<section class="card"><h2>Játékok naponta</h2>' + daysHTML(F.days) + '</section>' +
        '<section class="card"><h2>Játéktípusok</h2><table class="tbl"><thead><tr><th>Típus</th><th class="num">Játék</th><th class="num">Helyes</th></tr></thead><tbody>' + modeRows + '</tbody></table></section>' +
        placesHTML(rows) + players + wrong + recent
        : '<section class="card"><p class="muted">Ebben az időszakban még nincs játék.</p></section>');
  }

  function refresh() {
    renderLoading();
    return session().then(function (s) {
      if (!s) return renderLogin();
      return Promise.all([fetchRows(s), loadTexts(), loadIpInfo(s)]).then(function (res) {
        st.rows = res[0];
        if (st.who !== '*' && !st.rows.some(function (r) { return who(r) === st.who; })) st.who = '*';
        render();
        if (!st.lookup) lookupMissing(s);
      });
    }).catch(function (e) { if (load('session', null)) renderRetry(e.message); else renderLogin(e.message); });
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
    var wq = ev.target.closest('tr.wq');
    if (wq) {
      var open = wq.nextElementSibling.hidden;
      wq.nextElementSibling.hidden = !open;
      wq.querySelector('button').setAttribute('aria-expanded', open);
      return;
    }
    var t = ev.target.closest('button');
    if (!t) return;
    if (t.id === 'reload') return refresh();
    if (t.id === 'logout') { store('session', null); return renderLogin(); }
    if (t.hasAttribute('data-period')) { st.period = t.getAttribute('data-period'); store('period', st.period); return refresh(); }
    if (t.hasAttribute('data-wsort')) {
      st.wsort = t.getAttribute('data-wsort');
      store('wsort', st.wsort);
      var y = window.pageYOffset;
      render();
      window.scrollTo(0, y);
      root.querySelector('[data-wsort="' + st.wsort + '"]').focus({ preventScroll: true });
      return;
    }
    if (t.hasAttribute('data-who')) { st.who = t.getAttribute('data-who'); render(); window.scrollTo(0, 0); }
  });
  root.addEventListener('change', function (ev) {
    if (ev.target.id === 'who') { st.who = ev.target.value; render(); }
  });

  try { document.documentElement.setAttribute('data-pal', JSON.parse(localStorage.getItem('cg.pal')) || 'green'); } catch (e) { /* alap */ }
  if (!BASE || !CFG.key) renderSetup(); else refresh();
})();
