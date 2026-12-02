"""Penaltis señalados a cada equipo, desde ESPN.

Ninguna otra fuente los da (el CSV de Football-Data no los trae). El resumen
de cada partido de ESPN los tiene de dos formas, y ninguna es perfecta
(muestra del 2026-12-02: 318 partidos de las seis ligas, de la 20/21 a la 26/27):

- El total de cada equipo en el boxscore (`penaltyKickShots`). Cuadra con los
  eventos en el 98 % de los partidos, pero a veces da 0 con penaltis que sí
  hubo (dos partidos de la Premier; en la Hypermotion 26/27, todos los de la
  muestra), y la Hypermotion 20/21 no lo trae. `penaltyKickGoals` no sirve
  (en la 26/27 sale siempre 0).
- Los eventos clave «Penalty - Scored» y «Penalty - Missed»: uno por
  lanzamiento, del equipo que lo tira. «Penalty - Saved» es la parada del
  portero: en algunos partidos va además del «Missed», a nombre del otro
  equipo, así que no se cuenta. Tampoco «VAR - Penalty Not Awarded», cuyo
  texto a veces dice lo contrario («VAR Decision: Penalty Atlético»).

Por equipo se queda el mayor de los dos, y así salen bien los cinco partidos
en que no coincidían. Las tandas de penaltis no entran en ninguno de los dos
(comprobado con el Atlético-Real Madrid de la Champions de 2025).
"""

from __future__ import annotations

import logging
from datetime import datetime

from sqlalchemy import func
from sqlalchemy.orm import Session

from app.core.competitions import CHAMPIONS_LEAGUE
from app.db.models import IngestionRun, IngestionStatus, League, Match, MatchStatus, Season, TeamMatchStats
from app.ingestion.champions import ESPN_LEAGUE as CHAMPIONS_ESPN_LEAGUE
from app.ingestion.espn import EspnClient, espn_code, match_event_id
from app.ingestion.historical_backfill import _upsert_team_match_stats
from app.ingestion.team_names import TeamResolver

logger = logging.getLogger(__name__)

# Eventos clave de un lanzamiento de penalti, a nombre del equipo que lo tira.
PENALTY_TAKEN = ("Penalty - Scored", "Penalty - Missed")
# Cada cuántos partidos rellenados se guarda (la carga del histórico se puede cortar y retomar).
COMMIT_EVERY = 100


def parse_penalties(summary: dict) -> dict[str, int] | None:
    """{"home": 1, "away": 0}: penaltis señalados a cada equipo en el resumen
    de ESPN, o None si aún no hay datos del partido (o no ha terminado)."""
    competition = ((summary.get("header") or {}).get("competitions") or [{}])[0]
    status = ((competition.get("status") or {}).get("type") or {}).get("completed")
    if status is False:
        return None

    sides: dict[str, str] = {}
    for competitor in competition.get("competitors") or []:
        if competitor.get("homeAway") in ("home", "away"):
            sides[str(competitor.get("id"))] = competitor["homeAway"]

    box: dict[str, int] = {}
    for team in (summary.get("boxscore") or {}).get("teams") or []:
        side = team.get("homeAway")
        if side not in ("home", "away"):
            continue
        team_id = (team.get("team") or {}).get("id")
        if team_id is not None:
            sides.setdefault(str(team_id), side)
        for stat in team.get("statistics") or []:
            if stat.get("name") != "penaltyKickShots":
                continue
            try:
                box[side] = int(float(stat.get("displayValue")))
            except (TypeError, ValueError):
                pass

    events = summary.get("keyEvents") or []
    if len(box) < 2 and not events:
        return None
    taken = {"home": 0, "away": 0}
    for event in events:
        if event.get("shootout") or ((event.get("type") or {}).get("text") or "") not in PENALTY_TAKEN:
            continue
        side = sides.get(str((event.get("team") or {}).get("id")))
        if side:
            taken[side] += 1
    return {side: max(box.get(side, 0), taken[side]) for side in ("home", "away")}


def _espn_league(code: str) -> str | None:
    return CHAMPIONS_ESPN_LEAGUE if code == CHAMPIONS_LEAGUE else espn_code(code)


def missing_penalties(db: Session, leagues: list[str], seasons: list[str] | None = None) -> list[tuple[Match, str]]:
    """Partidos jugados sin los penaltis de alguno de los dos equipos (o sin
    estadísticas), de esas temporadas (None: todas), del más antiguo al más reciente."""
    complete = (
        db.query(TeamMatchStats.match_id)
        .filter(TeamMatchStats.penalties.is_not(None))
        .group_by(TeamMatchStats.match_id)
        .having(func.count() >= 2)
    )
    query = (
        db.query(Match, League.code)
        .join(League, League.id == Match.league_id)
        .filter(League.code.in_(leagues), Match.status == MatchStatus.HISTORICAL, Match.id.not_in(complete))
    )
    if seasons is not None:
        query = query.join(Season, Season.id == Match.season_id).filter(Season.name.in_(seasons))
    return query.order_by(Match.date).all()


def fill_penalties_from_espn(
    db: Session, leagues: list[str], seasons: list[str] | None = None, progress: bool = False
) -> IngestionRun:
    """Rellena desde ESPN los penaltis de los partidos jugados que no los
    tienen. Con `progress`, va diciendo por dónde va (la carga del histórico)."""
    run = IngestionRun(source="espn.penalties", status=IngestionStatus.RUNNING)
    db.add(run)
    db.commit()
    filled = waiting = no_event = 0
    try:
        targets = missing_penalties(db, leagues, seasons)
        if progress:
            logger.info("Penaltis: %d partidos sin el dato", len(targets))
        resolver = TeamResolver(db)
        with EspnClient() as client:
            for i, (match, code) in enumerate(targets, 1):
                league = _espn_league(code)
                event = match_event_id(client, resolver, league, match) if league else None
                if event is None:
                    no_event += 1
                    continue
                penalties = parse_penalties(client._get(f"{league}/summary", {"event": event}))
                if penalties is None:
                    waiting += 1
                    continue
                _upsert_team_match_stats(db, match.id, match.home_team_id, penalties=penalties["home"])
                _upsert_team_match_stats(db, match.id, match.away_team_id, penalties=penalties["away"])
                filled += 1
                if filled % COMMIT_EVERY == 0:
                    db.commit()
                if progress and i % 500 == 0:
                    logger.info("Penaltis: %d/%d (%s, %s)", i, len(targets), code, match.date.date())
        db.commit()
        run.status = IngestionStatus.SUCCESS
        run.rows_ingested = filled
        run.notes = (
            f"partidos_sin_penaltis={len(targets)} rellenados={filled} sin_datos_en_espn={waiting} "
            f"sin_partido_en_espn={no_event}"
        )
    except Exception as exc:  # noqa: BLE001
        db.rollback()
        run.status = IngestionStatus.FAILED
        run.notes = f"rellenados_antes_del_fallo={filled - filled % COMMIT_EVERY} {exc}"[:2000]
    run.finished_at = datetime.utcnow()
    db.commit()
    logger.info("Penaltis de ESPN: %s", run.notes)
    return run
