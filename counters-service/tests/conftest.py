import fakeredis
import pytest
import redis as redis_lib

from app import app

# Тестовый IP по умолчанию: rate-limit живёт по IP, поэтому в тестах
# разные «клиенты» получают разные адреса.
DEFAULT_TEST_IP = "203.0.113.10"


@pytest.fixture()
def make_client(monkeypatch):
    fake = fakeredis.FakeRedis(decode_responses=True)
    monkeypatch.setattr(redis_lib.Redis, "from_url", classmethod(lambda cls, *a, **kw: fake))

    from fastapi.testclient import TestClient

    def _make(ip=DEFAULT_TEST_IP):
        return TestClient(app, client=(ip, 55555))

    yield _make
    fake.flushall()


@pytest.fixture()
def client(make_client):
    with make_client() as c:
        yield c
