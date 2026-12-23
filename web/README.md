# Csabagyöngye – webes felület

Önálló, Streamlit nélküli felület ugyanarra a kérdésbázisra. A régi alkalmazások
(`streamlit_app.py`, `gyongy_app.py`) érintetlenek.

## Indítás

A repó gyökeréből:

```bash
python scripts/export_web.py     # kérdésbank → web/data/questions.json
python scripts/export_kilenc_plusz_egy.py   # 9+1 játékok → web/data/kilenc_plusz_egy.json
python -m http.server 8000       # majd a böngészőben: http://localhost:8000/web/
```

A szervert a repó **gyökeréből** kell indítani, mert a képek és hangok a gyökérhez
képest vannak megadva (`audio_files/…`, `data/flags/…`). Fájlként megnyitva
(`file://`) nem működik.

A kérdések forrása a `data/quiz/` mappa (lásd lent: Admin). A közzétételkor a Pages
build maga futtatja az exportot; helyi kipróbáláshoz futtasd újra. Ugyanez igaz a 9+1
játékokra és a `kilenc_plusz_egy.json`-ra.

## Admin (kérdések és témakörök szerkesztése)

Cím: `https://sapstar74.github.io/csabagyongye/web/admin.html`

- **Adatok:** `data/quiz/catalog.json` (csoportok sorrendje, témakörök: kulcs, név,
  csoport, fájl, altémák) és `data/quiz/topics/<fájl>.json` (a témakör kérdései; minden
  kérdésnek stabil `id`-je van, altémás kérdésnél `sub` mező).
- **Belépés:** egy fine-grained GitHub-token, csak erre a repóra, *Contents: Read and
  write* joggal. A token csak abban a böngészőben tárolódik, ahol megadtad.
- **Tudja:** csoport létrehozása, átnevezése, sorrendje, törlése (ha üres); témakör
  létrehozása, átnevezése, csoportváltása, sorrendje, törlése (ha üres), beolvasztása egy
  másik témakörbe altémaként; altéma létrehozása, átnevezése, sorrendje, törlése, önálló
  témakörré alakítása; kérdés hozzáadása, szerkesztése, törlése; kérdések kijelölése és
  áthelyezése másik témakörbe/altémába (akár újonnan létrehozottba); kép- és hangfeltöltés
  (`data/uploads/…`, `audio_files/uploads/…`).
- **Mentés:** minden változás egyetlen commitként kerül a `main` ágra (Git Data API), a
  Pages build kb. 5 perc múlva közzéteszi. A mentetlen változások piszkozatként a
  böngészőben maradnak (a feltöltött fájlok kivételével). Ha mentés előtt valaki más is
  módosította ugyanazt a témakörfájlt, a mentés leáll és szól.
- **Csillagképek:** a térképeket a `scripts/rajzol_csillagkepek.py` rajzolja (`data/csillagkepek/`), valódi
  csillagadatokból (d3-celestial, BSD).
- **A kvízben:** az altémás témakör sorában egy nyíl kibontja az altémákat, ezek külön is
  választhatók; ami egyik altémába sem tartozik, az „Egyéb”.

## Közzététel (GitHub Pages)

A `.github/workflows/pages.yml` a `main` ág minden érintett változása után
újraépíti és közzéteszi az oldalt: `https://sapstar74.github.io/csabagyongye/`.

- Egyszeri beállítás: a repó **Settings → Pages → Build and deployment → Source**
  mezőjében a **GitHub Actions** legyen kiválasztva.
- Az összeállítás (`scripts/build_site.py`) a hangokat 90 másodpercre vágja és
  96 kbps-os AAC-re kódolja, így az oldal kb. 0,8 GB, a Pages 1 GB-os korlátja alatt.
  A repó eredeti fájljai nem változnak. 1 GB felett az összeállítás hibával leáll.
- Az oldal **nyilvános**: bárki megnyithatja, akinek megvan a linkje.
- Helyben kipróbálni: `python scripts/build_site.py`, majd
  `python -m http.server 8000 -d _site` és `http://localhost:8000/`.

Telefonon a böngésző menüjéből („Hozzáadás a kezdőképernyőhöz”) appként is kitehető.

## Mit tud

- Kérdéssor: a kiválasztott témákból sorsolt, csúszkán beállított számú kérdés (5–50),
  a témák között egyenletesen elosztva
- Minden válasz után visszajelzés és magyarázat; 2 másodperc múlva magától jön a következő
  kérdés (`ADVANCE_MS` az `app.js` elején). A „Várj, elolvasom” gomb vagy a zene tekerése megállítja
- Szöveges, képes és zenés kérdések; a hang a válasz után is szól, csúszkával tekerhető
- Szőlőfürt: a helyes válasz gyöngyszem, a hibás mazsola. 10 kérdésig lefelé keskenyedő
  fürt, fölötte négy szem széles, gördülő füzér; az eredményoldalon a teljes fürt
- Eredmény: pontszám, a hibák áttekintése, a hibás kérdések újrajátszása
- Három paletta (fekete, zöld, borvörös), minden képernyőn váltható; a paletta, a
  kiválasztott témák és a kérdésszám a böngészőben megmarad
- Billentyűk: `1`–`4` vagy `A`–`D` a válaszhoz, `Enter` a következő kérdéshez

- **3. blokk – szabad szöveges válasszal** (jelölőnégyzet a 9+1 kártya alatt, a böngészőben megmarad): a kérdéssorban
  válaszlehetőségek helyett beírós válasz. Csak a rövid (legfeljebb 40 karakteres) válaszú
  kérdések jönnek; az állításos, tagadó („Melyik NEM…”) és kakukktojásos kérdések kimaradnak.
  Az összevetés a 9+1 szabályát követi (kis- és nagybetű, ékezet, írásjel, névelő nem számít;
  az „és”, az „and” és a „&” egyenértékű),
  emellett elfogadja a „/” jellel elválasztott alakokat, a zárójel és a „ft.” utáni rész
  nélküli alakot, a helyes válasz tulajdonnév-részét önmagában is (pl. „Hecker” a „Friedrich
  Hecker”, „del Potro” a „Juan Martín del Potro” helyett, ha egyik rossz lehetőségben sem
  szerepel), a kérdés `accept` listájának alakjait, és elgépelést: 4 betűtől egyet, 7-től kettőt,
  10-től hármat (két felcserélt betű egy hibának számít; számnál és római számnál soha). Nem elgépelés,
  ami a bankban egy másik válasz („Irak” – „Irán”, „Olaszország” – „Oroszország”). A válasz Enterrel vagy a mező alatti kerek „Mehet” gombbal küldhető be. Hibás válasznál nincs automatikus továbblépés, és a „Mégis jó volt” gombbal a
  játékos elfogadtathatja a válaszát

- **Magyaros átírás:** minden beírós játékban a `dzs` = `j` és az `u` = `oo` („Dzsimi Hendrix” = „Jimi
  Hendrix”, „Fu Fighters” = „Foo Fighters”), gépelve és diktálva is.
  A „-szigetek” végű neveknél (3. blokk, Összeolvasva) a rövid alak is jó („Fidzsi”, „Fiji” = „Fidzsi-szigetek”)
- **Diktálás:** minden beírós mezőben (3. blokk, 9+1, Összeolvasva) mikrofongomb van, a hallott szöveg
  a mezőbe kerül, és beküldés előtt javítható. A nyelv magyar vagy angol (dalcímekhez), a böngészőben
  megmarad. Diktálás közben a zene szünetel. Ha a felismerő több változatot ad, és valamelyik jó
  válasz, azt írja be; a kimondott sorszámot és számot át is írja („második Ulászló” → „II. Ulászló”).
  A böngésző beépített felismerőjét használja (`voice.js`, Web Speech API): a hangot a böngésző
  szolgáltatója dolgozza fel (Chrome-nál a Google). Ahol a böngésző nem tudja (pl. Firefox), a gomb nem
  jelenik meg; iPhone-on a kezdőképernyőre kitett változatban lehet, hogy csak a billentyűzet mikrofonja megy

A kérdéssorban „Hirtelen halál” mód ebben a felületben nincs.

## 9+1

Külön játék a témaválasztó tetején, saját kártyával (a témák kijelölésétől független).

- Tíz beírós kérdés egy oldalon; a kiértékelésig bármelyik válasz javítható
- **9+1**: kilenc kérdés válaszai összefüggnek, a +1 kérdésre az a válasz jó, amelyik ebbe az
  összefüggésbe illik. Az összefüggést a játék csak a kiértékelés után írja ki
- **Párok**: tíz kérdés, az 1–6., 2–7., 3–8., 4–9. és 5–10. válasz együtt egy ismert nevet,
  címet vagy kifejezést ad ki
- Tizennégy kategória (összetett szó, művek, földrajz, személyiségek, ételek, párok, rejtett lista,
  közös kezdőbetűk, műcímek kulcsszavai, kettős jelentés, emberről elnevezve, márkanevek, zárt listák, városok);
  a játék véletlenszerűen jön, kategóriát nem lehet választani, és játék közben nem is látszik
- A válaszoknál a kis- és nagybetű, az ékezet, az írásjel és a névelő nem számít; elgépelést
  nem fogad el, csak a forrásban felsorolt alakokat
- A már játszott játékok nem jönnek újra, amíg van új; a félbehagyott játék megmarad
  (mindkettő a böngészőben tárolódik)
- Üres válasznál az első koppintásra csak figyelmeztet, a második értékel ki
- Az eredménylistában a hibásnak ítélt válasz a „Mégis jó!” gombbal elfogadtatható (az Összeolvasvában is); a pontszám
  követi, és az aktivitásnapló bejegyzése az eredményoldal elhagyásakor, már ezzel megy el

### Összeolvasva

Külön kártya a 9+1 alatt, saját „lejátszott” listával és félbehagyott játékkal (`cg.ov.*`).

- Kilenc beírós kérdés a kérdésbankból (zenei kérdés nem lehet, egy játékban minden kérdés más
  témakörből; az idióta szavak csak nehéz kérdés lehet), a válaszok kezdőbetűi felülről lefelé egy kilencbetűs szót adnak (köznév vagy
  tulajdonnév); a +1 kérdés a kirakott szóhoz kapcsolódó, kevésbé ismert tényre kérdez rá
- Sorrend: 1–3. könnyű, 4–6. közepes, 7–9. nehéz (a felület fejlécekkel jelzi)
- A kérdések fölött rögzített betűsor mutatja a beírt válaszok kezdőbetűit; a kiértékelés után a
  szó betűi zöldek (helyes) vagy szaggatott keretesek (hibás), és minden helyes válasz látszik a
  forrás témakörrel és a bank magyarázatával
- A több jegyű magyar betű (cs, sz, gy, dzs…) egy betűnek számít a szóban és a válasz elején is
  (pl. AMSZTERDAM = 9 betű, a „Szent István” Sz-et ad)
- Személyneveknél a vezetéknév kezdőbetűje számít: a magyar sorrendű névnél (Dózsa György) elöl, az
  idegen sorrendűnél (Neil Armstrong → A) hátul áll; ezt az export a magyar utónevek listájából dönti
  el, a kivételek (részecskés, ragadvány- és művésznevek, keleti sorrend) a `kilenc_plusz_egy/nevek.txt`-ben
  vannak, a kétes nevet az export hibaként jelzi. A tételek betűje (`l`) és helye a válaszban (`lp`) a
  JSON-ba kerül; a betűsor helyes válasznál ezt mutatja, az eredménynél ez a betű kiemelt, és idegen
  sorrendű névnél a puszta vezetéknév is elfogadott válasz
- Ha a bankbeli kérdésnek van nehézsége (`difficulty`), annak egyeznie kell a helyével
- Az összevetés a 3. blokké: kis- és nagybetű, ékezet, névelő nem számít, 4 betűtől egy, 7-től kettő,
  10-től három elgépelés belefér (számnál és római számnál nem)
- Forrás: `kilenc_plusz_egy/osszeolvasva.txt`, soronként `@kérdésbank-azonosító | átírt kérdés |
  további elfogadott alakok`. A válasz, a kép és a magyarázat a bankból jön. Az export ellenőrzi
  a kezdőbetűket (ékezet szerint, a több jegyű betűket egynek véve), a nehézséget, a témakörök
  különbözőségét, hogy a kérdés ne legyen zenei, és ne a kínai vagy a japán mitológiából való. Egy játékon belül
  minden válasz különböző; ugyanaz a válasz (más vagy akár ugyanazzal a kérdéssel) több játékban is szerepelhet

Új játék: a `kilenc_plusz_egy/` megfelelő fájljába kell beírni (a formátum leírása a
`scripts/export_kilenc_plusz_egy.py` elején), majd az exportot újra futtatni. Az export
ellenőriz is: kérdésszám, két nehéz kérdés, összetételek, rejtett elemek, ételek átfedése.

## Felépítés

| Fájl | Szerep |
|---|---|
| `index.html`, `style.css`, `app.js` | a teljes felület, build lépés nélkül |
| `voice.js` | diktálás a beírós mezőkbe |
| `data/questions.json` | az exportált kérdésbank (generált fájl) |
| `data/kilenc_plusz_egy.json` | az exportált 9+1 játékok (generált fájl) |
| `fonts/` | Archivo és Inter betűk helyben (SIL OFL 1.1) |
| `../scripts/export_web.py` | export a `gyongy.catalog` egységesített kérdéseiből |
| `../kilenc_plusz_egy/` | a 9+1 játékok forrása, kategóriánként egy szövegfájl |
| `../scripts/export_kilenc_plusz_egy.py` | a 9+1 játékok ellenőrzése és exportja |
| `../scripts/build_site.py` | a közzétehető oldal összeállítása `_site/`-ba |
| `manifest.webmanifest` | telefonos telepíthetőség (kezdőképernyő) |
