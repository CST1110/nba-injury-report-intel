import pytest

from parse_injury_report import (clean_rows, header_columns, join_reason, normalize_name,
                                 report_time_et, title_time_et)


def test_report_time_both_formats():
    assert report_time_et("Injury-Report_2019-10-22_05PM.pdf") == "2019-10-22 17:00"
    assert report_time_et("Injury-Report_2025-12-31_01_30PM.pdf") == "2025-12-31 13:30"
    assert report_time_et("Injury-Report_2026-01-01_12_15AM.pdf") == "2026-01-01 00:15"
    assert report_time_et("Injury-Report_2026-01-01_12PM.pdf") == "2026-01-01 12:00"
    with pytest.raises(ValueError):
        report_time_et("random.pdf")


def test_title_time_is_the_real_publish_time():
    # real case: file named ..._05PM.pdf, title says 05:30 PM, server Last-Modified 21:30 UTC
    assert title_time_et("Injury Report: 10/22/19 05:30 PM\nGame Date") == "2019-10-22 17:30"
    assert title_time_et("Injury Report: 11/23/26 12:15 AM") == "2026-11-23 00:15"
    assert title_time_et("no title here") is None


def test_normalize_name():
    assert normalize_name("Brown Jr., Jaylen") == "Jaylen Brown Jr."
    assert normalize_name("Jokić,  Nikola ") == "Nikola Jokić"
    assert normalize_name("") == ""


def _words(*pairs):
    return [{"text": t, "x0": x} for t, x in pairs]


def test_header_columns_old_and_new_layouts():
    # word positions taken from the real 2019 and 2026 PDFs
    old = _words(("Game", 25), ("Date", 50), ("Game", 92), ("Time", 117), ("Matchup", 158), ("Team", 222),
                 ("Player", 338), ("Name", 365), ("Category", 478), ("Reason", 620),
                 ("Current", 760), ("Status", 790), ("Previous", 901), ("Status", 935))
    assert [c for c, _ in header_columns(old)] == ["game_date", "game_time", "matchup", "team", "player_name_raw",
                                                   "category", "reason", "status", "previous_status"]
    new = _words(("Team", 264), ("Game", 23), ("Date", 53), ("Game", 120), ("Time", 149), ("Matchup", 200),
                 ("Player", 425), ("Name", 457), ("Current", 586), ("Status", 624), ("Reason", 666))
    cols = header_columns(new)
    assert [c for c, _ in cols] == ["game_date", "game_time", "matchup", "team", "player_name_raw", "status", "reason"]
    assert cols[-1][1] == 666


def test_join_reason():
    assert join_reason("Injury/Illness", "Right Knee") == "Injury/Illness - Right Knee"
    assert join_reason("G League - Two-Way", "-") == "G League - Two-Way"
    assert join_reason(None, "Injury/Illness - Left Calf Strain") == "Injury/Illness - Left Calf Strain"
    assert join_reason("", "-") == ""


def test_clean_rows_fill_down_page_spill_and_noise():
    rows = clean_rows([
        {"game_date": "11/23/2026", "game_time": "07:00 (ET)", "matchup": "MEM@CHA", "team": "Memphis Grizzlies",
         "player_name_raw": "Jackson, GG", "status": "Out", "reason": "Injury/Illness - Left 5th Metatarsal\nFracture"},
        {"player_name_raw": "Sharpe, Shaedon", "status": "Out", "reason": "Injury/Illness - Right Meniscus"},
        {"game_date": "Injury Report: 11/23/26 05:00 PM"},       # page title noise
        {"reason": "Surgery"},                                    # spilled onto the next page
        {"team": "Charlotte Hornets", "player_name_raw": "Allen, Grayson", "status": "Out",
         "category": "Injury/Illness", "reason": "Concussion"},  # old layout: category column
        {"game_time": "07:30 (ET)", "matchup": "CLE@ORL", "team": "Cleveland Cavaliers",
         "category": "NOT YET SUBMITTED", "reason": ""},
        {"player_name_raw": "", "status": "", "reason": ""},     # empty line
    ])
    assert len(rows) == 4
    assert rows[0]["reason"] == "Injury/Illness - Left 5th Metatarsal Fracture"
    assert rows[1]["reason"] == "Injury/Illness - Right Meniscus Surgery"
    assert rows[1]["team"] == "Memphis Grizzlies" and rows[1]["game_date"] == "11/23/2026"
    assert rows[2]["team"] == "Charlotte Hornets" and rows[2]["reason"] == "Injury/Illness - Concussion"
    assert rows[3]["status"] == "" and rows[3]["reason"] == "NOT YET SUBMITTED" and rows[3]["game_date"] == "11/23/2026"


def test_new_matchup_does_not_inherit_old_team():
    rows = clean_rows([
        {"game_date": "10/22/2019", "matchup": "NOP@TOR", "team": "Toronto Raptors",
         "player_name_raw": "Davis, Terence", "status": "Out", "reason": "x"},
        {"matchup": "LAL@LAC", "reason": "NOT YET SUBMITTED"},
    ])
    assert rows[1]["team"] == ""


def test_table_right_ignores_frame_line():
    from parse_injury_report import table_right
    h = lambda x0, x1: {"x0": x0, "x1": x1, "top": 100, "bottom": 100}
    rows = [h(599, 827)] * 5  # 2021: row rules under Reason end at 827
    assert table_right(rows + [h(6, 835)], 605, 842) == 827
    assert table_right([h(15, 89)], 605, 842) == 842  # nothing under the last column -> page edge
