"""Programador: puntos de control de la actualización y una sola instancia."""

from datetime import datetime, timedelta

import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import Session, sessionmaker

from app.db.base import Base
from app.db.models import IngestionRun, IngestionStatus, League, Match, MatchStatus, Season, Team, TeamMatchStats
from app.ingestion.scheduler import (
    OFFLINE_CHECK_NOTE,
    UPDATE_SOURCE,
    MatchTimes,
    SingleInstance,
    is_connection_error,
    last_update_run,
    match_times,
    next_update_at,
    note_offline,
    offline_retry_at,
    offline_run,
    online,
    update_checkpoints,
    update_due,
    update_wanted,
)

H = timedelta(hours=1)
KICKOFF = datetime(2026, 10, 11, 18, 0)


def test_checkpoints_before_and_after_each_match():
    points = update_checkpoints([MatchTimes(KICKOFF, has_stats=True)])
    assert points == sorted(KICKOFF + h * H for h in (-36, -24, -18, -12, -6, 3, 12))
    # Sin estadísticas aún: además, una vez al día hasta ~5 días después.
    missing = update_checkpoints([MatchTimes(KICKOFF, has_stats=False)])
    assert set(missing) - set(points) == {KICKOFF + h * H for h in (36, 60, 84, 108)}


def test_matches_at_the_same_time_share_checkpoints():
    assert update_checkpoints([MatchTimes(KICKOFF, True)] * 5) == update_checkpoints([MatchTimes(KICKOFF, True)])


def test_due_when_a_checkpoint_passed_since_the_last_update():
    points = update_checkpoints([MatchTimes(KICKOFF, True)])
    day_before = KICKOFF - 24 * H
    assert update_due(None, points, day_before - 5 * H)  # nunca se ha actualizado
    assert update_due(day_before - 2 * H, points, day_before + 1 * H)  # pasó el de 24 h
    assert not update_due(day_before + 30 * timedelta(minutes=1), points, day_before + 2 * H)
    assert update_due(day_before, points, KICKOFF - 12 * H)  # y el de 18 h ya pasó
    assert next_update_at(points, day_before) == KICKOFF - 18 * H
    assert next_update_at(points, KICKOFF + 13 * H) is None


def test_match_times_knows_which_played_matches_lack_stats():
    engine = create_engine("sqlite:///:memory:")
    Base.metadata.create_all(engine)
    db: Session = sessionmaker(bind=engine)()
    league = League(code="ESP-La Liga", name="LaLiga")
    other = League(code="ITA-Serie A", name="Serie A")
    db.add_all([league, other])
    db.flush()
    season = Season(league_id=league.id, name="2627")
    a, b = Team(name="A", league_id=league.id), Team(name="B", league_id=league.id)
    db.add_all([season, a, b])
    db.flush()

    def match(when, status, league_id=league.id):
        m = Match(league_id=league_id, season_id=season.id, home_team_id=a.id, away_team_id=b.id, date=when, status=status)
        db.add(m)
        db.flush()
        return m

    now = datetime(2026, 10, 10, 9)
    played = match(now - 14 * H, MatchStatus.HISTORICAL)
    with_stats = match(now - 3 * 24 * H, MatchStatus.HISTORICAL)
    for team in (a, b):
        db.add(TeamMatchStats(match_id=with_stats.id, team_id=team.id, corners_for=5))
    db.add(TeamMatchStats(match_id=played.id, team_id=a.id, corners_for=None))
    match(now + 30 * H, MatchStatus.SCHEDULED)
    match(now + 10 * 24 * H, MatchStatus.SCHEDULED)  # demasiado lejos
    match(now + 30 * H, MatchStatus.SCHEDULED, league_id=other.id)  # liga no activa
    db.commit()

    times = sorted(match_times(db, ["ESP-La Liga"], now), key=lambda t: t.kickoff)
    assert [(t.kickoff, t.has_stats) for t in times] == [
        (now - 3 * 24 * H, True),
        (now - 14 * H, False),
        (now + 30 * H, False),
    ]
    db.close()


def test_only_one_scheduler_at_a_time(tmp_path):
    first, second = SingleInstance(tmp_path / "s.lock"), SingleInstance(tmp_path / "s.lock")
    assert first.acquire()
    assert not second.acquire()
    first.release()
    assert second.acquire()
    second.release()


@pytest.mark.parametrize("hours_before", [36, 24, 18, 12, 6])
def test_every_pre_match_checkpoint_triggers_one_update(hours_before):
    points = update_checkpoints([MatchTimes(KICKOFF, True)])
    moment = KICKOFF - hours_before * H
    assert update_due(moment - timedelta(minutes=1), points, moment + timedelta(minutes=1))


# --- Sin conexión: reintento cada 15 min -------------------------------------------

# Avisos reales del registro (backend/logs/scheduler.log).
NO_DNS = "AVISO football-data.org: ConnectError: [Errno 11001] getaddrinfo failed"
NO_DNS_CSV = "AVISO fixtures.csv: ConnectionError: No se pudo descargar https://football-data.co.uk/fixtures.csv: [Errno 11001] getaddrinfo failed"
TIMEOUT = "AVISO fixtures.csv: ConnectionError: No se pudo descargar https://football-data.co.uk/fixtures.csv: [WinError 10060] Se produjo un error"
UNDERSTAT = "AVISO Understat xG 2627: JSONDecodeError: Expecting value: line 1 column 1 (char 0)"
UNDERSTAT_TLS = 'AVISO Understat xG 2627: HTTPError: 0 TLS Client Error: failed to do request: Get "https://understat.com/getLeagueData/EPL/2026": dial tcp 4'
SERVER = "AVISO football-data.org: RemoteProtocolError: Server disconnected without sending a response."
LOCKED = "AVISO ESPN: OperationalError: (sqlite3.OperationalError) database is locked"


def test_connection_errors_are_told_apart_from_source_errors():
    assert is_connection_error(NO_DNS)
    assert is_connection_error(NO_DNS_CSV)
    assert is_connection_error(TIMEOUT)
    # Understat caído, un servidor que corta o la BD bloqueada no son falta de conexión.
    for other in (UNDERSTAT, UNDERSTAT_TLS, SERVER, LOCKED):
        assert not is_connection_error(other)


def test_a_run_is_offline_when_two_steps_or_more_could_not_connect():
    assert offline_run([NO_DNS, NO_DNS_CSV, UNDERSTAT])
    assert not offline_run([NO_DNS_CSV, UNDERSTAT])  # una sola web caída
    assert not offline_run([UNDERSTAT, SERVER])
    assert not offline_run([])


def _run(notes, finished_at, started_at=None):
    return IngestionRun(
        source=UPDATE_SOURCE, status=IngestionStatus.FAILED, notes=notes, started_at=started_at or finished_at, finished_at=finished_at
    )


def test_offline_runs_are_retried_every_15_minutes():
    done = KICKOFF + 3 * H
    offline = _run("sin conexión; pasos con aviso: football-data.org, ESPN", done)
    assert offline_retry_at(offline) == done + timedelta(minutes=15)
    assert offline_retry_at(_run("pasos con aviso: Understat xG 2627", done)) is None
    assert offline_retry_at(_run("todo bien", done)) is None
    assert offline_retry_at(None) is None


def test_update_wanted_follows_the_retry_while_offline():
    points = update_checkpoints([MatchTimes(KICKOFF, True)])
    done = KICKOFF + 3 * H
    offline = _run("sin conexión; pasos con aviso: football-data.org", done)
    assert not update_wanted(offline, points, done + timedelta(minutes=10))
    assert update_wanted(offline, points, done + timedelta(minutes=15))
    assert update_wanted(offline, points, done + timedelta(minutes=1), force=True)
    # Sin el aviso de conexión, los puntos de control de siempre.
    fine = _run("pasos con aviso: Understat xG 2627", done)
    assert not update_wanted(fine, points, done + timedelta(minutes=15))
    assert update_wanted(fine, points, KICKOFF + 12 * H + timedelta(minutes=1))
    assert update_wanted(None, points, done)


def test_offline_checks_extend_one_row_instead_of_piling_up():
    engine = create_engine("sqlite:///:memory:")
    Base.metadata.create_all(engine)
    db: Session = sessionmaker(bind=engine)()
    t0 = datetime(2026, 11, 28, 11, 5)
    note_offline(db, last_update_run(db), t0)
    note_offline(db, last_update_run(db), t0 + timedelta(minutes=15))
    runs = db.query(IngestionRun).all()
    assert len(runs) == 1
    assert runs[0].notes == OFFLINE_CHECK_NOTE
    assert (runs[0].started_at, runs[0].finished_at) == (t0, t0 + timedelta(minutes=15))
    assert offline_retry_at(last_update_run(db)) == t0 + timedelta(minutes=30)
    db.close()


def test_online_is_false_when_no_host_answers():
    # Nombres reservados que nunca resuelven (RFC 2606): sin red de por medio.
    assert not online(("sin-conexion.invalid",), timeout=1)
