"""Penaltis señalados a cada equipo, desde el resumen de ESPN."""

from datetime import datetime

import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import Session, sessionmaker

from app.core.competitions import CHAMPIONS_LEAGUE
from app.db.base import Base
from app.db.models import IngestionStatus, League, Match, MatchStatus, Season, Team, TeamMatchStats
from app.ingestion import espn_penalties
from app.ingestion.espn_penalties import fill_penalties_from_espn, parse_penalties

HOME, AWAY = "10", "20"


def _summary(box=(0, 0), events=(), completed=True):
    """Resumen de ESPN: penaltyKickShots de cada equipo (None: no lo trae) y
    eventos clave (tipo, id del equipo[, tanda])."""

    def team(side, team_id, shots):
        stats = [{"name": "totalShots", "displayValue": "12"}]
        if shots is not None:
            stats.append({"name": "penaltyKickShots", "displayValue": str(shots)})
        return {"homeAway": side, "team": {"id": team_id}, "statistics": stats}

    return {
        "header": {"competitions": [{"status": {"type": {"completed": completed}},
                                     "competitors": [{"id": HOME, "homeAway": "home"}, {"id": AWAY, "homeAway": "away"}]}]},  # fmt: skip
        "boxscore": {"teams": [team("home", HOME, box[0]), team("away", AWAY, box[1])]},
        "keyEvents": [
            {"type": {"text": text}, "team": {"id": team_id}, "shootout": bool(rest and rest[0])}
            for text, team_id, *rest in events
        ],
    }


def test_both_sources_agree():
    s = _summary((1, 0), [("Kickoff", HOME), ("Penalty - Scored", HOME), ("Goal", AWAY)])
    assert parse_penalties(s) == {"home": 1, "away": 0}
    assert parse_penalties(_summary((0, 0), [("Kickoff", HOME)])) == {"home": 0, "away": 0}


def test_events_fill_a_boxscore_zero():
    """El boxscore a veces da 0 con penaltis que hubo (Newcastle 0-3 Chelsea, 2021)."""
    s = _summary((0, 0), [("Penalty - Scored", AWAY)])
    assert parse_penalties(s) == {"home": 0, "away": 1}


def test_boxscore_fills_missing_events():
    """Y al revés (Osasuna 1-3 Atlético, 2020: el segundo solo como evento del VAR)."""
    s = _summary((0, 2), [("Penalty - Scored", AWAY), ("VAR - Penalty Not Awarded", AWAY)])
    assert parse_penalties(s) == {"home": 0, "away": 2}


def test_a_saved_penalty_counts_once_for_the_taker():
    """Hypermotion 26/27: «Missed» del que lo tira y «Saved» del portero, a nombre del otro equipo."""
    s = _summary((0, 0), [("Penalty - Missed", HOME), ("Penalty - Saved", AWAY), ("Penalty - Scored", AWAY)])
    assert parse_penalties(s) == {"home": 1, "away": 1}


def test_shootouts_do_not_count():
    s = _summary((0, 1), [("Penalty - Missed", AWAY), ("Penalty - Scored", HOME, True), ("Penalty - Scored", AWAY, True)])
    assert parse_penalties(s) == {"home": 0, "away": 1}


def test_without_boxscore_the_events_decide():
    """Hypermotion 20/21: sin penaltyKickShots."""
    s = _summary((None, None), [("Kickoff", HOME), ("Penalty - Scored", HOME)])
    assert parse_penalties(s) == {"home": 1, "away": 0}


def test_no_data_yet():
    assert parse_penalties({}) is None
    assert parse_penalties(_summary((None, None), [])) is None
    assert parse_penalties(_summary((0, 0), [("Kickoff", HOME)], completed=False)) is None


@pytest.fixture
def db() -> Session:
    engine = create_engine("sqlite:///:memory:")
    Base.metadata.create_all(engine)
    session = sessionmaker(bind=engine)()
    yield session
    session.close()


class _FakeEspn:
    """El resumen de cada partido, por id; los que no están, aún sin datos."""

    def __init__(self, summaries):
        self.summaries = summaries
        self.asked = []

    def __enter__(self):
        return self

    def __exit__(self, *exc):
        return None

    def _get(self, path, params):
        self.asked.append(path.split("/")[0] + "|" + params["event"])
        return self.summaries.get(params["event"], {})


def test_fills_played_matches_without_penalties(db, monkeypatch):
    def league_with_teams(code):
        league = League(code=code, name=code)
        db.add(league)
        db.flush()
        season = Season(league_id=league.id, name="2627")
        db.add(season)
        db.flush()
        a, b = Team(name=f"{code} A", league_id=league.id), Team(name=f"{code} B", league_id=league.id)
        db.add_all([a, b])
        db.flush()
        return league, season, a, b

    def match(league, season, a, b, day, status=MatchStatus.HISTORICAL):
        m = Match(league_id=league.id, season_id=season.id, date=datetime(2026, 11, day), home_team_id=a.id,
                  away_team_id=b.id, status=status, source_ids={"espn_event_id": f"e{day}"})  # fmt: skip
        db.add(m)
        db.flush()
        return m

    laliga = league_with_teams("ESP-La Liga")
    ucl = league_with_teams(CHAMPIONS_LEAGUE)
    done = match(*laliga, 1)
    db.add_all([TeamMatchStats(match_id=done.id, team_id=laliga[2].id, penalties=1),
                TeamMatchStats(match_id=done.id, team_id=laliga[3].id, penalties=0)])  # fmt: skip
    new = match(*laliga, 8)
    db.add(TeamMatchStats(match_id=new.id, team_id=laliga[2].id, corners_for=7))  # stats del CSV, sin penaltis
    waiting = match(*laliga, 9)
    match(*laliga, 20, MatchStatus.SCHEDULED)
    europe = match(*ucl, 5)
    db.commit()

    fake = _FakeEspn({"e8": _summary((0, 1), [("Penalty - Scored", AWAY)]), "e5": _summary((2, 0)), "e1": _summary((5, 5))})
    monkeypatch.setattr(espn_penalties, "EspnClient", lambda: fake)

    run = fill_penalties_from_espn(db, ["ESP-La Liga", CHAMPIONS_LEAGUE], ["2627"])

    assert run.status == IngestionStatus.SUCCESS and run.rows_ingested == 2
    assert "partidos_sin_penaltis=3 rellenados=2 sin_datos_en_espn=1" in run.notes
    assert sorted(fake.asked) == ["esp.1|e8", "esp.1|e9", "uefa.champions|e5"]

    def penalties(m, team):
        return db.query(TeamMatchStats).filter_by(match_id=m.id, team_id=team.id).one().penalties

    assert (penalties(new, laliga[2]), penalties(new, laliga[3])) == (0, 1)
    assert db.query(TeamMatchStats).filter_by(match_id=new.id, team_id=laliga[2].id).one().corners_for == 7
    assert (penalties(europe, ucl[2]), penalties(europe, ucl[3])) == (2, 0)
    assert penalties(done, laliga[2]) == 1  # lo que ya estaba no se pide ni se toca
    assert db.query(TeamMatchStats).filter_by(match_id=waiting.id).count() == 0
