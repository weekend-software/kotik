# Тесты сервиса глобальных счётчиков (counters-service/app.py).
# Запуск: python3 -m pytest counters-service/tests  (из корня репозитория)
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))


def test_stats_initial_all_zero(client):
    resp = client.get("/stats")
    assert resp.status_code == 200
    assert resp.json() == {
        "cat_starts": 0,
        "cat_wins": 0,
        "mouse_starts": 0,
        "mouse_wins": 0,
    }


def test_inc_valid_stat(client):
    resp = client.post("/inc", json={"stat": "cat_wins"})
    assert resp.status_code == 200
    resp = client.get("/stats")
    assert resp.json()["cat_wins"] == 1


def test_inc_all_four_stats(make_client):
    # Каждому стату — свой «клиент» (rate-limit по IP).
    for i, stat in enumerate(("cat_starts", "cat_wins", "mouse_starts", "mouse_wins")):
        with make_client(ip=f"203.0.113.{10 + i}") as c:
            assert c.post("/inc", json={"stat": stat}).status_code == 200
    with make_client() as c:
        resp = c.get("/stats")
        assert resp.json() == {
            "cat_starts": 1,
            "cat_wins": 1,
            "mouse_starts": 1,
            "mouse_wins": 1,
        }


def test_inc_invalid_stat_rejected(client):
    resp = client.post("/inc", json={"stat": "hacker_stat"})
    assert resp.status_code == 400
    resp = client.get("/stats")
    assert resp.json()["cat_starts"] == 0


def test_inc_missing_field_rejected(client):
    resp = client.post("/inc", json={})
    assert resp.status_code == 422


def test_inc_rate_limit_per_ip(make_client):
    # Первый инкремент проходит, второй в том же окне (1 сек) — 429.
    with make_client() as c:
        assert c.post("/inc", json={"stat": "cat_starts"}).status_code == 200
        resp = c.post("/inc", json={"stat": "cat_starts"})
        assert resp.status_code == 429
        # Счётчик не был увеличен повторной попыткой.
        assert c.get("/stats").json()["cat_starts"] == 1


def test_cors_header_present(client):
    resp = client.get("/stats")
    assert resp.headers["Access-Control-Allow-Origin"] == "*"
    resp = client.options("/inc")
    assert resp.status_code == 204
    assert resp.headers["Access-Control-Allow-Origin"] == "*"


def test_stats_order_fixed(client):
    client.post("/inc", json={"stat": "mouse_wins"})
    body = client.get("/stats").json()
    assert list(body.keys()) == ["cat_starts", "cat_wins", "mouse_starts", "mouse_wins"]
