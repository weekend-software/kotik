import pytest


@pytest.fixture()
def app_module():
    import app

    return app


@pytest.mark.asyncio
async def test_inc_valid(client):
    response = await client.post("/inc", json={"stat": "cat_wins"})
    assert response.status_code == 200
    assert response.json() == {"stat": "cat_wins", "value": 1}


@pytest.mark.asyncio
async def test_inc_increments_atomically(client):
    await client.post("/inc", json={"stat": "mouse_starts"})
    response = await client.post("/inc", json={"stat": "mouse_starts"})
    assert response.json()["value"] == 2


@pytest.mark.asyncio
async def test_inc_unknown_stat(client):
    response = await client.post("/inc", json={"stat": "cat_loss"})
    assert response.status_code == 400
    assert "allowed" in response.json()


@pytest.mark.asyncio
async def test_stats_empty(client):
    response = await client.get("/stats")
    assert response.status_code == 200
    body = response.json()
    assert body["total"] == 0
    assert body["counters"] == {
        "cat_starts": 0, "cat_wins": 0, "mouse_starts": 0, "mouse_wins": 0,
    }


@pytest.mark.asyncio
async def test_stats_after_incs(client):
    for stat in ("cat_starts", "cat_starts", "cat_wins",
                 "mouse_starts", "mouse_starts", "mouse_starts", "mouse_wins"):
        response = await client.post("/inc", json={"stat": stat})
        assert response.status_code == 200
    body = (await client.get("/stats")).json()
    assert body["total"] == 5
    assert body["winPercent"]["cat"] == 50.0
    assert body["winPercent"]["mouse"] == pytest.approx(33.33)
    assert body["winPercent"]["cat"] + body["winPercent"]["mouse"] == pytest.approx(83.33, abs=0.01)


@pytest.mark.asyncio
async def test_rate_limit(client, monkeypatch, app_module):
    monkeypatch.setattr(app_module, "RATE_LIMIT_REQUESTS", 3)
    for _ in range(3):
        assert (await client.post("/inc", json={"stat": "cat_starts"})).status_code == 200
    response = await client.post("/inc", json={"stat": "cat_starts"})
    assert response.status_code == 429
