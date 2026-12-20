// Тесты фоновой музыки (js/music.js): расписание тактов без аудио.
// Запуск: node --test  (из корня репозитория) или node --test js/music.test.js
import test from 'node:test';
import assert from 'node:assert/strict';
import { midiToFreq, barDuration, scheduleBar } from './music.js';

const SWING = 2 / 3; // свинг-восьмая: «и» на 2/3 доли

// Собрать события такта в массив (чистый сбор для проверок).
function collect(style, barIndex, t0 = 10) {
    const notes = [];
    scheduleBar(style, barIndex, t0, (n) => notes.push(n));
    return notes;
}

test('midiToFreq: эталонные ноты', () => {
    assert.ok(Math.abs(midiToFreq(69) - 440) < 1e-9);          // ля-ля 440 Гц
    assert.ok(Math.abs(midiToFreq(57) - 220) < 1e-9);          // ля 220 Гц
    assert.ok(Math.abs(midiToFreq(60) - 261.6256) < 1e-3);     // до первой октавы
});

test('barDuration: джаз 112 BPM ≈ 2.143 с, фокстрот 120 BPM = 2 с, классика 100 BPM = 2.4 с', () => {
    assert.ok(Math.abs(barDuration('jazz') - 240 / 112) < 1e-9);
    assert.ok(Math.abs(barDuration('foxtrot') - 2.0) < 1e-9);
    assert.ok(Math.abs(barDuration('classical') - 2.4) < 1e-9);
});

test('джаз: шагающий бас — кварта на каждый бит, круг Cmaj7|A7|Dm7|G7', () => {
    const beat = 60 / 112;
    const t0 = 5;
    const bassFreqs = [
        [48, 52, 55, 59], // Cmaj7
        [45, 49, 52, 55], // A7
        [38, 41, 45, 48], // Dm7
        [43, 47, 50, 53], // G7
    ];
    for (let bar = 0; bar < 4; bar++) {
        const bass = collect('jazz', bar, t0).filter((n) => n.kind === 'tone' && n.type === 'sine');
        assert.equal(bass.length, 4, `такт ${bar}: бас — 4 кварты`);
        bass.forEach((n, i) => {
            assert.ok(Math.abs(n.t - (t0 + i * beat)) < 1e-9, `такт ${bar} нота ${i}: бит ${i}`);
            assert.ok(Math.abs(n.freq - midiToFreq(bassFreqs[bar][i])) < 1e-9,
                `такт ${bar} нота ${i}: тон аккорда`);
        });
    }
});

test('джаз: райд — 6 шумовых импульсов со свингом (1, 2, 2и, 3, 4, 4и)', () => {
    const beat = 60 / 112;
    const t0 = 7;
    const rides = collect('jazz', 0, t0).filter((n) => n.kind === 'noise');
    assert.equal(rides.length, 6);
    const expected = [0, 1, 1 + SWING, 2, 3, 3 + SWING].map((b) => t0 + b * beat);
    rides.forEach((n, i) => {
        assert.ok(Math.abs(n.t - expected[i]) < 1e-9, `райл ${i}: t=${n.t}, ожидание ${expected[i]}`);
        assert.ok(n.hp >= 5000, `райл ${i}: highpass для шипящего колорита`);
    });
});

test('джаз: компакция — стаки аккорда на 1 и 2и (свинг), по 3 ноты', () => {
    const beat = 60 / 112;
    const t0 = 3;
    const stabs = collect('jazz', 0, t0).filter((n) => n.type === 'triangle' && n.gain < 0.04);
    assert.equal(stabs.length, 6); // 2 позиции × 3 ноты
    const positions = [...new Set(stabs.map((n) => n.t))].sort((a, b) => a - b);
    assert.equal(positions.length, 2);
    assert.ok(Math.abs(positions[0] - t0) < 1e-9, 'первая позиция — вниз такта');
    assert.ok(Math.abs(positions[1] - (t0 + (2 + SWING) * beat)) < 1e-9, 'вторая — свинг-«и» 3-й доли');
});

test('фокстрот: «oom-pah» — бас на 1 и 3, аккорд на 2 и 4', () => {
    const beat = 0.5;
    const t0 = 11;
    const notes = collect('foxtrot', 0, t0);
    const bass = notes.filter((n) => n.kind === 'tone' && n.type === 'sine');
    assert.equal(bass.length, 2);
    assert.ok(Math.abs(bass[0].t - t0) < 1e-9, 'oom — 1 доля');
    assert.ok(Math.abs(bass[1].t - (t0 + 2 * beat)) < 1e-9, 'oom — 3 доля');
    const pah = notes.filter((n) => n.type === 'triangle');
    assert.equal(pah.length, 6); // 2 позиции × 3 ноты
    const positions = [...new Set(pah.map((n) => n.t))].sort((a, b) => a - b);
    assert.equal(positions.length, 2);
    assert.ok(Math.abs(positions[0] - (t0 + beat)) < 1e-9, 'pah — 2 доля');
    assert.ok(Math.abs(positions[1] - (t0 + 3 * beat)) < 1e-9, 'pah — 4 доля');
});

test('мелодия: ноты в разумном диапазоне и укладываются в такт (оба стиля)', () => {
    for (const style of ['jazz', 'foxtrot']) {
        const barDur = barDuration(style);
        for (let bar = 0; bar < 4; bar++) {
            const t0 = 0;
            const mel = collect(style, bar, t0).filter((n) => n.kind === 'tone' && n.gain <= 0.05
                && n.type !== 'sine' && !(n.type === 'triangle' && n.gain < 0.04));
            assert.ok(mel.length >= 3, `${style} такт ${bar}: мелодия не пропала`);
            for (const n of mel) {
                assert.ok(n.t >= t0 - 1e-9 && n.t < t0 + barDur, `${style} такт ${bar}: нота в такте`);
                assert.ok(n.freq >= midiToFreq(60) && n.freq <= midiToFreq(84),
                    `${style} такт ${bar}: диапазон мелодии ${n.freq.toFixed(1)} Гц`);
            }
        }
    }
});

test('classical: та же тема, что у джаза — мелодия нот-в-ноту, ритм ровный', () => {
    // регистр мелодии (G4 и выше) отличим от аккомпанемента (альберти/бас ≤ D4)
    const melFreqs = (style) => [0, 1, 2, 3].map((bar) =>
        collect(style, bar, 0)
            .filter((n) => n.freq >= midiToFreq(67))
            .map((n) => n.freq));
    assert.deepEqual(melFreqs('classical'), melFreqs('jazz'), 'мелодия совпадает с джазовой нот-в-ноту');
    // все события — на сетке восьмых: свинга в классике нет
    const beat = barDuration('classical') / 4;
    for (let bar = 0; bar < 4; bar++) {
        for (const n of collect('classical', bar, 0)) {
            const pos = n.t / (beat / 2); // позиция в восьмых от начала такта
            assert.ok(Math.abs(pos - Math.round(pos)) < 1e-6,
                `такт ${bar}: t=${n.t} не на сетке восьмых`);
        }
    }
});

test('classical: альберти — 8 восьмых за такт, два цикла одной четвёнки', () => {
    const beat = 0.6; // 100 BPM
    const t0 = 4;
    const arp = collect('classical', 0, t0).filter((n) => n.type === 'sine' && n.gain === 0.026);
    assert.equal(arp.length, 8);
    arp.forEach((n, i) => {
        assert.ok(Math.abs(n.t - (t0 + i * 0.5 * beat)) < 1e-9, `восьмая ${i}: t=${n.t}`);
    });
    const tones = arp.map((n) => Math.round(69 + 12 * Math.log2(n.freq / 440)));
    assert.deepEqual(tones, [48, 55, 52, 60, 48, 55, 52, 60], 'цикл C3 G3 E3 C4 ×2');
});

test('classical: бас — корень на 1 долю, квинта на 3', () => {
    const beat = 0.6;
    const t0 = 6;
    const bass = collect('classical', 0, t0)
        .filter((n) => n.type === 'sine' && (n.gain === 0.07 || n.gain === 0.05));
    assert.equal(bass.length, 2);
    assert.ok(Math.abs(bass[0].t - t0) < 1e-9, 'корень — 1 доля');
    assert.ok(Math.abs(bass[1].t - (t0 + 2 * beat)) < 1e-9, 'квинта — 3 доля');
    assert.ok(Math.abs(bass[0].freq - midiToFreq(48)) < 1e-9, 'корень C3');
    assert.ok(Math.abs(bass[1].freq - midiToFreq(55)) < 1e-9, 'квинта G3');
});

test('прогрессия зациклена: такт 4 идентичен такту 0', () => {
    for (const style of ['jazz', 'foxtrot', 'classical']) {
        const a = collect(style, 0, 0);
        const b = collect(style, 4, 0);
        assert.deepEqual(a, b, `${style}: круг прогрессии`);
    }
});

test('расписание детерминировано и все события внутри такта', () => {
    for (const style of ['jazz', 'foxtrot', 'classical']) {
        const barDur = barDuration(style);
        const t0 = 100;
        const a = collect(style, 1, t0);
        const b = collect(style, 1, t0);
        assert.deepEqual(a, b);
        for (const n of a) {
            assert.ok(n.t >= t0 - 1e-9 && n.t < t0 + barDur, `${style}: событие t=${n.t} вне такта`);
            assert.ok(n.gain > 0 && n.gain <= 0.1, `${style}: громкость ноты в фоне (${n.gain})`);
            assert.ok(n.dur > 0);
        }
    }
});