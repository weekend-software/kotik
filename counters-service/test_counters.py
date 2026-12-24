from counters import STAT_KEYS, compute_stats, redis_key


def test_redis_key_format():
    assert redis_key("cat_wins") == "kotik:counters:cat_wins"


def test_compute_stats_empty():
    result = compute_stats({})
    assert result["total"] == 0
    assert result["winPercent"] == {"cat": 0.0, "mouse": 0.0}


def test_compute_stats_percentages_sum_to_100():
    result = compute_stats(
        {"cat_starts": 3, "cat_wins": 1, "mouse_starts": 3, "mouse_wins": 2}
    )
    assert result["total"] == 6
    assert result["winPercent"]["cat"] == 33.33
    assert result["winPercent"]["mouse"] == 66.67


def test_compute_stats_half_half():
    result = compute_stats(
        {"cat_starts": 2, "cat_wins": 1, "mouse_starts": 2, "mouse_wins": 1}
    )
    assert result["winPercent"] == {"cat": 50.0, "mouse": 50.0}


def test_compute_stats_partial_sides():
    # Играли только за кошку: у мышки нет стартів -> 0%, сумма остаётся 100%.
    result = compute_stats({"cat_starts": 4, "cat_wins": 1, "mouse_starts": 0, "mouse_wins": 0})
    assert result["total"] == 4
    assert result["winPercent"] == {"cat": 25.0, "mouse": 0.0}


def test_all_stat_keys_defined():
    assert set(STAT_KEYS) == {"cat_starts", "cat_wins", "mouse_starts", "mouse_wins"}
