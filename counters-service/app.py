"""HTTP-сервис глобальных счётчиков игры «Кошки-Мышки» (WEE-27).

Контракт API (зафиксирован CTO):
  POST /inc    тело {"stat": "cat_starts|cat_wins|mouse_starts|mouse_wins"},
               атомарный INCR в redis, +1 за запрос, ответ 200.
  GET  /stats  публичное чтение: {"cat_starts":N,"cat_wins":N,"mouse_starts":N,"mouse_wins":N}.

CORS: Access-Control-Allow-Origin: * (статический origin игры).
Ошибки отдаются как JSON без 5xx-падежа клиенту: клиент гасит ошибки сам.
"""

import os
import time

import redis
from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse, Response
from pydantic import BaseModel

# Валидные имена статов — они же порядок ответа /stats.
STATS = ("cat_starts", "cat_wins", "mouse_starts", "mouse_wins")

# Rate-limit: не больше одного инкремента в секунду на IP.
RATE_LIMIT_WINDOW_SEC = 1.0

app = FastAPI(title="kotik-counters", docs_url=None, redoc_url=None)


def make_redis() -> redis.Redis:
    url = os.environ.get("REDIS_URL", "redis://localhost:6379/0")
    return redis.Redis.from_url(url, decode_responses=True)


@app.on_event("startup")
def _startup() -> None:
    app.state.redis = make_redis()
    # Проверяем доступность redis на старте; сервис падает сразу, а не в рантайме.
    app.state.redis.ping()


@app.middleware("http")
async def add_cors_headers(request: Request, call_next):
    if request.method == "OPTIONS":
        return Response(
            status_code=204,
            headers={
                "Access-Control-Allow-Origin": "*",
                "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
                "Access-Control-Allow-Headers": "Content-Type",
                "Access-Control-Max-Age": "86400",
            },
        )
    response = await call_next(request)
    response.headers["Access-Control-Allow-Origin"] = "*"
    return response


class IncBody(BaseModel):
    stat: str


@app.post("/inc")
def inc(body: IncBody, request: Request):
    stat = body.stat
    if stat not in STATS:
        return JSONResponse(status_code=400, content={"error": f"unknown stat: {stat!r}"})

    client_ip = request.client.host if request.client else "unknown"
    rl_key = f"rl:inc:{client_ip}"
    r: redis.Redis = request.app.state.redis
    # Атомарный «+1 за запрос в секунду»: INCR с TTL на окно;
    # значение >1 означает, что в этом окне инкремент уже был.
    hits = r.incr(rl_key)
    if hits == 1:
        r.expire(rl_key, int(RATE_LIMIT_WINDOW_SEC) or 1, nx=True)
    if hits > 1:
        return JSONResponse(status_code=429, content={"error": "rate limited"})

    # Атомарность по построению: INCR — единственная операция изменения.
    r.incr(f"counter:{stat}")
    return JSONResponse(status_code=200, content={"ok": True, "stat": stat})


@app.get("/stats")
def stats(request: Request):
    r: redis.Redis = request.app.state.redis
    keys = [f"counter:{stat}" for stat in STATS]
    try:
        values = r.mget(keys)
    except redis.RedisError:
        return JSONResponse(status_code=503, content={"error": "redis unavailable"})
    result = {stat: int(value) if value is not None else 0 for stat, value in zip(STATS, values)}
    return JSONResponse(status_code=200, content=result)


@app.exception_handler(Exception)
def unhandled_exception_handler(request: Request, exc: Exception):
    # Ошибки не должны ломать клиента: любой сбой — аккуратный JSON без падения соединения.
    return JSONResponse(status_code=500, content={"error": "internal error"})
