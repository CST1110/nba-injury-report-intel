import pytest

from parse_injury_report import clean_rows, normalize_name, report_time_et


def test_report_time_both_formats():
    assert report_time_et("Injury-Report_2019-10-22_05PM.pdf") == "2019-10-22 17:00"
    assert report_time_et("Injury-Report_2025-12-31_01_30PM.pdf") == "2025-12-31 13:30"
    assert report_time_et("Injury-Report_2026-01-01_12_15AM.pdf") == "2026-01-01 00:15"
    assert report_time_et("Injury-Report_2026-01-01_12PM.pdf") == "2026-01-01 12:00"
    with pytest.raises(ValueError):
        report_time_et("random.pdf")


def test_normalize_name():
    assert normalize_name("Brown Jr., Jaylen") == "Jaylen Brown Jr."
    assert normalize_name("Jokić,  Nikola ") == "Nikola Jokić"
    assert normalize_name("") == ""


def test_clean_rows_fill_down_wrap_and_header():
    table = [
        ["Game Date", "Game Time", "Matchup", "Team", "Player Name", "Current Status", "Reason"],
        ["10/22/2019", "08:00 (ET)", "NOP@TOR", "New Orleans Pelicans", "Williamson, Zion", "Out", "Injury/Illness - Right"],
        [None, None, None, None, None, None, "Knee; Meniscus"],              # wrapped reason
        ["", "", "", "", "Hayes, Jaxson", "Questionable", "Injury/Illness - Left Ankle"],
        ["", "", "", "Toronto Raptors", "Davis, Terence", "Available", "G League - Two-Way"],
        ["", "10:30 (ET)", "LAL@LAC", "Los Angeles Lakers", "", "", "NOT YET SUBMITTED"],
        ["", "", "", "", "", "", ""],                                         # blank line
        ["Game Date", "Game Time", "Matchup", "Team", "Player Name", "Current Status", "Reason"],
        ["", "", "", "", "Kuzma, Kyle", "Out", "Injury/Illness - Left Foot"],
    ]
    rows = clean_rows(table)
    assert len(rows) == 5
    assert rows[0]["reason"] == "Injury/Illness - Right Knee; Meniscus"
    assert rows[1]["team"] == "New Orleans Pelicans" and rows[1]["matchup"] == "NOP@TOR"
    assert rows[2]["team"] == "Toronto Raptors" and rows[2]["game_date"] == "10/22/2019"
    assert rows[3]["matchup"] == "LAL@LAC" and rows[3]["status"] == "" and rows[3]["reason"] == "NOT YET SUBMITTED"
    assert rows[4]["team"] == "Los Angeles Lakers" and rows[4]["game_time"] == "10:30 (ET)"


def test_new_matchup_does_not_inherit_old_team():
    rows = clean_rows([
        ["10/22/2019", "08:00 (ET)", "NOP@TOR", "Toronto Raptors", "Davis, Terence", "Out", "x"],
        ["", "10:30 (ET)", "LAL@LAC", "", "", "", "NOT YET SUBMITTED"],
    ])
    assert rows[1]["team"] == ""
