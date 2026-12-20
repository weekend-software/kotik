// Игровая логика режима «Мышка» (TODO «Режим мышки»):
// после отсчёта «3-2-1-Старт!» одна мышка выбегает из-за коробок с центральной
// дорожки и бежит к сыру; камера — со стороны мышей (пресет 'mouse' в main.js).
// По пути встречаются 5 препятствий в фиксированном порядке (TODO «Режим мышки»):
// прыжок кошки, падение вещи или паутина, прыжок кошки, другой вариант
// (вещи/паутина), прыжок кошки — после него на кошку падает коробка.
// В dev-режиме (?dev в URL, как в режиме кошки) мышка значительно быстрее,
// а испытаний всего два: «не кошка» (вещи/паутина) и «кошка» (с финальной
// коробкой).
// Управление: клавиши A/D — относительный сдвиг на ±1 дорожку
// (с зажимом на краях), чаще раза в LANE_LOCK секунд дорожку не менять.
//
// Дорожки и путь те же, что в режиме кошки (cat-game.js): z от -2.8 (коробки)
// до 3.6 (сыр). Боковое покачивание — визуальное, из общего модуля
// mouse-wobble.js; на логику режима не влияет.
import * as THREE from 'three';
import { createMouseModel, createFallingProp, createFloorWeb, makeSpider } from './models.js';
import { createWobble, wobbleOffset, wobbleSlope } from './mouse-wobble.js';
import { createCountdown } from './countdown.js';
import { playClick, playLose, playWin, playThud, playCatMeow, playSpiderBuzz } from './audio.js';

// Dev-режим (?dev в URL — так же, как в cat-game.js): быстрый забег и два
// испытания. В node (симуляции) location нет — dev выключен.
const DEV_MODE = typeof location !== 'undefined' && new URLSearchParams(location.search).has('dev');

const LANES = [-1.2, 0, 1.2];      // x-координаты дорожек (как в режиме кошки)
const PATH_START_Z = -2.8;         // мышка выбегает перед коробками
const PATH_END_Z = 3.6;            // сыр
const MOUSE_RUN_TIME = DEV_MODE ? 12 : 45; // общее время прохода пути (TODO «Режим мышки»):
                                   // медленнее режима кошки (3 с); в dev — значительно быстрее
const MOUSE_SPEED = (PATH_END_Z - PATH_START_Z) / MOUSE_RUN_TIME; // м/с, ~0.142 (dev ~0.533)
// Прыжков на весь путь: 2 в секунду в обоих режимах (dev-путь короче в разах)
const HOPS = DEV_MODE ? 24 : 90;
const HOP_AMP = 0.03;              // высота подпрыгивания: ниже, чем 0.045 в режиме
                                   // кошки, иначе на медленной поступи мышка
                                   // выглядела бы прыгающей на месте
const CHEESE_X = -0.5;             // сыр: куда мышка доворачивает мордой
const CHEESE_Z = 3.72;             // (см. createCheese в models.js)

// --- Управление ---
const LANE_LOCK = 0.3;             // минимальный интервал между сменами дорожек, с
                                   // (требование из feedback к TODO)
const LANE_SLIDE_TIME = 0.2;       // длительность плавного переезда на соседнюю дорожку

// --- Препятствия ---
// В dev-режиме испытаний всего два: «не кошка» (вещи/паутина) и «кошка»
// (последнее — с финальной коробкой)
const OBSTACLE_COUNT = DEV_MODE ? 2 : 5; // препятствий за одну попытку
// Точки срабатывания как доля пути (с малым джиттером). Интервал ~7 секунд:
// каждое препятствие разруливается за ~5 с после срабатывания, наложений нет.
// Dev-точки разнесены так же: первое испытание успевает разрушиться до второго
const OBSTACLE_SPOTS = DEV_MODE
    ? [0.10, 0.50]
    : [0.08, 0.24, 0.40, 0.56, 0.72];
const SPOT_JITTER = 0.025;
const HIGHLIGHT_COLOR = 0xe0453a;  // красный для предупреждающих подсветок

// Прыжок кошки: красный круг на дорожке мышки на пути впереди; спустя CAT_FUSE
// секунд кошка бросается в точку. Не отошли — съела; отошли — кошка остаётся
// там отдыхать и следить за мышкой (TODO).
const CAT_FUSE = 2.0;              // предупреждение: ~2 с мигания (было 3.0 — по feedback)
const CAT_LEAP_TIME = 0.5;         // длительность полёта кошки
const CAT_CATCH_RADIUS = 0.5;      // радиус «кошка приземлилась на мышку»
const CAT_RESOLVE_AHEAD = 0.8;     // мышка прошла точку на столько — препятствие разрулено
// «Рулетка» зоны: в fuse круг перескакивает между дорожками слева направо
// (1-2-3, 1-2-3, ...), замедляясь, и на CAT_SWEEP_LOCK секунд до прыжка
// фиксируется на дорожке, куда кошка действительно прыгнет.
const CAT_SWEEP_LOCK = 0.5;        // сколько секунд зона стоит на целевой дорожке
const CAT_SWEEP_STEP0 = 0.12;      // длительность первого шага рулетки, с
const CAT_SWEEP_SLOW = 1.3;        // каждый следующий шаг длиннее предыдущего во столько раз
// Финальное испытание: последнее препятствие всегда прыжок кошки, но после
// прыжка на кошку падает коробка, и кошка убегает с ней на голове в сторону,
// за экран — охотиться на мышку она больше не может.
const CAT_BOX_DELAY = 0.7;         // от приземления до падения коробки:
                                   // отскок 0.25 с + пауза 0.45 с
const CAT_BOX_SINK = 0.8;         // доля высоты коробки, на которую она опускается на кошку:
                                  // коробка накрывает голову целиком и садится на плечи
// Побег после коробки (по фидбэку): «мяяяяу!», затем несколько замешанных
// поворотов в разные стороны, потом кошка разворачивается в сторону побега
// (спиной к мышке) и галопом убегает за экран.
const CAT_FLEE_TURN_TIME = 0.35;    // длительность одного замешанного поворота
const CAT_FLEE_FINAL_TURN = 0.25;   // длительность финального разворота в сторону побега
const CAT_FLEE_SPEED = 3.2;         // скорость побега, м/с — быстрый галоп
const CAT_FLEE_HOP = 0.05;          // высота подскока во время бега
const CAT_FLEE_HZ = 4;              // подскоков в секунду
const CAT_FLEE_EXIT_X = 2.8;        // |x|, при котором кошка считается ушедшей за экран

// Падение вещи: общий красный прямоугольник на дорожке мышки и одной смежной;
// вещь падает так, чтобы накрыть обе дорожки: высокая (торшер, вешалка) падает
// лёжа поперёк дорожек, компактная (коробка, книги) — по две, на каждую дорожку.
// Попали под удар — проигрыш.
const FALL_FUSE = 2.0;             // предупреждение: ~2 с мигания (было 3.0 — по feedback)
const FALL_LEN = 1.0;              // длина прямоугольника вдоль z
const FALL_HALF_W = 0.95;          // полуширина зоны опасности: уже визуального
                                   // прямоугольника (1.2), с запасом на покачивание,
                                   // чтобы мышка на соседней дорожке не задела край
const FALL_HEIGHT = 3.1;           // высота старта вещи (под коньком чердака)
const FALL_TIME = 0.35;            // длительность падения вещи
const PROP_KINDS = ['box', 'lamp', 'rack', 'books'];

// Паутина: красные круги на дорожке мышки и на одной случайной другой; два паука
// одновременно спускаются по ниткам, плетут паутину на обоих кругах и убираются.
// Сплетённая паутина не исчезает: после того как мышка прошла зону, она остаётся
// лежать на полу до конца попытки. В паутине — проигрыш.
const WEB_FUSE = 1.5;              // предупреждение до спуска пауков
const WEB_DESCENT = 0.7;           // длительность спуска паука по нитке
const WEB_RADIUS = 0.45;           // радиус паутины = радиус опасной зоны
const WEB_SPIN_TIME = 0.3;         // «сплетение» паутины (появление с ростом)
// На сколько метров впереди мышки ставятся круги. В dev (быстрая мышка) круги
// выносятся так, чтобы мышка подошла только после полного сплетения паутины:
// иначе на высокой скорости она проскакивала бы пустые круги ещё во время fuse
const WEB_AHEAD = DEV_MODE
    ? MOUSE_SPEED * (WEB_FUSE + WEB_DESCENT + WEB_SPIN_TIME)
    : 0.7;
const WEB_ASCENT = 0.7;            // подъём паука по нитке после работы
const WEB_THREAD_TOP = 3.1;        // верх нитки, по которой спускается паук

const CAUGHT_DELAY = 0.9;          // пауза от поимки до экрана результата
const CAUGHT_FLIP = 0.4;           // длительность переворота мышки на спину

// Победа (TODO «Режим мышки»): мышка пережила последнее испытание — подходит
// к сыру, празднует и получает экран победы.
const WIN_APPROACH = 0.3;          // на каком расстоянии от центра сыра мышка останавливается
const WIN_WALK_TIME = 0.9;         // длительность подхода к сыру
const WIN_CHEER_TIME = 0.7;        // побольные прыжки на месте у сыра
const WIN_DELAY = WIN_WALK_TIME + WIN_CHEER_TIME; // от подхода к сыру до экрана победы

const LOSE_TEXT = {
    cat: ['Кошка поймала мышку!',
          'Мышка не успела покинуть дорожку - кошачий прыжок оказался точен.'],
    fall: ['Мышку придавило!',
          'Вещь упала ровно на дорожку мышки - из красного прямоугольника не успели уйти.'],
    web: ['Мышка запуталась в паутине!',
          'Паук сплёл паутину прямо на дорожке - мышка в ней застряла.'],
};

const WIN_TEXT = {
    title: 'Мышка добежала до сыра!',
    text: 'Все испытания позади: даже последний прыжок кошки закончился коробкой ' +
          'ей на голове. Сыр наш - победа!',
};

// «Рулетка» дорожек для зоны кошачьего прыжка: список шагов {start, end, lane} —
// круг перескакивает между дорожками слева направо, каждый шаг длиннее
// предыдущего (темп замедляется); последний шаг фиксирует целевую дорожку
// на CAT_SWEEP_LOCK секунд до прыжка.
function buildCatSweep(targetLane) {
    const steps = [];
    const lockAt = CAT_FUSE - CAT_SWEEP_LOCK;
    let t = 0;
    let i = 0;
    while (t < lockAt) {
        const d = Math.min(CAT_SWEEP_STEP0 * Math.pow(CAT_SWEEP_SLOW, i), lockAt - t);
        steps.push({ start: t, end: t + d, lane: i % 3 });
        t += d;
        i += 1;
    }
    steps.push({ start: lockAt, end: CAT_FUSE, lane: targetLane });
    return steps;
}

export function createMouseMode({ scene, cat, decorMice, boxes }) {
    // --- DOM ---
    const screenMouse = document.getElementById('screen-mouse');
    const mouseResult = document.getElementById('screen-mouse-result');
    const mouseResultPanel = document.getElementById('mouse-result-panel');
    const mouseResultTitle = document.getElementById('mouse-result-title');
    const mouseResultText = document.getElementById('mouse-result-text');
    const countdownEl = document.getElementById('countdown');

    // --- Объекты сцены режима ---
    const mouse = createMouseModel();
    mouse.visible = false;
    scene.add(mouse);

    // Корень всех визуальных препятствий (круги, прямоугольник, вещь, паутина,
    // паук, нитки) — удобно убирать целиком при сбросе.
    const obstacleRoot = new THREE.Group();
    scene.add(obstacleRoot);

    // Корень сваленных вещей: упавшие вещи не исчезают, а лежат до конца попытки
    const propsRoot = new THREE.Group();
    scene.add(propsRoot);

    // --- Состояние ---
    let state = 'idle';        // idle | countdown | running | caught | arrived | over
    let clockT = 0;            // игровое время забега (для кулдауна и пульсаций)
    let lane = 1;              // логическая дорожка мышки (старт — центральная)
    let progress = 0;          // доля пути 0..1
    let baseX = LANES[1];      // x-цент дорожки без покачивания
    let wobble = createWobble();
    let slideT = -1;           // >= 0, пока идёт переезд на соседнюю дорожку
    let slideFrom = 0;
    let slideTo = 0;
    let lastLaneChange = -10;  // время последней успешной смены дорожки

    let o-stacle = null;       // активное препятствие (см. spawnObstacle)
    let obstacleCount = 0;     // сколько препятствий уже сработало
    let ne-tSpot = 0;          // индекс следующей точки срабатывания
    let spots = [];            // точки срабатывания с джиттером (на каждый забег)
    let midK-nd = 'fall';      // вариант для испытаний 2 и 4: 'fall' или 'web',
                               // выбирается при старте забега; 4-е — другой вариант
    let catOnField = false;    // кошка вышла на поле (прыжок/отдых) — следит за мышкой
    let catPinned = false;     // коробка накрыгла кошку — охотиться она больше не может
я   let catFlee = null;        // {dir, t, box, boxRestY} — кошка убегает за экран с коробкой
    let c -TriggerZ = null;    // z мышки в момент прохода ПЕРВОГО препятствия;
                               // null — камера ещё не поехала вперёд

    let caughtKind = null;     // чем поймали: 'cat' | 'fall' | 'web'
    let caughtT = 0;
    let arriveT = 0;           // время с подхода к сыру (победная последовательность)
    let winFrom = null;        // точка старта подхода к сыру {x, z}
    let winTo = null;          // точка остановки у сыра {x, z}

    // Отсчёт старта (общий модуль, как в режиме кошки)
    const countdown = createCountdown(countdownEl, () => {
        state = 'running';
    });

    // --- Управление: A/D — относительный сдвиг на ±1 дорожку ---
    function tryShift(dir) {
        if (state !== 'running' && state !== 'countdown') return;
        if (clockT - lastLaneChange < LANE_LOCK) return; // чаще раза в 0.3 с — нельзя
        const target = lane + dir;
        if (target < 0 || target > 2) return; // край дорожки — не двинемся
        slideFrom = baseX;
        slideTo = LANES[target];
        slideT = 0;
        lane = target;
        lastLaneChange = clockT;
        playClick();
    }

    function onKey(e) {
        if (e.repeat) return;
        // Камера режима мышки смотрит со стороны коробок (с -z на +z): мировой +x
        // на экране СЛЕВА. Поэтому A («влево») — это дорожка +1, D («вправо») — -1.
        if (e.code === 'KeyA') tryShift(1);
        else if (e.code === 'KeyD') tryShift(-1);
    }
    window.addEventListener('keydown', onKey);

    // Кнопки легенды A/D (тот же стиль, что у дорожек в режиме кошки):
    // клик = нажатие клавиши
    const mouseLaneEls = Array.from(document.querySelectorAll('#mouse-lanes-hud .lane-key'));
    mouseLaneEls.forEach((el) => {
        el.addEventListener('click', () => tryShift(Number(el.dataset.shift)));
    });

    // --- Вспомогательные: подсветки и очистка ---
    function disposeObject(obj) {
        obj.traverse((o) => {
            if (o.geometry) o.geometry.dispose();
            if (o.material) {
                const mats = Array.isArray(o.material) ? o.material : [o.material];
                for (const m of mats) m.dispose();
            }
        });
    }

    // Красный круг-подсветка (лежит на полу, «дышит» в updateObstacle)
    function makeHighlightCircle(radius) {
        const mesh = new THREE.Mesh(
            new THREE.CircleGeometry(radius, 32),
            new THREE.MeshBasicMaterial({
                color: HIGHLIGHT_COLOR, transparent: true, opacity: 0.4, depthWrite: false,
            })
        );
        mesh.rotation.x = -Math.PI / 2;
        mesh.position.y = 0.015;
        return mesh;
    }

    // Красный прямоугольник-подсветка (падение вещи: две смежные дорожки)
    function makeHighlightRect(width, length) {
        const mesh = new THREE.Mesh(
            new THREE.PlaneGeometry(width, length),
            new THREE.MeshBasicMaterial({
                color: HIGHLIGHT_COLOR, transparent: true, opacity: 0.35, depthWrite: false,
            })
        );
        mesh.rotation.x = -Math.PI / 2;
        mesh.position.y = 0.013;
        return mesh;
    }

    // Нитка, по которой паук спускается/забирается
    function makeThread(x, z) {
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.Float32BufferAttribute(
            [x, WEB_THREAD_TOP, z, x, 0, z], 3));
        const line = new THREE.Line(geo, new THREE.LineBasicMaterial({
            color: 0xdfe6ee, transparent: true, opacity: 0.5,
        }));
        return line;
    }

    // Полная очистка активного препятствия и «отдыхающей» кошки
    function clearObstacle() {
        if (obstacle) {
            for (const obj of obstacle.visuals) {
                obstacleRoot.remove(obj);
                disposeObject(obj);
            }
            obstacle = null;
        }
        // кошка: на случай незавершённой анимации приземления — обычный масштаб
        cat.group.scale.setScalar(0.9);
        cat.group.position.y = 0;
    }

    // Убрать все сваленные вещи (новый забег / выход в меню)
    function clearProps() {
        for (const p of [...propsRoot.children]) {
            propsRoot.remove(p);
            disposeObject(p);
        }
    }

    // Экран результата: проигрыш (kind — 'cat' | 'fall' | 'web') или победа ('win')
    function showResult(kind) {
        state = 'over';
        const win = kind === 'win';
        mouseResultPanel.className = win ? 'result-panel win' : 'result-panel lose';
        if (win) {
            mouseResultTitle.textContent = WIN_TEXT.title;
            mouseResultText.textContent = WIN_TEXT.text;
        } else {
            const [title, text] = LOSE_TEXT[kind];
            mouseResultTitle.textContent = title;
            mouseResultText.textContent = text;
        }
        screenMouse.classList.add('hidden');
        mouseResult.classList.remove('hidden');
    }

    function caught(kind) {
        if (state !== 'running') return;
        caughtKind = kind;
        caughtT = 0;
        state = 'caught';
        playLose();
    }

    // --- Препятствия: порождение ---
    function pickKind() {
        // Dev: всего два испытания — «не кошка» (вещи/паутина, тот же вариант
        // midKind, что и на испытании 2 обычного режима) и «кошка» (последнее,
        // с финальной коробкой на кошке)
        if (DEV_MODE) return obstacleCount === 0 ? midKind : 'cat';
        // Фиксированный порядок испытаний (TODO «Режим мышки»):
        //   1. Кошка
        //   2. Вещи или пауки
        //   3. Кошка
        //   4. Вещи или пауки (другой вариант, чем на шаге 2)
        //   5. Кошка (после прыжка на неё падает коробка — boxTrap в spawnObstacle)
        if (obstacleCount % 2 === 0) return 'cat'; // испытания 1, 3, 5
        // испытание 2 — выбранный вариант, испытание 4 — другой
        return obstacleCount === 1 ? midKind : (midKind === 'fall' ? 'web' : 'fall');
    }

    function spawnObstacle() {
        const kind = pickKind();
        const mz = mouse.position.z;
        if (kind === 'cat') {
            // Круг — в точке, где мышка окажется через CAT_FUSE секунд; в fuse
            // «рулетка» переносит его между дорожками, в конце фиксируется здесь
            const circle = makeHighlightCircle(CAT_CATCH_RADIUS);
            const target = { x: LANES[lane], z: mz + MOUSE_SPEED * CAT_FUSE };
            circle.position.set(LANES[0], 0.015, target.z); // рулетка стартует с левой дорожки
            obstacleRoot.add(circle);
            // Если кошка уже отдыхает на поле (видна) — прыгает оттуда;
            // иначе взлетит из-за кадра (из-за спины камеры), в фазе leap.
            const onScreen = catOnField && cat.group.visible;
            obstacle = {
                kind, phase: 'fuse', t: 0, tTotal: 0, target,
                from: onScreen ? { x: cat.group.position.x, z: cat.group.position.z } : null,
                visuals: [circle], circle, sweep: buildCatSweep(lane),
                leapH: 0, leapTime: CAT_LEAP_TIME, landSquash: -1,
                // последняя кошка: после приземления на неё падает коробка
                // (obstacleCount инкрементится ниже, поэтому здесь счётчик ещё
                // не последний: 4 из 5 в обычном режиме, 1 из 2 в dev)
                boxTrap: obstacleCount === OBSTACLE_COUNT - 1,
                box: null, boxState: 'none', boxT: 0, boxRestY: 0, boxYaw: 0,
            };
        } else if (kind === 'fall') {
            // Прямоугольник: дорожка мышки + одна смежная (для крайней дорожки
            // смежная единственная — она и выпадает)
            const adj = lane === 1 ? [0, 2] : [1];
            const other = adj[(Math.random() * adj.length) | 0];
            const a = Math.min(lane, other);
            const b = Math.max(lane, other);
            const cx = (LANES[a] + LANES[b]) / 2;
            const cz = mz + MOUSE_SPEED * FALL_FUSE;
            const rect = makeHighlightRect(LANES[b] - LANES[a] + 1.2, FALL_LEN);
            rect.position.set(cx, 0.013, cz);
            obstacleRoot.add(rect);
            obstacle = {
                kind, phase: 'fuse', t: 0, tTotal: 0, cx, cz, lanes: [a, b],
                visuals: [rect], rect, props: [], horizontal: false,
            };
        } else {
            // Паутина: круги на дорожке мышки и на одной смежной случайной
            const adj = lane === 1 ? [0, 2] : [1];
            const other = adj[(Math.random() * adj.length) | 0];
            const wz = mz + WEB_AHEAD;
            const w1 = { x: LANES[lane], z: wz };
            const w2 = { x: LANES[other], z: wz };
            const c1 = makeHighlightCircle(WEB_RADIUS);
            c1.position.set(w1.x, 0.015, w1.z);
            const c2 = makeHighlightCircle(WEB_RADIUS);
            c2.position.set(w2.x, 0.015, w2.z);
            obstacleRoot.add(c1, c2);
            obstacle = {
                kind, phase: 'fuse', t: 0, tTotal: 0, w1, w2, spun: [false, false],
                visuals: [c1, c2], circles: [c1, c2],
                spiders: null, webs: [null, null],
            };
        }
        obstacleCount += 1;
    }

    // Кошка «смотрит» на точку (модель смотрит вдоль -z)
    function catFace(tx, tz) {
        const desired = Math.atan2(-(tx - cat.group.position.x), -(tz - cat.group.position.z));
        cat.group.rotation.y = desired;
    }

    // Плавный поворот кошки к мышке (следит, пока отдыхает)
    function catTrackMouse(dt) {
        const desired = Math.atan2(
            -(mouse.position.x - cat.group.position.x),
            -(mouse.position.z - cat.group.position.z));
        let diff = desired - cat.group.rotation.y;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        cat.group.rotation.y += diff * Math.min(1, dt * 5);
    }

    // --- Препятствия: обновление ---
    function pulseHighlight(mesh, base) {
        mesh.material.opacity = base + 0.15 * Math.sin(clockT * 7);
        const s = 1 + 0.05 * Math.sin(clockT * 7);
        mesh.scale.set(s, s, 1);
    }

    function updateObstacle(dt) {
        if (!obstacle) return;
        obstacle.t += dt;
        obstacle.tTotal += dt;
        if (obstacle.kind === 'cat') updateCatObstacle(dt);
        else if (obstacle.kind === 'fall') updateFallObstacle(dt);
        else updateWebObstacle(dt);
    }

    // Прыжок кошки: fuse (круг + выжидание) -> leap (полёт) -> landed (отдых)
    function updateCatObstacle(dt) {
        const o = obstacle;
        if (o.phase === 'fuse') {
            pulseHighlight(o.circle, 0.4);
            // «Рулетка»: круг перескакивает между дорожками слева направо,
            // темп замедляется, последние CAT_SWEEP_LOCK секунд стоит на
            // дорожке, куда кошка действительно прыгнет
            const steps = o.sweep;
            let si = steps.length - 1;
            for (let j = 0; j < steps.length; j++) {
                if (o.t < steps[j].end) { si = j; break; }
            }
            const cur = steps[si];
            const fromX = si > 0 ? LANES[steps[si - 1].lane] : LANES[cur.lane];
            const glide = Math.min(0.09, (cur.end - cur.start) * 0.5);
            const k = glide > 1e-6 ? THREE.MathUtils.clamp((o.t - cur.start) / glide, 0, 1) : 1;
            const e = k * k * (3 - 2 * k); // smoothstep — быстрый сдвиг, затем удержание
            o.circle.position.x = fromX + (LANES[cur.lane] - fromX) * e;
            if (o.from) {
                // кошка уже на поле: смотрит на круг и приседает перед броском
                catFace(o.target.x, o.target.z);
                const crouch = THREE.MathUtils.clamp((o.t - (CAT_FUSE - 0.6)) / 0.6, 0, 1);
                cat.group.position.y = -0.05 * crouch * crouch;
            }
            if (o.t >= CAT_FUSE) {
                o.phase = 'leap';
                o.t = 0;
                playCatMeow(); // грозное «мяяяяу!» — начинается вместе с прыжком
                if (!o.from) {
                    // взлёт из-за кадра: из-за спины камеры, по дорожке мышки
                    o.from = { x: o.target.x, z: PATH_START_Z - 1.5 };
                    cat.group.visible = true;
                    catOnField = true;
                }
                cat.group.position.set(o.from.x, 0, o.from.z);
                const dx = o.target.x - o.from.x;
                const dz = o.target.z - o.from.z;
                const dist = Math.hypot(dx, dz);
                o.leapH = Math.min(0.5 + dist * 0.09, 1.2); // дуга выше при далёком прыжке
                o.leapTime = THREE.MathUtils.clamp(dist * 0.11, 0.45, 0.9);
                o.leapDir = Math.atan2(-dx, -dz);            // модель смотрит вдоль -z
            }
            return;
        }
        if (o.phase === 'leap') {
            const k = Math.min(o.t / o.leapTime, 1);
            cat.group.position.x = o.from.x + (o.target.x - o.from.x) * k;
            cat.group.position.z = o.from.z + (o.target.z - o.from.z) * k;
            cat.group.position.y = 4 * o.leapH * k * (1 - k); // парабола
            cat.group.rotation.y = o.leapDir;
            if (k >= 1) {
                // приземление
                cat.group.position.set(o.target.x, 0, o.target.z);
                obstacleRoot.remove(o.circle);
                o.landSquash = 0.25;
                o.phase = 'landed';
                o.t = 0;
                if (o.boxTrap) { o.boxState = 'wait'; o.boxT = CAT_BOX_DELAY; }
                // мышка не успела уйти — кошка приземлилась прямо на неё
                const d = Math.hypot(mouse.position.x - o.target.x, mouse.position.z - o.target.z);
                if (d < CAT_CATCH_RADIUS) caught('cat');
            }
            return;
        }
        // landed: кошка отдыхает на месте и следит за мышкой
        if (o.landSquash >= 0) {
            o.landSquash -= dt;
            const p = THREE.MathUtils.clamp(1 - o.landSquash / 0.25, 0, 1);
            const s = Math.sin(Math.PI * p); // 0 -> 1 -> 0
            cat.group.scale.set(0.9 * (1 + 0.1 * s), 0.9 * (1 - 0.18 * s), 0.9 * (1 + 0.1 * s));
            if (o.landSquash < 0) cat.group.scale.setScalar(0.9);
        }
        // финальная кошка: через CAT_BOX_DELAY после приземления на неё
        // падает коробка (updateCatBox)
        if (o.boxState === 'wait' || o.boxState === 'fall') updateCatBox(o, dt);
        // мышка прошла точку приземления — кошка осталась отдыхать, препятствие позади.
        // Но если на кошку падает коробка (финальное испытание), препятствие не
        // разруляем до приземления коробки: иначе очистка убьёт коробку в полёте
        // и кошка не убежала бы с ней (на обычной скорости коробка успевает упасть
        // раньше, на dev-скорости — нет)
        if (mouse.position.z > o.target.z + CAT_RESOLVE_AHEAD &&
            (o.boxState === 'none' || o.boxState === 'done')) {
            notePassed();
            clearObstacle(); // кошка остаётся на поле (catOnField) до конца забега
        }
    }

    // Коробка на кошку (финальное испытание): через CAT_BOX_DELAY после
    // приземления с высоты падения вещей срывается коробка, накрывает кошку
    // («тыдыщ!», catPinned), после чего кошка убегает с ней на голове за экран
    // (startCatFlee / updateCatFlee).
    function updateCatBox(o, dt) {
        if (o.boxState === 'wait') {
            o.boxT -= dt;
            if (o.boxT > 0) return;
            o.boxState = 'fall';
            o.boxT = 0;
            const prop = createFallingProp('box');
            // коробка опускается на кошку на CAT_BOX_SINK доли своей высоты:
            // голова полностью внутри, коробка садится на плечи. Высота коробки
            // берётся из модели (origin — у основания), глубина отсчитывается
            // от макушки кошки
            const catTop = new THREE.Box3().setFromObject(cat.group).max.y;
            const pb = new THREE.Box3().setFromObject(prop);
            o.boxRestY = Math.max(catTop - CAT_BOX_SINK * (pb.max.y - pb.min.y) - pb.min.y, 0);
            o.boxYaw = (Math.random() * 2 - 1) * 0.35;
            prop.position.set(cat.group.position.x, FALL_HEIGHT, cat.group.position.z);
            prop.rotation.set(0.1, o.boxYaw, 0.07);
            obstacleRoot.add(prop);
            o.visuals.push(prop);
            o.box = prop;
            return;
        }
        // падение с ускорением — как у вещей в препятствии «падение»
        o.boxT += dt;
        const k = Math.min(o.boxT / FALL_TIME, 1);
        o.box.position.y = FALL_HEIGHT + (o.boxRestY - FALL_HEIGHT) * k * k;
        if (k >= 1) {
            o.box.position.y = o.boxRestY;
            o.box.rotation.set(0, o.boxYaw, 0);
            playThud(); // «тыдыщ!» — коробка накрыгла кошку
            catPinned = true; // кошка прижата коробкой: охотиться больше не может
            o.boxState = 'done';
            // коробка едет на макушке кошки; переносим её в propsRoot, чтобы
            // очистка препятствия её не тронула (уберёт clearProps в конце забега)
            obstacleRoot.remove(o.box);
            propsRoot.add(o.box);
            const vi = o.visuals.indexOf(o.box);
            if (vi >= 0) o.visuals.splice(vi, 1);
            startCatFlee(o); // кошка убегает с коробкой на голове за экран
        }
    }

    // Побег кошки после коробки (по фидбэку): «мяяяяу!» — затем несколько
    // замешанных поворотов в разные стороны, финальный разворот в сторону
    // побега (подальше от мышки, спиной к ней) и галоп за экран. Коробка
    // всё это время едет у кошки на голове: yaw следует за поворотом, x/y —
    // за подскоками. За краем экрана кошка и коробка скрываются; в propsRoot
    // коробка останется до конца попытки (очистка — clearProps).
    function startCatFlee(o) {
        playCatMeow(); // «мяяяяу!» — коробка упала кошке на голову
        catFlee = {
            phase: 'spin', t: 0,
            // несколько поворотов в разные стороны (относительные углы, рад)
            spins: [2.4, -2.0, 2.8, -1.6],
            spinBase: cat.group.rotation.y,
            box: o.box, boxRestY: o.boxRestY,
            // коробка на макушке при поворотах сохраняет относительный yaw
            relYaw: o.boxYaw - cat.group.rotation.y,
            dir: 0, rotFrom: 0, rotTo: 0,
        };
    }

    function updateCatFlee(dt) {
        if (!catFlee) return;
        const f = catFlee;
        f.t += dt;
        let hop = 0;
        if (f.phase === 'spin') {
            // замешанные повороты: каждый плавно докручивается до своего угла
            const idx = Math.floor(f.t / CAT_FLEE_TURN_TIME);
            if (idx >= f.spins.length) {
                // все повороты сделаны — финальный разворот в сторону побега
                f.dir = mouse.position.x >= cat.group.position.x ? -1 : 1;
                f.phase = 'turn';
                f.t = 0;
                f.rotFrom = cat.group.rotation.y;
                f.rotTo = f.dir > 0 ? Math.PI / 2 : -Math.PI / 2;
            } else {
                let acc = 0;
                for (let i = 0; i < idx; i++) acc += f.spins[i];
                const from = f.spinBase + acc;
                const k = Math.min((f.t - idx * CAT_FLEE_TURN_TIME) / CAT_FLEE_TURN_TIME, 1);
                const s = k * k * (3 - 2 * k); // smoothstep
                cat.group.rotation.y = from + f.spins[idx] * s;
            }
        } else if (f.phase === 'turn') {
            const k = Math.min(f.t / CAT_FLEE_FINAL_TURN, 1);
            const s = k * k * (3 - 2 * k);
            cat.group.rotation.y = f.rotFrom + (f.rotTo - f.rotFrom) * s;
            if (k >= 1) { f.phase = 'run'; f.t = 0; }
        } else {
            // галоп в сторону, за экран
            hop = Math.abs(Math.sin(f.t * Math.PI * CAT_FLEE_HZ)) * CAT_FLEE_HOP;
            cat.group.position.x += f.dir * CAT_FLEE_SPEED * dt;
        }
        cat.group.position.y = hop;
        // коробка катится на макушке: x/y/подскок — за кошкой, yaw — за поворотом
        f.box.position.x = cat.group.position.x;
        f.box.position.y = f.boxRestY + hop;
        f.box.rotation.y = cat.group.rotation.y + f.relYaw;
        if (f.phase === 'run' && Math.abs(cat.group.position.x) >= CAT_FLEE_EXIT_X) {
            cat.group.visible = false; // за экраном — прячем до следующего забега
            f.box.visible = false;
            cat.group.position.y = 0;
            catFlee = null;
        }
    }

    // Падение вещи: fuse (прямоугольник) -> falling -> lingering.
    // Упавшая вещь не исчезает: пока мышка не прошла зону, она переносится
    // в propsRoot и лежит там до конца попытки.
    function updateFallObstacle(dt) {
        const o = obstacle;
        if (o.phase === 'fuse') {
            pulseHighlight(o.rect, 0.35);
            if (o.t >= FALL_FUSE) {
                o.phase = 'falling';
                o.t = 0;
                const kind = PROP_KINDS[(Math.random() * PROP_KINDS.length) | 0];
                if (kind === 'lamp' || kind === 'rack') {
                    // высокая вещь (торшер / вешалка): падает лёжа поперёк обеих дорожек
                    o.horizontal = true;
                    const prop = createFallingProp(kind);
                    // после поворота rotation.z = π/2 высота вещи (size.y) ложится
                    // вдоль x от начала координат — смещаем на половину, чтобы
                    // упавшая вещь центрировалась по прямоугольнику
                    const size = new THREE.Box3().setFromObject(prop).getSize(new THREE.Vector3());
                    prop.rotation.z = Math.PI / 2;
                    prop.position.set(o.cx + size.y / 2, FALL_HEIGHT, o.cz);
                    obstacleRoot.add(prop);
                    o.visuals.push(prop);
                    o.props = [prop];
                } else {
                    // компактная вещь (коробка / книги): падают две — на каждую дорожку
                    o.horizontal = false;
                    o.props = o.lanes.map((l) => {
                        const prop = createFallingProp(kind);
                        prop.position.set(LANES[l], FALL_HEIGHT, o.cz);
                        prop.rotation.x = 0.12;
                        prop.rotation.z = 0.08;
                        obstacleRoot.add(prop);
                        o.visuals.push(prop);
                        return prop;
                    });
                }
                // На какой высоте вещь лежит на полу: после поворота низшая точка
                // модели может уйти ниже пола (упавший торшер / вешалка проваливается
                // наполовину). Считаем «полое» смещение в позе приземления — вещь
                // должна лежать на полу, а не проваливаться в него.
                for (const p of o.props) {
                    p.rotation.set(0, 0, o.horizontal ? Math.PI / 2 : 0);
                    const box = new THREE.Box3().setFromObject(p);
                    p.userData.restY = FALL_HEIGHT - box.min.y;
                    if (!o.horizontal) {
                        p.rotation.x = 0.12; // вернуть позу взлёта для падения
                        p.rotation.z = 0.08;
                    }
                }
                // Зона больше не мигает: вещь уже падает — опасность не «будущая»
                o.rect.material.opacity = 0.35;
                o.rect.scale.set(1, 1, 1);
            }
            return;
        }
        if (o.phase === 'falling') {
            const k = Math.min(o.t / FALL_TIME, 1);
            for (const p of o.props) {
                // ускорение к земле: от FALL_HEIGHT до «полой» высоты вещи
                p.position.y = FALL_HEIGHT + (p.userData.restY - FALL_HEIGHT) * k * k;
                if (o.horizontal) p.rotation.z = Math.PI / 2 + 0.06 * Math.sin(o.t * 10);
                else p.rotation.z = 0.08 + 0.1 * Math.sin(o.t * 12); // кувыркание по пути
            }
            if (k >= 1) {
                for (const p of o.props) {
                    p.position.y = p.userData.restY;
                    p.rotation.set(0, 0, o.horizontal ? Math.PI / 2 : 0);
                }
                playThud(); // «тыдыщ!» — вещь ударилась о пол
                o.phase = 'lingering';
                o.t = 0;
            }
            return;
        }
        // lingering: вещь лежит на земле — опасность, пока мышка не прошла зону.
        // Зона не мигает: мигание обозначает только будущую опасность (фазы fuse/предупреждение).
        if (Math.abs(mouse.position.x - o.cx) < FALL_HALF_W &&
            Math.abs(mouse.position.z - o.cz) < FALL_LEN / 2) {
            caught('fall');
            return;
        }
        // мышка прошла зону: вещь остаётся лежать до конца попытки — переносим
        // её из obstacleRoot в propsRoot, чтобы очистка препятствия её не тронула
        if (mouse.position.z > o.cz + FALL_LEN / 2 + 0.25) {
            notePassed();
            for (const p of o.props) {
                obstacleRoot.remove(p);
                propsRoot.add(p);
                const vi = o.visuals.indexOf(p);
                if (vi >= 0) o.visuals.splice(vi, 1);
            }
            clearObstacle();
        }
    }

    // --- Паутина: фазы ---
    // fuse (два круга) -> descend (ДВА паука одновременно спускаются по ниткам)
    // -> spin (оба паука одновременно плетут паутину) -> ascend (пауки убираются
    // по своим ниткам) -> linger (паутина — опасность, пока мышка не прошла)
    function wiggleSpiderLegs(legs, speed) {
        for (const { leg, baseX, phase } of legs) {
            leg.rotation.x = baseX + 0.18 * Math.sin(clockT * speed + phase);
        }
    }

    // Паук со своей ниткой на своём круге
    function makeSpiderAt(x, z) {
        const o = obstacle;
        const spider = makeSpider();
        spider.group.position.set(x, WEB_THREAD_TOP - 0.05, z);
        obstacleRoot.add(spider.group);
        o.visuals.push(spider.group);
        const thread = makeThread(x, z);
        obstacleRoot.add(thread);
        o.visuals.push(thread);
        return { spider: spider.group, legs: spider.legs, thread };
    }

    function updateWebObstacle(dt) {
        const o = obstacle;
        // круги «дышат», пока видны
        for (let i = 0; i < 2; i++) {
            if (o.circles[i].visible) pulseHighlight(o.circles[i], 0.4);
        }
        if (o.phase === 'fuse') {
            if (o.t >= WEB_FUSE) {
                o.phase = 'descend';
                o.t = 0;
                // по одному пауку на каждый круг — одновременно
                o.spiders = [makeSpiderAt(o.w1.x, o.w1.z), makeSpiderAt(o.w2.x, o.w2.z)];
                playSpiderBuzz(4); // пауки спускаются: «вж-вж-вж-ж» (~0.56 с ≈ длительность спуска)
            }
            return;
        }
        if (o.phase === 'descend') {
            const k = Math.min(o.t / WEB_DESCENT, 1);
            for (const s of o.spiders) {
                s.spider.position.y = (WEB_THREAD_TOP - 0.05) * (1 - k) + 0.06 * k;
                wiggleSpiderLegs(s.legs, 10);
                // паук «смотрит» на мышку, пока спускается
                s.spider.rotation.y = Math.atan2(
                    mouse.position.x - s.spider.position.x,
                    mouse.position.z - s.spider.position.z);
            }
            if (k >= 1) {
                for (const s of o.spiders) s.spider.position.y = 0.06;
                o.phase = 'spin';
                o.t = 0;
                playSpiderBuzz(2); // плетение: короткий «вж-вж» (~0.28 с ≈ длительность spin)
            }
            return;
        }
        if (o.phase === 'spin') {
            // обе паутины сплетаются одновременно
            const k = Math.min(o.t / WEB_SPIN_TIME, 1);
            for (let i = 0; i < 2; i++) {
                if (!o.webs[i]) {
                    const w = i === 0 ? o.w1 : o.w2;
                    const web = createFloorWeb(WEB_RADIUS);
                    web.position.set(w.x, 0, w.z);
                    obstacleRoot.add(web);
                    o.visuals.push(web);
                    o.webs[i] = web;
                }
                o.webs[i].scale.setScalar(Math.max(0.001, k));
            }
            if (k >= 1) {
                o.spun = [true, true];
                for (const c of o.circles) c.visible = false; // круги больше не нужны
                o.phase = 'ascend';
                o.t = 0;
            }
            return;
        }
        if (o.phase === 'ascend') {
            const k = Math.min(o.t / WEB_ASCENT, 1);
            for (const s of o.spiders) {
                s.spider.position.y = 0.06 + (WEB_THREAD_TOP - 0.05 - 0.06) * k;
                wiggleSpiderLegs(s.legs, 10);
            }
            if (k >= 1) {
                for (const s of o.spiders) {
                    obstacleRoot.remove(s.spider);
                    obstacleRoot.remove(s.thread);
                }
                o.phase = 'linger';
                o.t = 0;
            }
            return;
        }
        // linger: паутина на земле — опасность, пока мышка не прошла зону
        for (let i = 0; i < 2; i++) {
            if (!o.spun[i]) continue;
            const w = i === 0 ? o.w1 : o.w2;
            if (Math.hypot(mouse.position.x - w.x, mouse.position.z - w.z) < WEB_RADIUS) {
                caught('web');
                return;
            }
        }
        // мышка прошла паутину: она не исчезает — переносим её в propsRoot,
        // чтобы лежала до конца попытки (как упавшие вещи)
        if (mouse.position.z > Math.max(o.w1.z, o.w2.z) + WEB_RADIUS + 0.3) {
            notePassed();
            for (const web of o.webs) {
                if (!web) continue;
                obstacleRoot.remove(web);
                propsRoot.add(web);
                const vi = o.visuals.indexOf(web);
                if (vi >= 0) o.visuals.splice(vi, 1);
            }
            clearObstacle();
        }
    }

    // --- Бег мышки ---
    function updateSlide(dt) {
        if (slideT < 0) return;
        slideT += dt;
        const k = Math.min(slideT / LANE_SLIDE_TIME, 1);
        const s = k * k * (3 - 2 * k); // smoothstep
        baseX = slideFrom + (slideTo - slideFrom) * s;
        if (k >= 1) slideT = -1;
    }

    // Мышка вышла за препятствие («испытание пройдено»). После ПЕРВОГО
    // препятствия камера начинает ехать вперёд: по центральной дорожке
    // со скоростью мышки, не привязываясь к её модели (см. getCamAdvance
    // и камеру в main.js). Препятствия идут по очереди, поэтому при
    // разруливании первого obstacleCount === 1.
    function notePassed() {
        if (obstacleCount === 1 && camTriggerZ === null) camTriggerZ = mouse.position.z;
    }

    function maybeSpawnObstacle() {
        if (obstacle || obstacleCount >= OBSTACLE_COUNT) return;
        if (nextSpot >= spots.length) return;
        if (progress >= spots[nextSpot]) {
            nextSpot += 1;
            spawnObstacle();
        }
    }

    function updateRunningMouse(dt) {
        updateSlide(dt);

        progress += dt / MOUSE_RUN_TIME;
        const u = Math.min(progress, 1);
        mouse.position.z = PATH_START_Z + (PATH_END_Z - PATH_START_Z) * u;
        // боковое покачивание вдоль дорожки; разворот по касательной к дуге
        mouse.position.x = baseX + wobbleOffset(wobble, u);
        mouse.rotation.y = Math.atan2(wobbleSlope(wobble, u), PATH_END_Z - PATH_START_Z);
        // подпрыгивание на бегу
        mouse.position.y = Math.abs(Math.sin(u * Math.PI * HOPS)) * HOP_AMP;

        maybeSpawnObstacle();
        if (obstacle) updateObstacle(dt);

        if (state === 'running' && progress >= 1) arrive();
    }

    // Мышка дошла до конца пути и пережила все испытания: победная
    // последовательность (TODO «Режим мышки») — подход к сыру, побольные
    // прыжки, экран победы. Кошка, отдыхающая на поле, продолжает следить
    // (если не прижата коробкой после финального прыжка).
    function arrive() {
        state = 'arrived';
        arriveT = 0;
        mouse.position.z = PATH_END_Z;
        mouse.position.y = 0;
        clearObstacle();
        // Точка остановки: WIN_APPROACH метров от центра сыра со стороны,
        // с которой подошла мышка (направление от сыра к мышке)
        const dx = mouse.position.x - CHEESE_X;
        const dz = mouse.position.z - CHEESE_Z;
        const d = Math.hypot(dx, dz) || 1;
        winFrom = { x: mouse.position.x, z: mouse.position.z };
        winTo = {
            x: CHEESE_X + (dx / d) * WIN_APPROACH,
            z: CHEESE_Z + (dz / d) * WIN_APPROACH,
        };
        playWin(); // побольный джингл: мышка пережила все испытания
    }

    // Победная последовательность: подход к сыру (прыжками, мордой к сыру),
    // затем побольные прыжки на месте; через WIN_DELAY — экран победы.
    function updateWinSequence(dt) {
        arriveT += dt;
        if (arriveT <= WIN_WALK_TIME) {
            const k = Math.min(arriveT / WIN_WALK_TIME, 1);
            const s = k * k * (3 - 2 * k); // smoothstep
            mouse.position.x = winFrom.x + (winTo.x - winFrom.x) * s;
            mouse.position.z = winFrom.z + (winTo.z - winFrom.z) * s;
            // те же два подскока в секунду, что и на бегу
            mouse.position.y = Math.abs(Math.sin(arriveT * Math.PI * 4)) * HOP_AMP;
            // морда — в сторону сыра (она же направление движения)
            mouse.rotation.y = Math.atan2(winTo.x - mouse.position.x, winTo.z - mouse.position.z);
            return;
        }
        // побольные прыжки на месте у сыра, морда в сыре
        mouse.position.x = winTo.x;
        mouse.position.z = winTo.z;
        const t = arriveT - WIN_WALK_TIME;
        mouse.position.y = Math.abs(Math.sin(t * Math.PI * 4)) * HOP_AMP * 1.4;
        mouse.rotation.y = Math.atan2(CHEESE_X - mouse.position.x, CHEESE_Z - mouse.position.z);
        if (arriveT >= WIN_DELAY) showResult('win');
    }

    // --- Публичный API ---
    function start() {
        clearObstacle();
        clearProps(); // сваленные вещи прошлого забега
        // Кошка: на обычное место у сыра и скрыта — выйдет с первым препятствием
        catOnField = false;
        catPinned = false; // коробка прошлого забега убрана в clearProps()
        catFlee = null;    // побег прошлого забега завершён/прерван
        cat.group.visible = false;
        cat.group.position.set(0, 0, 2.0);
        cat.group.rotation.set(0, 0, 0);
        cat.group.scale.setScalar(0.9);
        cat.reset();

        lane = 1; // дорожка старта — центральная
        progress = 0;
        clockT = 0;
        baseX = LANES[lane];
        wobble = createWobble();
        slideT = -1;
        lastLaneChange = -10;
        obstacleCount = 0;
        nextSpot = 0;
        camTriggerZ = null;    // продвижение камеры сброшено: начнётся после первого препятствия
        midKind = Math.random() < 0.5 ? 'fall' : 'web'; // вариант испытаний 2 и 4
        spots = OBSTACLE_SPOTS.map((s) => s + (Math.random() * 2 - 1) * SPOT_JITTER);
        caughtKind = null;
        caughtT = 0;
        arriveT = 0;        // победная последовательность сброшена
        winFrom = null;
        winTo = null;

        mouse.visible = true;
        mouse.scale.setScalar(1);
        mouse.position.set(baseX, 0, PATH_START_Z);
        mouse.rotation.set(0, 0, 0); // модель смотрит в +z (к сыру)

        // Убрать «шум»: декоративные мышки бегают дугами у самых коробок и
        // путались бы с героем. Коробки на старте перекрывают видимость мышки —
        // прячем их до выхода в меню.
        if (decorMice) decorMice.group.visible = false;
        if (boxes) boxes.visible = false;

        screenMouse.classList.remove('hidden');
        mouseResult.classList.add('hidden');
        state = 'countdown';
        countdown.start();
    }

    function update(dt) {
        if (state === 'idle' || state === 'over') return;
        clockT += dt;

        if (state === 'countdown') {
            countdown.update(dt);
            updateSlide(dt); // дорожку можно менять и во время отсчёта
            mouse.position.x = baseX + wobbleOffset(wobble, 0);
            return;
        }

        if (state === 'running') {
            updateRunningMouse(dt);
            // кошка следит за мышкой, пока отдыхает; в фазах fuse/leap
            // направлением управляет сама логика препятствия (catFace / leapDir);
            // прижатая коробкой кошка не следит (catPinned)
            const catBusy = obstacle && obstacle.kind === 'cat' &&
                (obstacle.phase === 'fuse' || obstacle.phase === 'leap');
            if (catOnField && !catBusy && !catPinned) catTrackMouse(dt);
            updateCatFlee(dt); // после коробки кошка убегает за экран
            return;
        }

        if (state === 'caught') {
            caughtT += dt;
            // мышка не сжимается и не исчезает: подскок и переворот на спину
            const k = Math.min(caughtT / CAUGHT_FLIP, 1);
            const e = k * k * (3 - 2 * k); // smoothstep
            mouse.rotation.z = Math.PI * e;
            mouse.position.y = Math.sin(Math.PI * k) * 0.1 + 0.17 * e;
            if (catOnField && !catPinned) catTrackMouse(dt);
            if (caughtT >= CAUGHT_DELAY) showResult(caughtKind);
            return;
        }

        if (state === 'arrived') {
            // победная последовательность: подход к сыру и экран победы;
            // кошка, отдыхающая на поле, продолжает следить (если свободна)
            if (catOnField && !catPinned) catTrackMouse(dt);
            updateCatFlee(dt);
            updateWinSequence(dt);
            return;
        }
    }

    function stop() {
        state = 'idle';
        countdown.stop();
        clearObstacle();
        clearProps(); // сваленные вещи убираем вместе с забегом
        mouse.visible = false;
        mouse.scale.setScalar(1);
        screenMouse.classList.add('hidden');
        mouseResult.classList.add('hidden');
        if (decorMice) decorMice.group.visible = true;
        if (boxes) boxes.visible = true;
        // вернуть кошку на место и в обычную позу (при выходе в меню/перезапуске)
        catOnField = false;
        catPinned = false;
        catFlee = null;
        cat.group.visible = true;
        cat.group.position.set(0, 0, 2.0);
        cat.group.rotation.set(0, 0, 0);
        cat.group.scale.setScalar(0.9);
        cat.reset();
    }

    // getCamAdvance/isActive нужны main.js для камеры: после того как мышка
    // прошла первое препятствие, камера едет вперёд по центральной дорожке
    // со скоростью мышки — не привязана к её модели (не подпрыгивает и
    // не качается вместе с ней). Значение — на сколько метров камера
    // продвинулась от пресета.
    return {
        start, update, stop,
        getCamAdvance: () => camTriggerZ === null
            ? 0
            : Math.max(0, mouse.position.z - camTriggerZ),
        isActive: () => state !== 'idle',
    };
}
