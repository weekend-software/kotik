// Тесты вариативности мышек (js/mouse-variants.js): трехпозиционные множители
// размеров (0.8, 1.0, 1.2) с вероятностями (0.2, 0.6, 0.2).
// Запуск: node --test  (из корня репозитория) или node --test js/mouse-variants.test.js
import test from 'node:test';
import assert from 'node:assert/strict';
import {
    rollMouseVariant,
    VARIANT_SIZES,
    VARIANT_PROBS,
    VARIANT_PARTS,
} from './mouse-variants.js';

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

test('константы соответствуют ТЗ: позиции (0.8, 1.0, 1.2), вероятности (0.2, 0.6, 0.2)', () => {
    assert.deepEqual(VARIANT_SIZES, [0.8, 1.0, 1.2]);
    assert.deepEqual(VARIANT_PROBS, [0.2, 0.6, 0.2]);
    assert.deepEqual(VARIANT_PARTS, ['tail', 'body', 'head', 'ear']);
    assert.ok(Math.abs(VARIANT_PROBS.reduce((a, b) => a + b, 0) - 1) < 1e-12,
        'сумма вероятностей = 1');
});

test('все части получают значения строго из множества {0.8, 1.0, 1.2}', () => {
    const rng = seededRand(1);
    for (let i = 0; i < 500; i++) {
        const v = rollMouseVariant(rng);
        assert.deepEqual(Object.keys(v).sort(), [...VARIANT_PARTS].sort(),
            'набор ключей = 4 части');
        for (const part of VARIANT_PARTS) {
            assert.ok(VARIANT_SIZES.includes(v[part]), `${part}=${v[part]}`);
        }
    }
});

test('маргинальное распределение каждой части ≈ (0.2, 0.6, 0.2)', () => {
    const N = 30000;
    const rng = seededRand(42);
    for (const part of VARIANT_PARTS) {
        const counts = [0, 0, 0];
        for (let i = 0; i < N; i++) {
            counts[VARIANT_SIZES.indexOf(rollMouseVariant(rng)[part])]++;
        }
        VARIANT_PROBS.forEach((p, idx) => {
            const freq = counts[idx] / N;
            // σ ≈ 0.0023 при N=30000; допуск 0.02 — это ~8σ
            assert.ok(Math.abs(freq - p) < 0.02,
                `${part}: частота размера ${VARIANT_SIZES[idx]} = ${freq.toFixed(4)}, ожидание ${p}`);
        });
    }
});

test('части независимы: совместная частота ≈ произведение маргинальных', () => {
    const N = 30000;
    const rng = seededRand(7);
    let bothSmall = 0; // tail=0.8 и body=0.8 одновременно
    for (let i = 0; i < N; i++) {
        const v = rollMouseVariant(rng);
        if (v.tail === 0.8 && v.body === 0.8) bothSmall++;
    }
    const expected = N * 0.2 * 0.2;           // 1200
    const sigma = Math.sqrt(N * 0.04 * 0.96); // ~34: биномиальное для p=0.04
    assert.ok(Math.abs(bothSmall - expected) < 4 * sigma,
        `P(tail=0.8, body=0.8): ${bothSmall} при ожидании ${expected} (4σ=${4 * sigma})`);
    // все 9 комбинаций встречаются за 3000 бросков (ожидание ~80 на комбинацию)
    const seen = new Set();
    const rng2 = seededRand(99);
    for (let i = 0; i < 3000; i++) {
        const v = rollMouseVariant(rng2);
        seen.add(`${v.tail}|${v.body}|${v.head}|${v.ear}`);
    }
    assert.ok(seen.size >= 75, `различных комбинаций ${seen.size} из 81`);
});

test('детерминированность: тот же seed — тот же набор, разные — разные', () => {
    const a = rollMouseVariant(seededRand(123));
    const b = rollMouseVariant(seededRand(123));
    const c = rollMouseVariant(seededRand(456));
    assert.deepEqual(a, b);
    assert.notDeepEqual(a, c);
});

test('rng по умолчанию (Math.random) работает: значения в допустимом множестве', () => {
    for (let i = 0; i < 100; i++) {
        const v = rollMouseVariant();
        for (const part of VARIANT_PARTS) {
            assert.ok(VARIANT_SIZES.includes(v[part]), `${part}=${v[part]}`);
        }
    }
});
