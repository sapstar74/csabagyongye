"""A 9+1 játékok exportálása a webes felülethez (web/data/kilenc_plusz_egy.json).

Futtatás a repó gyökeréből:  python scripts/export_kilenc_plusz_egy.py

A forrás a kilenc_plusz_egy/ mappa, kategóriánként egy szövegfájl. Új vagy
módosított játék után újra kell futtatni, és a JSON-t is commitolni kell.

Háromféle játék van:
- 9+1: kilenc kérdés válaszai összefüggnek, a +1 kérdés válasza is ebbe az
  összefüggésbe illik (az összefüggést a játék csak a kiértékelés után írja ki);
- párok: tíz kérdés, az 1–6., 2–7., 3–8., 4–9. és 5–10. válasz párt alkot;
- összeolvasva (külön kártya a felületen): kilenc kérdés a kérdésbankból, a
  válaszok kezdőbetűi felülről lefelé összeolvasva egy kilencbetűs szót adnak,
  a +1 kérdés a kirakott szóról kérdez egy kevésbé ismert dolgot.

Sorformátum (a mezőket " | " választja el, az üres záró mezők elhagyhatók):

    # azonosító | összefüggés | magyarázat      9+1 játék fejléce
    # azonosító | téma                          páros játék fejléce
    = pár1; pár2; pár3; pár4; pár5              a páros játék megfejtései
    kérdés | válasz | elfogadott;… | kapcsolat | N
    ---                                         összetett szó: előtagok / utótagok határa
    + kérdés | válasz | elfogadott;… | kapcsolat     a +1 kérdés

Összeolvasva (osszeolvasva.txt):

    # azonosító | SZÓ | megjegyzés            fejléc (a szó kilenc magyar betű; cs, sz, dzs… egynek számít)
    @kérdésbank-azonosító | kérdés | elfogadott;…   a bankból vett kérdés (pl. @regények#72)
    + kérdés | válasz | elfogadott;…          a +1 kérdés: a kirakott szóról, kevésbé ismert tényre

A bankból jön a válasz (a helyes lehetőség), a kép, a magyarázat és – ha van – a nehézség; a kérdés
szövege átírható (üresen a bank szövege marad). Az 1–3. kérdés könnyű, a 4–6.
közepes, a 7–9. nehéz – ebben a sorrendben kell felírni. A Zászlók, a Zászlórészletek,
a Labdarúgó-pályafutások és a Sportlogók témakörből nem lehet kérdés (a nehéz zászlórészletből igen); ha a kérdésnek a bankban van
nehézsége ("difficulty"), annak egyeznie kell a helyével. Zenei kérdés nem lehet, és egy
játékon belül minden kérdés más témakörből jöjjön. Az idióta szavak témakör kérdése csak a
7–9. (nehéz) helyen állhat. A +1 kérdés a „kirakott szóra” hivatkozik.

"N" = nehéz kérdés (játékonként pontosan kettő, a zart_listak.txt-ben négy, könnyű nélkül). A mucimek.txt, a kettos_jelentes.txt, a nevado.txt és a markanevek.txt játékaiban
"K" = könnyű kérdés (pontosan három), a jelöletlen öt átlagos, köztük a +1; a kapcsolatot minden sorban meg kell adni. A "kapcsolat" a kiértékelés
után jelenik meg: összetett szónál maga az összetétel, rejtett listánál a
válaszban megbúvó listaelem. A „közös kezdőbetűk” játékokban az összefüggés a
három közös kezdőbetű (ékezet szerint is egyezniük kell).

A szkript ellenőrzi is a játékokat (kérdésszám, két nehéz kérdés, ismétlődő
válasz, összetételek, rejtett elemek, közös kezdőbetűk, az ételek hozzávalóinak átfedése,
összeolvasásnál a kezdőbetűk és a bankbeli kérdések), és hibánál nem ír fájlt.
"""

from __future__ import annotations

import json
import re
import sys
import unicodedata
from pathlib import Path
from urllib.parse import quote

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "kilenc_plusz_egy"
OUT = ROOT / "web" / "data" / "kilenc_plusz_egy.json"

COMPOUND, PAIRS, HIDDEN, FOOD = "összetett szó", "párok", "rejtett lista", "híres étel összetevői"
PREFIX = "közös kezdőbetűk"
TITLES = "műcímek kulcsszavai"
DOUBLE, EPONYM, BRAND = "kettős jelentés", "emberről elnevezve", "márkanevek"
LISTS = "zárt listák"                      # nehezebb: 4 nehéz (N), 6 átlagos kérdés, könnyű nincs
CITY = "városok"
LEVELED = (TITLES, DOUBLE, EPONYM, BRAND, CITY)   # 3 könnyű (K), 5 átlagos, 2 nehéz (N) kérdés
OV = "összeolvasva"
SOURCES = [
    ("osszetett_szo.txt", COMPOUND),
    ("muvek.txt", "mű címe, szereplői, helyszínei"),
    ("foldrajz.txt", "földrajzi egység"),
    ("szemelyisegek.txt", "híres személyiség"),
    ("etelek.txt", FOOD),
    ("parok.txt", PAIRS),
    ("rejtett_lista.txt", HIDDEN),
    ("kozos_kezdet.txt", PREFIX),
    ("mucimek.txt", TITLES),
    ("kettos_jelentes.txt", DOUBLE),
    ("nevado.txt", EPONYM),
    ("markanevek.txt", BRAND),
    ("zart_listak.txt", LISTS),
    ("varosok.txt", CITY),
    ("osszeolvasva.txt", OV),
]
# Több jegyű magyar betűk: egy betűnek számítanak (a szóban és a válasz elején is).
MULTI = ("dzs", "cs", "dz", "gy", "ly", "ny", "sz", "ty", "zs")


def hu_letters(s: str) -> list[str]:
    """A szöveg magyar betűi nagybetűvel; a több jegyű betűk (cs, sz, dzs…) egynek számítanak."""
    out, i, low = [], 0, s.lower()
    while i < len(s):
        n = next((len(m) for m in MULTI if low.startswith(m, i)), 1)
        out.append(s[i:i + n].upper())
        i += n
    return out

# Személyneveknél a vezetéknév kezdőbetűje számít. A magyar sorrendű név (Dózsa György) elöl,
# az idegen sorrendű (Neil Armstrong) hátul hordja a vezetéknevet; a kivételek (részecskés nevek,
# ragadványnevek, keleti sorrend) a kilenc_plusz_egy/nevek.txt-ben vannak: „Név | a számító rész”.
NAMES_FILE = SRC / "nevek.txt"
PERSON_TOPICS = ("festmények", "magyar_festmenyek", "építészek", "becenevek", "híres magyarok", "tudósok")
PARTICLES = {"van", "von", "de", "da", "der", "den", "di", "du", "le", "la", "del", "della", "dos", "das",
             "des", "ten", "ter", "al", "el", "bin", "ibn", "y", "zu", "af", "São", "Le", "La", "El", "De", "Van", "Von"}
HU_GIVEN = set("""István János Ferenc József László Sándor Mihály Imre Lajos Gyula Béla Károly Endre Miklós Pál Péter
Gábor György Zoltán Attila Tivadar Ignác Kálmán Ödön Géza Jenő Frigyes Ede Árpád Loránd Mátyás Sámuel Fülöp Dénes
Leó Lőrinc Tamás Ádám András Antal Balázs Bálint Benedek Bertalan Dániel Dezső Domokos Domonkos Elek Ernő Farkas
Gergely Gusztáv Győző Henrik Iván Jakab Kristóf Lipót Lukács Márton Máté Menyhért Mór Móric Nándor Oszkár Ottó
Pongrác Rezső Richárd Róbert Simon Szilveszter Tibor Titusz Viktor Vilmos Vince Zsigmond Zsolt Aladár Albert
Alfréd Barnabás Csaba Dávid Emil Ervin Gedeon Kornél Lázár Marcell Mózes Norbert Olivér Orbán Szabolcs Tihamér
Vazul Ányos Kelemen Kázmér Hugó Izidor Jónás Márk Artúr Bálint Rudolf Arisztid Jusztin Ákos Bence Levente Gáspár
Boldizsár Huba Előd Botond Kund Szilárd Zsombor Ambrus Benő Dömötör Egyed Félix Flórián Fábián Gellért Gyárfás
Mária Krisztina Katalin Erzsébet Ilona Júlia Margit Mónika Zsazsa Judit Éva Anna Ágnes Klára Terézia Veronika
Zsófia Erika Rita Ágota Piroska Irén Emília Lenke Etelka Sarolta Gizella Vilma Noémi Magda Hajnalka Kinga Dóra
Eszter Fanni Flóra Ida Jolán Kamilla Laura Lilla Melinda Nóra Orsolya Réka Szilvia Tímea Valéria Zita Blanka
Beatrix Borbála Dorottya Ibolya Rozália Teréz Zsuzsanna Zsuzsa Lujza Edina Emma Hanna Kató Marianna Ilka Cecília
Gabriella Matild Olga Antónia Karolina Ottília Natália Vera Mariska Franciska Etel Amália Ottilia
Adolf Antonio Armand Bea Donát Kati Leo Lili Lilly Robert Tódor Ágoston Áron Ibrahim""".split())


def load_names() -> dict[str, str]:
    out = {}
    if NAMES_FILE.exists():
        for line in NAMES_FILE.read_text(encoding="utf-8").splitlines():
            if line.strip() and not line.startswith("#"):
                name, part = (x.strip() for x in line.split("|", 1))
                out[name] = part
    return out


PERSON_NOUNS = re.compile(r"\b(király|királynő|királyné|császár|cár|hadvezér|admirális|tábornok|teniszező|labdarúgó|futballista|"
                          r"atléta|sportoló|úszó|versenyző|bokszoló|költő|író|írónő|festő|szobrász|építész|zeneszerző|"
                          r"énekes|énekesnő|színész|színésznő|rendező|tudós|matematikus|fizikus|kémikus|csillagász|"
                          r"feltaláló|felfedező|utazó|filozófus|politikus|elnök|elnöke|miniszterelnök|pápa|herceg|"
                          r"hercegnő|fejedelem|fáraó|uralkodó|űrhajós|asztronauta|orvos|régész|humanista|grafikus|"
                          r"detektív|nyomozó|kapitány|pilóta|államférfi|diktátor|forradalmár|szerzetes|püspök|érsek)\b",
                          re.IGNORECASE)


def is_person(question: str, topic: str) -> bool:
    if topic in PERSON_TOPICS:
        return True
    m = re.match(r"\s*Melyik((?:\s+\S+){1,4})", question)      # „Melyik spanyol teniszező …”: a kérdezett szó személy
    if m:
        for tok in m.group(1).split():
            w = tok.strip(",.;:–-—„”\"'()").lower()
            if any(PERSON_NOUNS.fullmatch(x) for x in (w, w[:-1], w[:-2]) if x):   # tárgyrag: labdarúgót, királyt
                return True
            if re.search(r"(ban|ben|ból|ből|ba|be|nak|nek|val|vel|ról|ről|tól|től|hoz|hez|höz|on|en|ön)$", w) or w in ("egy", "az", "a"):
                break                                                  # „Melyik drámában szerepel egy király” nem személyre kérdez
    return bool(re.search(r"(^|[.?!:]\s+|–\s*|\()(Ki|Kit|Kinek|Kitől|Kiről|Kivel|Kié|Kire|Kik)\b|\bki ő\?", question))


def ov_initial(answer: str, question: str, topic: str, names: dict[str, str]) -> tuple[str, int, str | None]:
    """Az összeolvasásba számító betű, a helye a válaszban, és ha a név kétes, egy hibaüzenet."""
    core = re.sub(r"\s*\([^)]*\)", "", answer).strip()
    part = names.get(answer) or names.get(core)
    problem = None
    if part is None:
        part = answer
        tokens = core.split()
        caps = [t for t in tokens if t[:1].isupper()]
        if len(caps) >= 2 and is_person(question, topic):
            if any(t in PARTICLES for t in tokens[1:]) or tokens[0] in PARTICLES:
                problem = f"részecskés vagy kétes név, add meg a nevek.txt-ben: {answer!r}"
            else:
                last = caps[-1]
                if last.rstrip(".") not in HU_GIVEN:     # idegen sorrend: a vezetéknév hátul
                    part = answer[answer.rindex(last):]
    pos = answer.find(part)
    if pos < 0:
        return hu_letters(answer)[0], 0, f"a nevek.txt-beli rész nincs a válaszban: {answer!r} / {part!r}"
    return hu_letters(answer[pos:])[0], pos, problem

LEVELS = ("könnyű", "közepes", "nehéz")
# Ezekből a témakörökből jövő kérdés bármelyik betűnél csak nehéz (7–9.) lehet.
HARD_ONLY = ("idióta_szavak#",)
# Ezekből a témakörökből nem kerülhet kérdés az Összeolvasvába (a kvízben megmaradnak).
OV_EXCLUDED = ("zászlók", "zászlórészlet", "labdarugo_palyafutas", "sport_logók")
OV_EXCLUDED_SUBS = {("mitológia", "kinai"), ("mitológia", "japan")}   # témakör, altéma


def normalize(text: str) -> str:
    """Kisbetű, ékezet, írásjel és névelő nélkül – ugyanez a szabály fut a web/app.js-ben (norm)."""
    text = unicodedata.normalize("NFD", str(text).strip().lower())
    text = "".join(c for c in text if not "̀" <= c <= "ͯ")
    words = re.sub(r"[^a-z0-9]+", " ", text).split()
    if len(words) > 1 and words[0] in ("a", "az"):
        words = words[1:]
    return "".join(words)


def _fields(line: str, n: int) -> list[str]:
    parts = [p.strip() for p in line.split("|")]
    return parts + [""] * (n - len(parts))


def _item(line: str) -> dict:
    q, answer, alts, link, hard = _fields(line, 5)[:5]
    item = {"q": q, "a": [answer] + [a.strip() for a in alts.split(";") if a.strip()]}
    if link:
        item["k"] = link
    if hard == "N":
        item["h"] = 1
    elif hard == "K":
        item["_easy"] = 1
    return item


def parse(path: Path, kind: str) -> list[dict]:
    games: list[dict] = []
    game: dict | None = None
    for no, raw in enumerate(path.read_text(encoding="utf-8").splitlines(), 1):
        line = raw.strip()
        if not line:
            continue
        try:
            if line.startswith("#"):
                gid, title, note = _fields(line[1:], 3)[:3]
                game = {"id": gid, "type": kind, "items": []}
                if kind == PAIRS:
                    game["theme"] = title
                elif kind == OV:
                    game["word"] = title
                    if note:
                        game["note"] = note
                else:
                    game["link"] = title
                    if note:
                        game["note"] = note
                games.append(game)
            elif line.startswith("="):
                game["pairs"] = [p.strip() for p in line[1:].split(";") if p.strip()]
            elif line == "---":
                game["prefixes"] = len(game["items"])
            elif line.startswith("@"):
                ref, q, alts = _fields(line[1:], 3)[:3]
                game["items"].append({"ref": ref, "q": q, "alts": [a.strip() for a in alts.split(";") if a.strip()]})
            elif line.startswith("+"):
                game["closer"] = _item(line[1:])
            else:
                game["items"].append(_item(line))
        except TypeError:
            sys.exit(f"{path.name}:{no}: játékfejléc (# …) előtt álló sor")
    for g in games:
        if kind == COMPOUND:
            n = g.pop("prefixes", 5)
            words = [it.get("k", "") for it in g["items"]]
            g["note"] = f"Előtag ({n}): " + ", ".join(words[:n]) + f"; utótag ({9 - n}): " + ", ".join(words[n:]) + "."
            g["_prefixes"] = n
    return games


def _media(path: str | None) -> str | None:
    """Ugyanaz az útvonal-kódolás, mint a scripts/export_web.py-ban."""
    if not path:
        return None
    if path.startswith(("http://", "https://")):
        return path
    return quote(Path(path).relative_to(ROOT).as_posix())


def resolve_bank(games: list[dict]) -> list[str]:
    """Az összeolvasós játékok @-os sorait kitölti a kérdésbankból (data/quiz/)."""
    ov = [g for g in games if g["type"] == OV]
    if not ov:
        return []
    sys.path.insert(0, str(ROOT))
    from gyongy.catalog import TOPIC_BY_KEY, load_bank  # noqa: E402

    bank = {q.uid: q for qs in load_bank().values() for q in qs}
    names = load_names()
    errors: list[str] = []
    for g in ov:
        for it in g["items"]:
            ref = it.pop("ref", None)
            if ref is None:
                errors.append(f"{g['id']}: a kilenc kérdés mind a bankból jöjjön (@azonosító): {it.get('q')!r}")
                continue
            q = bank.get(ref)
            if q is None:
                errors.append(f"{g['id']}: nincs ilyen kérdés a bankban: {ref}")
                continue
            meta = TOPIC_BY_KEY.get(q.topic)
            if q.audio or (meta and meta.group == "Zene"):
                errors.append(f"{g['id']}: zenei kérdés nem lehet: {ref}")
            if q.topic in OV_EXCLUDED:
                errors.append(f"{g['id']}: a(z) {meta.name if meta else q.topic} témakörből nem lehet kérdés: {ref}")
            if (q.topic, q.sub) in OV_EXCLUDED_SUBS:
                errors.append(f"{g['id']}: a(z) {q.topic}/{q.sub} altémából nem lehet kérdés: {ref}")
            answer = q.correct_text
            accepted = [answer, re.sub(r"\s*\([^)]*\)", "", answer)] + q.aliases.get(answer, []) + it.pop("alts")
            seen: set[str] = set()
            it["a"] = [a for a in accepted if a and not (normalize(a) in seen or seen.add(normalize(a)))]
            it["q"] = it["q"] or q.text
            it["l"], it["lp"], problem = ov_initial(answer, q.text + " " + it["q"], q.topic, names)
            if problem:
                errors.append(f"{g['id']}: {problem}")
            if it["lp"] and normalize(answer[it["lp"]:]) not in {normalize(a) for a in it["a"]}:
                it["a"].append(answer[it["lp"]:])   # idegen sorrendű névnél a puszta vezetéknév is elfogadott
            it["id"] = ref
            it["src"] = meta.name if meta else q.topic
            if q.difficulty:
                it["d"] = q.difficulty
            if q.explanation and not normalize(q.explanation).startswith("helyesvalasz"):
                it["e"] = q.explanation    # a puszta „Helyes válasz: …” csak a választ ismételné
            if q.image:
                it["i"] = _media(q.image)
                if q.credit:
                    it["cr"] = q.credit
                if q.credit_url:
                    it["cru"] = q.credit_url
    return errors


def validate_ov(g: dict, err) -> None:
    """Összeolvasva: kilenc betű, a kilenc válasz kezdőbetűje sorban kiadja a szót, mindegyik más témakörből;
    a +1 a kirakott szóhoz kapcsolódó, kevésbé ismert tényre kérdez rá (a szót magát nem írhatja ki)."""
    word = g.get("word", "")
    letters = hu_letters(word)
    g["letters"] = letters
    if len(letters) != 9 or not word.isalpha() or word != word.upper():
        err(g, f"a szó kilenc (magyar) betű, csupa nagybetű legyen: {word!r} = {'-'.join(letters)}")
    if len(g["items"]) != 9:
        err(g, f"{len(g['items'])} kérdés van 9 helyett")
    for i, (it, letter) in enumerate(zip(g["items"], letters)):
        a = it.get("a", [""])[0].strip()
        level = LEVELS[i // 3]
        if re.match(r"(?i)(a|az|the)\s", a) or re.match(r"[IVXLCDM]+\.\s", a) or not a[:1].isalpha():
            err(g, f"{i + 1}. ({level}): a válasz nem betűvel, névelővel vagy római számmal kezdődik: {a!r}")
        elif it.get("l", hu_letters(a)[0]) != letter:
            err(g, f"{i + 1}. ({level}): a(z) {a!r} nem {letter} betűt ad (hanem {it.get('l', hu_letters(a)[0])})")
        if it.get("d") and it["d"] != level:
            err(g, f"{i + 1}. ({level}): a(z) {it.get('id')} a kérdésbankban {it['d']}, nem {level}")
    for i, it in enumerate(g["items"][:6]):
        if it.get("id", "").startswith(HARD_ONLY):
            err(g, f"{i + 1}. ({LEVELS[i // 3]}): a(z) {it['id']} csak a nehéz kategóriában (7–9.) szerepelhet")
    topics = [it["id"].split("#")[0] for it in g["items"] if "id" in it]
    for t in sorted({t for t in topics if topics.count(t) > 1}):
        err(g, f"egy témakörből csak egy kérdés lehet, a(z) {t} {topics.count(t)}-szer szerepel")
    closer = g.get("closer")
    if not closer:
        err(g, "hiányzik a +1 kérdés (+ …)")
    elif normalize(word) in normalize(closer["q"]) or normalize(closer["a"][0]) == normalize(word):
        err(g, f"a +1 a kirakott szóról kérdezzen, de ne árulja el és ne maga a szó legyen ({word})")


def validate(games: list[dict]) -> list[str]:
    errors: list[str] = []

    def err(game: dict, msg: str) -> None:
        errors.append(f"{game['id']}: {msg}")

    # Összeolvasva: ugyanaz a válasz – akár ugyanazzal a kérdéssel – több játékban is szerepelhet
    # (a játékon belüli ismétlést lent, játékonként ellenőrizzük).

    ids = [g["id"] for g in games]
    for gid in sorted({i for i in ids if ids.count(i) > 1}):
        errors.append(f"{gid}: az azonosító többször szerepel")
    food_seen: dict[str, str] = {}
    for g in games:
        pairs = g["type"] == PAIRS
        if g["type"] == OV:
            validate_ov(g, err)            # a nehézséget a sorrend adja, nincs N jelölés
        else:
            want = 10 if pairs else 9
            if len(g["items"]) != want:
                err(g, f"{len(g['items'])} kérdés van {want} helyett")
            hard = 4 if g["type"] == LISTS else 2
            if sum(1 for it in g["items"] if it.get("h")) != hard:
                err(g, f"pontosan {hard} nehéz (N) kérdés kell")
        everything = g["items"] + ([] if pairs else [g.get("closer") or {"q": "", "a": [""]}])
        for it in everything:
            if "a" not in it:
                continue                   # a bankból nem feloldható sor (a hibát a resolve_bank jelzi)
            if not it["q"].endswith("?"):
                err(g, f"nem kérdőjelre végződik: {it['q']!r}")
            if not normalize(it["a"][0]):
                err(g, f"hiányzó válasz: {it['q']!r}")
        answers = [normalize(it["a"][0]) for it in everything]
        if len(set(answers)) != len(answers):
            err(g, "ugyanaz a válasz többször szerepel")
        if pairs:
            if len(g.get("pairs", [])) != 5 or not g.get("theme"):
                err(g, "öt pár (= …) és téma kell")
            continue
        if g["type"] == OV:
            continue
        if "closer" not in g:
            err(g, "hiányzik a +1 kérdés (+ …)")
            continue
        key = normalize(g["link"])
        if g["type"] == COMPOUND:
            n = g["_prefixes"]
            for i, it in enumerate(g["items"]):
                answer = normalize(it["a"][0])
                expected = answer + key if i < n else key + answer
                if normalize(it.get("k", "")) != expected:
                    err(g, f"az összetétel nem stimmel: {it.get('k')!r}")
            for a in g["closer"]["a"]:
                if key not in normalize(a):
                    err(g, f"a +1 válaszban nincs benne a kulcsszó: {a!r}")
        if g["type"] == HIDDEN:
            for it in g["items"] + [g["closer"]]:
                if normalize(it.get("k", "")) not in normalize(it["a"][0]) or not it.get("k"):
                    err(g, f"a rejtett elem nincs benne a válaszban: {it['a'][0]!r}")
        if g["type"] in LEVELED + (LISTS,):            # 3 könnyű, 5 átlagos (köztük a +1), 2 nehéz
            if sum(1 for it in everything if it.get("_easy")) != (0 if g["type"] == LISTS else 3):
                err(g, "pontosan három könnyű (K) kérdés kell (zárt listánál egy sem)")
            if g["closer"].get("h") or g["closer"].get("_easy"):
                err(g, "a +1 kérdés átlagos, nem kap jelölést")
            for it in everything:
                if not it.get("k"):
                    err(g, f"hiányzik a kapcsolat: {it['a'][0]!r}")
                if len(normalize(it["a"][0])) > 2 and normalize(it["a"][0]) in normalize(it["q"]):
                    err(g, f"a kérdés elárulja a választ: {it['q']!r}")
        if g["type"] == PREFIX:
            start = g["link"].lower()
            if len(start) != 3:
                err(g, "az összefüggés három betű legyen")
            for it in g["items"] + [g["closer"]]:
                if not it["a"][0].lower().startswith(start):
                    err(g, f"nem {g['link']} betűkkel kezdődik: {it['a'][0]!r}")
        if g["type"] == FOOD:
            for it in g["items"] + [g["closer"]]:
                a = normalize(it["a"][0])
                if a in food_seen:
                    err(g, f"hozzávaló-átfedés ({it['a'][0]}) ezzel: {food_seen[a]}")
                food_seen[a] = g["id"]
    return errors


def main() -> None:
    games: list[dict] = []
    for name, kind in SOURCES:
        games += parse(SRC / name, kind)
    errors = resolve_bank(games) + validate(games)
    if errors:
        sys.exit("Hibás játékok:\n" + "\n".join(errors))
    for g in games:
        g.pop("_prefixes", None)
        for it in g["items"] + [g.get("closer") or {}]:
            it.pop("_easy", None)          # csak az ellenőrzéshez kell
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps({"games": games}, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    counts = ", ".join(f"{kind}: {sum(1 for g in games if g['type'] == kind)}" for _, kind in SOURCES)
    print(f"{len(games)} játék ({counts}) -> {OUT.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
