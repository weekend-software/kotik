from collections import defaultdict, deque

import fakeredis.aioredis
import pytest


@pytest.fixture()
def fake_redis():
    return fakeredis.aioredis.FakeRedis(decode_responses=True)


@pytest.fixture()
def client(fake_redis, monkeypatch):
    import app as app_module

    monkeypatch.setattr(app_module, "redis", fake_redis)
    # Сбрасываем rate-limit между тестами (ключом может быть None в тестах).
    monkeypatch.setattr(app_module, "_rate_hits", defaultdict(deque))
    from httpx import ASGITransport, AsyncClient

    transport = ASGITransport(app=app_module.app)
    return AsyncClient(transport=transport, base_url="http://test")
