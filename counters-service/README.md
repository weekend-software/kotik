# Сервис глобальных счётчиков «Кошки-Мышки» (WEE-27)

Легковесный HTTP-сервис (FastAPI + redis-py) для глобальных счётчиков игры.
Заменяет отменённый Talo (WEE-21/WEE-22): свой сервис, 4 ключа-счётчика в redis.

## API

- `POST /inc` — тело `{"stat": "cat_starts|cat_wins|mouse_starts|mouse_wins"}`.
  Атомарный `INCR` в redis, +1 за запрос, ответ 200. Неизвестный стат — 400.
- `GET /stats` — публичное чтение:
  `{"cat_starts":N,"cat_wins":N,"mouse_starts":N,"mouse_wins":N}`.
- CORS: `Access-Control-Allow-Origin: *` (статический origin игры).
- Rate-limit по IP: не больше 1 инкремента в секунду на клиента (429 иначе).
- Ошибки отдаются как JSON; клиент гасит ошибки сам.

## Запуск

```bash
pip install -r requirements.txt
REDIS_URL=redis://localhost:6379/0 uvicorn app:app --host 0.0.0.0 --port 8300
```

`REDIS_URL` по умолчанию — `redis://localhost:6379/0`.

## Тесты

Юнит-тесты (валидация, rate-limit, CORS, контракт) запускаются локально
с fakeredis, живой redis не нужен:

```bash
python3 -m pytest counters-service/tests   # из корня репозитория
```

Зависимости для тестов: `pytest`, `httpx`, `fakeredis` (в production не нужны).

## Деплой

Сервер/домен — инфраструктура Weekend Software; согласуется с CTO
(доступы и env храни по правилам компании: проект Infrastructure / секреты).
