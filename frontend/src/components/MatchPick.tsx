import { useTranslation } from "react-i18next";
import type { Match, MatchPicksResponse } from "../api/types";
import { withPercent } from "../lib/format";
import { kindSentence, matchPickNote, matchPickText } from "../lib/matchPick";

const pct = (x: number) => withPercent(String(Math.round(x * 100)));

/** Una linea en las tarjetas de Picks probables. */
export function MatchPickLine({
  match,
  entry,
  kinds,
}: {
  match: Match;
  entry: MatchPicksResponse["matches"][string] | undefined;
  kinds: MatchPicksResponse["kinds"];
}) {
  const { t } = useTranslation();
  if (!entry || entry.status === "uncalibrated") return null;
  if (entry.status === "none" || !entry.pick) {
    return <p className="small muted match-pick-line">{t("picks:matchPick.lineNone")}</p>;
  }
  const { pick } = entry;
  const title = [kindSentence(pick.kind, kinds[pick.kind]), matchPickNote()].filter(Boolean).join("\n");
  return (
    <p className="small match-pick-line" title={title}>
      <span className="match-pick-label">{t("picks:matchPick.lineLabel")}</span>{" "}
      <strong>{matchPickText(pick, match.home_team, match.away_team)}</strong> · {pct(pick.p)}{" "}
      <span className="muted">{t("picks:matchPick.leagueBase", { base: pct(pick.base) })}</span>{" "}
      {pick.hit !== null && <span className={pick.hit ? "edge-up" : "edge-down"}>{pick.hit ? "✓" : "✗"}</span>}
    </p>
  );
}
