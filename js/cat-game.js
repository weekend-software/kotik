// Игровая логика режима «Кошка»: три дорожки, мышки, таймер, отсчёт, победа/проигрыш.
// Дорожки: A = слева (x=-1.2), S = по центру (x=0), D = справа (x=+1.2).
// Мышки бегут не строго по прямой: вдоль дорожки добавлено случайное боковое
// покачивание (см. js/mouse-wobble.js); на логику поимки оно не влияет —
// кошка по-прежнему ловит по индексу дорожки, покачивание только визуальное.
import * as THREE from 'three';
import { createMouseModel } from './models.js';
import { createWobble, wobbleOffset, wobbleSlope } from './mouse-wobble.js';
import { playClick, playScore, playWin, playLose } from './audio.js';

const LANES = [-1.2, 0, 1.2];      // x-координаты дорожек
const PATH_START_Z = -2.8;         // мышки выбегают перед коробками
const PATH_END_Z = 3.6;            // сыр
const CAT_Z = 2.0;                 // линия кошки (cat.group.position.z)
const RUN_TIME = 3.0;              // мышка бежит дорожку за 3 секунды
const EAT_AT = 0.75;               // мышка пересекает линию кошки (z=2.0) на 75% пути
// Режим «dev»: открыть страницу с ?dev — таймер 10 секунд вместо минуты (для быстрой проверки)
const DEV_MODE = typeof location !== 'undefined' && new URLSearchParams(location.search).has('dev');
const GAME_TIME = DEV_MODE ? 10 : 60;
// Интервал между выбеганиями: в начале равен полному пути мышки до сыра (RUN_TIME),
// к концу последних 20% таймера сокращается до 1 секунды — мышки выбегают «паровозиком»
const SPAWN_INTERVAL_START = RUN_TIME;
const SPAWN_INTERVAL_END = 1.0;
const INTERVAL_RAMP_AT = 0.8;      // доля таймера, к которой интервал уже минимальный
const COUNTDOWN_STEP = 0.7;        // секунды на цифру отсчёта
const START_WORD_TIME = 0.5;       // показ «Старт!»
const CAT_SPEED = 10;              // скорость перемещения кошки между дорожками, м/с
const EAT_ANIM_TIME = 0.15;        // анимация «съели» (уменьшение мышки)
// «Ум» мышек: если до 30% пути кошка на дорожке мышки, она реагирует:
// (а) разворачивается и убегает обратно, либо (б) на 40% пути переезжает в случайную соседнюю дорожку.
// Решение накопительное: подряд идущие смены дорожки вдвое снижают вероятность следующей,
// побег сбрасывает вероятность к стандарту 50/50 (см. laneChangeProb в createCatMode).
const REACT_AT = 0.3;             // окно «видит кошку» — первые 30% дорожки
const LANE_CHANGE_AT = 0.4;       // реакция (б): смена дорожки на 40% пути
const LANE_CHANGE_TIME = 0.2;     // длительность бокового скольжения при смене дорожки
const ADJACENT = [[1], [0, 2], [1]]; // соседние дорожки для каждой (0=лево, 1=центр, 2=право)
const KEY_CODES = ['KeyA', 'KeyS', 'KeyD'];
const COUNT_WORDS = ['3', '2', '1', 'Старт!'];
const WORD_TIMES = [COUNTDOWN_STEP, COUNTDOWN_STEP, COUNTDOWN_STEP, START_WORD_TIME];

export function createCatMode({ scene, cat, decorMice }) {
    // --- DOM ---
    const screenGame = document.getElementById('screen-game');
    const screenResult = document.getElementById('screen-result');
    const timerEl = document.getElementById('game-timer');
    const scoreEl = document.getElementById('game-score');
    const countdownEl = document.getElementById('countdown');
    const resultTitle = document.getElementById('result-title');
    const resultText = document.getElementById('result-text');
    const resultPanel = document.getElementById('result-panel');
    const laneEls = Array.from(document.querySelectorAll('.lane-key'));

    // Пул mesh'ей мышек: на дорожке может быть несколько одновременно
    // (интервал спавна к финалу меньше времени забега)
    const MOUSE_POOL = 6;
    const mouseMeshes = [];
    for (let i = 0; i < MOUSE_POOL; i++) {
        const m = createMouseModel();
        m.visible = false;
        scene.add(m);
        mouseMeshes.push(m);
    }

    // --- Состояние ---
    let state = 'idle';       // idle | countdown | running | over
    let catLane = 1;          // дорожка кошки (1 = центр)
    let eaten = 0;
    let timeLeft = GAME_TIME;
    let overtime = false;     // таймер вышел: спавн остановлен, победа — только когда все пойманы
    let cdT = 0;              // время внутри текущего слова отсчёта
    let cdIdx = 0;            // индекс текущего слова (3-е = «Старт!»)
    let spawnTimer = 0;
    const mice = [];          // активные мышки: { lane, progress, eatChecked, eatenT, baseX, wobble, mesh }
    // Накопительная вероятность реакции (б): одинаковые решения её снижают, побег сбрасывает к 0.5
    let laneChangeProb = 0.5;

    function fmtTime(sec) {
        const s = Math.max(0, Math.ceil(sec));
        return `${(s / 60) | 0}:${String(s % 60).padStart(2, '0')}`;
    }

    function setActiveLane(idx) {
        laneEls.forEach((el, i) => el.classList.toggle('active', i === idx));
    }

    function setLane(idx) {
        if (idx === catLane) return;
        catLane = idx;
        setActiveLane(idx);
        playClick();
    }

    function currentInterval() {
        // Линейно от полного пути до 1 секунды к моменту, когда остаётся INTERVAL_RAMP_AT таймера
        const elapsed = GAME_TIME - timeLeft;
        const k = Math.min(elapsed / (INTERVAL_RAMP_AT * GAME_TIME), 1);
        return SPAWN_INTERVAL_START + (SPAWN_INTERVAL_END - SPAWN_INTERVAL_START) * k;
    }

    function spawnMouse() {
        // Мышка бежит только по дорожке, НЕ занятой кошкой;
        // из нескольких свободных — в первую очередь те, где нет других мышек
        const free = [0, 1, 2].filter((l) => l !== catLane);
        const busy = new Set(mice.filter((m) => m.eatenT < 0).map((m) => m.lane));
        const empty = free.filter((l) => !busy.has(l));
        const pool = empty.length > 0 ? empty : free;
        const lane = pool[(Math.random() * pool.length) | 0];
        const mesh = mouseMeshes.find((m) => !m.visible);
        if (!mesh) return; // пул исчерпан — пропускаем спавн (на практике недостижимо)
        mesh.visible = true;
        mesh.scale.setScalar(1);
        mesh.position.set(LANES[lane], 0, PATH_START_Z);
        mesh.rotation.set(0, 0, 0); // модель смотрит в +z (к сыру)
        mice.push({ lane, progress: 0, eatChecked: false, eatenT: -1,
                    reacted: false, fleeing: false, laneChangePending: false, laneT: -1,
                    baseX: LANES[lane], wobble: createWobble(), mesh });
    }

    function clearMice() {
        for (const m of mice) {
            m.mesh.visible = false;
            m.mesh.scale.setScalar(1);
        }
        mice.length = 0;
    }

    function finish(win) {
        state = 'over';
        clearMice();
        screenGame.classList.add('hidden');
        resultPanel.className = win ? 'win' : 'lose'; // зелёный блок при победе, красный при проигрыше
        resultTitle.textContent = win ? 'Сыр спасён!' : 'Сыр съеден!';
        resultText.textContent = win
            ? `Время вышло — ни одна мышка не добралась до сыра. Съедено мышек: ${eaten}.`
            : `Мышка проскочила мимо кошки и добралась до сыра. Съедено мышек: ${eaten}.`;
        screenResult.classList.remove('hidden');
        if (win) playWin(); else playLose();
    }

    function updateMice(dt) {
        // Выбегание с интервалом, который сокращается к концу игры
        if (!overtime) {
            spawnTimer -= dt;
            if (spawnTimer <= 0) {
                spawnMouse();
                spawnTimer = currentInterval();
            }
        }
        for (let i = mice.length - 1; i >= 0; i--) {
            const m = mice[i];
            if (m.eatenT >= 0) {
                // «Съедается»: быстро уменьаемся и прячемся
                m.eatenT += dt;
                const k = Math.max(0, 1 - m.eatenT / EAT_ANIM_TIME);
                m.mesh.scale.setScalar(k);
                if (k === 0) {
                    m.mesh.visible = false;
                    mice.splice(i, 1);
                }
                continue;
            }
            // «Ум»: увидела кошку на своей дорожке до 30% пути — реагирует один раз
            if (!m.reacted && m.progress < REACT_AT && catLane === m.lane) {
                m.reacted = true;
                if (Math.random() < laneChangeProb) {
                    m.laneChangePending = true;    // (б) на 40% переехать в соседнюю дорожку
                    laneChangeProb /= 2;           // то же решение подряд — у следующей вдвое меньше шансов
                } else {
                    m.fleeing = true;              // (а) развернуться и убегать обратно
                    laneChangeProb = 0.5;          // новое решение — сброс к стандарту 50/50
                }
            }

            if (m.fleeing) {
                // бежит обратно к коробкам и исчезает
                m.progress -= dt / RUN_TIME;
                const uf = Math.max(m.progress, 0);
                m.mesh.position.z = PATH_START_Z + (PATH_END_Z - PATH_START_Z) * uf;
                m.mesh.position.x = m.baseX + wobbleOffset(m.wobble, uf);
                // направление движения при побеге — (-slope, -L), т.е. разворот + наклон по дуге
                m.mesh.rotation.y = Math.PI + Math.atan2(wobbleSlope(m.wobble, uf), PATH_END_Z - PATH_START_Z);
                m.mesh.position.y = Math.abs(Math.sin(uf * Math.PI * 6)) * 0.045;
                if (m.progress <= 0) {
                    m.mesh.visible = false;
                    mice.splice(i, 1);
                }
                continue;
            }

            // (б) смена дорожки на 40% пути: случайная соседняя, плавное скольжение
            if (m.laneChangePending && m.progress >= LANE_CHANGE_AT) {
                m.laneChangePending = false;
                const adj = ADJACENT[m.lane];
                const newLane = adj[(Math.random() * adj.length) | 0];
                m.fromX = m.baseX; // от центра дорожки, без текущего покачивания
                m.toX = LANES[newLane];
                m.lane = newLane;
                m.laneT = 0;
            }
            if (m.laneT >= 0) {
                m.laneT += dt;
                const kl = Math.min(m.laneT / LANE_CHANGE_TIME, 1);
                const s = kl * kl * (3 - 2 * kl); // smoothstep
                m.baseX = m.fromX + (m.toX - m.fromX) * s;
                if (kl >= 1) m.laneT = -1;
            }

            m.progress += dt / RUN_TIME;
            const u = Math.min(m.progress, 1);
            m.mesh.position.z = PATH_START_Z + (PATH_END_Z - PATH_START_Z) * u;
            // боковое покачивание вдоль дорожки; разворот по касательной к дуге
            m.mesh.position.x = m.baseX + wobbleOffset(m.wobble, u);
            m.mesh.rotation.y = Math.atan2(wobbleSlope(m.wobble, u), PATH_END_Z - PATH_START_Z);
            // подпрыгивание на бегу
            m.mesh.position.y = Math.abs(Math.sin(u * Math.PI * 6)) * 0.045;

            if (!m.eatChecked && m.progress >= EAT_AT) {
                m.eatChecked = true;
                if (catLane === m.lane) {
                    m.eatenT = 0;
                    eaten += 1;
                    scoreEl.textContent = `🐭 × ${eaten}`;
                    cat.pounce(); // кошка ловит мышку: наклон + лапы
                    playScore();
                    continue;
                }
            }
            if (m.progress >= 1) {
                finish(false); // мышка дошла до сыра — проигрыш
                return;
            }
        }
    }

    // --- Кошка скользит к своей дорожке ---
    function updateCat(dt) {
        const targetX = LANES[catLane];
        const dx = targetX - cat.group.position.x;
        if (Math.abs(dx) > 0.001) {
            const step = Math.min(Math.abs(dx), CAT_SPEED * dt) * Math.sign(dx);
            cat.group.position.x += step;
            // лёгкий наклон в сторону движения
            cat.group.rotation.z = THREE.MathUtils.clamp(-dx * 0.25, -0.12, 0.12);
        } else {
            cat.group.position.x = targetX;
            cat.group.rotation.z *= 0.8;
        }
    }

    // --- Управляющие кнопки A/S/D ---
    function onKey(e) {
        if (e.repeat) return;
        if (state !== 'running' && state !== 'countdown') return;
        const idx = KEY_CODES.indexOf(e.code);
        if (idx === -1) return;
        setLane(idx);
    }
    window.addEventListener('keydown', onKey);

    laneEls.forEach((el) => {
        el.addEventListener('click', () => {
            if (state !== 'running' && state !== 'countdown') return;
            setLane(Number(el.dataset.lane));
        });
    });

    // --- Таймер и отсчёт ---
    function updateCountdown(dt) {
        cdT += dt;
        if (cdT >= WORD_TIMES[cdIdx]) {
            cdT -= WORD_TIMES[cdIdx];
            cdIdx += 1;
            if (cdIdx >= COUNT_WORDS.length) {
                // отсчёт окончен — старт игры
                countdownEl.classList.add('hidden');
                countdownEl.textContent = '';
                countdownEl.classList.remove('start-word');
                state = 'running';
                timeLeft = GAME_TIME;
                updateTimer();
                return;
            }
            playClick();
            showWord();
        }
    }

    function showWord() {
        countdownEl.textContent = COUNT_WORDS[cdIdx];
        countdownEl.classList.toggle('start-word', cdIdx === COUNT_WORDS.length - 1);
        countdownEl.classList.remove('hidden');
    }

    function updateTimer() {
        timerEl.textContent = fmtTime(timeLeft);
    }

    function updateRunning(dt) {
        if (!overtime) {
            timeLeft -= dt;
            if (timeLeft <= 0) {
                timeLeft = 0;
                overtime = true; // мышки больше не выбегают; ждём поимки всех, кто уже на дорожке
            }
            updateTimer();
        }
        // Овертайм: на дорожке никого нет — все уже существующие мышки пойманы, победа
        if (overtime && mice.length === 0) {
            finish(true);
            return;
        }
        updateMice(dt);
    }

    // --- Публичный API ---
    function start() {
        state = 'countdown';
        catLane = 1;
        eaten = 0;
        timeLeft = GAME_TIME;
        overtime = false;
        cdT = 0;
        cdIdx = 0;
        spawnTimer = 0; // первая мышка выбегает сразу после отсчёта
        laneChangeProb = 0.5; // новая игра — накопительная вероятность с начала
        clearMice();

        scoreEl.textContent = '🐭 × 0';
        setActiveLane(catLane);
        updateTimer();
        showWord();
        screenGame.classList.remove('hidden');
        screenResult.classList.add('hidden');
        if (decorMice) decorMice.group.visible = false; // декоративные мышки не путаются с игровыми
        playClick();
    }

    function update(dt) {
        if (state === 'idle' || state === 'over') return;
        updateCat(dt);
        if (state === 'countdown') updateCountdown(dt);
        else if (state === 'running') updateRunning(dt);
    }

    function stop() {
        state = 'idle';
        clearMice();
        screenGame.classList.add('hidden');
        screenResult.classList.add('hidden');
        if (decorMice) decorMice.group.visible = true;
        // вернуть кошку в центр и в обычную позу (при выходе в меню/перезапуске)
        cat.group.position.x = 0;
        cat.reset();
    }

    return { start, update, stop };
}
