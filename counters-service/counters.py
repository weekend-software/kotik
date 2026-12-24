"""Логика счётчиков Kotik: имена ключей, валидация и расчёт процентов."""

STAT_KEYS = ("cat_starts", "cat_wins", "mouse_starts", "mouse_wins")

STAT_KEY_PREFIX = "kotik:counters:"


def redis_key(stat: str) -> str:
    return f"{STAT_KEY_PREFIX}{stat}"


def compute_stats(counters: dict[str, int]) -> dict:
    """Считает производные поля: total и winPercent за сторону (сумма 100%)."""
    cat_starts = counters.get("cat_starts", 0)
    cat_wins = counters.get("cat_wins", 0)
    mouse_starts = counters.get("mouse_starts", 0)
    mouse_wins = counters.get("mouse_wins", 0)
    total = cat_starts + mouse_starts

    def pct(wins: int, starts: int) -> float:
        return round(wins / starts * 100, 2) if starts else 0.0

    cat_percent = pct(cat_wins, cat_starts)
    mouse_percent = pct(mouse_wins, mouse_starts)
    return {
        "counters": {
            "cat_starts": cat_starts,
            "cat_wins": cat_wins,
            "mouse_starts": mouse_starts,
            "mouse_wins": mouse_wins,
        },
        "total": total,
        "winPercent": {
            "cat": cat_percent,
            "mouse": mouse_percent,
        },
    }
