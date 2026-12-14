"""Step 1: fetch games, player game logs, schedules and the all-players list into data/raw/nba/.

Usage: python pipeline/fetch_nba.py
"""
import truststore

truststore.inject_into_ssl()  # antivirus HTTPS scanning (e.g. Avast) breaks certifi-based SSL

import time
from pathlib import Path

from nba_api.stats.endpoints import commonallplayers, leaguegamefinder, playergamelogs, scheduleleaguev2

OUT = Path("data/raw/nba")
SEASONS = ["2020-21", "2021-22", "2022-23", "2023-24", "2024-25", "2025-26"]  # 2020-21: history for rolling features only


def save(df, name):
    df.to_csv(OUT / name, index=False)
    print(f"{name}: {len(df)} rows")
    time.sleep(1.5)  # stats.nba.com rate limit


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    for s in SEASONS:
        save(leaguegamefinder.LeagueGameFinder(season_nullable=s, league_id_nullable="00",
             season_type_nullable="Regular Season", timeout=90).get_data_frames()[0], f"games_{s}.csv")
        save(playergamelogs.PlayerGameLogs(season_nullable=s, season_type_nullable="Regular Season",
             timeout=120).get_data_frames()[0], f"player_logs_{s}.csv")
        save(scheduleleaguev2.ScheduleLeagueV2(season=s, timeout=90).get_data_frames()[0], f"schedule_{s}.csv")
    save(commonallplayers.CommonAllPlayers(is_only_current_season=0, timeout=90).get_data_frames()[0], "all_players.csv")


if __name__ == "__main__":
    main()
