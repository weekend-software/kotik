// Игровая логика режима «Мышка». Шаг 1 (TODO «Режим мышки»):
// после отсчёта «3-2-1-Старт!» одна мышка выбегает из-за коробок с центральной
// дорожки и бежит к сыру; камера — со стороны мышей (пресет 'mouse' в main.js).
// Препятствия (прыжок кошки, паутина, падение вещей) и экраны победы/поражения
// — следующие шаги TODO.
//
// Дорожки и путь те же, что в режиме кошки (cat-game.js): z от -2.8 (коробки)
// до 3.6 (сыр). Боковое покачивание — визуальное, из общего модуля
// mouse-wobble.js; на логику режима не влияет.
import { createMouseModel } from './models.js';
import { createWobble, wobbleOffset, wobbleSlope } from './mouse-wobble.js';
import { createCountdown } from './countdown.js';

const LANES = [-1.2, 0, 1.2];      // x-координаты дорожек (как в режиме кошки)
const PATH_START_Z = -2.8;         // мышка выбегает перед коробками
const PATH_END_Z = 3.6;            // сыр
const MOUSE_RUN_TIME = 8;          // временно: медленнее режима кошки (3 с).
                                   // Следующий пункт TODO задаст 45 секунд.
const HOPS = 12;                   // прыжков на весь путь: густота шагов
                                   // подстраивается под медленный бег
const CHEESE_X = -0.5;             // сыр: куда мышка доворачивает мордой
const CHEESE_Z = 3.72;             // (см. createCheese в models.js)

export function createMouseMode({ scene, cat, decorMice }) {
    // --- DOM ---
    const screenMouse = document.getElementById('screen-mouse');

    // --- Мышка-герой: одна модель на весь режим ---
    const mouse = createMouseModel();
    mouse.visible = false;
    scene.add(mouse);

    // --- Состояние ---
    let state = 'idle';       // idle | countdown | running | arrived
    let lane = 1;             // дорожка мышки (старт — центральная)
    let progress = 0;
    let baseX = 0;
    let wobble = createWobble();

    // Отсчёт старта (общий модуль, как в режиме кошки)
    const countdownEl = document.getElementById('countdown');
    const countdown = createCountdown(countdownEl, () => {
        state = 'running';
    });

    function start() {
        lane = 1; // дорожка старта — центральная
        progress = 0;
        baseX = LANES[lane];
        wobble = createWobble();

        mouse.visible = true;
        mouse.scale.setScalar(1);
        mouse.position.set(baseX, 0, PATH_START_Z);
        mouse.rotation.set(0, 0, 0); // модель смотрит в +z (к сыру)

        // Убрать «шум»: декоративные мышки бегают дугами у самых коробок и
        // путались бы с героем; кошки пока нет — она станет препятствием
        // (прыжок) в одном из следующих шагов TODO.
        if (decorMice) decorMice.group.visible = false;
        cat.group.visible = false;

        screenMouse.classList.remove('hidden');
        state = 'countdown';
        countdown.start();
    }

    function update(dt) {
        if (state === 'countdown') {
            countdown.update(dt); // мышка уже видна на старте, но ждёт
            return;
        }
        if (state !== 'running') return;

        progress += dt / MOUSE_RUN_TIME;
        const u = Math.min(progress, 1);

        mouse.position.z = PATH_START_Z + (PATH_END_Z - PATH_START_Z) * u;
        // боковое покачивание вдоль дорожки; разворот по касательной к дуге
        mouse.position.x = baseX + wobbleOffset(wobble, u);
        mouse.rotation.y = Math.atan2(wobbleSlope(wobble, u), PATH_END_Z - PATH_START_Z);
        // подпрыгивание на бегу
        mouse.position.y = Math.abs(Math.sin(u * Math.PI * HOPS)) * 0.045;

        if (progress >= 1) {
            // Дошла до сыра: остановиться и повернуть к нему мордой.
            // Экран победы — в одном из следующих шагов TODO.
            state = 'arrived';
            mouse.position.y = 0;
            mouse.rotation.y = Math.atan2(CHEESE_X - mouse.position.x, CHEESE_Z - mouse.position.z);
        }
    }

    function stop() {
        state = 'idle';
        countdown.stop();
        mouse.visible = false;
        screenMouse.classList.add('hidden');
        if (decorMice) decorMice.group.visible = true;
        cat.group.visible = true;
    }

    return { start, update, stop };
}