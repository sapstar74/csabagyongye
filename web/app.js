/* Csabagyöngye – webes felület. Kérdéssor: választott számú kérdés, minden válasz
   után visszajelzés és magyarázat, a végén szőlőfürt. Külön játék a 9+1: tíz beírós
   kérdés egy oldalon, a válaszokat összefüggés köti össze, kiértékelés a végén. Ugyanígy
   működik az Összeolvasva: a kilenc válasz kezdőbetűje egy kilencbetűs szót ad ki. */
(function () {
  'use strict';

  var MEDIA_BASE = '../';            // a médiafájlok a repó gyökeréhez képest vannak megadva
  var MIN_N = 5, MAX_N = 50;
  var ADVANCE_MS = 2000;            // válasz után ennyi idővel jön a következő kérdés
  var PALS = [['black', 'Fekete'], ['green', 'Zöld'], ['wine', 'Borvörös']];
  var GROUND = { black: '#0B0D13', green: '#0F3B2C', wine: '#4A1226' };
  var KEYS = ['A', 'B', 'C', 'D', 'E', 'F'];

  var app = document.getElementById('app');
  var data = null;                   // { groups, topics, questions }
  var byUnit = {};                   // választható egység (témakör vagy „témakör::altéma”) → kérdések
  var topicName = {};
  var unitName = {};                 // egységkulcs → megjelenített név (altémánál „Témakör · Altéma”)
  var sel = new Set();               // kiválasztott egységkulcsok
  var open = new Set();              // kibontott (altémákat mutató) témakörök
  var wantN = 10;
  var round = null;                  // { items, idx, results, off }
  var npData = null;                 // 9+1 játékok: { games } (ha a fájl hiányzik, a kártya nem jelenik meg)
  var nine = null;                   // folyó 9+1 / Összeolvasva játék: { mode, game, answers, result, warned }
  var free = false;                  // „3. blokk”: beírós válaszok a kérdéssorban
  var advanceTimer = null;          // automatikus továbblépés időzítője
  var scrubbing = false;            // éppen húzza-e a lejátszási csúszkát
  var audio = new Audio();
  audio.preload = 'auto';

  /* ---------- segédek ---------- */
  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  // A kérdésbank **kiemelés** jelölését kiemeléssé alakítja (a szöveg többi része escape-elve marad).
  function rich(s) { return esc(s).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>'); }
  function store(key, val) { try { localStorage.setItem('cg.' + key, JSON.stringify(val)); } catch (e) { /* nem baj */ } }
  function load(key, fallback) {
    try { var v = localStorage.getItem('cg.' + key); return v === null ? fallback : JSON.parse(v); } catch (e) { return fallback; }
  }
  function shuffle(a) {
    for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)); var t = a[i]; a[i] = a[j]; a[j] = t; }
    return a;
  }
  function pad2(n) { return n < 10 ? '0' + n : String(n); }
  function mmss(sec) { sec = Math.max(0, Math.floor(sec || 0)); return Math.floor(sec / 60) + ':' + pad2(sec % 60); }
  function mediaUrl(p) { return /^https?:/.test(p) ? p : MEDIA_BASE + p; }

  var ICON = {
    x: '<svg aria-hidden="true" width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M5 5l10 10M15 5L5 15"/></svg>',
    check: '<svg class="ico" role="img" aria-label="Helyes válasz" width="22" height="22" viewBox="0 0 22 22" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M4 11.5l4.5 4.5L18 6.5"/></svg>',
    cross: '<svg class="ico" role="img" aria-label="A te válaszod, hibás" width="22" height="22" viewBox="0 0 22 22" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"><path d="M6 6l10 10M16 6L6 16"/></svg>',
    mark: '<svg class="mark" aria-hidden="true" width="14" height="18" viewBox="0 0 14 18" fill="currentColor"><path d="M1 1l12 8-12 8z"/></svg>',
    play: '<svg aria-hidden="true" width="24" height="24" viewBox="0 0 28 28" fill="currentColor"><path d="M9 5l14 9-14 9z"/></svg>',
    // Enter-nyíl egy szikrázó csillaggal: a szabad szöveges válasz beküldőgombja.
    enter: '<svg aria-hidden="true" class="go-ico" width="40" height="34" viewBox="0 0 40 34" fill="none">' +
      '<path d="M26 6v9a4 4 0 0 1-4 4H9" stroke="currentColor" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"/>' +
      '<path d="M14 13l-6 6 6 6" stroke="currentColor" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"/>' +
      '<path class="star" d="M34 1l1.6 4.1L40 6.5l-4.4 1.4L34 12l-1.6-4.1L28 6.5l4.4-1.4z" fill="currentColor"/></svg>',
    mic: '<svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><rect x="9" y="3" width="6" height="11" rx="3" fill="currentColor" stroke="none"/><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3"/></svg>',
    pause: '<svg aria-hidden="true" width="24" height="24" viewBox="0 0 28 28" fill="currentColor"><rect x="6" y="5" width="6" height="18" rx="1.5"/><rect x="16" y="5" width="6" height="18" rx="1.5"/></svg>'
  };

  /* ---------- paletta ---------- */
  function setPal(id) {
    if (!GROUND[id]) id = 'green';
    document.documentElement.setAttribute('data-pal', id);
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', GROUND[id]);
    store('pal', id);
    var btns = document.querySelectorAll('.pal');
    for (var i = 0; i < btns.length; i++) btns[i].setAttribute('aria-pressed', btns[i].getAttribute('data-id') === id ? 'true' : 'false');
  }
  function palsHTML() {
    var cur = document.documentElement.getAttribute('data-pal');
    return '<div class="pals" role="group" aria-label="Színpaletta">' + PALS.map(function (p) {
      return '<button class="pal" data-id="' + p[0] + '" aria-label="' + p[1] + ' paletta" aria-pressed="' + (p[0] === cur) + '"><span></span></button>';
    }).join('') + '</div>';
  }

  /* ---------- szőlőfürt ---------- */
  // 10 szemig lefelé keskenyedő fürt; fölötte négy szem széles, gördülő füzér.
  function clusterRows(n, roll) {
    var rows = [], left = n;
    if (!roll) {
      var w = 1;
      while (w * (w + 1) / 2 < n) w++;
      for (var k = w; k > 0 && left > 0; k--) { var t = Math.min(k, left); rows.push(t); left -= t; }
      return rows;
    }
    var wide = true;
    while (left > 6) { var take = wide ? 4 : 3; rows.push(take); left -= take; wide = !wide; }
    return rows.concat({ 6: [3, 2, 1], 5: [3, 2], 4: [3, 1], 3: [2, 1], 2: [2], 1: [1] }[left] || []);
  }

  // states[i]: 'ok' | 'bad' | 'now' | undefined. opts: { W, H, top, rmax, roll, cur, off, anim, label }
  function clusterHTML(n, states, o) {
    var roll = !!o.roll && n > 10;
    var rows = clusterRows(n, roll);
    var maxW = Math.max.apply(null, rows);
    var vis = roll ? 4 : rows.length;
    var r = Math.min(o.rmax, o.W / (2 * 1.06 * (maxW - 1) + 2), (o.H - o.top) / (vis * 1.8 + 0.2));
    var dx = 2 * r * 1.06, dy = 2 * r * 0.9;
    var curRow = 0, acc = 0;
    rows.forEach(function (c, ri) { if (o.cur >= acc && o.cur < acc + c) curRow = ri; acc += c; });
    var off = roll ? Math.max(0, Math.min(curRow - 2, rows.length - vis)) : 0;
    var startOff = roll && typeof o.off === 'number' ? o.off : off;
    var html = '', i = 0;
    rows.forEach(function (cnt, ri) {
      var x0 = o.W / 2 - (cnt - 1) * dx / 2 - r;
      for (var j = 0; j < cnt; j++) {
        var s = states[i] || '';
        var delay = o.anim === 'fall' ? Math.min(i * 1.5 / n, 1.5) : Math.min(i * 0.05, 0.8);
        html += '<i class="berry ' + s + (o.anim ? ' ' + o.anim : '') + '" data-i="' + i + '" style="left:' + (x0 + j * dx).toFixed(1) + 'px;top:' +
          (ri * dy).toFixed(1) + 'px;width:' + (2 * r).toFixed(1) + 'px;height:' + (2 * r).toFixed(1) + 'px;animation-delay:' + delay.toFixed(2) + 's"></i>';
        i++;
      }
    });
    return {
      off: off, dy: dy,
      html: '<div class="cluster" role="img" aria-label="' + esc(o.label) + '" style="width:' + o.W + 'px;height:' + o.H + 'px">' +
        '<svg class="stem" aria-hidden="true" width="' + o.W + '" height="' + o.top + '" viewBox="0 0 96 24" preserveAspectRatio="xMidYMax meet">' +
        '<path d="M48 24C46 14 52 8 50 0" fill="none" stroke="#93AD35" stroke-width="3" stroke-linecap="round"/>' +
        '<path d="M50 12C62 0 80 4 86 14C72 22 60 20 50 12Z" fill="#7FA03A"/></svg>' +
        '<div class="window" style="top:' + o.top + 'px;' + (roll ? '' : 'overflow:visible') + '">' +
        '<div class="strand" data-dy="' + dy.toFixed(2) + '" style="transform:translateY(' + (-startOff * dy).toFixed(1) + 'px)">' + html + '</div></div></div>'
    };
  }

  /* ---------- témaválasztó ---------- */
  // Egy témakör altémák nélkül egyetlen választható egység; altémákkal minden altéma külön egység.
  var SUB_SEP = '::';
  function unitKey(t, sub) { return t.subs ? t.key + SUB_SEP + sub : t.key; }
  function units(t) { return t.subs ? t.subs.map(function (s) { return unitKey(t, s.key); }) : [t.key]; }
  function topicState(t) {
    var us = units(t), n = us.filter(function (u) { return sel.has(u); }).length;
    return n === 0 ? 'false' : n === us.length ? 'true' : 'mixed';
  }
  function pool(k) { return (byUnit[k] || []).filter(function (q) { return !free || freeFits(q); }); }
  function available() {
    var n = 0;
    sel.forEach(function (k) { n += pool(k).length; });
    return n;
  }

  function renderHome() {
    VOICE.cancel();
    holdAdvance();
    stopAudio();
    round = null;
    logNine();
    nine = null;
    var bulbs = '';
    for (var b = 0; b < 14; b++) bulbs += '<i class="bulb" style="animation-delay:' + (b * 0.09).toFixed(2) + 's"></i>';
    var groups = data.groups.map(function (g) {
      var ts = data.topics.filter(function (t) { return t.group === g; });
      if (!ts.length) return '';
      return '<section><div class="group-head"><h2>' + esc(g) + '</h2><button class="group-all" data-group="' + esc(g) + '">Mind</button></div>' +
        ts.map(topicHTML).join('') + '</section>';
    }).join('');
    app.innerHTML =
      '<div class="topbar">' + palsHTML() + '</div>' +
      '<header class="sign"><div class="bulbs" aria-hidden="true">' + bulbs + '</div>' +
      '<div class="sign-text"><small>Ma este műsoron</small><h1 class="disp">Csabagyöngye</h1></div>' +
      '<div class="bulbs" aria-hidden="true">' + bulbs + '</div></header>' +
      '<div class="groups">' + nickHTML() + npHomeHTML() +
      '<label class="mode"><input type="checkbox" id="free"' + (free ? ' checked' : '') + '><span>3. blokk – szabad szöveges válasszal</span></label>' +
      groups + '</div>' +
      '<div class="startbar"><label for="n"><span>Kérdések száma a körben</span><output class="disp" id="nout" for="n"></output></label>' +
      '<input id="n" type="range" step="1"><p class="hint" id="hint"></p>' +
      '<button class="cta" id="start">Függöny fel</button></div>';
    updateBar();
    window.scrollTo(0, 0);
  }

  function topicHTML(t) {
    var btn = '<button class="topic" data-key="' + esc(t.key) + '" aria-pressed="' + topicState(t) + '">' + ICON.mark +
      '<span class="name disp' + (t.name.length > 26 ? ' long' : '') + '">' + esc(t.name) + '</span><span class="count">' + t.count + '</span></button>';
    if (!t.subs) return btn;
    var isOpen = open.has(t.key), id = 'subs-' + t.key.replace(/[^\w-]/g, '_');
    return '<div class="trow">' + btn +
      '<button class="chev" data-key="' + esc(t.key) + '" aria-expanded="' + isOpen + '" aria-controls="' + esc(id) + '" aria-label="' + esc(t.name) + ': altémák">' +
      '<svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9l6 6 6-6"/></svg></button></div>' +
      '<div class="subs" id="' + esc(id) + '"' + (isOpen ? '' : ' hidden') + '>' + t.subs.map(function (s) {
        var u = unitKey(t, s.key);
        return '<button class="sub" data-unit="' + esc(u) + '" aria-pressed="' + sel.has(u) + '">' + ICON.mark +
          '<span class="name">' + esc(s.name) + '</span><span class="count">' + s.count + '</span></button>';
      }).join('') + '</div>';
  }

  // A témakör- és altéma-gombok állapotát a kiválasztáshoz igazítja.
  function syncPressed() {
    data.topics.forEach(function (t) {
      var b = app.querySelector('.topic[data-key="' + CSS.escape(t.key) + '"]');
      if (b) b.setAttribute('aria-pressed', topicState(t));
      if (t.subs) t.subs.forEach(function (s) {
        var u = unitKey(t, s.key), sb = app.querySelector('.sub[data-unit="' + CSS.escape(u) + '"]');
        if (sb) sb.setAttribute('aria-pressed', sel.has(u));
      });
    });
  }

  function updateBar() {
    var avail = available();
    var slider = document.getElementById('n');
    if (!slider) return;
    var max = Math.min(MAX_N, avail), min = Math.min(MIN_N, Math.max(1, max));
    slider.min = min; slider.max = Math.max(min, max);
    slider.disabled = avail === 0 || max <= min;
    var n = Math.max(min, Math.min(wantN, Math.max(min, max)));
    slider.value = n;
    document.getElementById('nout').textContent = avail ? n : '–';
    document.getElementById('hint').textContent = avail
      ? selLabel() + ', ' + avail + (free ? ' beírós' : '') + ' kérdés közül sorsolunk.'
      : sel.size && free ? 'A kiválasztott témákban nincs beírós kérdés.' : 'Válassz legalább egy témakört.';
    document.getElementById('start').disabled = avail === 0;
    var heads = document.querySelectorAll('.group-all');
    for (var i = 0; i < heads.length; i++) {
      var g = heads[i].getAttribute('data-group');
      var all = data.topics.filter(function (t) { return t.group === g; }).every(function (t) { return topicState(t) === 'true'; });
      heads[i].textContent = all ? 'Egyik sem' : 'Mind';
    }
  }

  function selLabel() {
    var full = 0, part = 0;
    data.topics.forEach(function (t) { var st = topicState(t); if (st === 'true') full++; else if (st === 'mixed') part++; });
    return full + part + ' témakör' + (part ? ' (' + part + ' részben)' : '');
  }

  /* ---------- kör ---------- */
  function makeItem(q) {
    var order = shuffle(q.o.map(function (_, i) { return i; }));
    return { q: q, order: order, correctPos: order.indexOf(q.c), pick: null };
  }

  function startRound(questions, isFree) {
    round = { items: questions.map(makeItem), idx: 0, results: [], off: 0, free: !!isFree, t0: Date.now() };
    renderQuestion();
  }

  function drawQuestions(n) {
    // A kérdések a kiválasztott témák között egyenletesen oszlanak el.
    var pools = shuffle(Array.from(sel)).map(function (k) { return shuffle(pool(k)); }).filter(function (p) { return p.length; });
    var out = [];
    while (out.length < n && pools.length) {
      for (var i = 0; i < pools.length && out.length < n; i++) { if (pools[i].length) out.push(pools[i].pop()); }
      pools = pools.filter(function (p) { return p.length; });
    }
    return shuffle(out);
  }

  function clusterStates() {
    var s = round.results.map(function (ok) { return ok ? 'ok' : 'bad'; });
    if (s.length < round.items.length) s.push('now');
    return s;
  }

  function renderQuestion() {
    VOICE.cancel();
    var it = round.items[round.idx], q = it.q, n = round.items.length;
    var done = round.results.length, okN = round.results.filter(Boolean).length;
    var cl = clusterHTML(n, clusterStates(), {
      W: 96, H: 112, top: 22, rmax: 11, roll: true, cur: round.idx, off: round.off, anim: round.idx === 0 ? 'pop' : '',
      label: 'A kör fürtje: ' + okN + ' helyes, ' + (done - okN) + ' hibás, ' + (n - done) + ' szem hátravan'
    });
    var newOff = cl.off;
    var tclass = q.q.length > 90 ? ' long' : q.q.length > 40 ? ' mid' : '';
    var media = '';
    if (q.a) {
      var bars = '';
      for (var b = 0; b < 22; b++) bars += '<i style="height:' + (16 + (b * 37) % 28) + 'px;animation-delay:' + (((b * 137) % 900) / 1000).toFixed(2) + 's"></i>';
      media = '<div class="player big" id="player"><div class="deck"><div class="disc" aria-hidden="true"><i></i></div>' +
        '<button class="play" id="play" aria-label="Lejátszás">' + ICON.play + '</button></div>' +
        '<div class="meter"><div class="meter-top"><span class="time disp" id="time">0:00</span><div class="eq" aria-hidden="true">' + bars + '</div></div>' +
        '<div class="seek"><input type="range" id="seek" min="0" max="90" step="0.1" value="0" aria-label="Lejátszási pozíció" aria-valuetext="0:00">' +
        '<span class="dur" id="dur">–:––</span></div></div></div>' +
        '<p class="audio-err" id="aerr" hidden>A hangfájl nem tölthető be.</p>';
    } else if (q.i) {
      media = '<figure class="picture"><img src="' + esc(mediaUrl(q.i)) + '" alt="A kérdéshez tartozó kép">' +
        (q.cr ? '<figcaption>' + (q.cru ? '<a href="' + esc(q.cru) + '" target="_blank" rel="noopener">' + esc(q.cr) + '</a>' : esc(q.cr)) + '</figcaption>' : '') + '</figure>';
    }
    var opts = it.order.map(function (oi, pos) {
      return '<button class="opt" data-pos="' + pos + '"><span class="key disp">' + KEYS[pos] + '</span><span class="lbl">' + esc(q.o[oi]) + '</span></button>';
    }).join('');
    var wide = q.o.some(function (o) { return o.length > 26; });
    var answerBox = round.free
      // Beküldés Enterrel, a billentyűzet „Kész/Ugrás” gombjával vagy a kerek gyöngy-gombbal – mind a form submit eseménye.
      ? '<form class="free" id="freeform" autocomplete="off"><span class="voice"><input class="free-in" id="freein" type="text" aria-label="A válaszod" ' +
        'placeholder="Írd be a választ" autocapitalize="off" autocorrect="off" spellcheck="false" enterkeyhint="done">' + micHTML() + '</span>' + voiceLangHTML() +
        '<button class="free-go" id="freego" type="submit" aria-label="Beküldés (Enter)">' + ICON.enter + '<span class="disp">Mehet</span></button></form>'
      : '<div class="opts' + (wide ? ' wide' : '') + '" id="opts">' + opts + '</div>';
    app.innerHTML =
      '<div class="qhead"><div class="qhead-left"><div class="qhead-row">' +
      '<button class="close" id="quit" aria-label="Kilépés a körből">' + ICON.x + '</button>' +
      '<span class="topic-label">' + esc(unitName[q.u] || topicName[q.t] || q.t) + '</span></div>' + palsHTML() + '</div>' + cl.html + '</div>' +
      '<div class="qline' + (tclass === ' long' ? ' stack' : '') + '"><div class="qnum disp" aria-hidden="true">' + pad2(round.idx + 1) + '<small>/' + n + '</small></div>' +
      '<h1 class="qtext disp' + tclass + '"><span class="sr">' + (round.idx + 1) + '. kérdés a ' + n + '-ből: </span>' + rich(q.q) + '</h1></div>' +
      media + answerBox +
      '<div id="after"></div>';
    window.scrollTo(0, 0);
    if (newOff !== round.off) {
      var strand = app.querySelector('.strand');
      requestAnimationFrame(function () { requestAnimationFrame(function () { strand.style.transform = 'translateY(' + (-newOff * cl.dy).toFixed(1) + 'px)'; }); });
      round.off = newOff;
    }
    if (q.a) playAudio(mediaUrl(q.a)); else stopAudio();
    // Telefonon nem fókuszál magától, mert a billentyűzet eltakarná a képet.
    if (round.free && window.matchMedia && matchMedia('(pointer: fine)').matches) document.getElementById('freein').focus({ preventScroll: true });
  }

  function answer(pos) {
    var it = round.items[round.idx];
    if (!it || it.pick !== null || pos < 0 || pos >= it.order.length) return;
    it.pick = pos;
    var ok = pos === it.correctPos;
    round.results.push(ok);
    var box = document.getElementById('opts');
    box.classList.add('answered');
    var btns = box.querySelectorAll('.opt');
    for (var i = 0; i < btns.length; i++) {
      btns[i].disabled = true;
      if (i === it.correctPos) { btns[i].classList.add('correct'); btns[i].insertAdjacentHTML('beforeend', ICON.check); }
      else if (i === pos) { btns[i].classList.add('wrong'); btns[i].insertAdjacentHTML('beforeend', ICON.cross); }
    }
    feedback(it, ok);
  }

  // Beírós válasz (3. blokk).
  function answerFree() {
    VOICE.flush();                     // ha még diktál: az eddig hallottakat küldi be
    var it = round.items[round.idx], el = document.getElementById('freein');
    if (!it || it.pick !== null || !el) return;
    if (!el.value.trim()) { el.focus(); return; }
    it.pick = -1;
    it.typed = el.value.trim();
    var ok = freeCorrect(it.typed, it.q);
    round.results.push(ok);
    el.disabled = true;
    el.classList.add(ok ? 'ok' : 'bad');
    var go = document.getElementById('freego');
    if (go) go.remove();
    document.querySelectorAll('#freeform .mic, #freeform .voice-lang, #freeform .voice-msg').forEach(function (x) { x.remove(); });
    feedback(it, ok);
  }

  // Ha a gép tévesen hibásnak ítélte a beírt választ, a játékos elfogadtathatja.
  function acceptFree() {
    var it = round.items[round.idx];
    if (!round.free || !it || it.pick === null || round.results[round.idx]) return;
    round.results[round.idx] = true;
    var el = document.getElementById('freein');
    if (el) { el.classList.remove('bad'); el.classList.add('ok'); }
    var berry = app.querySelector('.berry[data-i="' + round.idx + '"]');
    if (berry) berry.className = 'berry ok';
    var why = document.getElementById('after');
    why.classList.add('good');
    why.querySelector('h2').textContent = 'Elfogadva: ' + it.q.o[it.q.c];
    document.getElementById('accept').remove();
  }

  function feedback(it, ok) {
    var q = it.q;
    var berry = app.querySelector('.berry[data-i="' + round.idx + '"]');
    if (berry) { berry.className = 'berry pop ' + (ok ? 'ok' : 'bad'); berry.style.animationDelay = '0s'; }
    var player = document.getElementById('player');
    if (player) player.classList.remove('big');
    var last = round.idx === round.items.length - 1;
    var correctText = q.o[q.c];
    // Beírós hibás válasznál nincs automatikus továbblépés: össze kell tudni vetni a kettőt.
    var auto = !(round.free && !ok);
    document.getElementById('after').outerHTML =
      '<div class="why' + (ok ? ' good' : '') + '" id="after"><h2 class="disp">' +
      (ok ? 'Talált!' + (round.free && norm(it.typed) !== norm(correctText) ? ' ' + esc(correctText) : '') : 'Nem talált. A helyes válasz: ' + esc(correctText)) + '</h2>' +
      (q.cap ? '<p class="cap">' + esc(q.cap) + '</p>' : '') +
      (q.e ? '<p>' + rich(q.e) + '</p>' : '') +
      (auto ? '<button class="hold" id="hold">' + ICON.pause + '<span>Várj, elolvasom</span></button>'
            : '<button class="hold" id="accept">' + ICON.check + '<span>Mégis jó volt</span></button>') + '</div>' +
      '<button class="cta next' + (auto ? ' auto' : '') + '" id="next" style="--adv:' + ADVANCE_MS + 'ms">' + (last ? 'Eredmény' : 'Következő') + '</button>';
    var next = document.getElementById('next');
    next.focus({ preventScroll: true });
    next.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    clearTimeout(advanceTimer);
    advanceTimer = auto ? setTimeout(nextQuestion, ADVANCE_MS) : null;
  }

  // Megállítja az automatikus továbblépést (Várj gomb, csúszka, kilépés).
  function holdAdvance() {
    if (advanceTimer === null) return;
    clearTimeout(advanceTimer);
    advanceTimer = null;
    var next = document.getElementById('next'), hold = document.getElementById('hold');
    if (next) next.classList.remove('auto');
    if (hold) hold.remove();
  }

  function nextQuestion() {
    clearTimeout(advanceTimer);
    advanceTimer = null;
    if (!round || round.items[round.idx].pick === null) return;
    if (round.idx < round.items.length - 1) { round.idx++; renderQuestion(); }
    else { logRound(); renderResult(); }
  }

  /* ---------- aktivitásnapló (stats.js) ---------- */
  var STATS = window.CGStats || { on: false, send: function () {}, nick: function () { return ''; }, setNick: function () {} };
  function logRound() {
    STATS.send({
      mode: round.free ? 'kviz_beiros' : 'kviz',
      topics: Array.from(new Set(round.items.map(function (it) { return topicName[it.q.t] || it.q.t; }))),
      n: round.items.length,
      ok: round.results.filter(Boolean).length,
      wrong: round.items.filter(function (it, i) { return !round.results[i]; }).map(function (it) { return it.q.id; }),
      secs: (Date.now() - round.t0) / 1000
    });
  }
  // Az eredményoldal elhagyásakor megy el, hogy a „Mégis jó!” elfogadások is benne legyenek.
  function logNine() {
    if (!nine || !nine.result || nine.logged) return;
    nine.logged = true;
    var items = npItems(nine.game);
    STATS.send({
      mode: nine.mode,
      game: nine.game.id,
      n: items.length,
      ok: nine.result.filter(Boolean).length,
      wrong: items.map(function (it, i) { return nine.result[i] ? null : nine.game.id + '/' + npLabel(nine.game, i); }).filter(Boolean),
      secs: nine.secs
    });
  }
  function nickHTML() {
    if (!STATS.on) return '';
    return '<div class="nick"><label for="nick">Becenév <small>(nem kötelező)</small></label>' +
      '<input id="nick" maxlength="40" autocomplete="nickname" spellcheck="false" value="' + esc(STATS.nick()) + '" placeholder="pl. Csaba"></div>';
  }

  /* ---------- eredmény ---------- */
  function renderResult() {
    stopAudio();
    var n = round.items.length, okN = round.results.filter(Boolean).length, bad = n - okN;
    var cl = clusterHTML(n, round.results.map(function (ok) { return ok ? 'ok' : 'bad'; }), {
      W: 240, H: 250, top: 44, rmax: 27, roll: false, cur: 0, anim: 'fall',
      label: 'A kör fürtje: ' + okN + ' helyes, ' + bad + ' hibás válasz'
    });
    var topics = Array.from(new Set(round.items.map(function (it) { return unitName[it.q.u] || topicName[it.q.t] || it.q.t; })));
    var review = round.items.filter(function (it, i) { return !round.results[i]; }).map(function (it) {
      var q = it.q;
      return '<li><p class="rq">' + rich(q.q) + (q.cap ? ' (' + esc(q.cap) + ')' : '') + '</p>' +
        '<p class="rb">A te válaszod: ' + esc(it.pick < 0 ? it.typed : q.o[it.order[it.pick]]) + '</p>' +
        '<p class="ra">Helyes: ' + esc(q.o[q.c]) + '</p>' + (q.e ? '<p>' + rich(q.e) + '</p>' : '') + '</li>';
    }).join('');
    app.innerHTML =
      '<div class="rhead"><span class="topic-label">A mai szüret · ' + esc(topics.length === 1 ? topics[0] : topics.length + ' témakör') + '</span>' + palsHTML() + '</div>' +
      '<div class="rcluster">' + cl.html + '</div>' +
      '<div class="score disp"><b>' + okN + '</b><span aria-hidden="true">/' + n + '</span></div>' +
      '<h1 class="verdict disp">' + (bad ? okN + ' gyöngyszem, ' + bad + ' mazsola' : 'Hibátlan szüret: ' + n + ' gyöngyszem') + '</h1>' +
      (review ? '<section class="review-wrap"><h2>A mazsolák</h2><ul class="review">' + review + '</ul></section>' : '') +
      '<div class="actions">' +
      (bad ? '<button class="cta" id="retry">A ' + bad + ' hiba újra</button><button class="ghost" id="home">Új kör</button>'
           : '<button class="cta" id="home">Új kör</button>') + '</div>';
    window.scrollTo(0, 0);
  }

  /* ---------- 9+1 ---------- */
  // Kilenc kérdés válaszai összefüggnek, a +1 kérdés válasza is ebbe az összefüggésbe illik.
  // A „párok" játékban tíz kérdés van: az 1–6., 2–7., 3–8., 4–9. és 5–10. válasz alkot párt.
  // Beírós válaszok; a kiértékelésig mind javítható. Adat: data/kilenc_plusz_egy.json.
  var NP_RULE = 'Kilenc kérdés, amelyek válaszai összefüggnek. A tizedikre az a válasz jó, amelyik ebbe az összefüggésbe illik.';
  var NP_PAIRS_RULE = 'Tíz kérdés, öt pár: az 1–6., 2–7., 3–8., 4–9. és 5–10. válasz együtt egy ismert nevet, címet vagy kifejezést ad ki.';

  // Elnéző összehasonlítás: kis- és nagybetű, ékezet, írásjel és névelő nem számít.
  // Ugyanez a szabály fut a scripts/export_kilenc_plusz_egy.py ellenőrzésében (normalize).
  function norm(s) {
    var w = String(s).trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
      .replace(/[^a-z0-9]+/g, ' ').trim().split(' ').filter(Boolean);
    if (w.length > 1 && (w[0] === 'a' || w[0] === 'az')) w.shift();
    return w.join('');
  }
  // Magyaros átírás: az angol j = dzs, oo = u („Dzsimi Hendrix” = „Jimi Hendrix”, „Fu Fighters” =
  // „Foo Fighters”). Mindkét oldalt ugyanarra az alakra hozza; a norm() eredményét várja.
  function phon(n) { return n.replace(/dzs/g, 'j').replace(/oo/g, 'u'); }
  function npCorrect(given, item) {
    var g = norm(given);
    return !!g && item.a.some(function (a) { a = norm(a); return a === g || phon(a) === phon(g); });
  }

  /* ---------- 3. blokk: beírós válaszok a kérdéssorban ---------- */
  // Csak rövid, egyértelműen beírható válaszú kérdések jönnek: a kifejtős állításos,
  // tagadó („Melyik NEM…”) és kakukktojásos kérdések kimaradnak.
  var FREE_MAX = 40;
  var FREE_SKIP = /állítás|kakukk|(?:melyik|mi|ki)\s+(?:\*\*)?nem\s/i;
  // „Fidzsi-szigetek” → „Fidzsi” és „Fidzsi Islands” is jó.
  function islands(a) {
    var m = /^(.+)-sziget(?:ek)?$/.exec(a.trim());
    return m ? [a, m[1], m[1] + ' Islands', m[1] + ' Island'] : [a];
  }
  function freeRaw(q) {
    var c = q.o[q.c], out = [c];
    c.split(/\s+\/\s+/).forEach(function (p) {
      out.push(p, p.replace(/\s*\([^)]*\)/g, ''), p.split(/\s+(?:ft|feat|featuring)\.?\s+/i)[0], p.replace(/^the\s+/i, ''));
    });
    out.push.apply(out, islands(c).slice(1));
    return out;
  }
  // A bankban („accept”) felsorolt további jó alakok is számítanak.
  function freeForms(q) { return freeRaw(q).concat(q.acc || []); }
  function freeFits(q) {
    if (q._ff === undefined) {
      var shortest = Math.min.apply(null, freeRaw(q).map(function (a) { return a.trim().length; }));
      q._ff = shortest <= FREE_MAX && !FREE_SKIP.test(q.q) && !/\bNEM\b/.test(q.q);
    }
    return q._ff;
  }
  // Szerkesztési távolság; két szomszédos betű felcserélése egy hibának számít.
  function lev(a, b) {
    var before = [], prev = [], cur, i, j;
    for (j = 0; j <= b.length; j++) prev[j] = j;
    for (i = 1; i <= a.length; i++) {
      cur = [i];
      for (j = 1; j <= b.length; j++) {
        cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
        if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) cur[j] = Math.min(cur[j], before[j - 2] + 1);
      }
      before = prev;
      prev = cur;
    }
    return prev[b.length];
  }
  // Ugyanaz az elnéző összevetés, mint a 9+1-ben, plusz elgépelés (számoknál soha).
  // A helyes válasz tulajdonnév-részei (pl. „Friedrich Hecker” → „Hecker”, „Juan Martín del Potro”
  // → „del Potro”). Csak az a rész számít, amely nagybetűs szót tartalmaz, és egyik rossz
  // válaszlehetőségben sem szerepel – így az „Ulászló” nem jó a „II. Ulászló” helyett, ha a
  // lehetőségek között „I. Ulászló” is van. A római szám önmagában nem tulajdonnév.
  // A szabad szöveges összevetésben az „és”, az „and” és a „&” egyenértékű
  // (pl. „Trinidad and Tobago” = „Trinidad és Tobago”, „Above and Beyond” = „Above & Beyond”).
  // Ennyi elgépelés fér bele: 4 betűtől egy, 7-től kettő, 10-től három (szavanként is ennyi).
  function slack(n) { return n < 4 ? 0 : n < 7 ? 1 : n < 10 ? 2 : 3; }
  function wordsOf(s) { return String(s).split(/[^0-9A-Za-z\u00c0-\u024f]+/).map(fnorm).filter(Boolean); }
  function romans(s) {
    return String(s).split(/[\s,()]+/).filter(function (w) { return /^(?=[IVX])X{0,3}(?:IX|IV|V?I{0,3})\.?$/i.test(w); })
      .map(function (w) { return w.replace('.', '').toUpperCase(); }).join(' ');
  }
  function dist(a, g) { return Math.min(lev(a, g), lev(phon(a), phon(g))); }
  // Hány elgépelésre van a beírt válasz (given) a jó alaktól (form)? -1: nem fogadható el.
  // Azonos szószámnál minden szónak külön is stimmelnie kell („Chicago Bears” ≠ „Chicago Bulls”),
  // a római számnak pedig pontosan („II. Béla” ≠ „III. Béla”).
  function typos(form, given) {
    var a = fnorm(form), g = fnorm(given);
    if (!a || !g) return -1;
    if (a === g || phon(a) === phon(g)) return 0;
    if (/\d/.test(a + g) || Math.abs(a.length - g.length) > 4 || romans(form) !== romans(given)) return -1;
    var d = dist(a, g);
    if (d > slack(a.length)) return -1;
    var wa = wordsOf(form), wg = wordsOf(given);
    if (wa.length > 1 && wa.length === wg.length &&
      !wa.every(function (w, i) { return dist(w, wg[i]) <= Math.max(1, slack(w.length)); })) return -1;
    return d;
  }
  // A bank összes válaszlehetősége: ami egy másik ismert válasz, az nem elgépelés
  // („Irak” ≠ „Irán”, „Olaszország” ≠ „Oroszország”).
  var known = null;
  function knownAnswers() {
    if (!known && data) {
      var seen = {};
      data.questions.forEach(function (q) { q.o.forEach(function (o) { var n = fnorm(o); if (n.length > 2 && n.length <= 40) seen[n] = 1; }); });
      known = Object.keys(seen);
    }
    return known || [];
  }
  // Ugyanannak a névnek két írásmódja a bankban – ezek egymásnak elgépelései maradhatnak.
  var SAME = ['freya freyja', 'sleipnir szleipnir', 'jupiter iuppiter', 'nebukadneccar nabukadneccar', 'giacchinorossini gioacchinorossini'];
  function sameThing(a, b) {
    return a.indexOf(b) === 0 || b.indexOf(a) === 0 || SAME.some(function (p) { return p === a + ' ' + b || p === b + ' ' + a; });
  }
  // forms: az elfogadott alakok; wrong: a kérdés rossz válaszlehetőségei.
  function accepts(given, forms, wrong) {
    var g = fnorm(given), best = -1, hit = '';
    if (!g) return false;
    for (var i = 0; i < forms.length; i++) {
      var d = typos(forms[i], given);
      if (d === 0) return true;
      if (d > 0 && (best < 0 || d < best)) { best = d; hit = fnorm(forms[i]); }
    }
    if (best < 0) return false;
    var good = forms.map(fnorm);
    if (wrong.some(function (w) { w = fnorm(w); return good.indexOf(w) < 0 && dist(w, g) <= best; })) return false;
    return !knownAnswers().some(function (k) {
      return Math.abs(k.length - g.length) < best && good.indexOf(k) < 0 && !sameThing(k, hit) && lev(k, g) < best;
    });
  }
  function fnorm(s) { return norm(String(s).replace(/(^|\s)(?:és|and|&)(?=\s|$)/gi, '$1and')); }
  function isName(w) { var c = w.charAt(0); return c !== c.toLowerCase() && !/^[IVXLCDM]+\.?$/.test(w); }
  function freeNames(q) {
    if (q._fn) return q._fn;
    var others = q.o.filter(function (_, i) { return i !== q.c; }).map(fnorm), out = [];
    freeRaw(q).forEach(function (alt) {
      var w = alt.replace(/[(),]/g, ' ').split(/\s+/).filter(Boolean);
      for (var i = 0; i < w.length; i++) {
        for (var j = i + 1; j <= w.length; j++) {
          if (i === 0 && j === w.length) continue;
          var part = w.slice(i, j);
          if (!part.some(isName)) continue;
          var n = fnorm(part.join(' '));
          if (n.length < 3 || /^\d+$/.test(n) || out.indexOf(n) >= 0) continue;
          if (others.some(function (o) { return o.indexOf(n) >= 0; })) continue;
          out.push(n);
        }
      }
    });
    return (q._fn = out);
  }
  function wrongOf(q) { return q ? q.o.filter(function (_, i) { return i !== q.c; }) : []; }
  function freeCorrect(given, q) { return accepts(given, freeForms(q).concat(freeNames(q)), wrongOf(q)); }

  // Két játékmód ugyanazon a felületen: „np” (9+1, párok) és „ov” (Összeolvasva). A lejátszott
  // játékok és a félbehagyott játék módonként külön tárolódik (cg.np.*, cg.ov.*).
  function isOv(game) { return game.type === OV; }
  function modeGames(mode) { return npData.games.filter(function (g) { return (mode === 'ov') === isOv(g); }); }
  function npItems(game) { return game.closer ? game.items.concat([game.closer]) : game.items; }
  function npLabel(game, i) { return game.closer && i === game.items.length ? '+1' : pad2(i + 1); }
  function npGame(id) { return npData.games.filter(function (g) { return g.id === id; })[0] || null; }
  function npPlayed(mode) { var p = load(mode + '.played', []); return Array.isArray(p) ? p : []; }
  function npLeft(mode) { var played = npPlayed(mode); return modeGames(mode).filter(function (g) { return played.indexOf(g.id) < 0; }); }
  function npDraft(mode) {
    var d = load(mode + '.draft', null);
    var game = d && npData ? npGame(d.id) : null;
    if (game && (mode === 'ov') !== isOv(game)) game = null;
    return game && Array.isArray(d.answers) && d.answers.length === npItems(game).length ? { game: game, answers: d.answers } : null;
  }
  function npPick(mode) {
    var left = npLeft(mode);
    if (!left.length) { store(mode + '.played', []); left = modeGames(mode); }   // elfogytak: új kör
    return left[Math.floor(Math.random() * left.length)];
  }

  function npCardHTML(mode, name, extra) {
    var all = modeGames(mode).length;
    if (!all) return '';
    var draft = npDraft(mode), left = npLeft(mode).length;
    return '<button class="np-card" id="' + mode + '"><span class="name disp">' + name + '</span>' +
      '<span class="sub">' + (draft ? 'Félbehagyott játék folytatása' : extra + all + ' játék' + (left && left < all ? ', ebből ' + left + ' új' : '')) +
      ' · beírós válaszok</span></button>';
  }
  function npHomeHTML() {
    if (!npData || !npData.games.length) return '';
    return '<section><div class="group-head np-head"><h2>9+1</h2></div>' +
      npCardHTML('np', 'Kilenc kérdés, egy összefüggés', '') +
      npCardHTML('ov', 'Összeolvasva', 'Kilenc kezdőbetű, egy szó · ') + '</section>';
  }

  function startNine(fresh, mode) {
    VOICE.cancel();
    holdAdvance();
    stopAudio();
    round = null;
    logNine();
    var draft = fresh ? null : npDraft(mode);
    var game = draft ? draft.game : npPick(mode);
    var answers = npItems(game).map(function (_, i) { return draft && typeof draft.answers[i] === 'string' ? draft.answers[i] : ''; });
    nine = { mode: mode, game: game, answers: answers, result: null, accepted: [], warned: false, logged: false, t0: Date.now() };
    renderNine();
  }

  /* ---------- Összeolvasva ---------- */
  // Kilenc kérdés a kérdésbankból (1–3. könnyű, 4–6. közepes, 7–9. nehéz); a válaszok kezdőbetűi
  // felülről lefelé egy kilencbetűs szót adnak, a +1 a kirakott szóról kérdez. Az összevetés
  // elnézőbb a 9+1-nél: elgépelést is elfogad, mint a 3. blokk (a válaszok a bankból jönnek).
  var OV = 'összeolvasva';
  var OV_RULE = 'Kilenc kérdés: a válaszok kezdőbetűi felülről lefelé összeolvasva egy kilencbetűs szót adnak. ' +
    'Személyneveknél a vezetéknév kezdőbetűje számít (Neil Armstrong: A). ' +
    'Az 1–3. kérdés könnyű, a 4–6. közepes, a 7–9. nehéz, mindegyik más témakörből. A +1 kérdés a kirakott szóról szól.';
  var OV_LEVELS = ['Könnyű', 'Közepes', 'Nehéz'];
  // A beírt válasz kezdőbetűje (a névelőt átugorja); a több jegyű magyar betű (cs, sz, dzs…) egynek számít.
  var OV_MULTI = ['dzs', 'cs', 'dz', 'gy', 'ly', 'ny', 'sz', 'ty', 'zs'];
  function ovLetter(s) {
    var w = String(s).trim().replace(/^(?:a|az|the)\s+/i, ''), low = w.toLowerCase();
    if (!w) return '';
    var m = OV_MULTI.filter(function (d) { return low.indexOf(d) === 0; })[0];
    return w.slice(0, m ? m.length : 1).toUpperCase();
  }
  // A beírt válasz betűje egy kérdésnél: ha a válasz helyes, a kérdés saját betűje (névnél a vezetéknévé), különben a kezdőbetű.
  function ovTyped(s, it) { return it && it.l && ovCorrect(s, it) ? it.l : ovLetter(s); }
  function ovTypedAll() { var items = npItems(nine.game); return nine.answers.slice(0, 9).map(function (a, i) { return ovTyped(a, items[i]); }); }
  function ovWordLetters(game) { return game.letters || game.word.split(''); }
  function bankQ(id) { return id && data ? data.questions.filter(function (q) { return q.id === id; })[0] : null; }
  function ovCorrect(given, item) {
    if (item._w === undefined) item._w = wrongOf(bankQ(item.id));
    return accepts(given, [].concat.apply([], item.a.map(islands)), item._w);
  }
  // A betűsor: játék közben a beírt válaszok kezdőbetűi, kiértékelés után a szó betűi (helyes/hibás).
  function ovStripHTML(letters, states, label) {
    return '<div class="ov-strip' + (states ? '' : ' live') + '" role="img" aria-label="' + esc(label) + '">' + letters.map(function (l, i) {
      return '<span class="ov-tile disp' + (states ? ' ' + states[i] : l ? ' set' : '') + (l && l.length > 1 ? ' multi' : '') + '" data-i="' + i + '">' + esc(l || '') + '</span>';
    }).join('') + '</div>';
  }
  function ovTypedLabel() {
    var w = ovTypedAll().map(function (l) { return l || '_'; }).join(' ');
    return 'A beírt válaszok kezdőbetűi: ' + w;
  }

  function renderNine() {
    var game = nine.game, items = npItems(game), n = items.length, pairs = !game.closer, ov = isOv(game);
    var filled = nine.answers.filter(function (a) { return a.trim(); }).length;
    var cl = clusterHTML(n, nine.answers.map(function (a) { return a.trim() ? 'set' : ''; }), {
      W: 96, H: 112, top: 22, rmax: 11, roll: false, cur: 0, anim: 'pop', label: 'Kitöltve ' + filled + ' a ' + n + ' válaszból'
    });
    var rows = items.map(function (it, i) {
      var label = npLabel(game, i);
      return ((pairs ? i === 5 : i === n - 1) ? '<hr class="np-sep">' : '') +
        (ov && i < 9 && i % 3 === 0 ? '<h2 class="ov-level">' + OV_LEVELS[i / 3] + '</h2>' : '') +
        '<label class="np-item"><span class="np-num disp" aria-hidden="true">' + label + '</span>' +
        '<span class="np-q"><span class="sr">' + label + '. kérdés: </span>' + rich(it.q) + '</span>' +
        (it.i ? '<img class="np-img" src="' + esc(mediaUrl(it.i)) + '" alt="A kérdéshez tartozó kép" loading="lazy">' : '') +
        '<span class="voice"><input class="np-in" type="text" data-i="' + i + '" value="' + esc(nine.answers[i]) + '" autocomplete="off" autocapitalize="off" ' +
        'autocorrect="off" spellcheck="false" enterkeyhint="' + (i === n - 1 ? 'done' : 'next') + '">' + micHTML() + '</span></label>';
    }).join('');
    app.innerHTML =
      '<div class="qhead"><div class="qhead-left"><div class="qhead-row">' +
      '<button class="close" id="quit" aria-label="Kilépés a játékból">' + ICON.x + '</button>' +
      '<span class="topic-label">' + (ov ? 'Összeolvasva' : '9+1' + (pairs ? ' · párok' : '')) + '</span></div>' + palsHTML() + '</div>' + cl.html + '</div>' +
      '<p class="np-rule">' + (ov ? OV_RULE : pairs ? NP_PAIRS_RULE : NP_RULE) + ' A kiértékelésig bármelyik válaszodat javíthatod.</p>' + voiceLangHTML() +
      (ov ? ovStripHTML(ovTypedAll(), null, ovTypedLabel()) : '') +
      '<div class="np-form" id="npform">' + rows + '</div>' +
      '<p class="np-warn" id="npwarn" role="status"></p>' +
      '<button class="cta next" id="np-check">Kiértékelés</button>';
    window.scrollTo(0, 0);
  }

  function npInput(el) {
    var i = Number(el.getAttribute('data-i'));
    nine.answers[i] = el.value;
    nine.warned = false;
    var warn = document.getElementById('npwarn');
    if (warn) warn.textContent = '';
    store(nine.mode + '.draft', { id: nine.game.id, answers: nine.answers });
    var berry = app.querySelector('.berry[data-i="' + i + '"]');
    if (berry) berry.className = 'berry' + (el.value.trim() ? ' set' : '');
    var tile = isOv(nine.game) && i < 9 ? app.querySelector('.ov-tile[data-i="' + i + '"]') : null;
    if (tile) {
      var l = ovTyped(el.value, npItems(nine.game)[i]);
      tile.textContent = l;
      tile.className = 'ov-tile disp' + (l ? ' set' : '') + (l.length > 1 ? ' multi' : '');
      tile.parentNode.setAttribute('aria-label', ovTypedLabel());
    }
  }

  function checkNine() {
    VOICE.flush();
    var game = nine.game, items = npItems(game);
    var empty = nine.answers.filter(function (a) { return !a.trim(); }).length;
    if (empty && !nine.warned) {       // véletlen koppintás ellen: üres válasznál egyszer visszakérdez
      nine.warned = true;
      document.getElementById('npwarn').textContent = empty + ' válasz még üres. Ha így is kéred a kiértékelést, koppints újra.';
      return;
    }
    var match = isOv(game) ? ovCorrect : npCorrect;
    nine.result = items.map(function (it, i) { return match(nine.answers[i], it); });
    var played = npPlayed(nine.mode);
    if (played.indexOf(game.id) < 0) played.push(game.id);
    store(nine.mode + '.played', played);
    store(nine.mode + '.draft', null);
    nine.secs = (Date.now() - nine.t0) / 1000;
    renderNineResult();
  }
  // Ha a gép tévesen hibásnak ítélte a választ, a játékos az eredménylistában elfogadtathatja.
  function acceptNine(i) {
    if (!nine || !nine.result || nine.result[i] || !nine.answers[i].trim()) return;
    nine.result[i] = true;
    nine.accepted[i] = true;
    var y = window.pageYOffset;
    renderNineResult();
    window.scrollTo(0, y);
    var li = app.querySelectorAll('.review li')[i];
    if (li) { li.tabIndex = -1; li.focus({ preventScroll: true }); }
  }

  function renderNineResult() {
    var game = nine.game, items = npItems(game), n = items.length, pairs = !game.closer, ov = isOv(game);
    var okN = nine.result.filter(Boolean).length, bad = n - okN;
    var cl = clusterHTML(n, nine.result.map(function (ok) { return ok ? 'ok' : 'bad'; }), {
      W: 240, H: 250, top: 44, rmax: 27, roll: false, cur: 0, anim: 'fall',
      label: 'A játék fürtje: ' + okN + ' helyes, ' + bad + ' hibás válasz'
    });
    var link = ov
      ? '<div class="why good"><h2 class="disp">Összeolvasva: ' + esc(game.word) + '</h2>' +
        ovStripHTML(ovWordLetters(game), nine.result.slice(0, 9).map(function (ok) { return ok ? 'ok' : 'bad'; }),
          'A szó: ' + game.word + '. Helyes betűk: ' + nine.result.slice(0, 9).filter(Boolean).length + ' a 9-ből') +
        (game.note ? '<p>' + esc(game.note) + '</p>' : '') + '</div>'
      : pairs
      ? '<div class="why good"><h2 class="disp">' + esc(game.theme) + '</h2><p>' + esc(game.pairs.join(' · ')) + '</p></div>'
      : '<div class="why good"><h2 class="disp">Összefüggés: ' + esc(game.link) + '</h2>' + (game.note ? '<p>' + esc(game.note) + '</p>' : '') + '</div>';
    var review = items.map(function (it, i) {
      var ok = nine.result[i], given = nine.answers[i].trim();
      // Összeolvasásnál a helyes válasz mindig látszik, kiemelt kezdőbetűvel, a forrás témakörrel és a magyarázattal.
      var a0 = it.a[0], lp = ov ? it.lp || 0 : 0, ln = ov ? (it.l || ovLetter(a0)).length : 0;
      var right = ov ? esc(a0.slice(0, lp)) + '<strong>' + esc(a0.slice(lp, lp + ln)) + '</strong>' + esc(a0.slice(lp + ln)) : esc(a0);
      return '<li><p class="rq">' + npLabel(game, i) + '. ' + rich(it.q) + '</p>' +
        '<p class="' + (ok ? 'ra' : 'rb') + '"><b>' + (ok ? '✓ ' + (nine.accepted[i] ? 'Elfogadva' : 'Talált') : given ? '✗ Nem talált' : '– Üres') + '</b>' + (given ? ': ' + esc(given) : '') + '</p>' +
        // Jó válasznál nem „Helyes: …” áll itt, mert az hibajelzésnek látszana.
        (ok ? (ov ? '<p class="rk">A megoldás: ' + right + '</p>' : '') : '<p class="ra">A helyes válasz: ' + right + '</p>') +
        (it.k ? '<p class="rk">' + esc(it.k) + '</p>' : '') +
        (ov && it.src ? '<p class="rk">' + esc(it.src) + (i < 9 ? ' · ' + OV_LEVELS[Math.floor(i / 3)].toLowerCase() : '') + (it.e ? ' – ' + rich(it.e) : '') + '</p>' : '') +
        (!ok && given ? '<button class="hold np-accept" data-i="' + i + '" aria-label="Mégis jó: ' + esc(given) + '">' + ICON.check + '<span>Mégis jó!</span></button>' : '') + '</li>';
    }).join('');
    app.innerHTML =
      '<div class="rhead"><span class="topic-label">' + (ov ? 'Összeolvasva' : '9+1 · ' + esc(game.type)) + '</span>' + palsHTML() + '</div>' +
      '<div class="rcluster">' + cl.html + '</div>' +
      '<div class="score disp"><b>' + okN + '</b><span aria-hidden="true">/' + n + '</span></div>' +
      '<h1 class="verdict disp">' + (bad ? okN + ' gyöngyszem, ' + bad + ' mazsola' : 'Hibátlan szüret: ' + n + ' gyöngyszem') + '</h1>' +
      link +
      '<section class="review-wrap"><h2>A tíz válasz</h2><ul class="review">' + review + '</ul></section>' +
      '<div class="actions"><button class="cta" id="np-again">' + (ov ? 'Új összeolvasás' : 'Új 9+1') + '</button><button class="ghost" id="home">Vissza a témákhoz</button></div>';
    window.scrollTo(0, 0);
  }

  /* ---------- diktálás (voice.js) ---------- */
  var VOICE = window.CGVoice || { on: false, cancel: function () {}, flush: function () {} };
  var VOICE_LANGS = { 'hu-HU': 'magyar', 'en-US': 'angol' };   // angol: dalcímekhez, idegen nevekhez
  function voiceLang() { var l = load('voice', 'hu-HU'); return VOICE_LANGS[l] ? l : 'hu-HU'; }
  function micHTML() {
    return VOICE.on ? '<button class="mic" type="button" aria-label="Diktálás" aria-pressed="false">' + ICON.mic + '</button>' : '';
  }
  function voiceLangHTML() {
    return VOICE.on ? '<button class="voice-lang" type="button">Diktálás nyelve: <b>' + VOICE_LANGS[voiceLang()] + '</b></button>' : '';
  }
  function toggleVoiceLang(btn) {
    VOICE.cancel();
    store('voice', voiceLang() === 'hu-HU' ? 'en-US' : 'hu-HU');
    btn.querySelector('b').textContent = VOICE_LANGS[voiceLang()];
  }
  function voiceMsg(wrap, text) {
    app.querySelectorAll('.voice-msg').forEach(function (m) { m.remove(); });
    if (text) wrap.insertAdjacentHTML('afterend', '<span class="voice-msg" role="status">' + esc(text) + '</span>');
  }
  // A mezőbe írja a hallott szöveget. Ha a felismerő több változata közül valamelyik jó válasz, azt
  // választja: a hasonló hangzású félrehallás ne a játékos hibája legyen.
  function dictate(btn) {
    if (btn.classList.contains('on')) return VOICE.stop();
    var wrap = btn.parentNode, el = wrap.querySelector('input'), match;
    if (nine) {
      var item = npItems(nine.game)[Number(el.getAttribute('data-i'))], ov = isOv(nine.game);
      match = function (c) { return ov ? ovCorrect(c, item) : npCorrect(c, item); };
    } else {
      var q = round.items[round.idx].q;
      match = function (c) { return freeCorrect(c, q); };
    }
    function put(v) { el.value = v; if (nine) npInput(el); }
    VOICE.cancel();
    var resume = !audio.paused && !audio.ended;      // a zene ne szóljon bele a mikrofonba
    audio.pause();
    btn.classList.add('on');
    btn.setAttribute('aria-pressed', 'true');
    btn.setAttribute('aria-label', 'Diktálás leállítása');
    if (document.activeElement && document.activeElement.tagName === 'INPUT') document.activeElement.blur();
    voiceMsg(wrap, 'Hallgatlak…');
    VOICE.start(voiceLang(), {
      text: put,
      end: function (alts, err) {
        btn.classList.remove('on');
        btn.setAttribute('aria-pressed', 'false');
        btn.setAttribute('aria-label', 'Diktálás');
        voiceMsg(wrap, err);
        if (alts.length) put(VOICE.candidates(alts).filter(match)[0] || alts[0]);
        if (resume && audio.getAttribute('src')) { var p = audio.play(); if (p && p.catch) p.catch(function () {}); }
        if (alts.length && window.matchMedia && matchMedia('(pointer: fine)').matches) el.focus({ preventScroll: true });
      }
    });
  }

  /* ---------- hang ---------- */
  function playAudio(url) {
    audio.src = url;
    audio.currentTime = 0;
    var p = audio.play();
    if (p && p.catch) p.catch(function () { syncPlayer(); });
  }
  function stopAudio() { audio.pause(); audio.removeAttribute('src'); }
  function syncPlayer() {
    var player = document.getElementById('player'), btn = document.getElementById('play');
    if (!player || !btn) return;
    var playing = !audio.paused && !audio.ended;
    player.classList.toggle('playing', playing);
    btn.innerHTML = playing ? ICON.pause : ICON.play;
    btn.setAttribute('aria-label', playing ? 'Szünet' : 'Lejátszás');
  }
  ['play', 'playing', 'pause', 'ended'].forEach(function (ev) { audio.addEventListener(ev, syncPlayer); });
  function syncTime() {
    var t = document.getElementById('time'), sk = document.getElementById('seek');
    if (t) t.textContent = mmss(audio.currentTime);
    if (sk && !scrubbing) { sk.value = audio.currentTime; sk.setAttribute('aria-valuetext', mmss(audio.currentTime)); }
  }
  function syncDuration() {
    var sk = document.getElementById('seek'), d = document.getElementById('dur');
    if (!isFinite(audio.duration) || !audio.duration) return;
    if (sk) sk.max = audio.duration;
    if (d) d.textContent = mmss(audio.duration);
  }
  audio.addEventListener('timeupdate', syncTime);
  audio.addEventListener('loadedmetadata', syncDuration);
  audio.addEventListener('durationchange', syncDuration);
  audio.addEventListener('error', function () {
    var e = document.getElementById('aerr');
    if (e && audio.getAttribute('src')) e.hidden = false;
    syncPlayer();
  });

  /* ---------- események ---------- */
  app.addEventListener('click', function (ev) {
    var t = ev.target.closest('button');
    if (!t) return;
    if (t.classList.contains('mic')) { ev.preventDefault(); return dictate(t); }
    if (t.classList.contains('voice-lang')) return toggleVoiceLang(t);
    if (t.classList.contains('pal')) return setPal(t.getAttribute('data-id'));
    if (t.classList.contains('topic')) {
      // Altémás témakör: ha minden altémája ki van választva, mindet leveszi, különben mindet kiválasztja.
      var tp = data.topics.filter(function (x) { return x.key === t.getAttribute('data-key'); })[0];
      var on = topicState(tp) !== 'true';
      units(tp).forEach(function (u) { if (on) sel.add(u); else sel.delete(u); });
      syncPressed();
      store('sel', Array.from(sel));
      return updateBar();
    }
    if (t.classList.contains('sub')) {
      var u = t.getAttribute('data-unit');
      if (sel.has(u)) sel.delete(u); else sel.add(u);
      syncPressed();
      store('sel', Array.from(sel));
      return updateBar();
    }
    if (t.classList.contains('chev')) {
      var ck = t.getAttribute('data-key'), box = document.getElementById(t.getAttribute('aria-controls'));
      if (open.has(ck)) open.delete(ck); else open.add(ck);
      t.setAttribute('aria-expanded', open.has(ck));
      if (box) box.hidden = !open.has(ck);
      store('open', Array.from(open));
      return;
    }
    if (t.classList.contains('group-all')) {
      var g = t.getAttribute('data-group');
      var ts = data.topics.filter(function (x) { return x.group === g; });
      var all = ts.every(function (x) { return topicState(x) === 'true'; });
      ts.forEach(function (x) { units(x).forEach(function (u) { if (all) sel.delete(u); else sel.add(u); }); });
      syncPressed();
      store('sel', Array.from(sel));
      return updateBar();
    }
    if (t.classList.contains('opt')) return answer(Number(t.getAttribute('data-pos')));
    if (t.id === 'start') {
      var n = Number(document.getElementById('n').value);
      var qs = drawQuestions(n);
      if (qs.length) startRound(qs, free);
      return;
    }
    if (t.id === 'np' || t.id === 'ov') return startNine(false, t.id);
    if (t.id === 'np-check') return checkNine();
    if (t.id === 'np-again') return startNine(true, nine.mode);
    if (t.id === 'accept') return acceptFree();
    if (t.classList.contains('np-accept')) return acceptNine(Number(t.getAttribute('data-i')));
    if (t.id === 'next') return nextQuestion();
    if (t.id === 'hold') return holdAdvance();
    if (t.id === 'play') { if (audio.paused) { var p = audio.play(); if (p && p.catch) p.catch(function () {}); } else audio.pause(); return; }
    if (t.id === 'quit' || t.id === 'home') return renderHome();
    if (t.id === 'retry') {
      var wrong = round.items.filter(function (it, i) { return !round.results[i]; }).map(function (it) { return it.q; });
      return startRound(shuffle(wrong), round.free);
    }
  });

  app.addEventListener('submit', function (ev) {
    if (ev.target.id !== 'freeform') return;
    ev.preventDefault();
    answerFree();
  });

  app.addEventListener('input', function (ev) {
    if (ev.target.matches('.free-in, .np-in')) VOICE.cancel();   // gépelésnél a diktálás ne írja felül
    if (nine && ev.target.classList.contains('np-in')) return npInput(ev.target);
    if (ev.target.id === 'seek') {
      scrubbing = true;
      holdAdvance();
      var v = Number(ev.target.value);
      document.getElementById('time').textContent = mmss(v);
      ev.target.setAttribute('aria-valuetext', mmss(v));
      if (isFinite(audio.duration)) audio.currentTime = v;
      return;
    }
    if (ev.target.id !== 'n') return;
    wantN = Number(ev.target.value);
    document.getElementById('nout').textContent = wantN;
    store('n', wantN);
  });

  app.addEventListener('change', function (ev) {
    if (ev.target.id === 'free') { free = ev.target.checked; store('free', free); return updateBar(); }
    if (ev.target.id === 'nick') { STATS.setNick(ev.target.value); ev.target.value = STATS.nick(); return; }
    if (ev.target.id !== 'seek') return;
    scrubbing = false;
    if (isFinite(audio.duration)) audio.currentTime = Number(ev.target.value);
    if (audio.paused) { var p = audio.play(); if (p && p.catch) p.catch(function () {}); }
  });

  document.addEventListener('visibilitychange', function () { if (document.hidden) logNine(); });
  window.addEventListener('pagehide', logNine);
  document.addEventListener('keydown', function (ev) {
    if (nine && ev.key === 'Enter' && ev.target.classList && ev.target.classList.contains('np-in')) {
      ev.preventDefault();             // Enter: a következő mezőre, az utolsóról a Kiértékelés gombra
      var ins = app.querySelectorAll('.np-in'), at = Number(ev.target.getAttribute('data-i'));
      (ins[at + 1] || document.getElementById('np-check')).focus();
      return;
    }
    if (!round || ev.altKey || ev.ctrlKey || ev.metaKey) return;
    if (ev.target.id === 'seek') return;
    if (ev.target.id === 'freein') return;           // Enter: a form submit eseménye küldi be
    var it = round.items[round.idx];
    if (!it) return;
    if (round.free) {
      if (it.pick !== null && ev.key === 'Enter' && ev.target.tagName !== 'BUTTON') { ev.preventDefault(); nextQuestion(); }
      return;
    }
    if (!document.getElementById('opts')) return;
    if (it.pick === null) {
      var k = ev.key.toUpperCase();
      var pos = '1234'.indexOf(k) >= 0 ? Number(k) - 1 : KEYS.indexOf(k);
      if (pos >= 0 && pos < it.order.length) { ev.preventDefault(); answer(pos); }
    } else if (ev.key === 'Enter' && ev.target.tagName !== 'BUTTON') { ev.preventDefault(); nextQuestion(); }
  });

  /* ---------- indulás ---------- */
  setPal(load('pal', 'green'));
  wantN = Math.max(1, Math.min(MAX_N, Number(load('n', 10)) || 10));
  free = load('free', false) === true;
  // A 9+1 játékok fájlja nem kötelező: ha nem tölthető be, a felület nélküle indul.
  var npReady = fetch('data/kilenc_plusz_egy.json').then(function (r) { return r.ok ? r.json() : null; })
    .then(function (d) { npData = d && Array.isArray(d.games) ? d : null; }).catch(function () { npData = null; });
  fetch('data/questions.json').then(function (r) {
    if (!r.ok) throw new Error(r.status);
    return r.json();
  }).then(function (d) {
    return npReady.then(function () { return d; });
  }).then(function (d) {
    data = d;
    var tByKey = {};
    d.topics.forEach(function (t) {
      tByKey[t.key] = t;
      topicName[t.key] = t.name;
      unitName[t.key] = t.name;
      if (t.subs) t.subs.forEach(function (s) { unitName[unitKey(t, s.key)] = t.name + ' · ' + s.name; });
    });
    d.questions.forEach(function (q) {
      var t = tByKey[q.t];
      q.u = t && t.subs ? unitKey(t, q.s || '') : q.t;
      (byUnit[q.u] = byUnit[q.u] || []).push(q);
    });
    // A korábban elmentett témakulcs altémás témakörnél az összes altémát jelenti.
    (load('sel', []) || []).forEach(function (k) {
      if (byUnit[k]) sel.add(k);
      else if (tByKey[k] && tByKey[k].subs) units(tByKey[k]).forEach(function (u) { sel.add(u); });
    });
    (load('open', []) || []).forEach(function (k) { if (tByKey[k] && tByKey[k].subs) open.add(k); });
    renderHome();
  }).catch(function () {
    app.innerHTML = '<p class="loading">A kérdések nem tölthetők be. A felületet webszerverről kell megnyitni ' +
      '(a repó gyökeréből: <code>python -m http.server</code>, majd <code>/web/</code>), és a ' +
      '<code>web/data/questions.json</code> fájlnak léteznie kell (<code>python scripts/export_web.py</code>).</p>';
  });
})();
