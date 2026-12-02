"""Actualización de la temporada en curso, paso a paso. La usan
scripts/ingest_fixtures.py (a mano) y el programador (scripts/scheduler.py).

1. football-data.org: partidos jugados (con marcador) y por jugar.
2. CSV de la temporada de Football-Data.co.uk: resultados, cuotas, córners,
   tarjetas, faltas y tiros de los ya jugados. Football-Data lo actualiza un
   par de veces por semana: hasta entonces un partido jugado tiene marcador
   pero no esas estadísticas.
3. xG de Understat y, para los partidos que no tenga, el de ESPN
   (app/ingestion/espn_xg.py).
4. fixtures.csv de Football-Data.co.uk: la próxima jornada con sus cuotas.
5. ESPN: árbitros de partidos jugados, calendario de LaLiga Hypermotion y
   marcador provisional de sus recién jugados (football-data.org no la tiene),
   estadísticas provisionales de los recién jugados hasta que llegue el CSV, y
   corrección de errores claros del CSV (cero tarjetas que ESPN sí tiene, datos
   que faltan).
6. Designaciones arbitrales oficiales de los próximos partidos.
   Champions League: todo desde ESPN (app/ingestion/champions.py).
   Penaltis señalados a cada equipo, también de ESPN (app/ingestion/espn_penalties.py).
7. data/arbitros_manual.csv, que siempre prevalece.

Cada paso que falla se anota y no impide los siguientes.
"""

from __future__ import annotations

from collections.abc import Callable
from datetime import date

from sqlalchemy.orm import Session

from app.analysis.hit_rate import build as build_hit_rate
from app.core.config import Settings
from app.ingestion.champions import LEAGUE_CODE as CHAMPIONS, sync_champions
from app.ingestion.designations import sync_designations
from app.ingestion.espn import sync_espn
from app.ingestion.espn_penalties import fill_penalties_from_espn
from app.ingestion.espn_stats import correct_stats_from_espn, fill_stats_from_espn
from app.ingestion.espn_xg import fill_xg_from_espn
from app.ingestion.fixtures_backfill import sync_current_season_matches
from app.ingestion.fixtures_csv import sync_fixtures_csv
from app.ingestion.historical_backfill import backfill_match_history, season_name_for
from app.ingestion.odds_api_client import LEAGUE_SPORT_KEY_MAP
from app.ingestion.referee_overrides import apply_referee_overrides
from app.ingestion.soccerdata_client import leagues_with_source
from app.ingestion.xg_backfill import backfill_understat_xg
from app.picks.match_pick_store import refresh_played_picks
from app.probability.dc_monthly import refresh_dc_monthly
from app.probability.match_forecasts import refresh_match_forecasts
from app.probability.pattern_refresh import refresh_predictions
from app.probability.result_predictions import LEAGUES as RESULT_LEAGUES
from app.probability.result_predictions import refresh_result_predictions
from app.stats.own_elo import refresh_own_elo


def run_update(db: Session, settings: Settings, log: Callable[[str], None] = print) -> list[str]:
    """Todos los pasos; devuelve los que fallaron (vacío si todo fue bien)."""
    failures: list[str] = []
    season = season_name_for(date.today())

    def step(name: str, fn: Callable[[], str]) -> None:
        try:
            log(f"{name}: {fn()}")
        except Exception as exc:  # noqa: BLE001  (un paso caído no frena los demás)
            db.rollback()
            failures.append(name)
            log(f"AVISO {name}: {type(exc).__name__}: {exc}")

    def football_data_org() -> str:
        run = sync_current_season_matches(db, settings, leagues=settings.leagues)
        return f"status={run.status.value} partidos_procesados={run.rows_ingested} {run.notes or ''}".strip()

    def match_history() -> str:
        # Solo las ligas que tiene Football-Data.co.uk (la Champions no está), y las de contexto.
        leagues = leagues_with_source(settings.leagues + settings.context, "MatchHistory")
        run = backfill_match_history(db, leagues=leagues, seasons=[season])
        return f"status={run.status.value} partidos_procesados={run.rows_ingested}"

    xg_leagues = leagues_with_source(settings.leagues, "Understat")

    def understat() -> str:
        run = backfill_understat_xg(db, leagues=xg_leagues, seasons=[season])
        return f"status={run.status.value} partidos_actualizados={run.rows_ingested}"

    def espn_xg() -> str:
        run = fill_xg_from_espn(db, xg_leagues, season)
        return f"status={run.status.value} {run.notes}"

    def fixtures() -> str:
        odds_api_leagues = (
            {code for code in settings.pattern_leagues if code in LEAGUE_SPORT_KEY_MAP}
            if settings.the_odds_api_key
            else set()
        )
        run = sync_fixtures_csv(db, settings.leagues, odds_api_leagues)
        return f"status={run.status.value} {run.notes}"

    def espn() -> str:
        run = sync_espn(db, settings.leagues, [season], season)
        return f"status={run.status.value} {run.notes}"

    def espn_stats() -> str:
        run = fill_stats_from_espn(db, settings.leagues)
        return f"status={run.status.value} {run.notes}"

    def espn_corrections() -> str:
        run = correct_stats_from_espn(db, settings.leagues, [season])
        return f"status={run.status.value} {run.notes}"

    def designations() -> str:
        run = sync_designations(db, settings.leagues, 2000 + int(season[:2]))
        return f"status={run.status.value} {run.notes}"

    def champions() -> str:
        run = sync_champions(db, [season])
        return f"status={run.status.value} {run.notes}"

    def penalties() -> str:
        run = fill_penalties_from_espn(db, settings.leagues, [season])
        return f"status={run.status.value} {run.notes}"

    def overrides() -> str:
        updated, unmatched = apply_referee_overrides(db)
        extra = "".join(f"\n  AVISO: arbitros_manual.csv sin partido para {label}" for label in unmatched)
        return f"{updated} actualizados{extra}"

    def own_elo() -> str:
        run = refresh_own_elo(db)
        return f"status={run.status.value} {run.notes}"

    def dc_monthly() -> str:
        run = refresh_dc_monthly(db, RESULT_LEAGUES)
        return f"status={run.status.value} {run.notes}"

    def result_probabilities() -> str:
        run = refresh_result_predictions(db)
        return f"status={run.status.value} {run.notes}"

    def high_probability() -> str:
        summary = refresh_predictions(db, settings)
        return f"{summary.matches} partidos por empezar, {summary.with_odds} con cuotas ({'; '.join(summary.lines)})"

    def match_forecasts() -> str:
        run = refresh_match_forecasts(db)
        return f"status={run.status.value} {run.notes}"

    def match_picks() -> str:
        return refresh_played_picks(db)

    def hit_rate() -> str:
        summary = build_hit_rate(db, settings)
        return f"{summary.written} ficheros escritos, {summary.kept} sin cambios, {summary.teams} equipos reescritos"

    step("football-data.org", football_data_org)
    step(f"Football-Data.co.uk {season}", match_history)
    step(f"Understat xG {season}", understat)
    # Después de Understat: solo los partidos que siguen sin xG.
    step("xG de respaldo (ESPN)", espn_xg)
    step("fixtures.csv", fixtures)
    step("ESPN", espn)
    step("Estadísticas provisionales (ESPN)", espn_stats)
    step("Correcciones de estadísticas (ESPN)", espn_corrections)
    step("Designaciones", designations)
    if CHAMPIONS in settings.leagues:
        step("Champions League (ESPN)", champions)
    # Después de la Champions: también sus partidos recién jugados.
    step("Penaltis (ESPN)", penalties)
    step("Árbitros corregidos a mano", overrides)
    # Despues de los resultados: el Elo previo de los partidos recien jugados y
    # el actual de los programados (incremental; las filas finales no se tocan).
    step("Elo propio", own_elo)
    # Con el Elo ya al dia: la prediccion de los programados hasta su inicio
    # (la ultima antes de empezar queda congelada) y los jugados que falten.
    # Si Dixon-Coles falla en una liga, el paso sale con aviso y esa liga usa solo Elo.
    step("Dixon-Coles mensual", dc_monthly)
    step("Porcentajes de resultado", result_probabilities)
    # Con Dixon-Coles y las cuotas ya al dia: las selecciones de alta
    # probabilidad de los partidos que aun no han empezado (los empezados no se
    # tocan: queda la ultima prediccion anterior al inicio).
    step("Alta probabilidad", high_probability)
    # Con las estadisticas y los arbitros ya al dia: el duelo de corners y el
    # predictor de los programados hasta su inicio y los jugados que falten.
    step("Duelo y predictor", match_forecasts)
    # El pick del partido de los recien jugados, calculado con lo anterior y
    # guardado: el resumen de Picks probables no tiene que calcularlo al abrirse.
    step("Pick del partido", match_picks)
    # Con las predicciones ya al dia: la pagina Aciertos (solo lee la BD y
    # reescribe los JSON que han cambiado).
    step("Aciertos", hit_rate)
    return failures
