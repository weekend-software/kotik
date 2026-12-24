// Точка входа: рендерер, сцена чердака, менеджер экранов, камеры, игровой цикл.
import * as THREE from 'three';
import { createAttic, createLights, createBoxes, createWallDecor, createSpiderWeb, createCat, createMice, createCheese } from './models.js';
import { createCatMode } from './cat-game.js';
import { createMouseMode } from './mouse-game.js';
import { initAudio, playClick } from './audio.js';
import { startMusic } from './music.js';
import { CAT_VARIANTS, findCatVariant } from './cat-variants.js';

// --- Рендерер / сцена / камера ---
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0a0c12);

// Коробки у старта: в режиме мышки перекрывают видимость — прячутся на забег
const boxes = createBoxes();
scene.add(boxes);

const camera = new THREE.PerspectiveCamera(55, window.innerWidth / window.innerHeight, 0.1, 50);

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.15;
document.body.appendChild(renderer.domElement);

// --- Сборка сцены ---
scene.add(createLights());
scene.add(createAttic());
scene.add(createWallDecor());

const cat = createCat();
scene.add(cat.group);

const mice = createMice(3);
scene.add(mice.group);

const cheese = createCheese();
scene.add(cheese);

const spiderWeb = createSpiderWeb();
scene.add(spiderWeb.group);

// --- Пресеты камер (зафиксированы в плане) ---
const CAMERAS = {
    // угловой обзор: кошка с сыром внизу, коробки вверху; камера сдвинута на 10 см к коробкам,
    // чтобы плинтус был виден чуть под углом, а не сбоку
    menu:  { pos: new THREE.Vector3(3.7, 2.6, 3.3), look: new THREE.Vector3(-0.4, 0.4, 0.2), fov: 62 },
    // кошка внизу экрана, коробки вверху (камера за кошкой, у потолка)
    cat:   { pos: new THREE.Vector3(0, 2.6, 3.8), look: new THREE.Vector3(0, 0.1, -1.5), fov: 62 },
    // наоборот: коробки внизу, кошка вверху (камера над коробками у стены)
    mouse: { pos: new THREE.Vector3(0, 2.6, -3.85), look: new THREE.Vector3(0, -1.0, -0.15), fov: 70 },
};

const camCurrent = { pos: CAMERAS.menu.pos.clone(), look: CAMERAS.menu.look.clone(), fov: CAMERAS.menu.fov };
const camFrom = { pos: new THREE.Vector3(), look: new THREE.Vector3(), fov: CAMERAS.menu.fov };
const camTarget = { pos: CAMERAS.menu.pos.clone(), look: CAMERAS.menu.look.clone(), fov: CAMERAS.menu.fov };
let camTween = 1; // прогресс перехода 0..1; 1 = камера на месте
const CAM_LERP_SPEED = 1.4; // переход ~0.7 секунды

camera.fov = camCurrent.fov;
camera.updateProjectionMatrix();

function setCameraPreset(name) {
    camFrom.pos.copy(camCurrent.pos);
    camFrom.look.copy(camCurrent.look);
    camFrom.fov = camCurrent.fov;
    camTarget.pos.copy(CAMERAS[name].pos);
    camTarget.look.copy(CAMERAS[name].look);
    camTarget.fov = CAMERAS[name].fov;
    camTween = 0;
}

// --- Менеджер экранов ---
const screenMenu = document.getElementById('screen-menu');
const screenPlaceholder = document.getElementById('screen-placeholder');
const placeholderTitle = document.getElementById('placeholder-title');
const placeholderText = document.getElementById('placeholder-text');

const PLACEHOLDER_TEXT = {
    mouse: 'Режим «Мышка» — в разработке. Побег от кошки по чердаку скоро появится.',
};

// --- Режимы игры ---
const game = createCatMode({ scene, cat, decorMice: mice });
const mouseGame = createMouseMode({ scene, cat, decorMice: mice, boxes });

// Камера режима мышки: за моделью мышки не следит (не подпрыгивает и не
// качается вместе с ней). Пока мышка не прошла первое препятствие, камера
// стоит на пресете; после — едет вперёд по центральной дорожке со скоростью
// мышки (mouse-game.getCamAdvance() возвращает, на сколько метров мышка
// ушла вперёд от этой точки).
let mouseCamOn = false;

// Музыка меню — классическая аранжировка той же темы. Политика автоплея:
// AudioContext звучит только после жеста пользователя, поэтому музыка
// стартует на первом pointerdown/keydown (если к тому моменту открыто меню);
// showMenu() запускает её сразу, если аудио уже «разбужено».
let audioWoken = false;
function wakeAudio() {
    if (audioWoken) return;
    audioWoken = true;
    initAudio();
    if (!screenMenu.classList.contains('hidden')) startMusic('classical');
}
window.addEventListener('pointerdown', wakeAudio);
window.addEventListener('keydown', wakeAudio);

function showMenu() {
    screenMenu.classList.remove('hidden');
    screenPlaceholder.classList.add('hidden');
    mouseGame.stop();
    mouseCamOn = false;
    if (audioWoken) startMusic('classical'); // тема меню; до жеста стартует wakeAudio()
    setCameraPreset('menu');
}

function showPlaceholder(mode) {
    screenMenu.classList.add('hidden');
    screenPlaceholder.classList.remove('hidden');
    placeholderTitle.textContent = 'Режим в разработке';
    placeholderText.textContent = PLACEHOLDER_TEXT[mode];
    setCameraPreset('mouse');
}

function startCatGame() {
    screenMenu.classList.add('hidden');
    screenPlaceholder.classList.add('hidden');
    mouseGame.stop(); // на всякий случай: режим мышки не должен мешать
    setCameraPreset('cat');
    game.start();
    startMusic('jazz'); // фоновая музыка режима кошки — джаз
}

function startMouseGame() {
    screenMenu.classList.add('hidden');
    screenPlaceholder.classList.add('hidden');
    game.stop(); // на всякий случай: режим кошки не должен мешать
    setCameraPreset('mouse');
    mouseGame.start();
    mouseCamOn = true; // камера поедет вперёд после первого препятствия мышки
    startMusic('foxtrot'); // фоновая музыка режима мышки — фокстрот
}

function onButton(fn) {
    return (event) => {
        initAudio(); // первый жест «будит» AudioContext
        playClick();
        fn(event);
    };
}

document.getElementById('btn-cat').addEventListener('click', onButton(startCatGame));
document.getElementById('btn-mouse').addEventListener('click', onButton(startMouseGame));

// Выбор кошки: чипы генерируются из данных каталога (cat-variants.js).
// Клик перекрашивает общую модель кошки — её используют оба режима,
// так что выбранный окрас виден и за кошку, и в погоне режима мышки.
// Выбор сохраняется в localStorage и восстанавливается при загрузке.
const CAT_STORAGE_KEY = 'catVariant';

function loadSavedCatId() {
    try { return localStorage.getItem(CAT_STORAGE_KEY); } catch { return null; }
}
function saveCatId(id) {
    try { localStorage.setItem(CAT_STORAGE_KEY, id); } catch { /* приватный режим — не сохранится */ }
}

// Сохранённый окрас; неизвестный/пустой id — findCatVariant вернёт кошку по умолчанию
const savedCat = findCatVariant(loadSavedCatId());
cat.setVariant(savedCat);

const catPicker = document.getElementById('cat-picker');
for (const v of CAT_VARIANTS) {
    const chip = document.createElement('button');
    chip.type = 'button';
    chip.className = 'cat-chip' + (v === savedCat ? ' selected' : '');
    chip.title = v.desc;
    const swatch = document.createElement('span');
    swatch.className = 'swatch';
    swatch.style.background = '#' + v.fur.toString(16).padStart(6, '0');
    chip.append(swatch, document.createTextNode(v.name));
    chip.addEventListener('click', onButton(() => {
        cat.setVariant(v);
        saveCatId(v.id);
        for (const c of catPicker.children) c.classList.toggle('selected', c === chip);
    }));
    catPicker.appendChild(chip);
}
document.getElementById('btn-back').addEventListener('click', onButton(showMenu));
document.getElementById('btn-mouse-back').addEventListener('click', onButton(() => {
    mouseGame.stop();
    showMenu();
}));
document.getElementById('btn-mouse-replay').addEventListener('click', onButton(() => mouseGame.start()));
document.getElementById('btn-mouse-menu').addEventListener('click', onButton(() => {
    mouseGame.stop();
    showMenu();
}));
document.getElementById('btn-replay').addEventListener('click', onButton(() => game.start()));
document.getElementById('btn-menu2').addEventListener('click', onButton(() => {
    game.stop();
    showMenu();
}));

// --- Окно ---
window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
});

// --- Игровой цикл ---
const clock = new THREE.Clock();
let elapsed = 0;

function animate() {
    requestAnimationFrame(animate);
    const dt = Math.min(clock.getDelta(), 0.1);
    elapsed += dt;

    cat.update(dt, elapsed);
    mice.update(dt, elapsed);
    spiderWeb.update(dt, elapsed);
    game.update(dt);
    mouseGame.update(dt);

    // Плавный переход камеры между пресетами (позиция, цель и fov)
    if (camTween < 1) {
        camTween = Math.min(1, camTween + dt * CAM_LERP_SPEED);
        const s = camTween * camTween * (3 - 2 * camTween); // smoothstep
        camCurrent.pos.lerpVectors(camFrom.pos, camTarget.pos, s);
        camCurrent.look.lerpVectors(camFrom.look, camTarget.look, s);
        camCurrent.fov = camFrom.fov + (camTarget.fov - camFrom.fov) * s;
        camera.fov = camCurrent.fov;
        camera.updateProjectionMatrix();
    }
    // Режим мышки: продвижение камеры — после прилёта в пресет 'mouse' и
    // прохождения мышкой первого препятствия камера едет вперёд по
    // центральной дорожке со скоростью мышки (x/y — пресет, не модель)
    if (mouseCamOn && camTween >= 1 && mouseGame.isActive()) {
        const adv = mouseGame.getCamAdvance();
        camCurrent.pos.set(CAMERAS.mouse.pos.x, CAMERAS.mouse.pos.y, CAMERAS.mouse.pos.z + adv);
        camCurrent.look.set(CAMERAS.mouse.look.x, CAMERAS.mouse.look.y, CAMERAS.mouse.look.z + adv);
    }
    camera.position.copy(camCurrent.pos);
    camera.lookAt(camCurrent.look);

    renderer.render(scene, camera);
}

animate();

// Все модули (three.js + игровые) загружены и инициализация выполнена —
// сообщаем экрану загрузки, что файлы готовы (см. js/loading.js).
if (typeof window.signalGameReady === 'function') window.signalGameReady();
