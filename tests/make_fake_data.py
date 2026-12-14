"""Generate FAKE CSVs for testing the website. Never use these numbers as research results."""
import csv
import random
from pathlib import Path

OUT = Path(__file__).parent / "fixtures"
SEASONS = ["2021-22", "2022-23", "2023-24", "2024-25", "2025-26"]
SPLIT = {"2021-22": "train", "2022-23": "train", "2023-24": "train", "2024-25": "valid", "2025-26": "test"}
TEAMS = ["假A隊", "假B隊", "假C隊", "假D隊"]
PLAY_P = {"Out": 0.01, "Doubtful": 0.1, "Questionable": 0.6, "Probable": 0.93, "Available": 0.98}


def main(seed=7):
    r = random.Random(seed)
    OUT.mkdir(exist_ok=True)
    with open(OUT / "假資料_injury_status.csv", "w", newline="", encoding="utf-8") as f:
        w = csv.writer(f)
        w.writerow(["season", "team", "player_name", "player_id", "status", "played"])
        for i in range(800):
            status = r.choices(list(PLAY_P), weights=[40, 5, 30, 15, 10])[0]
            name = f"假球員{i % 120:03d}"
            pid = "" if i % 120 in (5, 17, 88) else str(900000 + i % 120)  # 3 names never match
            w.writerow([r.choice(SEASONS), r.choice(TEAMS), name, pid, status, int(r.random() < PLAY_P[status])])

    with open(OUT / "假資料_predictions.csv", "w", newline="", encoding="utf-8") as f:
        w = csv.writer(f)
        w.writerow(["game_id", "season", "split", "home_win", "p_B0", "p_M1", "p_M2"])
        for i in range(1500):
            season = SEASONS[i // 300]
            true_p = min(0.95, max(0.05, r.gauss(0.56, 0.15)))
            clamp = lambda x: round(min(0.99, max(0.01, x)), 4)
            w.writerow([f"F{i:05d}", season, SPLIT[season], int(r.random() < true_p), 0.56,
                        clamp(true_p + r.gauss(0, 0.12)), clamp(true_p + r.gauss(0, 0.07))])
    print(f"wrote fake fixtures to {OUT}")


if __name__ == "__main__":
    main()
