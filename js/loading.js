// Экран загрузки: прогресс-бар (60% ширины экрана) с курсорами мышки и кошки.
//
// Гонка: мышка 🐭 стартует первой и едет до конца полосы за MOUSE_RACE_SEC
// секунд; кошка 🐱 стартует ровно через 1 секунду и догоняет мышку к финишу
// (едет быстрее по той же дистанции). Когда файлы загружены и оба курсора
// на финише — экран плавно гаснет (fade), раскрывая меню игры.
//
// Честность прогресса: полоса показывает реально завершившиеся загрузки
// (PerformanceObserver + preload three.js + готовность модулей игры),
// но не обгоняет гонку курсоров. Пока гонка не закончена, потолок 96%.
//
// Подключается в index.html классическим <script> до <script type="module">,
// поэтому выполняется сразу после парсинга разметки — до подгрузки three.js.

(function () {
    'use strict';

    var MOUSE_RACE_SEC = 4; // за сколько мышка проезжает полосу
    var CAT_DELAY_SEC = 1;  // лаг кошки: старт через ровно 1 секунду
    var FADE_OUT_MS = 800;  // должен совпадать с transition у #screen-loading
    var PROGRESS_CAP_DURING_RACE = 96; // потолок полосы до финиша гонки

    var screen = document.getElementById('screen-loading');
    if (!screen) return;

    var fill = document.getElementById('loading-fill');
    var percentLabel = document.getElementById('loading-percent');
    var cursorMouse = document.getElementById('loading-cursor-mouse');
    var cursorCat = document.getElementById('loading-cursor-cat');

    var reduceMotion = typeof matchMedia === 'function'
        && matchMedia('(prefers-reduced-motion: reduce)').matches;

    // --- Честный прогресс загрузки файлов ---
    // Веса фаз: three.js (~600 КБ с CDN) весит больше всего.
    var WEIGHT_BOOTSTRAP = 0.05; // html + loading.js (уже выполнены к этому моменту)
    var WEIGHT_THREE = 0.70;     // three.module.js
    var WEIGHT_MODULES = 0.25;   // js/main.js и его импорты
    var TOTAL_WEIGHT = WEIGHT_BOOTSTRAP + WEIGHT_THREE + WEIGHT_MODULES;

    var loadedWeight = 0;        // завершившиеся фазы (вес)
    var observedModules = 0;     // реально пришедшие локальные скрипты игры
    var EXPECTED_MODULES = 12;   // оценка числа js-запросов игры
    var displayed = 0;           // процент на полосе (плавно тянется к цели)
    var target = 0;              // целевой процент по реальным загрузкам
    var filesReady = false;      // все файлы загружены
    var finished = false;        // экран завершил работу

    // Resource timing: считаем реально загруженные локальные js-модули.
    // buffered:true ловит записи, созданные до подписки.
    var seenResources = {};
    function onResource(entry) {
        if (!entry.name || seenResources[entry.name]) return;
        seenResources[entry.name] = true;
        if (entry.name.indexOf(location.origin) !== 0) return; // только своё
        if (!/\/js\/[^/?#]+\.js/.test(entry.name)) return;     // только скрипты игры
        observedModules = Math.min(EXPECTED_MODULES, observedModules + 1);
        updateTarget();
    }

    var observer = null;
    try {
        observer = new PerformanceObserver(function (list) {
            list.getEntries().forEach(onResource);
        });
        observer.observe({ type: 'resource', buffered: true });
    } catch (e) { /* без PerformanceObserver работает фазовый прогресс */ }

    if (window.performance && performance.getEntriesByType) {
        performance.getEntriesByType('resource').forEach(onResource);
    }

    function updateTarget() {
        var modulesWeight = WEIGHT_MODULES * Math.min(1, observedModules / EXPECTED_MODULES);
        var pct = (loadedWeight + modulesWeight) / TOTAL_WEIGHT * 100;
        if (pct > target) target = Math.min(100, pct);
    }

    // --- Ожидание готовности файлов ---

    // 1. three.js: bootstrap-скрипт в <head> сам пробует CDN и при неудаче
    //    берёт локальную копию из vendor/, затем динамически подключает main.js.
    //    Готовность приходит из его load/error-обработчика (window.onThreeReady).
    function waitForThree() {
        return new Promise(function (resolve) {
            if (window.__THREE_READY__ === true) { resolve(); return; }
            window.onThreeReady = function () {
                window.__THREE_READY__ = true;
                resolve();
            };
            // страховка от зависшего индикатора
            setTimeout(resolve, 60000);
        });
    }

    // 2. Модули игры: main.js в конце инициализации вызывает signalGameReady()
    //    (см. конец js/main.js), который ставит window.__GAME_MODULES_READY__.
    window.__GAME_MODULES_READY__ = false;
    window.signalGameReady = function () { window.__GAME_MODULES_READY__ = true; };

    function waitForGameModules() {
        return new Promise(function (resolve) {
            if (window.__GAME_MODULES_READY__) { resolve(); return; }
            var timer = setInterval(function () {
                if (window.__GAME_MODULES_READY__) {
                    clearInterval(timer);
                    resolve();
                }
            }, 100);
            setTimeout(function () { clearInterval(timer); resolve(); }, 60000);
        });
    }

    // --- Анимация: полоса + два курсора ---
    var startTime = performance.now();
    var lastTime = startTime;
    var mouseP = 0; // позиция мышки 0..1
    var catP = 0;   // позиция кошки 0..1
    var raceFinishedAt = 0; // момент, когда оба курсора на финише (0 = ещё нет)
    var CAT_SPEED = (1 - 0) / (MOUSE_RACE_SEC - CAT_DELAY_SEC); // догоняет к финишу

    function setCursor(el, p) {
        // левый край курсора привязан к точке на полосе (translate -50% в CSS)
        el.style.left = (p * 100).toFixed(3) + '%';
    }

    function frame(now) {
        if (finished) return;
        var dt = Math.min((now - lastTime) / 1000, 0.1);
        lastTime = now;
        var elapsed = (now - startTime) / 1000;

        // Курсоры: мышка едет с начала гонки, кошка стартует через CAT_DELAY_SEC.
        // reduceMotion: без движения, позиции привязаны к полосе.
        if (!reduceMotion) {
            mouseP = Math.min(1, elapsed / MOUSE_RACE_SEC);
            catP = Math.min(1, Math.max(0, elapsed - CAT_DELAY_SEC) * CAT_SPEED);
        } else {
            mouseP = displayed / 100;
            catP = Math.max(0, mouseP - 0.1);
        }

        var raceDone = mouseP >= 1 && catP >= 1;
        if (raceDone && !raceFinishedAt) raceFinishedAt = now;

        // Полоса: тянется к реальному прогрессу, но не обгоняет гонку.
        var cap = (filesReady && raceDone) ? 100 : PROGRESS_CAP_DURING_RACE;
        var goal = Math.min(target, cap);
        displayed += (goal - displayed) * Math.min(1, dt * 3.5);
        if (Math.abs(goal - displayed) < 0.4) displayed = goal;
        fill.style.width = displayed.toFixed(1) + '%';
        percentLabel.textContent = Math.round(displayed) + '%';

        setCursor(cursorMouse, mouseP);
        setCursor(cursorCat, catP);

        // Оба курсора в конце + файлы готовы + полоса на 100% — плавный переход
        if (raceDone && filesReady && displayed >= 99.5 && now - raceFinishedAt > 350) {
            finish();
            return;
        }
        requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);

    // --- Финальный fade-out и раскрытие меню ---
    function finish() {
        if (finished) return;
        finished = true;
        fill.style.width = '100%';
        percentLabel.textContent = '100%';
        setCursor(cursorMouse, 1);
        setCursor(cursorCat, 1);
        screen.classList.add('fade-out');
        setTimeout(function () {
            screen.classList.add('hidden');
            var menu = document.getElementById('screen-menu');
            if (menu) menu.classList.remove('hidden');
        }, FADE_OUT_MS);
    }

    // --- Основной поток ---
    updateTarget(); // bootstrap уже выполнен
    waitForThree().then(function () {
        loadedWeight = WEIGHT_THREE;
        updateTarget();
        return waitForGameModules();
    }).then(function () {
        loadedWeight = WEIGHT_BOOTSTRAP + WEIGHT_THREE + WEIGHT_MODULES;
        filesReady = true;
        if (target < 100) target = 100; // файлы на 100% — но полоса не обгонит гонку
        if (observer) observer.disconnect();
    });
})();
