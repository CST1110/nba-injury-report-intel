"""Step 4: match player names, attach outcomes and pre-game features, write modeling tables.

Inputs : data/raw/nba/*.csv, data/interim/report_selection.csv, data/interim/injury_rows.csv
Outputs: data/processed/injury_status.csv (PRD 4.1), data/processed/games_features.csv,
         data/processed/unmatched_players.csv

Every feature uses only information available before tip-off:
- injury rows come from the last report published >= 1 h before tip (step 2)
- team form and player minutes are rolling values from games strictly before the game date
- P(play | status) used to weight statuses is estimated on the training seasons only

Usage: python pipeline/build_dataset.py
"""
import re
import unicodedata

import pandas as pd

ALL = ["2020-21", "2021-22", "2022-23", "2023-24", "2024-25", "2025-26"]
SPLIT = {"2021-22": "train", "2022-23": "train", "2023-24": "train", "2024-25": "valid", "2025-26": "test"}
SUFFIX = re.compile(r"\b(jr|sr|ii|iii|iv|v)\b")
NBA = "data/raw/nba"


def norm(name):
    """ASCII, lowercase, no dots/apostrophes, hyphens -> spaces. Keeps the comma."""
    s = unicodedata.normalize("NFKD", str(name)).encode("ascii", "ignore").decode().lower()
    s = re.sub(r"[.'’]", "", s)
    s = re.sub(r"[^a-z, ]+", " ", s)
    return " ".join(s.split())


def first_last(raw):
    """'Brown Jr., Jaylen' -> 'jaylen brown jr'."""
    n = norm(raw)
    if "," in n:
        last, first = (x.strip() for x in n.split(",", 1))
        n = f"{first} {last}"
    return " ".join(n.split())


def strip_suffix(n):
    return " ".join(SUFFIX.sub("", n).split())


class Matcher:
    """Report name -> PERSON_ID. Tries full name, then without suffix, then unique last name on the team."""

    def __init__(self, players, logs):
        self.players = players.assign(full=players.DISPLAY_FIRST_LAST.map(lambda x: first_last(x)))
        self.players["bare"] = self.players.full.map(strip_suffix)
        self.in_logs = set(zip(logs.season, logs.PLAYER_ID))
        self.team_last = {}  # (season, team, last name) -> {player ids} from game logs
        for r in logs[["season", "TEAM_ABBREVIATION", "PLAYER_ID", "PLAYER_NAME"]].drop_duplicates().itertuples():
            last = strip_suffix(first_last(r.PLAYER_NAME)).split(" ")[-1]
            self.team_last.setdefault((r.season, r.TEAM_ABBREVIATION, last), set()).add(r.PLAYER_ID)
        self.season_name = {}  # (season, name) -> {player ids}: covers rookies missing from the stale player list
        for r in logs[["season", "PLAYER_ID", "PLAYER_NAME"]].drop_duplicates().itertuples():
            self.season_name.setdefault((r.season, first_last(r.PLAYER_NAME)), set()).add(r.PLAYER_ID)
            self.season_name.setdefault(("any", first_last(r.PLAYER_NAME)), set()).add(r.PLAYER_ID)
        self.by = {k: self.players.groupby(k) for k in ("full", "bare")}

    def match(self, raw, season, team):
        y = int(season[:4])
        fl = first_last(raw)
        for key, val in (("full", fl), ("bare", strip_suffix(fl))):
            if val not in self.by[key].groups:
                continue
            all_c = self.by[key].get_group(val)
            c = all_c[(all_c.FROM_YEAR <= y) & (all_c.TO_YEAR >= y)]
            if c.empty:  # listed all season but never played: TO_YEAR stops at the last season played
                c = all_c[(all_c.FROM_YEAR <= y) & (all_c.TO_YEAR >= y - 3)]
            ids = list(c.PERSON_ID)
            if len(ids) > 1:
                ids = [i for i in ids if (season, i) in self.in_logs]
            if len(ids) == 1:
                return ids[0], key
            if len(ids) > 1:
                return None, "ambiguous"
        # same name in this season's game logs, also in the report's own order ('Yang, Hansen' = 'Yang Hansen')
        for name in (fl, norm(raw).replace(",", " ")):
            for when in (season, "any"):  # 'any': played in another season only (listed here, never played)
                ids = self.season_name.get((when, " ".join(name.split())), set())
                if len(ids) == 1:
                    return next(iter(ids)), "season logs"
        ids = self.team_last.get((season, team, strip_suffix(fl).split(" ")[-1]), set())
        if len(ids) == 1:  # nickname / spelling differences, e.g. first name differs
            return next(iter(ids)), "team+last"
        return None, "not found"


def load_games():
    sched = []
    for s in ALL:
        d = pd.read_csv(f"{NBA}/schedule_{s}.csv", dtype={"gameId": str})
        d = d[d.gameId.str.startswith("002")]
        sched.append(pd.DataFrame({
            "game_id": d.gameId, "season": s,
            "date": pd.to_datetime(d.gameDateTimeEst.str[:10]),
            "home": d.homeTeam_teamTricode, "away": d.awayTeam_teamTricode,
            "home_name": d.homeTeam_teamName, "away_name": d.awayTeam_teamName}))
    sched = pd.concat(sched, ignore_index=True)
    team_games = pd.concat([pd.read_csv(f"{NBA}/games_{s}.csv", dtype={"GAME_ID": str}).assign(season=s) for s in ALL])
    team_games["GAME_DATE"] = pd.to_datetime(team_games.GAME_DATE)
    # home side from the schedule: at neutral sites (Mexico City, Paris, NBA Cup in Las Vegas) both rows read "@"
    res = team_games[["GAME_ID", "TEAM_ABBREVIATION", "WL"]].rename(columns={"GAME_ID": "game_id", "TEAM_ABBREVIATION": "home"})
    games = sched.merge(res, on=["game_id", "home"], how="inner")
    games["home_win"] = (games.WL == "W").astype(int)
    return games.drop(columns="WL"), team_games


def team_form(team_games):
    """Per team-game: mean plus-minus of the previous 10 games, rest days, back-to-back."""
    t = team_games.sort_values("GAME_DATE")[["TEAM_ABBREVIATION", "GAME_ID", "GAME_DATE", "PLUS_MINUS"]].copy()
    g = t.groupby("TEAM_ABBREVIATION")
    t["pm10"] = g.PLUS_MINUS.transform(lambda x: x.shift(1).rolling(10, min_periods=1).mean()).fillna(0)
    t["rest"] = g.GAME_DATE.diff().dt.days.fillna(4).clip(upper=4)
    t["b2b"] = (t.rest == 1).astype(int)
    return t.rename(columns={"TEAM_ABBREVIATION": "team", "GAME_ID": "game_id"})[["team", "game_id", "pm10", "rest", "b2b"]]


def player_minutes(logs):
    """Per player-game: mean minutes over the player's last 10 games up to and including that game."""
    p = logs.sort_values("GAME_DATE")[["PLAYER_ID", "GAME_DATE", "MIN"]].copy()
    p["mpg10"] = p.groupby("PLAYER_ID").MIN.transform(lambda x: x.rolling(10, min_periods=1).mean())
    return p


def main():
    games, team_games = load_games()
    logs = pd.concat([pd.read_csv(f"{NBA}/player_logs_{s}.csv", dtype={"GAME_ID": str}).assign(season=s) for s in ALL])
    logs["GAME_DATE"] = pd.to_datetime(logs.GAME_DATE.str[:10])
    played = set(zip(logs.GAME_ID, logs.PLAYER_ID))
    matcher = Matcher(pd.read_csv(f"{NBA}/all_players.csv"), logs)

    sel = pd.read_csv("data/interim/report_selection.csv", dtype={"game_id": str})
    rows = pd.read_csv("data/interim/injury_rows.csv", dtype=str).fillna("")
    g = games[games.season.isin(SPLIT)].merge(sel[["game_id", "report_file", "report_last_modified_utc"]], on="game_id")
    g["matchup"] = g.away + "@" + g.home
    g["game_date"] = g.date.dt.strftime("%m/%d/%Y")

    inj = g[["game_id", "season", "date", "home", "away", "home_name", "away_name", "report_file", "matchup", "game_date"]] \
        .merge(rows, on=["report_file", "matchup", "game_date"], how="inner")
    inj["side"] = [("home" if t.endswith(h) else "away" if t.endswith(a) else "")
                   for t, h, a in zip(inj.team, inj.home_name, inj.away_name)]
    inj["team_abbr"] = inj.home.where(inj.side == "home", inj.away)
    inj = inj[inj.side != ""]
    nys = inj[inj.reason.str.contains("NOT YET SUBMITTED")][["game_id", "side"]].drop_duplicates()
    pl = inj[inj.status != ""].copy()

    m = [matcher.match(r, s, t) for r, s, t in zip(pl.player_name_raw, pl.season, pl.team_abbr)]
    pl["player_id"] = [i for i, _ in m]
    pl["match_how"] = [h for _, h in m]
    pl["played"] = [(int((gid, int(pid)) in played) if pd.notna(pid) else None) for gid, pid in zip(pl.game_id, pl.player_id)]

    # importance: mean minutes over the last 10 games strictly before the game date, as a share of 48
    mins = player_minutes(logs)
    pl_ok = pl[pl.player_id.notna()].assign(player_id=lambda d: d.player_id.astype("int64")).sort_values("date")
    imp = pd.merge_asof(pl_ok, mins.rename(columns={"PLAYER_ID": "player_id", "GAME_DATE": "date"}).sort_values("date"),
                        on="date", by="player_id", allow_exact_matches=False, direction="backward")
    pl = pl.merge(imp[["game_id", "player_id", "mpg10"]], on=["game_id", "player_id"], how="left")
    pl["importance"] = (pl.mpg10.fillna(0) / 48).clip(upper=1)

    train = pl[(pl.season.map(SPLIT) == "train") & pl.played.notna()]
    p_play = train.groupby("status").played.mean().to_dict()
    pl["exp_missing"] = pl.importance * (1 - pl.status.map(p_play).fillna(1))
    pl["is_out"] = pl.status.isin(["Out", "Doubtful"]).astype(int)

    side = pl.groupby(["game_id", "side"]).agg(missing=("exp_missing", "sum"), out=("is_out", "sum")).reset_index()
    feats = g[["game_id", "season", "date", "home", "away", "home_win", "report_file"]].copy()
    feats["split"] = feats.season.map(SPLIT)
    form = team_form(team_games)
    for s in ("home", "away"):
        f = form.rename(columns={c: f"{c}_{s}" for c in ("pm10", "rest", "b2b")})
        feats = feats.merge(f.rename(columns={"team": s}), on=[s, "game_id"], how="left")
        x = side[side.side == s].drop(columns="side").rename(columns={"missing": f"missing_{s}", "out": f"out_{s}"})
        feats = feats.merge(x, on="game_id", how="left")
        feats[f"nys_{s}"] = feats.game_id.isin(nys[nys.side == s].game_id).astype(int)
    feats = feats.fillna({c: 0 for c in feats.columns if c.startswith(("missing_", "out_"))})
    feats["pm10_diff"] = feats.pm10_home - feats.pm10_away
    feats["in_report"] = feats.game_id.isin(inj.game_id).astype(int)

    out = "data/processed"
    import os
    os.makedirs(out, exist_ok=True)
    feats.to_csv(f"{out}/games_features.csv", index=False)
    pl.assign(player_name=pl.player_name_raw.map(lambda r: " ".join(reversed([x.strip() for x in r.split(",", 1)])) if "," in r else r),
              team=pl.team_abbr, played=pl.played.map(lambda v: "" if pd.isna(v) else int(v)),
              player_id=pl.player_id.map(lambda v: "" if pd.isna(v) else int(v)))[
        ["season", "game_id", "team", "player_name", "player_id", "status", "reason", "played", "importance", "match_how", "report_file"]
    ].to_csv(f"{out}/injury_status.csv", index=False)
    um = pl[pl.player_id.isna()].groupby(["player_name_raw", "team_abbr", "season", "match_how"]).size() \
        .reset_index(name="n").sort_values("n", ascending=False)
    um.to_csv(f"{out}/unmatched_players.csv", index=False)

    print(f"games: {len(feats)} | in a report: {feats.in_report.sum()} | player rows: {len(pl)}")
    print("match:", pl.match_how.value_counts().to_dict())
    print("P(play|status) on train:", {k: round(v, 3) for k, v in p_play.items()})


if __name__ == "__main__":
    main()
