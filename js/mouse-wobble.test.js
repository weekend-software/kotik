// Тесты бокового покачивания бегущих мышек (js/mouse-wobble.js).
// Запуск: node --test  (из корня репозитория) или node --test js/mouse-wobble.test.js
import test from 'node:test';
import assert from 'node:assert/strict';
import {
    createWobble,
    wobbleOffset,
    wobbleSlope,
    wobbleAmp,
    envelope,
    RAMP,
} from './mouse-wobble.js';

// Детерминированный ГПСЧ (тот же принцип, что в models.js) — чтобы тесты были повторяемыми.
function seededRand(seed) {
    let a = seed >>> 0;
    return function () {
        a |= 0;
        a = (a + 0x6D2B79F5) | 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

const TAU = Math.PI * 2;

test('createWobble: параметры в ожидаемых пределах', () => {
    for (let i = 1; i <= 50; i++) {
        const w = createWobble(seededRand(i));
        assert.ok(w.amp1 >= 0.05 && w.amp1 <= 0.12, `amp1=${w.amp1}`);
        assert.ok(w.freq1 >= 1.2 && w.freq1 <= 2.2, `freq1=${w.freq1}`);
        assert.ok(w.phase1 >= 0 && w.phase1 < TAU, `phase1=${w.phase1}`);
        assert.ok(w.amp2 >= 0.015 && w.amp2 <= 0.045, `amp2=${w.amp2}`);
        assert.ok(w.freq2 >= 2.5 && w.freq2 <= 4.5, `freq2=${w.freq2}`);
        assert.ok(w.phase2 >= 0 && w.phase2 < TAU, `phase2=${w.phase2}`);
    }
});

test('createWobble: одинаковый seed даёт одинаковые параметры, разный — разные', () => {
    const a = createWobble(seededRand(42));
    const b = createWobble(seededRand(42));
    const c = createWobble(seededRand(43));
    assert.deepEqual(a, b);
    assert.notDeepEqual(a, c);
});

test('wobbleOffset: в начале дорожки смещение равно нулю (мышка не «сыпется» боком при появлении)', () => {
    for (let i = 1; i <= 20; i++) {
        const w = createWobble(seededRand(i * 7));
        // ===, а не strictEqual: 0 * sin(отрицательной фазы) даёт -0, что эквивалентно 0
        assert.ok(wobbleOffset(w, 0) === 0, `offset=${wobbleOffset(w, 0)}`);
    }
});

test('wobbleOffset: смещение никогда не превышает сумму амплитуд', () => {
    for (let i = 1; i <= 20; i++) {
        const w = createWobble(seededRand(i * 13));
        const limit = wobbleAmp(w);
        for (let u = 0; u <= 1.0001; u += 0.005) {
            const off = wobbleOffset(w, Math.min(u, 1));
            assert.ok(Math.abs(off) <= limit + 1e-12, `u=${u}, off=${off}, limit=${limit}`);
        }
    }
});

test('envelope: 0 до начала дорожки, плавно 0..1 на [0, RAMP], дальше 1', () => {
    assert.equal(envelope(-1), 0);
    assert.equal(envelope(0), 0);
    assert.ok(Math.abs(envelope(RAMP / 2) - 0.5) < 1e-12);
    assert.equal(envelope(RAMP), 1);
    assert.equal(envelope(0.5), 1);
    assert.equal(envelope(2), 1);
});

test('wobbleSlope: аналитическая производная совпадает с численной', () => {
    const h = 1e-5;
    const us = [0.001, 0.02, 0.05, 0.1, RAMP, 0.2, 0.35, 0.5, 0.65, 0.8, 0.95, 0.999];
    for (let i = 1; i <= 10; i++) {
        const w = createWobble(seededRand(i * 31));
        for (const u of us) {
            const numeric = (wobbleOffset(w, u + h) - wobbleOffset(w, u - h)) / (2 * h);
            const analytic = wobbleSlope(w, u);
            assert.ok(
                Math.abs(analytic - numeric) < 1e-4,
                `w#${i} u=${u}: analytic=${analytic}, numeric=${numeric}`
            );
        }
    }
});