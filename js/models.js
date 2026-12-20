// Low-poly модели и анимации сцены «Чердак».
// Все размеры в метрах. Координаты зафиксированы планом:
// пол 8x8 (x, z в [-4, 4]), стены до y=2.6, конёк крыши y=3.7 по оси x (z=0),
// коробки у стены z=-4, кошка на (0, 0, 2.0) лицом к -z (к коробкам),
// сыр у стены z=+4 — за спиной кошки.

import * as THREE from 'three';
import { rollMouseVariant } from './mouse-variants.js';
import { DEFAULT_CAT } from './cat-variants.js';

// ---------------------------------------------------------------------------
// Утилиты
// ---------------------------------------------------------------------------

// Детерминированный ГПСЧ (чтобы текстура досок была одинаковой между запусками).
function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
        a |= 0;
        a = (a + 0x6D2B79F5) | 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

function lambert(color, opts = {}) {
    return new THREE.MeshLambertMaterial({ color, flatShading: true, ...opts });
}

function smoothstep(t) {
    const x = Math.min(1, Math.max(0, t));
    return x * x * (3 - 2 * x);
}

// ---------------------------------------------------------------------------
// Пол: процедурная текстура досок (canvas, без внешних файлов)
// ---------------------------------------------------------------------------

function createPlankTexture() {
    const rand = mulberry32(1234);
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 512;
    const g = c.getContext('2d');

    g.fillStyle = '#1d1408'; // щели между досками
    g.fillRect(0, 0, 512, 512);

    const rows = 16;
    const ph = 512 / rows;
    for (let r = 0; r < rows; r++) {
        let x = -Math.floor(rand() * 120); // смещение стыков рядов
        while (x < 512) {
            const w = 110 + rand() * 150;
            const shade = 0.78 + rand() * 0.42;
            g.fillStyle = `rgb(${(96 * shade) | 0}, ${(74 * shade) | 0}, ${(50 * shade) | 0})`;
            g.fillRect(x + 1.5, r * ph + 1.5, w - 3, ph - 3);

            // зерно дерева
            g.strokeStyle = 'rgba(40, 26, 12, 0.35)';
            g.lineWidth = 1;
            const lines = 2 + ((rand() * 3) | 0);
            for (let i = 0; i < lines; i++) {
                const yy = r * ph + 4 + rand() * (ph - 8);
                g.beginPath();
                g.moveTo(x + 4, yy);
                g.bezierCurveTo(
                    x + w * 0.3, yy + (rand() - 0.5) * 3,
                    x + w * 0.6, yy + (rand() - 0.5) * 3,
                    x + w - 4, yy + (rand() - 0.5) * 2
                );
                g.stroke();
            }

            // изредка сучок
            if (rand() < 0.25) {
                g.fillStyle = 'rgba(45, 30, 15, 0.55)';
                g.beginPath();
                g.ellipse(
                    x + 10 + rand() * (w - 20), r * ph + ph / 2,
                    3 + rand() * 3, 2 + rand() * 2, rand() * 3, 0, Math.PI * 2
                );
                g.fill();
            }
            x += w;
        }
    }

    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(2, 2);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    return tex;
}

// Обои для фронтальных стен (z = ±4): тёплые вертикальные полоски в духе
// старых обоев + мелкое «бумажное» зерно. Тайл 256px ≈ 1 метр стены,
// шаг полос ≈ 25 см. Детерминированный ГПСЧ — как у текстуры досок пола.
function createWallpaperTexture() {
    const rand = mulberry32(4321);
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 256;
    const g = c.getContext('2d');

    g.fillStyle = '#8f7d5c'; // тёплый бежевый фон
    g.fillRect(0, 0, 256, 256);

    // Полосы с шагом 64px: светлая широкая + узкая тёмная акцентная
    for (let i = 0; i < 4; i++) {
        const x = i * 64;
        g.fillStyle = 'rgba(167, 146, 105, 0.55)';
        g.fillRect(x + 8, 0, 30, 256);
        g.fillStyle = 'rgba(92, 76, 50, 0.5)';
        g.fillRect(x + 46, 0, 6, 256);
    }

    // Мелкое зерно «поживших обоев»
    for (let i = 0; i < 1200; i++) {
        const a = 0.03 + rand() * 0.05;
        g.fillStyle = rand() < 0.5
            ? `rgba(30, 22, 12, ${a.toFixed(3)})`
            : `rgba(232, 216, 182, ${a.toFixed(3)})`;
        g.fillRect(rand() * 256, rand() * 256, 1 + rand() * 2, 1);
    }

    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(8, 2.6); // стена 8м × 2.6м: тайл ≈ 1м
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    return tex;
}

// ---------------------------------------------------------------------------
// Чердак: пол, стены, крыша, стропила, окно
// ---------------------------------------------------------------------------

const EAVE_Y = 2.6;   // высота стен (верх скатов)
const RIDGE_Y = 3.7;  // высота конька
const HALF = 4;       // половина размера комнаты (пол 8x8)
const SLOPE_LEN = Math.sqrt(HALF * HALF + (RIDGE_Y - EAVE_Y) * (RIDGE_Y - EAVE_Y));
const SLOPE_ANGLE = Math.atan((RIDGE_Y - EAVE_Y) / HALF);

export function createAttic() {
    const attic = new THREE.Group();
    const wallMat = lambert(0x463a2b);
    const roofMat = lambert(0x33291f, { side: THREE.DoubleSide });
    const beamMat = lambert(0x3a2e20);

    // Пол
    const floor = new THREE.Mesh(
        new THREE.PlaneGeometry(HALF * 2, HALF * 2),
        new THREE.MeshLambertMaterial({ map: createPlankTexture() })
    );
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    attic.add(floor);

    // Стены z = ±4 — фронтальные (смотрят на игрока в обоих режимах):
    // обои в полоску вместо гладкой доски
    const wallGeo = new THREE.PlaneGeometry(HALF * 2, EAVE_Y);
    const wallpaperMat = new THREE.MeshLambertMaterial({ map: createWallpaperTexture() });
    const wallBack = new THREE.Mesh(wallGeo, wallpaperMat);
    wallBack.position.set(0, EAVE_Y / 2, -HALF);
    wallBack.receiveShadow = true;
    const wallFront = new THREE.Mesh(wallGeo, wallpaperMat);
    wallFront.position.set(0, EAVE_Y / 2, HALF);
    wallFront.rotation.y = Math.PI;
    wallFront.receiveShadow = true;
    attic.add(wallBack, wallFront);

    // Плинтусы: крашеные доски по низу обеих фронтальных стен. Конфликтов нет:
    // коробки у стены z=-4 стоят от z≈-3.8, блюдце сыра у z=+4 — от z≈3.85,
    // паучья паутина в углу начинается выше y=1.1. У z=+4 плинтус распилен на
    // два сегмента с зазором 0.22 под норку мышки (x∈[-0.26, -0.04])
    const plinthMat = lambert(0xd9cba6);
    const plinthGeo = new THREE.BoxGeometry(HALF * 2, 0.18, 0.045);
    const plinthBack = new THREE.Mesh(plinthGeo, plinthMat);
    plinthBack.position.set(0, 0.09, -(HALF - 0.0225));
    plinthBack.castShadow = true;
    plinthBack.receiveShadow = true;
    attic.add(plinthBack);
    for (const [w, x] of [[3.74, -2.13], [4.04, 1.98]]) {
        const seg = new THREE.Mesh(new THREE.BoxGeometry(w, 0.18, 0.045), plinthMat);
        seg.position.set(x, 0.09, HALF - 0.0225);
        seg.castShadow = true;
        seg.receiveShadow = true;
        attic.add(seg);
    }

    // Норка мышки: тёмная арка на стене z=+4 рядом с тарелкой сыра
    // (норка x=-0.15, сыр x=-0.5). Плоская декаль на стене (Basic-материал — свет на неё
    // не влияет), торчит над плинтусом на 0.16; через зазор в плинтусе виден её низ —
    // «вход и в плинтусе».
    const burrow = new THREE.Shape();
    burrow.moveTo(-0.11, 0);
    burrow.lineTo(0.11, 0);
    burrow.lineTo(0.11, 0.23);
    burrow.absarc(0, 0.23, 0.11, 0, Math.PI, false);
    burrow.closePath();
    const burrowMesh = new THREE.Mesh(
        new THREE.ShapeGeometry(burrow),
        new THREE.MeshBasicMaterial({ color: 0x100c08 })
    );
    burrowMesh.position.set(-0.15, 0, HALF - 0.004);
    burrowMesh.rotation.y = Math.PI;
    attic.add(burrowMesh);

    // Фронтоны (треугольные части стен x = ±4 над стеной)
    const gableShape = new THREE.Shape();
    gableShape.moveTo(-HALF, 0);
    gableShape.lineTo(HALF, 0);
    gableShape.lineTo(0, RIDGE_Y - EAVE_Y);
    gableShape.closePath();
    const gableGeo = new THREE.ShapeGeometry(gableShape);
    const gableLeft = new THREE.Mesh(gableGeo, wallMat);
    gableLeft.position.set(-HALF, EAVE_Y, 0);
    gableLeft.rotation.y = Math.PI / 2;
    const gableRight = new THREE.Mesh(gableGeo, wallMat);
    gableRight.position.set(HALF, EAVE_Y, 0);
    gableRight.rotation.y = -Math.PI / 2;
    attic.add(gableLeft, gableRight);

    // Skаты крыши (видны изнутри; нормаль развёрнута в комнату через lookAt)
    function makeSlope(zSign) {
        const slope = new THREE.Mesh(new THREE.PlaneGeometry(HALF * 2, SLOPE_LEN), roofMat);
        const midY = (EAVE_Y + RIDGE_Y) / 2;
        slope.position.set(0, midY, zSign * HALF / 2);
        slope.lookAt(0, midY - HALF, zSign * (HALF / 2 - (RIDGE_Y - EAVE_Y)));
        slope.receiveShadow = true;
        return slope;
    }
    attic.add(makeSlope(-1), makeSlope(1));

    // Стропила вдоль скатов и коньковый брус
    const rafterGeo = new THREE.BoxGeometry(0.12, 0.14, SLOPE_LEN);
    for (const rx of [-2.5, 0, 2.5]) {
        for (const zSign of [-1, 1]) {
            const rafter = new THREE.Mesh(rafterGeo, beamMat);
            rafter.position.set(rx, (EAVE_Y + RIDGE_Y) / 2 - 0.09, zSign * (HALF / 2 - 0.02));
            rafter.rotation.x = zSign * SLOPE_ANGLE;
            rafter.receiveShadow = true;
            attic.add(rafter);
        }
    }
    const ridgeBeam = new THREE.Mesh(new THREE.BoxGeometry(HALF * 2 + 0.3, 0.16, 0.16), beamMat);
    ridgeBeam.position.set(0, RIDGE_Y - 0.1, 0);
    attic.add(ridgeBeam);

    // Окно на левой стене (x = -4): светлая створка + рама + переплёт
    const winY = 1.6;
    const winZ = -1;
    const winW = 1.2;
    const winH = 1.0;
    const pane = new THREE.Mesh(
        new THREE.PlaneGeometry(winW, winH),
        new THREE.MeshBasicMaterial({ color: 0xc9def5 })
    );
    pane.position.set(-HALF + 0.03, winY, winZ);
    pane.rotation.y = Math.PI / 2;
    attic.add(pane);

    const frameMat = lambert(0x241c12);
    const fx = -HALF + 0.06;
    const vGeo = new THREE.BoxGeometry(0.09, winH + 0.18, 0.09);
    const hGeo = new THREE.BoxGeometry(0.09, 0.09, winW + 0.18);
    for (const dz of [-winW / 2 - 0.045, winW / 2 + 0.045]) {
        const v = new THREE.Mesh(vGeo, frameMat);
        v.position.set(fx, winY, winZ + dz);
        attic.add(v);
    }
    for (const dy of [-winH / 2 - 0.045, winH / 2 + 0.045]) {
        const h = new THREE.Mesh(hGeo, frameMat);
        h.position.set(fx, winY + dy, winZ);
        attic.add(h);
    }
    const mullionV = new THREE.Mesh(new THREE.BoxGeometry(0.05, winH, 0.05), frameMat);
    mullionV.position.set(fx - 0.01, winY, winZ);
    const mullionH = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, winW), frameMat);
    mullionH.position.set(fx - 0.01, winY, winZ);
    attic.add(mullionV, mullionH);

    // Стена x = +4 (напротив окна): достроена целиком, с дверным проёмом.
    // Левая стена x=-4 осталась открытой (окно — парящая створка): асимметрия осознанная.
    const wallShape = new THREE.Shape();
    wallShape.moveTo(-HALF, 0);
    wallShape.lineTo(HALF, 0);
    wallShape.lineTo(HALF, EAVE_Y);
    wallShape.lineTo(-HALF, EAVE_Y);
    wallShape.closePath();
    // Дверной проём 0.9×2.05 по центру стены: локальный x∈[-0.45, 0.45] → мир z∈[-0.45, 0.45].
    // Отверстие: winding обратный (CW); за проёмом — тёмный фон сцены (стена односторонняя)
    const doorHole = new THREE.Path();
    doorHole.moveTo(-0.45, 0);
    doorHole.lineTo(-0.45, 2.05);
    doorHole.lineTo(0.45, 2.05);
    doorHole.lineTo(0.45, 0);
    doorHole.closePath();
    wallShape.holes.push(doorHole);
    // UV ShapeGeometry — в метрах; клон обоев с repeat(1,1): тайл 1м, как у фронтальных стен
    const sideWallMat = new THREE.MeshLambertMaterial({ map: wallpaperMat.map.clone() });
    sideWallMat.map.repeat.set(1, 1);
    const sideWall = new THREE.Mesh(new THREE.ShapeGeometry(wallShape), sideWallMat);
    sideWall.position.set(HALF, 0, 0);
    sideWall.rotation.y = -Math.PI / 2; // нормаль в комнату (-x)
    sideWall.receiveShadow = true;
    attic.add(sideWall);

    // Рамка проёма: косяки и перемычка — тёмное дерево, как у оконной рамы
    const jambGeo = new THREE.BoxGeometry(0.09, 2.05, 0.09);
    for (const dz of [-0.495, 0.495]) {
        const jamb = new THREE.Mesh(jambGeo, frameMat);
        jamb.position.set(3.955, 1.025, dz);
        jamb.castShadow = true;
        jamb.receiveShadow = true;
        attic.add(jamb);
    }
    const lintel = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.09, 1.08), frameMat);
    lintel.position.set(3.955, 2.095, 0);
    lintel.castShadow = true;
    lintel.receiveShadow = true;
    attic.add(lintel);

    // Полотно двери: петля на косяке A (z=-0.43), приоткрыта на ~25° (-0.44 рад) в комнату;
    // свободный край уходит в -x. Цвета — как у тумбочки (дерево + латунь)
    const hinge = new THREE.Group();
    hinge.position.set(3.955, 0, -0.43);
    hinge.rotation.y = -0.44;
    const leaf = new THREE.Mesh(new THREE.BoxGeometry(0.045, 1.96, 0.86), lambert(0x7a5c3a));
    leaf.position.set(0, 1.01, 0.43);
    leaf.castShadow = true;
    leaf.receiveShadow = true;
    hinge.add(leaf);
    // Две врезные панели на грани, обращённой в комнату (-x), и латунная ручка у свободного края
    for (const py of [-0.46, 0.46]) {
        const panel = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.7, 0.55), lambert(0x5f472e));
        panel.position.set(-0.0225, py, 0);
        panel.castShadow = true;
        panel.receiveShadow = true;
        leaf.add(panel);
    }
    const knob = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.03, 6), lambert(0xb08d3f));
    knob.rotation.z = Math.PI / 2;
    knob.position.set(-0.0375, 0, 0.33);
    knob.castShadow = true;
    knob.receiveShadow = true;
    leaf.add(knob);
    attic.add(hinge);

    return attic;
}

// ---------------------------------------------------------------------------
// Освещение: тёмный чердак + тёплый свет из окна
// ---------------------------------------------------------------------------

export function createLights() {
    const lights = new THREE.Group();

    // Тусклый холодный ambient — «на чердаке темно»
    lights.add(new THREE.AmbientLight(0x3a4660, 0.9));

    // Тёплый «дневной» свет из стороны окна (стены тень не дают, свет проходит)
    const sun = new THREE.DirectionalLight(0xffe7c2, 1.9);
    sun.position.set(-7, 4.5, -1);
    sun.target.position.set(1, 0, -1.5);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    sun.shadow.camera.left = -6;
    sun.shadow.camera.right = 6;
    sun.shadow.camera.top = 6;
    sun.shadow.camera.bottom = -6;
    sun.shadow.camera.near = 0.5;
    sun.shadow.camera.far = 25;
    sun.shadow.bias = -0.0004;
    // Тени на 50% прозрачнее (фидбэк пользователя): тень блокирует 50% прямого
    // света вместо 100%. Требует three >= r167 (у нас закреплён 0.187.0).
    sun.shadow.intensity = 0.5;
    lights.add(sun, sun.target);

    // Мягкая холодная подсветка спереди-справа, чтобы объекты не были чёрными
    const fill = new THREE.DirectionalLight(0x93a7c9, 0.3);
    fill.position.set(3.5, 3, 5);
    lights.add(fill);

    return lights;
}

// ---------------------------------------------------------------------------
// Коробки у стены z = -4
// ---------------------------------------------------------------------------

export function createBoxes() {
    const boxes = new THREE.Group();
    boxes.position.set(0.4, 0, -3.4);

    function box(w, h, d, x, y, z, color, rotY) {
        const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), lambert(color));
        m.position.set(x, y, z);
        m.rotation.y = rotY;
        m.castShadow = true;
        m.receiveShadow = true;
        boxes.add(m);
    }

    // Две коробки на полу, третья сверху; «крышки» чуть темнее основного тона
    box(0.85, 0.70, 0.72, -0.45, 0.35, 0.02, 0x8a6a45, 0.06);
    box(0.89, 0.04, 0.76, -0.45, 0.72, 0.02, 0x6e5233, 0.06);
    box(0.70, 0.62, 0.66, 0.42, 0.31, -0.04, 0x7a5c3a, -0.10);
    box(0.74, 0.04, 0.70, 0.42, 0.64, -0.04, 0x5f472e, -0.10);
    box(0.55, 0.50, 0.55, -0.42, 0.99, 0.05, 0x96754c, 0.18);
    box(0.59, 0.04, 0.59, -0.42, 1.26, 0.05, 0x77593a, 0.18);

    return boxes;
}

// ---------------------------------------------------------------------------
// Безделушка у стены с окном (x = -4): тумбочка, стопка книг, торшер,
// велосипед, вешалка с шубами. Всё стоит между стеной и самой левой
// дорожкой игры (x = -1.2), на логику не влияет.
// ---------------------------------------------------------------------------

const UP = new THREE.Vector3(0, 1, 0);

// Цилиндр-«труба» между двумя точками — рама велосипеда, крючки вешалки.
function tubeBetween(from, to, r, mat) {
    const dir = new THREE.Vector3().subVectors(to, from);
    const len = dir.length();
    const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, 6), mat);
    m.position.copy(from).addScaledVector(dir, 0.5);
    m.quaternion.setFromUnitVectors(UP, dir.clone().normalize());
    return m;
}

function makeNightstand() {
    const g = new THREE.Group();
    const woodMat = lambert(0x6e5233);
    const frontMat = lambert(0x7a5c3a);
    const topMat = lambert(0x5f472e);
    const knobMat = lambert(0xb08d3f);

    // Четыре ножки
    const legGeo = new THREE.BoxGeometry(0.05, 0.08, 0.05);
    for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
            const leg = new THREE.Mesh(legGeo, woodMat);
            leg.position.set(sx * 0.17, 0.04, sz * 0.23);
            g.add(leg);
        }
    }
    // Корпус и столешница (чуть шире корпуса)
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.54, 0.55), woodMat);
    body.position.y = 0.35;
    g.add(body);
    const top = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.04, 0.59), topMat);
    top.position.y = 0.64;
    g.add(top);

    // Два ящика-фронта с латунными ручками, выступают в комнату (+x)
    for (const y of [0.22, 0.47]) {
        const front = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.2, 0.47), frontMat);
        front.position.set(0.225, y, 0);
        g.add(front);
        const knob = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.03, 6), knobMat);
        knob.rotation.z = Math.PI / 2;
        knob.position.set(0.25, y, 0);
        g.add(knob);
    }
    return g;
}

// Стопка книг: цвета и «растрёпанность» стопки захардкожены — стопка одинакова между запусками
const BOOK_COLORS = [0x9c4a38, 0x4a6b52, 0x8a6a45, 0x54677e, 0xa08050];
const BOOK_JITTER = [
    { rot: 0.10, dx: 0.00, dz: 0.01 },
    { rot: -0.18, dx: 0.02, dz: -0.01 },
    { rot: 0.06, dx: -0.01, dz: 0.02 },
    { rot: -0.10, dx: 0.01, dz: 0.00 },
    { rot: 0.22, dx: -0.02, dz: -0.02 },
];

function makeBookStack() {
    const g = new THREE.Group();
    const geo = new THREE.BoxGeometry(0.22, 0.045, 0.30);
    BOOK_COLORS.forEach((color, i) => {
        const j = BOOK_JITTER[i];
        const book = new THREE.Mesh(geo, lambert(color));
        book.position.set(j.dx, 0.0225 + i * 0.047, j.dz);
        book.rotation.y = j.rot;
        g.add(book);
    });
    return g;
}

function makeFloorLamp() {
    const g = new THREE.Group();
    const metalMat = lambert(0x35353c);

    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.19, 0.04, 10), metalMat);
    base.position.y = 0.02;
    g.add(base);

    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 1.45, 6), metalMat);
    pole.position.y = 0.765;
    g.add(pole);

    // Абажур — открытый усечённый конус, слегка «светится» изнутри
    const shade = new THREE.Mesh(
        new THREE.CylinderGeometry(0.13, 0.21, 0.28, 9, 1, true),
        lambert(0xe8d5a8, { emissive: 0x57431e, side: THREE.DoubleSide })
    );
    shade.position.y = 1.55;
    g.add(shade);

    // Лампочка — просто светящийся шарик без затенения
    const bulb = new THREE.Mesh(
        new THREE.SphereGeometry(0.045, 6, 5),
        new THREE.MeshBasicMaterial({ color: 0xffe9b8 })
    );
    bulb.position.y = 1.5;
    g.add(bulb);

    // Мягкий тёплый свет без теней — уютное пятно у стены
    const light = new THREE.PointLight(0xffd9a0, 2.2, 4.2, 2);
    light.position.y = 1.5;
    g.add(light);

    return g;
}

function makeBicycle() {
    const g = new THREE.Group();
    const frameMat = lambert(0xa8452f);
    const tireMat = lambert(0x26262a);
    const metalMat = lambert(0xb9bcc4);
    const darkMat = lambert(0x2e2a26);

    const WHEEL_R = 0.32;
    const WHEEL_Z = 0.52; // полуколёсная база: колёса на z = ±WHEEL_Z

    // Колёса: шина-торус в плоскости Y-Z (ось вдоль x) + 3 спицы-диаметра + ступица
    const tireGeo = new THREE.TorusGeometry(WHEEL_R, 0.03, 6, 14);
    const spokeGeo = new THREE.CylinderGeometry(0.006, 0.006, WHEEL_R * 2 - 0.06, 4);
    const hubGeo = new THREE.CylinderGeometry(0.03, 0.03, 0.07, 6);
    for (const sz of [-1, 1]) {
        const wheel = new THREE.Group();
        wheel.position.set(0, WHEEL_R, sz * WHEEL_Z);
        const tire = new THREE.Mesh(tireGeo, tireMat);
        tire.rotation.y = Math.PI / 2;
        wheel.add(tire);
        for (const a of [0, Math.PI / 3, (2 * Math.PI) / 3]) {
            const spoke = new THREE.Mesh(spokeGeo, metalMat);
            spoke.rotation.x = a;
            wheel.add(spoke);
        }
        const hub = new THREE.Mesh(hubGeo, metalMat);
        hub.rotation.z = Math.PI / 2;
        wheel.add(hub);
        g.add(wheel);
    }

    // Рама — ромб в плоскости Y-Z
    const R = new THREE.Vector3(0, WHEEL_R, -WHEEL_Z); // задняя ось
    const F = new THREE.Vector3(0, WHEEL_R, WHEEL_Z);  // передняя ось
    const B = new THREE.Vector3(0, 0.30, -0.06);       // каретка (педали)
    const S = new THREE.Vector3(0, 0.82, -0.24);       // подседельный узел
    const H = new THREE.Vector3(0, 0.84, 0.40);       // рулевая колонка
    g.add(tubeBetween(R, B, 0.022, frameMat)); // перо рамы
    g.add(tubeBetween(R, S, 0.022, frameMat)); // подседельная диагональ
    g.add(tubeBetween(B, S, 0.022, frameMat)); // подседельная труба
    g.add(tubeBetween(B, H, 0.022, frameMat)); // нижняя труба
    g.add(tubeBetween(S, H, 0.022, frameMat)); // рулевая труба (top tube)
    g.add(tubeBetween(F, H, 0.020, frameMat)); // вилка

    // Седло: штырь + само седло
    g.add(tubeBetween(S, new THREE.Vector3(0, 0.92, -0.26), 0.015, metalMat));
    const saddle = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.035, 0.24), darkMat);
    saddle.position.set(0, 0.94, -0.26);
    g.add(saddle);

    // Руль: шток + поперечина с ручками
    g.add(tubeBetween(H, new THREE.Vector3(0, 0.95, 0.42), 0.016, metalMat));
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.44, 6), metalMat);
    bar.rotation.z = Math.PI / 2;
    bar.position.set(0, 0.95, 0.42);
    g.add(bar);
    for (const sx of [-1, 1]) {
        const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.09, 6), darkMat);
        grip.rotation.z = Math.PI / 2;
        grip.position.set(sx * 0.19, 0.95, 0.42);
        g.add(grip);
    }

    // Педали на кривошипных шатунах
    const crankAxle = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.12, 6), metalMat);
    crankAxle.rotation.z = Math.PI / 2;
    crankAxle.position.copy(B);
    g.add(crankAxle);
    const pedalGeo = new THREE.BoxGeometry(0.05, 0.02, 0.09);
    for (const p of [
        new THREE.Vector3(0.08, 0.23, 0.01),
        new THREE.Vector3(-0.08, 0.37, -0.13),
    ]) {
        g.add(tubeBetween(B, p, 0.010, metalMat)); // шатун
        const pedal = new THREE.Mesh(pedalGeo, darkMat);
        pedal.position.copy(p);
        g.add(pedal);
    }

    return g;
}

function makeCoatRack() {
    const g = new THREE.Group();
    const woodMat = lambert(0x4a3a28);
    const hookMat = lambert(0x8a8a92);

    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.20, 0.22, 0.05, 9), woodMat);
    base.position.y = 0.025;
    g.add(base);

    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.032, 1.70, 7), woodMat);
    pole.position.y = 0.90;
    g.add(pole);

    const finial = new THREE.Mesh(new THREE.SphereGeometry(0.045, 6, 5), woodMat);
    finial.position.y = 1.78;
    g.add(finial);

    // Четыре крючка на верхушке (угол 0 = +x в комнату, 90° = +z, 180° = к стене, 270° = -z)
    for (const a of [0, Math.PI / 2, Math.PI, (3 * Math.PI) / 2]) {
        const dx = Math.cos(a);
        const dz = Math.sin(a);
        g.add(tubeBetween(
            new THREE.Vector3(dx * 0.02, 1.60, dz * 0.02),
            new THREE.Vector3(dx * 0.16, 1.68, dz * 0.16),
            0.012, hookMat));
    }

    // Шубы висят на трёх крючках; тот, что у стены, остаётся пустым
    const COATS = [
        { a: 0, color: 0x5a4230, collar: 0x9a8468 },
        { a: Math.PI / 2, color: 0x6e6862, collar: 0xcfc8bc },
        { a: (3 * Math.PI) / 2, color: 0x38332e, collar: 0xd9d2c4 },
    ];
    for (const c of COATS) {
        const cx = Math.cos(c.a) * 0.12;
        const cz = Math.sin(c.a) * 0.12;
        // Свободно висящее пальто — расширяющийся вниз конус без торцов
        const coat = new THREE.Mesh(
            new THREE.CylinderGeometry(0.05, 0.16, 0.85, 7, 1, true),
            lambert(c.color, { side: THREE.DoubleSide })
        );
        coat.position.set(cx, 1.18, cz);
        g.add(coat);
        // Воротник-«шубка»
        const collar = new THREE.Mesh(new THREE.TorusGeometry(0.05, 0.022, 5, 8), lambert(c.collar));
        collar.rotation.x = Math.PI / 2;
        collar.position.set(cx, 1.585, cz);
        g.add(collar);
    }

    return g;
}

// Все вещи у стены с окном одним групповым объектом; порядок расстановки вдоль стены:
// тумбочка под окном (z = -1), книги, торшер, велосипед у стены, вешалка у переднего угла.
export function createWallDecor() {
    const decor = new THREE.Group();

    const nightstand = makeNightstand();
    nightstand.position.set(-3.74, 0, -1.0);
    decor.add(nightstand);

    const books = makeBookStack();
    books.position.set(-3.68, 0, 0.1);
    decor.add(books);

    const lamp = makeFloorLamp();
    lamp.position.set(-3.72, 0, 0.75);
    decor.add(lamp);

    const bike = makeBicycle();
    bike.position.set(-3.66, 0, 2.0);
    bike.rotation.z = 0.08; // прислонён к стене
    decor.add(bike);

    const rack = makeCoatRack();
    rack.position.set(-3.70, 0, 3.1);
    decor.add(rack);

    decor.traverse((o) => {
        if (o.isMesh) {
            o.castShadow = true;
            o.receiveShadow = true;
        }
    });

    return decor;
}

// ---------------------------------------------------------------------------
// Вещь для препятствия «падение вещи» в режиме мышки: копия одной из вещей
// чердака (оригиналы остаются на своих местах). kind: 'box' | 'lamp' |
// 'rack' | 'books'. Падает она не сама — стартовая высота и кувырк задаёт
// mouse-game.js.
// ---------------------------------------------------------------------------

function makeSingleBox() {
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.50, 0.55), lambert(0x8a6a45));
    body.position.y = 0.25;
    g.add(body);
    const lid = new THREE.Mesh(new THREE.BoxGeometry(0.59, 0.04, 0.59), lambert(0x6e5233));
    lid.position.y = 0.52;
    g.add(lid);
    return g;
}

export function createFallingProp(kind) {
    let g;
    if (kind === 'lamp') {
        g = makeFloorLamp();
        // Упавшая лампа не светится: убираем источник света, лампочку и абажур
        // делаем не светящимися. Стоячий торшер создаётся отдельно в
        // createWallDecor и продолжает светить.
        for (const o of [...g.children]) {
            if (o.isPointLight) g.remove(o);
        }
        g.traverse((o) => {
            if (!o.isMesh || !o.material) return;
            if (o.material.isMeshBasicMaterial) {
                // MeshBasicMaterial всегда «ярко светится» — заменяем на матовую
                o.material.dispose();
                o.material = new THREE.MeshLambertMaterial({ color: 0x8a8378 });
            } else if (o.material.emissive) {
                o.material.emissive.setHex(0x000000); // абажур
            }
        });
    } else if (kind === 'rack') g = makeCoatRack();
    else if (kind === 'books') g = makeBookStack();
    else g = makeSingleBox();
    g.traverse((o) => {
        if (o.isMesh) {
            o.castShadow = true;
            o.receiveShadow = true;
        }
    });
    return g;
}

// ---------------------------------------------------------------------------
// Паутина в углу между стеной с окном (x = -4) и стеной мышек (z = -4, там
// коробки), и паучок на ней. Паутина — «орбитальное» ветвление: радиальные
// нити от центра к якорям на задней стене, карнизе и скате крыши, плюс
// ловчая спираль. По углу идёт отдельная нить-«тропа»: паучок иногда
// спускается и поднимается по ней, иногда сидит у центра.
// ---------------------------------------------------------------------------

// Центр паутины — в углу, чуть в стороне от ребра, чтобы нити были видны.
const WEB_HUB = [-3.80, 1.80, -3.80];

// Якоря нитей: задняя стена (z = -4), скат крыши, угол у карниза и «левая
// стена» (ниже карниза она открыта — нити там уходят в темноту).
const WEB_ANCHORS = {
    top:  [-3.96, 2.44, -3.96], // угол у карниза
    w1:   [-3.55, 2.38, -3.98],
    w2:   [-3.10, 2.22, -3.98],
    roof: [-3.70, 2.71, -3.55], // на скате крыши (z = -3.55 → y ≈ 2.72)
    l1:   [-3.98, 2.30, -3.55],
    l2:   [-3.98, 2.05, -3.10],
    b3:   [-3.98, 1.15, -3.60],
    bot:  [-3.97, 1.05, -3.97], // нижний угол
    b2:   [-3.60, 1.10, -3.98],
};

// Циклический порядок якорей для ловчей спирали (вид из комнаты: справа,
// сверху, слева, снизу).
const WEB_SPIRAL_ORDER = ['w2', 'w1', 'top', 'roof', 'l1', 'l2', 'b3', 'bot', 'b2'];

// Станции паучка на паутине: отдых у центра, верх и низ угловой нити.
const SPIDER_REST = [-3.83, 1.80, -3.83];
const SPIDER_TOP = [-3.95, 2.36, -3.95];
const SPIDER_BOT = [-3.96, 1.10, -3.96];

function lerp3(a, b, t) {
    return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

// Нить a→b разбивается на N отрезков с провисанием по -y (парабола, концы на месте).
function sagPush(out, a, b, sag, n = 4) {
    let prev = a;
    for (let i = 1; i <= n; i++) {
        const t = i / n;
        const p = lerp3(a, b, t);
        p[1] -= sag * 4 * t * (1 - t);
        out.push(prev[0], prev[1], prev[2], p[0], p[1], p[2]);
        prev = p;
    }
}

// Все нити паутины одним списком отрезков для LineSegments.
function buildWebThreads() {
    const pts = [];
    const H = WEB_HUB;
    // Радиальные нити от центра к якорям — прямые, как у настоящего паучьего круга
    for (const key of WEB_SPIRAL_ORDER) {
        pts.push(H[0], H[1], H[2], ...WEB_ANCHORS[key]);
    }
    // Угловая нить — «тропа» паучка
    pts.push(...WEB_ANCHORS.top, ...WEB_ANCHORS.bot);
    // парочка «запутанных» перемычек для неопрятности
    sagPush(pts, WEB_ANCHORS.w2, WEB_ANCHORS.l1, 0.03);
    sagPush(pts, WEB_ANCHORS.w1, WEB_ANCHORS.b2, 0.03);
    sagPush(pts, WEB_ANCHORS.roof, WEB_ANCHORS.b3, 0.035);
    // Ловчая спираль: три кольца между радиалами, с лёгким провисанием
    for (const f of [0.45, 0.65, 0.85]) {
        const n = WEB_SPIRAL_ORDER.length;
        for (let i = 0; i < n; i++) {
            const a = lerp3(H, WEB_ANCHORS[WEB_SPIRAL_ORDER[i]], f);
            const b = lerp3(H, WEB_ANCHORS[WEB_SPIRAL_ORDER[(i + 1) % n]], f);
            sagPush(pts, a, b, 0.02);
        }
    }
    return pts;
}

// Плоская паутинка на полу для препятствия «паутина» в режиме мышки:
// радиальные нити из центра к краям + пару «колец»-спиралей. Лежит в плоскости
// XZ на y ≈ 0.01; размер задаётся радиусом. Возвращает группу — ставьте её
// в нужную точку сцены.
export function createFloorWeb(radius = 0.45) {
    const g = new THREE.Group();
    const pts = [];
    const N = 8;
    const rot = 0.25; // лёгкий поворот, чтобы паутинки не были одинаково-строгими
    const anchors = [];
    for (let i = 0; i < N; i++) {
        const a = (i / N) * Math.PI * 2 + rot;
        anchors.push([Math.cos(a) * radius, Math.sin(a) * radius]);
    }
    // Радиальные нити от центра
    for (const [ax, az] of anchors) {
        pts.push(0, 0, 0, ax, 0, az);
    }
    // «Спираль»: три многоугольника-кольца на 45%, 70% и 92% радиуса
    for (const f of [0.45, 0.70, 0.92]) {
        for (let i = 0; i < N; i++) {
            const a = anchors[i];
            const b = anchors[(i + 1) % N];
            pts.push(a[0] * f, 0, a[1] * f, b[0] * f, 0, b[1] * f);
        }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    const threads = new THREE.LineSegments(
        geo,
        new THREE.LineBasicMaterial({ color: 0xdfe6ee, transparent: true, opacity: 0.6 })
    );
    threads.position.y = 0.012;
    g.add(threads);
    return g;
}

// Паучок: брюшко + головогрудь + 8 тонких лап. Модель смотрит вдоль +z
// (головогрудь впереди), ориентация задаётся вызывающей стороной.
// Экспортируется: кроме угловой паутины, паучок нужен препятствию «паутина»
// в режиме мышки.
export function makeSpider() {
    const g = new THREE.Group();
    const bodyMat = lambert(0x171310);
    // Контрастная окраска: тёмный паук почти теряется на фоне чердака,
    // поэтому зелёные полоски, светло-серые кончики лап и красные глаза.
    const stripeMat = lambert(0x8fce5a, { emissive: 0x24430f });
    const footMat = lambert(0xc9ced8);
    const eyeMat = new THREE.MeshBasicMaterial({ color: 0xff3226 });

    const abdomen = new THREE.Mesh(new THREE.SphereGeometry(0.05, 7, 6), bodyMat);
    abdomen.scale.set(1, 0.9, 1.2);
    abdomen.position.set(0, 0.005, -0.05);
    g.add(abdomen);

    // Зелёные полоски: три кольца-обода вокруг брюшка. Радиус тора равен
    // радиусу сечения брюшка в этом срезе (эллипс 1:0.9 — тор масштабируется
    // по y так же), поэтому полоски облегают тело точно, без зазоров.
    for (const dz of [-0.025, 0, 0.025]) {
        const k = Math.sqrt(1 - (dz / 0.06) ** 2);
        const band = new THREE.Mesh(new THREE.TorusGeometry(0.05 * k, 0.004, 4, 10), stripeMat);
        band.scale.set(1, 0.9, 1); // сечение брюшка — эллипс, как у масштаба сферы
        band.position.set(0, 0.005, -0.05 + dz);
        g.add(band);
    }

    const thorax = new THREE.Mesh(new THREE.SphereGeometry(0.032, 6, 5), bodyMat);
    thorax.position.set(0, 0, 0.02);
    g.add(thorax);

    // Красные глаза: материал без затенения — «светятся» даже в тёмном углу
    const eyeGeo = new THREE.SphereGeometry(0.0075, 6, 5);
    for (const sx of [-1, 1]) {
        const eye = new THREE.Mesh(eyeGeo, eyeMat);
        eye.position.set(sx * 0.013, 0.014, 0.044);
        g.add(eye);
    }

    // Лапы: пивот у крепления, cylinder наклонена вниз-в сторону; fan по z
    const legGeo = new THREE.CylinderGeometry(0.004, 0.0025, 0.085, 4);
    const footGeo = new THREE.SphereGeometry(0.0055, 5, 4);
    const legs = [];
    for (const side of [-1, 1]) {
        for (let i = 0; i < 4; i++) {
            const leg = new THREE.Group();
            leg.position.set(side * 0.024, 0.004, 0.032 - i * 0.021);
            const limb = new THREE.Mesh(legGeo, bodyMat);
            limb.position.set(0, -0.0425, 0); // верхний конец в пивоте
            leg.add(limb);
            // Светло-серый кончик лапы
            const foot = new THREE.Mesh(footGeo, footMat);
            foot.position.set(0, -0.085, 0);
            leg.add(foot);
            const baseZ = -side * (2.05 + i * 0.12);
            const baseX = (i - 1.5) * 0.3;
            leg.rotation.set(baseX, 0, baseZ);
            g.add(leg);
            legs.push({ leg, baseX, baseZ, phase: (i * 1.7 + (side + 1) * 0.9) });
        }
    }

    g.traverse((o) => {
        if (o.isMesh) o.castShadow = true;
    });

    return { group: g, legs };
}

export function createSpiderWeb() {
    const group = new THREE.Group();

    // Нити паутины
    const threadGeo = new THREE.BufferGeometry();
    threadGeo.setAttribute('position', new THREE.Float32BufferAttribute(buildWebThreads(), 3));
    const threads = new THREE.LineSegments(
        threadGeo,
        new THREE.LineBasicMaterial({ color: 0xdfe6ee, transparent: true, opacity: 0.55 })
    );
    group.add(threads);

    // Паучок
    const spider = makeSpider();
    group.add(spider.group);
    spider.group.position.set(...SPIDER_REST);

    // --- Машина состояний: «сидит» ↔ «лезет по тропе» ---
    const STATIONS = { rest: SPIDER_REST, top: SPIDER_TOP, bot: SPIDER_BOT };
    let station = 'rest';       // текущая/целевая станция
    let moving = false;
    let from = [...SPIDER_REST];
    let to = [...SPIDER_REST];
    let tState = 0;             // время в текущем состоянии
    let dwell = 2 + Math.random() * 3; // сколько сидим на станции
    let moveDur = 3;
    let legPhase = 0;           // накопленная фаза «бегушка» лап

    // Куда паучок двинется дальше: с отдыха — вверх или вниз, с конца тропы —
    // обычно на другой конец, изредка обратно к центру. «Иногда» = случайные
    // простои и направления.
    function pickNext() {
        const r = Math.random();
        if (station === 'rest') return r < 0.45 ? 'top' : r < 0.9 ? 'bot' : 'rest';
        if (r < 0.7) return station === 'top' ? 'bot' : 'top';
        return 'rest';
    }

    // Плавный разворот: цельные ориентации интерполируются slerp-ом.
    const _orient = new THREE.Object3D();
    const _targetQuat = new THREE.Quaternion();
    const _roomDir = new THREE.Vector3(0.7, 0, 0.7); // «в комнату» от угла
    const _lookAt = new THREE.Vector3();

    function update(dt, elapsed) {
        tState += dt;
        if (!moving) {
            if (tState >= dwell) {
                const next = pickNext();
                if (next === station) {
                    dwell = 1.5 + Math.random() * 3; // просто передумал — посидим ещё
                    tState = 0;
                } else {
                    moving = true;
                    tState = 0;
                    from = [...STATIONS[station]];
                    to = [...STATIONS[next]];
                    moveDur = 2 + Math.random() * 2.5;
                    station = next;
                }
            }
        } else if (tState >= moveDur) {
            moving = false;
            tState = 0;
            dwell = 2 + Math.random() * 4;
            from = [...to];
        }

        // Позиция: по пути — smoothstep между станциями, иначе — на станции
        let pos;
        if (moving) {
            const p = Math.min(tState / moveDur, 1);
            pos = lerp3(from, to, p * p * (3 - 2 * p));
        } else {
            pos = from;
        }
        // Лёгкое покачивание телу при движении
        legPhase += dt * (moving ? 16 : 2.2);
        const bob = moving ? Math.sin(legPhase * 0.5) * 0.004 : 0;
        spider.group.position.set(pos[0], pos[1] + bob, pos[2]);

        // Ориентация: в пути — по направлению движения, на станции — в комнату
        if (moving) {
            _lookAt.set(to[0] - from[0], to[1] - from[1], to[2] - from[2]).add(spider.group.position);
        } else {
            _lookAt.copy(spider.group.position).add(_roomDir);
        }
        _orient.position.copy(spider.group.position);
        _orient.lookAt(_lookAt);
        _targetQuat.copy(_orient.quaternion);
        spider.group.quaternion.slerp(_targetQuat, 1 - Math.exp(-8 * dt));

        // Лапы: при движении «бегутик», в покое — едва заметное дрожание
        const amp = moving ? 0.3 : 0.03;
        for (const l of spider.legs) {
            const sway = Math.sin(legPhase + l.phase) * amp;
            l.leg.rotation.x = l.baseX + sway;
            l.leg.rotation.z = l.baseZ + sway * 0.4;
        }
    }

    return { group, update };
}

// ---------------------------------------------------------------------------
// Кошка: сидит лицом к -z (к коробкам). Idle — иногда «облизывает лапу».
// ---------------------------------------------------------------------------

// Кошка с выбором окраса (см. cat-variants.js): createCat(variant) строит
// модель под конкретную кошкацию; setVariant(variant) перекрашивает уже
// созданную модель на лету (материалы общие, пучки «пушистости» создаются
// сразу и переключаются видимостью — геометрия не пересоздаётся).
export function createCat(variant = DEFAULT_CAT) {
    const group = new THREE.Group();
    group.position.set(0, 0, 2.0);
    group.scale.setScalar(0.9);

    const furMat = lambert(variant.fur);
    const lightFurMat = lambert(variant.lightFur);
    const darkMat = lambert(variant.eyes ?? 0x241a10);
    const pinkMat = lambert(0xd98f8f);

    // Задняя часть (округлое «седалище»)
    const haunches = new THREE.Mesh(new THREE.SphereGeometry(0.26, 7, 6), furMat);
    haunches.scale.set(1.05, 0.95, 1.15);
    haunches.position.set(0, 0.24, 0.08);
    group.add(haunches);

    // Корпус (грудь), слегка наклонён вперёд
    const chest = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.22, 0.52, 6), furMat);
    chest.position.set(0, 0.56, -0.03);
    chest.rotation.x = -0.12;
    group.add(chest);

    // Голова: группа с пивотом у шеи — наклоняется при облизывании
    const head = new THREE.Group();
    head.position.set(0, 0.82, -0.06);
    const skull = new THREE.Mesh(new THREE.SphereGeometry(0.17, 7, 6), furMat);
    skull.scale.set(1, 0.95, 0.95);
    skull.position.set(0, 0.1, 0);
    head.add(skull);

    const muzzle = new THREE.Mesh(new THREE.SphereGeometry(0.075, 6, 5), lightFurMat);
    muzzle.position.set(0, 0.04, -0.15);
    head.add(muzzle);

    const nose = new THREE.Mesh(new THREE.SphereGeometry(0.022, 5, 4), pinkMat);
    nose.position.set(0, 0.06, -0.215);
    head.add(nose);

    const eyes = [];
    for (const sx of [-1, 1]) {
        // Форма глаз настраивается вариантом (cat-variants.js): eyeFlatten —
        // сжатие по z, eyeSink — посадка в череп. У большинства кошек
        // дефолт (1 и 0) — шары, выступающие на полшара
        const eye = new THREE.Mesh(new THREE.SphereGeometry(0.028, 6, 5), darkMat);
        eye.position.set(sx * 0.075, 0.14, -0.14 + (variant.eyeSink ?? 0));
        eye.scale.z = variant.eyeFlatten ?? 1;
        head.add(eye);
        eyes.push(eye);

        const ear = new THREE.Mesh(new THREE.ConeGeometry(0.065, 0.14, 4), furMat);
        ear.position.set(sx * 0.1, 0.24, 0.01);
        ear.rotation.z = -sx * 0.25;
        head.add(ear);
    }
    group.add(head);

    // Передние лапы: пивот у «плеча», правая поднимается при облизывании
    const legs = [];
    for (const sx of [-1, 1]) {
        const leg = new THREE.Group();
        leg.position.set(sx * 0.1, 0.52, -0.16);
        const limb = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.5, 0.075), furMat);
        limb.position.set(0, -0.25, 0);
        leg.add(limb);
        const paw = new THREE.Mesh(new THREE.SphereGeometry(0.05, 6, 5), lightFurMat);
        paw.scale.set(1, 0.7, 1.25);
        paw.position.set(0, -0.5, -0.01);
        leg.add(paw);
        group.add(leg);
        legs.push(leg);
    }

    // Хвост: труба по кривой, заворачивает вправо
    const tailGroup = new THREE.Group();
    tailGroup.position.set(0, 0.18, 0.3);
    const tailCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0, 0, 0),
        new THREE.Vector3(0.08, 0.03, 0.16),
        new THREE.Vector3(0.2, 0.05, 0.24),
        new THREE.Vector3(0.3, 0.1, 0.16),
        new THREE.Vector3(0.33, 0.18, 0.04),
    ]);
    const tail = new THREE.Mesh(new THREE.TubeGeometry(tailCurve, 12, 0.035, 5, false), furMat);
    tailGroup.add(tail);
    const tailTip = new THREE.Mesh(new THREE.SphereGeometry(0.04, 6, 5), lightFurMat);
    tailTip.position.copy(tailCurve.getPoint(1));
    tailGroup.add(tailTip);
    group.add(tailGroup);

    // Пучки «пушистости» для очень пушистых кошек (Бася): щёчки, грива и
    // puff на хвосте. Создаются сразу (видимость переключает setVariant),
    // у остальных кошек скрыты. Верх габаритов кошки не поднимают: самая
    // высокая точка — череп, иначе геометрия коробки на кошку не поехала бы.
    const fluff = [];
    for (const sx of [-1, 1]) {
        const cheek = new THREE.Mesh(new THREE.SphereGeometry(0.06, 6, 5), furMat);
        cheek.scale.set(1, 0.85, 1.05);
        cheek.position.set(sx * 0.14, 0.03, -0.04);
        head.add(cheek);
        fluff.push(cheek);
    }
    const mane = new THREE.Mesh(new THREE.SphereGeometry(0.13, 7, 6), furMat);
    mane.scale.set(1.15, 1, 0.75);
    mane.position.set(0, 0.52, -0.19);
    group.add(mane);
    fluff.push(mane);
    const tailPuff = new THREE.Mesh(new THREE.SphereGeometry(0.05, 6, 5), lightFurMat);
    tailPuff.position.copy(tailCurve.getPoint(0.72));
    tailGroup.add(tailPuff);
    fluff.push(tailPuff);
    for (const t of fluff) t.visible = !!variant.fluffy;

    group.traverse((o) => {
        if (o.isMesh) {
            o.castShadow = true;
            o.receiveShadow = true;
        }
    });

    // --- Idle-анимация ---
    let lickStart = -1; // >= 0, пока идёт «облизывание»
    let nextLick = 2.5 + Math.random() * 3;
    const LICK_DUR = 1.6;

    // --- Анимация «ловля мышки»: мышка выбегает к кошке — та наклоняется
    // и выбрасывает передние лапы вперёд, навстречу ---
    let catching = false;
    let catchT = 0;
    const CATCH_DUR = 0.45;

    function pounce() {
        catching = true;
        catchT = 0;
    }

    function reset() {
        catching = false;
        catchT = 0;
        group.rotation.set(0, 0, 0);
        legs[0].rotation.x = 0;
        legs[1].rotation.x = 0;
        head.rotation.x = 0;
    }

    function update(dt, elapsed) {
        // Дыхание
        const breath = 1 + 0.02 * Math.sin(elapsed * 2.2);
        chest.scale.set(breath, 1, breath);

        // Ловля мышки: наклон вперёд + выброс передних лап (поверх idle)
        if (catching) {
            catchT += dt;
            const p = Math.min(catchT / CATCH_DUR, 1);
            const reach = smoothstep(p / 0.25) * (1 - smoothstep((p - 0.5) / 0.3));
            group.rotation.x = -0.32 * reach; // наклон вперёд, к мышке
            legs[0].rotation.x = 1.9 * reach; // обе передние лапы вперёд
            legs[1].rotation.x = 1.9 * reach;
            head.rotation.x = -0.35 * reach;  // голова опускается к мышке
            tailGroup.rotation.y = 0.18 * (1 + 2 * reach) * Math.sin(elapsed * 9); // хвост заметает
            if (p >= 1) {
                reset();
                nextLick = elapsed + 2 + Math.random() * 2; // не облизываться сразу после ловли
            }
            return;
        }

        // Покачивание хвоста
        tailGroup.rotation.y = 0.18 * Math.sin(elapsed * 1.3);

        // Машина состояний «облизывание лапы»: быстро подняла — подержала — опустила
        if (lickStart < 0 && elapsed >= nextLick) {
            lickStart = elapsed;
        }
        let e = 0;
        if (lickStart >= 0) {
            const p = (elapsed - lickStart) / LICK_DUR;
            if (p >= 1) {
                lickStart = -1;
                nextLick = elapsed + 4 + Math.random() * 3;
            } else {
                e = Math.min(smoothstep(p / 0.22), smoothstep((1 - p) / 0.3));
            }
        }
        legs[1].rotation.x = 2.5 * e;  // правая лапа к морде
        head.rotation.x = -0.28 * e;   // голова клонится к лапе
    }

    // Перекраска на лету: материалы общие, поэтому достаточно поменять цвета
    // у четырёх материалов и видимость пучков
    function setVariant(v) {
        furMat.color.setHex(v.fur);
        lightFurMat.color.setHex(v.lightFur);
        darkMat.color.setHex(v.eyes ?? 0x241a10);
        for (const e of eyes) {
            e.scale.z = v.eyeFlatten ?? 1;
            e.position.z = -0.14 + (v.eyeSink ?? 0);
        }
        for (const t of fluff) t.visible = !!v.fluffy;
    }

    return { group, update, pounce, reset, setVariant };
}

// ---------------------------------------------------------------------------
// Мышки: выбегают из-за коробок, описывают дугу и убегают обратно.
// У каждой свой забег (тайминг, дуга) — параметры захардкожены для стабильности.
// ---------------------------------------------------------------------------

const MOUSE_RUNS = [
    // левая дуга от коробок
    { period: 6.5, phase: 0.0, runDur: 2.8,
      p0: [-0.72, -3.10], c1: [-1.70, -2.10], c2: [-1.20, -1.35], p3: [-0.95, -3.05] },
    // правая дуга от коробок
    { period: 7.5, phase: 2.5, runDur: 2.6,
      p0: [1.45, -3.05], c1: [2.20, -1.90], c2: [1.50, -1.25], p3: [1.30, -3.10] },
    // выбег перед коробками и обратно
    { period: 5.5, phase: 4.0, runDur: 2.4,
      p0: [0.35, -2.95], c1: [0.75, -1.50], c2: [-0.15, -1.35], p3: [0.10, -2.95] },
];

// Мышь с вариативностью: каждая часть (длина хвоста, тело, голова, уши)
// получает свой множитель размера из {0.8, 1.0, 1.2} (см. mouse-variants.js).
// Множители применяются к масштабам мешей; позиции подгоняются, чтобы части
// оставались вместе: голова поднимается вместе с телом, нос следует за
// кончиком морды, уши садятся на выросшее тело, хвост тянется от точки
// крепления (толщина трубы не меняется — растёт именно длина).
export function createMouseModel(variant = rollMouseVariant()) {
    const mouse = new THREE.Group();
    // Модель направлена вдоль +z (голова в +z) — ориентация задаётся тангенсом трассы.
    const bodyMat = lambert(0x9b9ba6);
    const earMat = lambert(0xb7a6ab);
    const darkMat = lambert(0x1a1a1a);
    const pinkMat = lambert(0xd99a9a);

    const { tail: kTail, body: kBody, head: kHead, ear: kEar } = variant;
    // Насколько поднялся центр тела: сборка головы следует за ним
    const headLift = 0.085 * (kBody - 1);

    const body = new THREE.Mesh(new THREE.SphereGeometry(0.085, 6, 5), bodyMat);
    body.scale.set(kBody, 0.92 * kBody, 1.45 * kBody);
    body.position.set(0, 0.085 * kBody, -0.01); // низ тела остаётся у пола
    mouse.add(body);

    const headCone = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.15, 6), bodyMat);
    headCone.rotation.x = Math.PI / 2;
    headCone.scale.setScalar(kHead);
    headCone.position.set(0, 0.095 + headLift, 0.115);
    mouse.add(headCone);

    // Нос следует за кончиком морды: конус при масштабировании головы двигает свой кончик
    const nose = new THREE.Mesh(new THREE.SphereGeometry(0.016, 5, 4), pinkMat);
    nose.scale.setScalar(kHead);
    nose.position.set(0, 0.095 + headLift, 0.115 + 0.08 * kHead);
    mouse.add(nose);

    for (const sx of [-1, 1]) {
        const eye = new THREE.Mesh(new THREE.SphereGeometry(0.014, 5, 4), darkMat);
        eye.scale.setScalar(kHead);
        eye.position.set(sx * 0.03 * kHead, 0.125 + headLift, 0.135);
        mouse.add(eye);

        const ear = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.012, 7), earMat);
        // Высота ушей следует за размером тела (иначе при большом теле уши
        // утопают в нём), а размер самих ушей масштабируется независимо
        ear.scale.setScalar(kEar);
        ear.position.set(sx * 0.045, 0.165 * kBody, 0.07);
        ear.rotation.z = -sx * 0.3;
        ear.rotation.x = -0.2;
        mouse.add(ear);
    }

    // Хвост: контрольные точки растягиваются от точки крепления (первая точка
    // кривой, на теле) множителем длины; форма сохраняется пропорционально
    const TAIL_PTS = [
        [0, 0.07, -0.11],    // крепление на теле
        [0.02, 0.09, -0.20],
        [0.06, 0.06, -0.27],
        [0.10, 0.03, -0.32],
    ];
    const tailCurve = new THREE.CatmullRomCurve3(TAIL_PTS.map(([x, y, z]) => new THREE.Vector3(
        x * kTail,
        0.07 + (y - 0.07) * kTail,
        -0.11 + (z + 0.11) * kTail,
    )));
    const tail = new THREE.Mesh(new THREE.TubeGeometry(tailCurve, 8, 0.007, 4, false), pinkMat);
    mouse.add(tail);

    mouse.traverse((o) => {
        if (o.isMesh) o.castShadow = true;
    });

    return mouse;
}

export function createMice(count = 3) {
    const group = new THREE.Group();
    const mice = [];

    for (let i = 0; i < count; i++) {
        const params = MOUSE_RUNS[i % MOUSE_RUNS.length];
        const model = createMouseModel();
        model.visible = false; // на паузе между забегами мышку не видно
        group.add(model);

        const curve = new THREE.CubicBezierCurve3(
            new THREE.Vector3(params.p0[0], 0, params.p0[1]),
            new THREE.Vector3(params.c1[0], 0, params.c1[1]),
            new THREE.Vector3(params.c2[0], 0, params.c2[1]),
            new THREE.Vector3(params.p3[0], 0, params.p3[1])
        );
        mice.push({ model, curve, period: params.period, phase: params.phase, runDur: params.runDur });
    }

    // Масштабный «fade in/out» в начале и конце забега — чтобы мышки не появлялись teleport-ом
    function scaleEnv(u) {
        const e = 0.12;
        if (u < e) return 0.25 + 0.75 * (u / e);
        if (u > 1 - e) return 0.25 + 0.75 * ((1 - u) / e);
        return 1;
    }

    function update(dt, elapsed) {
        for (const m of mice) {
            const t = (elapsed + m.phase) % m.period;
            if (t < m.runDur) {
                const u = t / m.runDur;
                const p = m.curve.getPoint(u);
                const tan = m.curve.getTangent(u);
                m.model.visible = true;
                // побегивание: |sin| даёт 4 прыжка за забег
                m.model.position.set(p.x, Math.abs(Math.sin(u * Math.PI * 4)) * 0.045, p.z);
                m.model.rotation.y = Math.atan2(tan.x, tan.z);
                m.model.scale.setScalar(scaleEnv(u));
            } else {
                m.model.visible = false;
            }
        }
    }

    return { group, update };
}

// ---------------------------------------------------------------------------
// Сыр на блюдце: у стены за спиной кошки (z=+4), чуть левее от неё
// ---------------------------------------------------------------------------

export function createCheese() {
    const cheese = new THREE.Group();
    cheese.position.set(-0.5, 0, 3.72);
    cheese.rotation.y = 0.4;

    // Блюдце — слегка коническая тарелка
    const plate = new THREE.Mesh(
        new THREE.CylinderGeometry(0.13, 0.10, 0.025, 12),
        lambert(0xe8e4da)
    );
    plate.position.y = 0.0125;
    cheese.add(plate);

    // Кусок сыра — клин (треугольная призма)
    const shape = new THREE.Shape();
    shape.moveTo(-0.06, 0);
    shape.lineTo(0.06, 0);
    shape.lineTo(-0.06, 0.065);
    shape.closePath();
    const wedgeGeo = new THREE.ExtrudeGeometry(shape, { depth: 0.075, bevelEnabled: false });
    wedgeGeo.translate(0, 0, -0.0375);
    const wedge = new THREE.Mesh(wedgeGeo, lambert(0xf2c53d));
    wedge.position.y = 0.025;
    wedge.rotation.y = -0.35;
    cheese.add(wedge);

    // «Дынки» — тёмные кружки на гранях клина (дети wedge, чтобы следовать за его поворотом)
    const holeMat = lambert(0xc9962a);
    const holes = [
        [-0.030, 0.020, 0.0395, 0.010],
        [0.005, 0.014, 0.0395, 0.008],
        [-0.030, 0.024, -0.0395, 0.009],
        [0.015, 0.010, -0.0395, 0.007],
    ];
    for (const [hx, hy, hz, hr] of holes) {
        const hole = new THREE.Mesh(new THREE.CircleGeometry(hr, 8), holeMat);
        hole.position.set(hx, hy, hz);
        if (hz < 0) hole.rotation.y = Math.PI;
        wedge.add(hole);
    }

    cheese.traverse((o) => {
        if (o.isMesh) {
            o.castShadow = true;
            o.receiveShadow = true;
        }
    });

    return cheese;
}
