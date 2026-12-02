# topics/ – régi forrás

A kvíz kérdései 2026 decembere óta a `data/quiz/` mappában vannak (JSON), és a webes
admin (`web/admin.html`) szerkeszti őket. Az itteni Python-fájlokból készült az első
átköltöztetés; a `quiz_data.py` már nem olvassa őket.

Néhány régi segédszkript még importál innen (pl. `scripts/make_hard_flag_crops.py` a
`CROPS` listát a kivágásokhoz). Ha ilyen szkripttel új kérdést állítasz elő, azt a
`data/quiz/topics/` megfelelő JSON-fájljába (vagy az adminba) is fel kell venni.
