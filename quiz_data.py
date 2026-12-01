"""
A kérdésbank betöltése: QUIZ_DATA_BY_TOPIC.

A kérdések forrása a data/quiz/ mappa (catalog.json + topics/*.json), amelyet a
webes admin felület (web/admin.html) is szerkeszt. A topics/ mappa Python-fájljai
már csak régi segédszkriptekhez kellenek; új kérdést a JSON-ba (vagy az adminba)
kell felvenni.
"""

from __future__ import annotations

import json
from pathlib import Path

QUIZ_DIR = Path(__file__).resolve().parent / "data" / "quiz"


def load_catalog() -> dict:
    """{"groups": [...], "topics": [{"key", "name", "group", "file", "subs": [{"key", "name"}]}]}"""
    return json.loads((QUIZ_DIR / "catalog.json").read_text(encoding="utf-8"))


def load_topic_questions(meta: dict) -> list[dict]:
    path = QUIZ_DIR / "topics" / meta["file"]
    if not path.exists():
        return []
    return json.loads(path.read_text(encoding="utf-8"))


QUIZ_CATALOG = load_catalog()
QUIZ_DATA_BY_TOPIC: dict[str, list[dict]] = {
    t["key"]: load_topic_questions(t) for t in QUIZ_CATALOG["topics"]
}

# Régi nevek a korábbi alkalmazások kedvéért.
KOMOLYZENE_QUESTIONS = QUIZ_DATA_BY_TOPIC.get("komolyzene", [])
MAGYAR_TORTENELM_OSSZES = QUIZ_DATA_BY_TOPIC.get("magyar történelem", [])
VILAGTORTENELM_OSSZES = QUIZ_DATA_BY_TOPIC.get("világtörténelem", [])
TERMESZETTUDOMANY_OSSZES = QUIZ_DATA_BY_TOPIC.get("természettudomány", [])

__all__ = [
    "QUIZ_CATALOG", "QUIZ_DATA_BY_TOPIC", "load_catalog", "load_topic_questions",
    "KOMOLYZENE_QUESTIONS", "MAGYAR_TORTENELM_OSSZES", "VILAGTORTENELM_OSSZES", "TERMESZETTUDOMANY_OSSZES",
]
