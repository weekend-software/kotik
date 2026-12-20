// Low-poly модели и анимации сцены «Чердак».
// Все размеры в метрах. Координаты зафиксированы планом:
// пол 8x8 (x, z в [-4, 4]), стены до y=2.6, конёк крыши y=3.7 по оси x (z=0),
// коробки у стены z=-4, кошка на (0, 0, 2.0) лицом к -z (к коробкам),
// сыр у стены z=+4 — за спиной кошки.

import * as THREE from 'three';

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

    // Стены z = ±4
    const wallGeo = new THREE.PlaneGeometry(HALF * 2, EAVE_Y);
    const wallBack = new THREE.Mesh(wallGeo, wallMat);
    wallBack.position.set(0, EAVE_Y / 2, -HALF);
    wallBack.receiveShadow = true;
    const wallFront = new THREE.Mesh(wallGeo, wallMat);
    wallFront.position.set(0, EAVE_Y / 2, HALF);
    wallFront.rotation.y = Math.PI;
    wallFront.receiveShadow = true;
    attic.add(wallBack, wallFront);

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
// Кошка: сидит лицом к -z (к коробкам). Idle — иногда «облизывает лапу».
// ---------------------------------------------------------------------------

export function createCat() {
    const group = new THREE.Group();
    group.position.set(0, 0, 2.0);
    group.scale.setScalar(0.9);

    const furMat = lambert(0xd08a45);
    const lightFurMat = lambert(0xecd9b8);
    const darkMat = lambert(0x241a10);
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

    for (const sx of [-1, 1]) {
        const eye = new THREE.Mesh(new THREE.SphereGeometry(0.028, 6, 5), darkMat);
        eye.position.set(sx * 0.075, 0.14, -0.14);
        head.add(eye);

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

    return { group, update, pounce, reset };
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

export function createMouseModel() {
    const mouse = new THREE.Group();
    // Модель направлена вдоль +z (голова в +z) — ориентация задаётся тангенсом трассы.
    const bodyMat = lambert(0x9b9ba6);
    const earMat = lambert(0xb7a6ab);
    const darkMat = lambert(0x1a1a1a);
    const pinkMat = lambert(0xd99a9a);

    const body = new THREE.Mesh(new THREE.SphereGeometry(0.085, 6, 5), bodyMat);
    body.scale.set(1, 0.92, 1.45);
    body.position.set(0, 0.085, -0.01);
    mouse.add(body);

    const headCone = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.15, 6), bodyMat);
    headCone.rotation.x = Math.PI / 2;
    headCone.position.set(0, 0.095, 0.115);
    mouse.add(headCone);

    const nose = new THREE.Mesh(new THREE.SphereGeometry(0.016, 5, 4), pinkMat);
    nose.position.set(0, 0.095, 0.195);
    mouse.add(nose);

    for (const sx of [-1, 1]) {
        const eye = new THREE.Mesh(new THREE.SphereGeometry(0.014, 5, 4), darkMat);
        eye.position.set(sx * 0.03, 0.125, 0.135);
        mouse.add(eye);

        const ear = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.012, 7), earMat);
        ear.position.set(sx * 0.045, 0.165, 0.07);
        ear.rotation.z = -sx * 0.3;
        ear.rotation.x = -0.2;
        mouse.add(ear);
    }

    const tailCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0, 0.07, -0.11),
        new THREE.Vector3(0.02, 0.09, -0.20),
        new THREE.Vector3(0.06, 0.06, -0.27),
        new THREE.Vector3(0.10, 0.03, -0.32),
    ]);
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
