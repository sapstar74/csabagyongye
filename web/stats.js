/* Csabagyöngye – aktivitásnapló.
   Minden befejezett kör vagy játék végén egy rövid bejegyzés megy a Supabase-adatbázisba
   (beállítás: stats-config.js, adatbázis: supabase/setup.sql). Ha nincs beállítva, nem küld semmit.
   Küldött adat: véletlen eszközazonosító, a nem kötelező becenév, a játéktípus, a játék vagy a
   témakörök, a kérdések és a jó válaszok száma, a hibás kérdések azonosítója és a játékidő.
   Hálózati hiba esetén a bejegyzés a böngészőben vár, és a következő alkalommal megy el. */
(function () {
  'use strict';

  var CFG = window.CG_STATS || {};
  var ON = !!(CFG.url && CFG.key);
  var QKEY = 'cg.stats.queue', MAXQ = 50;

  function get(k, d) { try { var v = localStorage.getItem(k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } }
  function put(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* nem baj */ } }

  function device() {
    var id = get('cg.device', null);
    if (!id) {
      id = (window.crypto && crypto.randomUUID) ? crypto.randomUUID()
        : 'd' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
      put('cg.device', id);
    }
    return id;
  }
  function nick() { return get('cg.nick', '') || ''; }
  function setNick(s) { put('cg.nick', String(s || '').trim().slice(0, 40)); }

  function post(rows) {
    return fetch(CFG.url.replace(/\/+$/, '') + '/rest/v1/events', {
      method: 'POST',
      keepalive: true,
      headers: { 'apikey': CFG.key, 'Authorization': 'Bearer ' + CFG.key, 'Content-Type': 'application/json', 'Prefer': 'return=minimal' },
      body: JSON.stringify(rows)
    }).then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); });
  }
  var busy = false;
  function flush() {
    if (!ON || busy) return;
    var q = get(QKEY, []);
    if (!q.length) return;
    busy = true;
    post(q).then(function () {
      var now = get(QKEY, []);
      put(QKEY, now.slice(q.length));
    }).catch(function () { /* később újra */ }).then(function () { busy = false; });
  }
  // ev: { mode, game?, topics?, n, ok, wrong?, secs? }
  function send(ev) {
    if (!ON) return;
    var row = {
      device: device(),
      nick: nick() || null,
      mode: ev.mode,
      game: ev.game || null,
      topics: ev.topics && ev.topics.length ? ev.topics.slice(0, 40) : null,
      n: ev.n,
      ok: ev.ok,
      wrong: ev.wrong && ev.wrong.length ? ev.wrong.slice(0, 60) : null,
      secs: typeof ev.secs === 'number' ? Math.max(0, Math.min(86400, Math.round(ev.secs))) : null,
      played_at: new Date().toISOString()
    };
    var q = get(QKEY, []);
    q.push(row);
    put(QKEY, q.slice(-MAXQ));
    flush();
  }

  if (ON) {
    window.addEventListener('online', flush);
    setTimeout(flush, 3000);
  }
  window.CGStats = { on: ON, send: send, nick: nick, setNick: setNick };
})();
