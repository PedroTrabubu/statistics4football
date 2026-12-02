"""Penaltis señalados a cada equipo en todas las temporadas, desde ESPN
(app/ingestion/espn_penalties.py).

La primera vez son unas 14.500 peticiones (una por partido de las ligas de
la web) y tarda alrededor de hora y media. Se guarda cada 100 partidos, así
que se puede cortar y volver a lanzar: solo pide los que siguen sin el dato.
Después, el programador mantiene al día la temporada en curso.

Uso (desde backend/, con el venv activado):
    python scripts/ingest_penalties.py
"""

import logging
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from sqlalchemy import func

from app.core.config import get_settings
from app.db.models import League, Match, MatchStatus, TeamMatchStats
from app.db.session import SessionLocal
from app.ingestion.espn_penalties import fill_penalties_from_espn


def _coverage(db, leagues: list[str]) -> dict[str, str]:
    """Partidos jugados con los penaltis de los dos equipos, por liga."""
    with_data = (
        db.query(TeamMatchStats.match_id)
        .filter(TeamMatchStats.penalties.is_not(None))
        .group_by(TeamMatchStats.match_id)
        .having(func.count() >= 2)
        .subquery()
    )
    rows = (
        db.query(League.code, func.count(with_data.c.match_id), func.count(Match.id))
        .join(Match, Match.league_id == League.id)
        .outerjoin(with_data, with_data.c.match_id == Match.id)
        .filter(League.code.in_(leagues), Match.status == MatchStatus.HISTORICAL)
        .group_by(League.code)
        .all()
    )
    return {code: f"{done}/{total}" for code, done, total in rows}


def main() -> None:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(message)s")
    logging.getLogger("httpx").setLevel(logging.WARNING)
    leagues = get_settings().leagues
    db = SessionLocal()
    try:
        before = _coverage(db, leagues)
        run = fill_penalties_from_espn(db, leagues, progress=True)
        print(f"Penaltis: status={run.status.value} {run.notes}")
        after = _coverage(db, leagues)
        for code in after:
            print(f"  {code}: partidos con penaltis {before.get(code, '0/0')} -> {after[code]}")
    finally:
        db.close()


if __name__ == "__main__":
    main()
