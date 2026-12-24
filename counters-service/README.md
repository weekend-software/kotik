# Kotik counters — сервис глобальных счётчиков побед

Легковесный backend для игры «Кошки-Мышки»: 4 атомарных счётчика в Redis
(`cat_starts`, `cat_wins`, `mouse_starts`, `mouse_wins`) и два эндпоинта.
Без идентификации игроков — только агрегированная статистика.

## Запуск

```bash
pip install -r requirements.txt
REDIS_URL=redis://localhost:6379/0 uvicorn app:app --host 0.0.0.0 --port 8300
```

Переменные окружения:

| Переменная                 | По умолчанию              | Смысл                                  |
|----------------------------|---------------------------|----------------------------------------|
| `REDIS_URL`                | `redis://localhost:6379/0`| Адрес Redis                            |
| `RATE_LIMIT_REQUESTS`      | `30`                      | Лимит запросов на `/inc`               |
| `RATE_LIMIT_WINDOW_SECONDS`| `60`                      | Окно rate-limit, секунд                |

## Схема Redis

Ключи: `kotik:counters:<stat>` (string, счётчик).

| Ключ                          | Когда инкрементится            |
|-------------------------------|--------------------------------|
| `kotik:counters:cat_starts`   | начало игры за кошку           |
| `kotik:counters:cat_wins`     | победа кошки                   |
| `kotik:counters:mouse_starts` | начало игры за мышку           |
| `kotik:counters:mouse_wins`   | победа мышки                   |

Инкремент — `INCR` (атомарный), гонок нет по построению.

## API

### `POST /inc`

Тело: `{"stat": "cat_starts" | "cat_wins" | "mouse_starts" | "mouse_wins"}`

Ответ `200`: `{"stat": "cat_wins", "value": 42}` — новое значение счётчика.

Ошибки: `400` — неизвестное имя стата; `429` — превышен IP rate-limit
(по умолчанию 30 запросов в минуту).

### `GET /stats`

Публичное чтение. Ответ:

```json
{
  "counters": {
    "cat_starts": 10,
    "cat_wins": 4,
    "mouse_starts": 10,
    "mouse_wins": 6
  },
  "total": 20,
  "winPercent": { "cat": 40.0, "mouse": 60.0 }
}
```

`total` — сумма всех стартов за обе стороны; `winPercent` — процент побед
за сторону среди её стартов (для UI выбора стороны).

CORS открыт (`*`) — сервис рассчитан на статический origin игры.

## Примеры fetch из браузера

Начать игру за кошку:

```js
fetch("https://COUNTERS_HOST/inc", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ stat: "cat_starts" }),
});
```

Засчитать победу:

```js
await fetch("https://COUNTERS_HOST/inc", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ stat: "cat_wins" }),
});
```

Получить статистику для экрана выбора стороны:

```js
const stats = await (await fetch("https://COUNTERS_HOST/stats")).json();
console.log(stats.total, stats.winPercent); // { cat: ..., mouse: ... }
```

## Тесты

```bash
pip install -r requirements-dev.txt pytest-asyncio
python -m pytest -q
```

Используются `fakeredis` и `httpx` (ASGI-транспорт), реальный Redis не нужен.
