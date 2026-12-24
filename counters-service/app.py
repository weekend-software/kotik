"""Легковесный сервис глобальных счётчиков побед игры «Кошки-Мышки».

FastAPI + Redis: два публичных эндпоинта (POST /inc, GET /stats),
CORS открыт для статического origin игры.
"""

import os
import time
from collections import defaultdict, deque

import redis.asyncio as aioredis
from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from pydantic import BaseModel

from counters import STAT_KEYS, compute_stats, redis_key

REDIS_URL = os.environ.get("REDIS_URL", "redis://localhost:6379/0")
RATE_LIMIT_REQUESTS = int(os.environ.get("RATE_LIMIT_REQUESTS", "30"))
RATE_LIMIT_WINDOW_SECONDS = int(os.environ.get("RATE_LIMIT_WINDOW_SECONDS", "60"))

app = FastAPI(title="Kotik counters", version="1.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

redis: aioredis.Redis | None = None

# Простой in-memory rate-limit по IP (окно скользящих 60 секунд).
_rate_hits: dict[str, deque[float]] = defaultdict(deque)


class IncBody(BaseModel):
    stat: str


@app.on_event("startup")
async def startup() -> None:
    global redis
    redis = aioredis.from_url(REDIS_URL, decode_responses=True)


@app.on_event("shutdown")
async def shutdown() -> None:
    if redis is not None:
        await redis.aclose()


def _client_ip(request: Request) -> str:
    forwarded = request.headers.get("x-forwarded-for")
    if forwarded:
        return forwarded.split(",")[0].strip()
    return request.client.host if request.client else "unknown"


def _rate_limited(ip: str) -> bool:
    now = time.monotonic()
    window = RATE_LIMIT_WINDOW_SECONDS
    hits = _rate_hits[ip]
    while hits and now - hits[0] > window:
        hits.popleft()
    if len(hits) >= RATE_LIMIT_REQUESTS:
        return True
    hits.append(now)
    return False


@app.post("/inc")
async def inc(body: IncBody, request: Request):
    if body.stat not in STAT_KEYS:
        return JSONResponse(
            status_code=400,
            content={"error": f"unknown stat: {body.stat!r}", "allowed": list(STAT_KEYS)},
        )
    if _rate_limited(_client_ip(request)):
        return JSONResponse(
            status_code=429,
            content={"error": "rate limit exceeded", "limit": RATE_LIMIT_REQUESTS, "windowSeconds": RATE_LIMIT_WINDOW_SECONDS},
        )
    value = await redis.incr(redis_key(body.stat))
    return {"stat": body.stat, "value": value}


@app.get("/stats")
async def stats():
    counters = {}
    for key in STAT_KEYS:
        raw = await redis.get(redis_key(key))
        counters[key] = int(raw) if raw is not None else 0
    return compute_stats(counters)
