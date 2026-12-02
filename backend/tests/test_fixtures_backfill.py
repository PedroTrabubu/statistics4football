"""Sincronización de la temporada con football-data.org: un partido que ya tiene resultado no lo pierde porque la API
deje de darlo por terminado (sus respuestas no siempre coinciden), salvo aplazamiento o cambio de fecha."""

from datetime import datetime

import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import Session, sessionmaker

from app.core.config import Settings
from app.db.base import Base
from app.db.models import Match, MatchStatus
from app.ingestion import fixtures_backfill
from app.ingestion.fixtures_backfill import sync_current_season_matches


def _row(status: str, utc_date: str = "2026-11-28T13:00:00Z", score: tuple[int | None, int | None] = (None, None)) -> dict:
    return {
        "id": 564760,
        "season": {"startDate": "2026-08-14", "endDate": "2027-05-23"},
        "homeTeam": {"name": "Real Betis Balompié"},
        "awayTeam": {"name": "Rayo Vallecano de Madrid"},
        "utcDate": utc_date,
        "status": status,
        "matchday": 14,
        "score": {"fullTime": {"home": score[0], "away": score[1]}, "halfTime": {"home": 0, "away": 0}},
        "referees": [],
    }


class _FakeClient:
    """football-data.org con la respuesta que pone cada prueba."""

    rows: list[dict] = []

    def __init__(self, settings: Settings):
        pass

    def __enter__(self) -> "_FakeClient":
        return self

    def __exit__(self, *exc) -> None:
        return None

    def get_season_matches(self, competition_code: str) -> list[dict]:
        return self.rows


@pytest.fixture
def db() -> Session:
    engine = create_engine("sqlite:///:memory:")
    Base.metadata.create_all(engine)
    session = sessionmaker(bind=engine)()
    yield session
    session.close()


def _sync(db: Session, monkeypatch, row: dict):
    _FakeClient.rows = [row]
    monkeypatch.setattr(fixtures_backfill, "FootballDataClient", _FakeClient)
    return sync_current_season_matches(db, Settings(), ["ESP-La Liga"])


def test_result_survives_when_api_says_not_finished(db, monkeypatch):
    _sync(db, monkeypatch, _row("FINISHED", score=(0, 1)))
    match = db.query(Match).one()
    assert (match.status, match.home_goals, match.away_goals) == (MatchStatus.HISTORICAL, 0, 1)

    # La API se contradice: lo vuelve a dar por jugar a la misma hora (o en juego). El 0-1 se queda.
    for status in ("TIMED", "IN_PLAY"):
        run = _sync(db, monkeypatch, _row(status))
        db.refresh(match)
        assert (match.status, match.home_goals, match.away_goals) == (MatchStatus.HISTORICAL, 0, 1)
        assert "resultados_conservados=1" in run.notes


def test_postponed_or_moved_match_loses_its_result(db, monkeypatch):
    _sync(db, monkeypatch, _row("FINISHED", score=(0, 1)))
    match = db.query(Match).one()

    # Aplazado (o suspendido, anulado): manda la API.
    _sync(db, monkeypatch, _row("POSTPONED"))
    db.refresh(match)
    assert (match.status, match.home_goals, match.away_goals) == (MatchStatus.SCHEDULED, None, None)

    # Otra vez jugado, y luego por jugar una semana después (repetido): se borra y toma la fecha nueva.
    _sync(db, monkeypatch, _row("FINISHED", score=(0, 1)))
    _sync(db, monkeypatch, _row("TIMED", utc_date="2026-12-05T13:00:00Z"))
    db.refresh(match)
    assert (match.status, match.home_goals, match.date) == (MatchStatus.SCHEDULED, None, datetime(2026, 12, 5, 13, 0))


def test_scheduled_match_without_result_is_updated_as_usual(db, monkeypatch):
    _sync(db, monkeypatch, _row("TIMED"))
    match = db.query(Match).one()
    assert (match.status, match.home_goals) == (MatchStatus.SCHEDULED, None)
    run = _sync(db, monkeypatch, _row("TIMED", utc_date="2026-11-28T15:15:00Z"))
    db.refresh(match)
    assert match.date == datetime(2026, 11, 28, 15, 15) and "resultados_conservados" not in run.notes
