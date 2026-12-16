/* Csabagyöngye – diktálás (beszéd → szöveg) a beírós válaszokhoz. A böngésző beépített
   beszédfelismerőjét használja (Web Speech API); a hangot a böngésző szolgáltatása dolgozza fel
   (Chrome-nál a Google), az oldal nem tárolja és nem küldi sehová. Ahol nincs ilyen
   (pl. Firefox), ott a CGVoice.on hamis, és az app.js nem tesz ki mikrofongombot. */
(function () {
  'use strict';

  var SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  var MAX_MS = 12000;                // ennél tovább egy válaszra nem figyel
  var STOP_MS = 1500;                // leállítás után ennyit vár a végleges szövegre
  var cur = null;

  var ERR = {
    'not-allowed': 'A diktálás nincs engedélyezve. Engedélyezd a mikrofont a böngészőben, vagy használd a billentyűzet mikrofonját.',
    'service-not-allowed': 'Itt nem megy a beépített diktálás. Használd a billentyűzet mikrofonját.',
    'language-not-supported': 'Ezt a nyelvet a böngésző nem ismeri fel. Használd a billentyűzet mikrofonját.',
    'audio-capture': 'Nem találok mikrofont.',
    'network': 'A beszédfelismerő nem érhető el. Ellenőrizd a netkapcsolatot.',
    'no-speech': 'Nem hallottam semmit. Koppints újra a mikrofonra.'
  };

  function clean(s) { return String(s || '').replace(/\s+/g, ' ').trim().replace(/[.,?!…]+$/, ''); }

  /* ---------- kimondott számok ---------- */
  var ONES = { nulla: 0, egy: 1, 'kettő': 2, 'két': 2, 'három': 3, 'négy': 4, 'öt': 5, hat: 6, 'hét': 7, nyolc: 8, kilenc: 9 };
  var TENS = { tizen: 10, 'tíz': 10, huszon: 20, 'húsz': 20, harminc: 30, negyven: 40, 'ötven': 50, hatvan: 60, hetven: 70, nyolcvan: 80, kilencven: 90 };
  function below100(s) {
    if (!s) return 0;
    if (s in ONES) return ONES[s];
    for (var t in TENS) {
      if (s === t) return TENS[t];
      if (s.indexOf(t) === 0 && ONES[s.slice(t.length)] > 0) return TENS[t] + ONES[s.slice(t.length)];
    }
    return NaN;
  }
  function below1000(s) {
    var i = s.indexOf('száz');
    return i < 0 ? below100(s) : (i ? ONES[s.slice(0, i)] : 1) * 100 + below100(s.slice(i + 4));
  }
  // „ezerkilencszázhetvennyolc” → 1978; ha a szöveg nem (csak) szám, NaN.
  function number(text) {
    var s = text.toLowerCase().replace(/[\s-]+/g, '');
    if (!s) return NaN;
    var i = s.indexOf('ezer');
    return i < 0 ? below1000(s) : (i ? below1000(s.slice(0, i)) : 1) * 1000 + below1000(s.slice(i + 4));
  }

  /* ---------- sorszámok: „második Ulászló”, „2. Ulászló” → „II. Ulászló” ---------- */
  var ORD = ['első', 'második', 'harmadik', 'negyedik', 'ötödik', 'hatodik', 'hetedik', 'nyolcadik', 'kilencedik', 'tizedik',
    'tizenegyedik', 'tizenkettedik', 'tizenharmadik', 'tizennegyedik', 'tizenötödik', 'tizenhatodik', 'tizenhetedik',
    'tizennyolcadik', 'tizenkilencedik', 'huszadik', 'huszonegyedik', 'huszonkettedik', 'huszonharmadik'];
  function roman(n) {
    var out = '';
    [[10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']].forEach(function (p) { while (n >= p[0]) { out += p[1]; n -= p[0]; } });
    return out;
  }
  function ordinals(text) {
    return text.split(' ').map(function (w, i, all) {
      if (i === all.length - 1) return w;
      var d = /^(\d{1,2})\.$/.exec(w), n = d ? Number(d[1]) : ORD.indexOf(w.toLowerCase()) + 1;
      return n > 0 && n < 40 ? roman(n) + '.' : w;
    }).join(' ');
  }

  // A felismerő változatai és ezek számmal, illetve római számmal írt alakja, ismétlés nélkül.
  function candidates(alts) {
    var out = [];
    alts.forEach(function (a) {
      var n = number(a);
      [a, ordinals(a), isNaN(n) ? '' : String(n)].forEach(function (c) { if (c && out.indexOf(c) < 0) out.push(c); });
    });
    return out;
  }

  /* ---------- felismerés ---------- */
  // cb.text(szöveg): menet közbeni szöveg; cb.end(változatok, hibaüzenet): egyszer, a végén.
  function finish(s, quiet) {
    if (s.done) return;
    s.done = true;
    clearTimeout(s.timer);
    if (cur === s) cur = null;
    try { s.rec.abort(); } catch (e) { /* már leállt */ }
    s.cb.end(quiet ? [] : s.alts, quiet || s.alts.length ? '' : ERR[s.err] || ERR['no-speech']);
  }
  function start(lang, cb) {
    if (cur) finish(cur, true);
    var rec = new SR(), s = { rec: rec, cb: cb, alts: [], err: '', done: false, timer: null };
    rec.lang = lang;
    rec.continuous = false;
    rec.interimResults = true;
    rec.maxAlternatives = 5;
    rec.onresult = function (ev) {
      if (s.done) return;
      var rs = ev.results, alts = [], i;
      if (rs.length === 1) for (i = 0; i < rs[0].length; i++) alts.push(clean(rs[0][i].transcript));
      else { var all = ''; for (i = 0; i < rs.length; i++) all += ' ' + rs[i][0].transcript; alts.push(clean(all)); }
      alts = alts.filter(Boolean);
      if (!alts.length) return;
      s.alts = alts;
      cb.text(alts[0]);
    };
    rec.onerror = function (ev) { s.err = ev.error; };
    rec.onend = function () { finish(s); };
    s.timer = setTimeout(function () { finish(s); }, MAX_MS);
    cur = s;
    try { rec.start(); } catch (e) { s.err = 'service-not-allowed'; finish(s); }
  }
  // Megvárja a végleges szöveget (a mikrofon újbóli megnyomása).
  function stop() {
    var s = cur;
    if (!s) return;
    clearTimeout(s.timer);
    s.timer = setTimeout(function () { finish(s); }, STOP_MS);
    try { s.rec.stop(); } catch (e) { finish(s); }
  }

  window.CGVoice = {
    on: !!SR,
    start: start,
    stop: stop,
    flush: function () { if (cur) finish(cur); },         // azonnal lezár az eddig hallottakkal (beküldés)
    cancel: function () { if (cur) finish(cur, true); },  // eldobja (kilépés, gépelés)
    candidates: candidates
  };
})();
