// Фоновая музыка (TODO «Режим мышки»): полностью синтезированная на Web Audio,
// без аудиофайлов. Стили: 'jazz' — режим кошки, 'foxtrot' — режим мышки,
// 'classical' — главное меню (та же тема, что у джаза, классическая аранжировка).
//
// Архитектура: чистая функция scheduleBar() раскладывает такты в события нот
// (проверяется тестами без аудио), а планировщик startMusic()/stopMusic()
// раз в 100 мс заглядывает вперёд на LOOKAHEAD секунд и озвучивает события
// через OscillatorNode/шумовой буфер. Музыка тише звуковых эффектов и уходит
// через общий узел master (плавно гаснет при остановке).
import { getAudioContext } from './audio.js';

/** MIDI-нота → частота (Гц). */
export function midiToFreq(m) {
    return 440 * Math.pow(2, (m - 69) / 12);
}

// --- Стили ---
// Свинг в джазе: восьмая «и» (off-beat) ставится на 2/3 доли, а не на 1/2.
const SWING = 2 / 3;

// Джаз: 112 BPM, 4/4, колорит — шагающий бас (кварты по тонам аккорда),
// райд-паттерн «ding, ding-a-ding, ding, ding-a-ding», компакльные стаки
// аккордов и лёгкая мелодия по пентатонике. Круг: Cmaj7 | A7 | Dm7 | G7 (I-vi-ii-V).
const JAZZ = {
    bpm: 112,
    // бас на каждый бит: [корень, терция, квинта, септима/6-я]
    chords: [
        { bass: [48, 52, 55, 59], stab: [52, 55, 59] }, // Cmaj7: E3 G3 B3
        { bass: [45, 49, 52, 55], stab: [49, 52, 55] }, // A7:   C#3 E3 G3
        { bass: [38, 41, 45, 48], stab: [41, 45, 48] }, // Dm7:  F3 A3 C4
        { bass: [43, 47, 50, 53], stab: [47, 50, 53] }, // G7:   B3 D4 F4
    ],
    // райд: биты 1, 2, «и»-свинг, 3, 4, «и»-свинг (доли от начала такта)
    ride: [0, 1, 1 + SWING, 2, 3, 3 + SWING],
    // компакция: вниз такта и свинг-«и» третьей доли
    comp: [0, 2 + SWING],
    // мелодия на 4 такта (b — доля, d — длительность в долях)
    melody: [
        [{ b: 0, d: 1, m: 76 }, { b: 1 + SWING, d: 1 / 3, m: 74 }, { b: 2, d: 1 + SWING, m: 72 }],
        [{ b: 0, d: 1, m: 73 }, { b: 1 + SWING, d: 1 / 3, m: 71 }, { b: 2, d: 1, m: 69 }, { b: 3 + SWING, d: 1 / 3, m: 67 }],
        [{ b: 0, d: 1, m: 74 }, { b: 1 + SWING, d: 1 / 3, m: 76 }, { b: 2, d: 1 + SWING, m: 72 }],
        [{ b: 0, d: 1, m: 71 }, { b: 1 + SWING, d: 1 / 3, m: 74 }, { b: 2, d: 1, m: 77 }, { b: 3 + SWING, d: 1 / 3, m: 76 }],
    ],
    melodyType: 'triangle',
    melodyGain: 0.05,
};

// Фокстрот: 120 BPM, 4/4, без свинга — классическое «oom-pah»: бас корень/квинта
// на 1 и 3 доли, аккорд на 2 и 4, светлая синкопированная мелодия.
// Круг: C | Am | F | G7 (I-vi-IV-V).
const FOXTROT = {
    bpm: 120,
    // бас: [корень на 1, квинта на 3]
    chords: [
        { bass: [48, 43], pah: [60, 64, 67] }, // C:   C3 G2 | E4? — C4 E4 G4
        { bass: [45, 40], pah: [57, 60, 64] }, // Am:  A3 C4 E4
        { bass: [41, 48], pah: [57, 60, 65] }, // F:   A3 C4 F4
        { bass: [43, 50], pah: [59, 62, 65] }, // G7:  B3 D4 F4
    ],
    melody: [
        [{ b: 0, d: 0.5, m: 72 }, { b: 0.5, d: 0.5, m: 76 }, { b: 1.5, d: 0.5, m: 79 }, { b: 2, d: 1, m: 76 }, { b: 3.5, d: 0.5, m: 74 }],
        [{ b: 0, d: 0.5, m: 72 }, { b: 1, d: 0.5, m: 69 }, { b: 2, d: 0.5, m: 72 }, { b: 2.5, d: 0.5, m: 76 }, { b: 3, d: 1, m: 72 }],
        [{ b: 0, d: 0.5, m: 77 }, { b: 0.5, d: 0.5, m: 76 }, { b: 1.5, d: 0.5, m: 72 }, { b: 2, d: 1, m: 69 }, { b: 3.5, d: 0.5, m: 72 }],
        [{ b: 0, d: 0.5, m: 74 }, { b: 1, d: 0.5, m: 77 }, { b: 1.5, d: 0.5, m: 79 }, { b: 2, d: 1, m: 77 }, { b: 3.5, d: 0.5, m: 74 }],
    ],
    melodyType: 'square',
    melodyGain: 0.028,
};

// Классика: 100 BPM, 4/4, без свинга — та же тема, что у джаза (тот же круг
// Cmaj7 | A7 | Dm7 | G7 и те же ноты мелодии), но «классическая» подача:
// альберти-бас (арпеджио восьмыми), мягкий тянучий бас корень/квинта и
// напевная мелодия.
const CLASSICAL = {
    bpm: 100,
    // бас: [корень на 1, квинта на 3]; arp: цикл альберти (восьмые, ×2 за такт)
    chords: [
        { bass: [48, 55], arp: [48, 55, 52, 60] }, // Cmaj7: C3 G3 | E3 C4
        { bass: [45, 52], arp: [45, 52, 49, 57] }, // A7:   A2 E3 | C#3 A3
        { bass: [50, 57], arp: [50, 57, 53, 62] }, // Dm7:  D3 A3 | F3 D4
        { bass: [43, 50], arp: [43, 50, 47, 55] }, // G7:   G2 D3 | B2 G3
    ],
    // мелодия — те же ноты, что у джаза, но ровный ритм и длинные длительности
    melody: [
        [{ b: 0, d: 1.5, m: 76 }, { b: 1.5, d: 0.5, m: 74 }, { b: 2, d: 2, m: 72 }],
        [{ b: 0, d: 1, m: 73 }, { b: 1, d: 1, m: 71 }, { b: 2, d: 1, m: 69 }, { b: 3, d: 1, m: 67 }],
        [{ b: 0, d: 1, m: 74 }, { b: 1, d: 1, m: 76 }, { b: 2, d: 2, m: 72 }],
        [{ b: 0, d: 1, m: 71 }, { b: 1, d: 1, m: 74 }, { b: 2, d: 1, m: 77 }, { b: 3, d: 1, m: 76 }],
    ],
    melodyType: 'sine',
    melodyGain: 0.055,
};

const STYLES = { jazz: JAZZ, foxtrot: FOXTROT, classical: CLASSICAL };

/** Длительность такта в секундах. */
export function barDuration(style) {
    return (4 * 60) / STYLES[style].bpm;
}

/**
 * Расписание одного такта (чистая функция — тестируется без аудио).
 * @param {'jazz'|'foxtrot'|'classical'} style
 * @param {number} barIndex номер такта (циклируется по кругу прогрессии)
 * @param {number} t0 время начала такта в секундах (часы AudioContext)
 * @param {(note: object) => void} emit колбэк на каждое событие:
 *        {t, freq, dur, type, gain, kind: 'tone'|'noise'}
 */
export function scheduleBar(style, barIndex, t0, emit) {
    const S = STYLES[style];
    const beat = 60 / S.bpm;
    const chord = S.chords[barIndex % S.chords.length];
    const at = (beats) => t0 + beats * beat;

    if (style === 'jazz') {
        // шагающий бас: кварта на каждый бит
        chord.bass.forEach((m, i) => {
            emit({ t: at(i), freq: midiToFreq(m), dur: beat * 0.9, type: 'sine', gain: 0.09, kind: 'tone' });
        });
        // райд: шипящий колорит (шум через highpass)
        for (const b of S.ride) {
            emit({ t: at(b), freq: 0, dur: 0.06, type: 'noise', gain: 0.022, kind: 'noise', hp: 6000 });
        }
        // компакция: короткие стаки аккорда
        for (const b of S.comp) {
            for (const m of chord.stab) {
                emit({ t: at(b), freq: midiToFreq(m), dur: 0.16, type: 'triangle', gain: 0.032, kind: 'tone' });
            }
        }
    } else if (style === 'classical') {
        // бас: корень на 1 и квинта на 3 доли — мягкие, тянучие
        chord.bass.forEach((m, i) => {
            emit({
                t: at(i * 2), freq: midiToFreq(m), dur: beat * (i === 0 ? 1.7 : 1.5),
                type: 'sine', gain: i === 0 ? 0.07 : 0.05, kind: 'tone',
            });
        });
        // альберти: арпеджио восьмыми — два цикла четвёрок за такт
        for (let i = 0; i < 8; i++) {
            const m = chord.arp[i % chord.arp.length];
            emit({ t: at(i * 0.5), freq: midiToFreq(m), dur: beat * 0.42, type: 'sine', gain: 0.026, kind: 'tone' });
        }
    } else {
        // «oom»: бас корень/квинта на 1 и 3 доли
        chord.bass.forEach((m, i) => {
            emit({ t: at(i * 2), freq: midiToFreq(m), dur: beat * 1.6, type: 'sine', gain: 0.085, kind: 'tone' });
        });
        // «pah»: аккорд на 2 и 4 доли
        for (const b of [1, 3]) {
            for (const m of chord.pah) {
                emit({ t: at(b), freq: midiToFreq(m), dur: 0.18, type: 'triangle', gain: 0.038, kind: 'tone' });
            }
        }
    }

    // мелодия (общая для всех стилей)
    const mel = S.melody[barIndex % S.melody.length];
    for (const n of mel) {
        emit({
            t: at(n.b), freq: midiToFreq(n.m), dur: n.d * beat * 0.92,
            type: S.melodyType, gain: S.melodyGain, kind: 'tone',
        });
    }
}

// --- Озвучка и планировщик ---
const LOOKAHEAD = 0.35;   // за сколько секунд до момента расставлять ноты
const TICK_MS = 100;      // частота планировщика

let timer = null;         // setInterval
let style = null;         // текущий стиль ('jazz' | 'foxtrot' | 'classical')
let master = null;        // общий узел музыки (тише эффектов, плавно гаснет)
let noiseBuf = null;      // буфер белого шума (райдам)
let nextBarT = 0;         // начало следующего такта (в часах ctx)
let barIndex = 0;

function playNote(c, note) {
    const g = c.createGain();
    g.connect(master);
    if (note.kind === 'noise') {
        // шумовой импульс через highpass — «цыканье» райда
        const src = c.createBufferSource();
        src.buffer = noiseBuf;
        const hp = c.createBiquadFilter();
        hp.type = 'highpass';
        hp.frequency.value = note.hp || 6000;
        src.connect(hp);
        hp.connect(g);
        g.gain.setValueAtTime(note.gain, note.t);
        g.gain.exponentialRampToValueAtTime(0.0001, note.t + note.dur);
        src.start(note.t);
        src.stop(note.t + note.dur + 0.02);
        return;
    }
    const osc = c.createOscillator();
    osc.type = note.type;
    osc.frequency.setValueAtTime(note.freq, note.t);
    osc.connect(g);
    g.gain.setValueAtTime(0.0001, note.t);
    g.gain.exponentialRampToValueAtTime(note.gain, note.t + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, note.t + note.dur);
    osc.start(note.t);
    osc.stop(note.t + note.dur + 0.05);
}

function tick() {
    const c = getAudioContext();
    if (!c || !master) return;
    // расставляем такты, которые начнутся в ближайшие LOOKAHEAD секунд
    while (nextBarT < c.currentTime + LOOKAHEAD) {
        scheduleBar(style, barIndex, nextBarT, (note) => playNote(c, note));
        nextBarT += barDuration(style);
        barIndex += 1;
    }
}

/**
 * Запустить фоновую музыку. Тот же стиль повторно — no-op (музыка не сбрасывается).
 * @param {'jazz'|'foxtrot'|'classical'} s
 */
export function startMusic(s) {
    if (!STYLES[s]) return;
    if (timer !== null && style === s) return;
    stopMusic();
    const c = getAudioContext();
    if (!c) return; // без Web Audio музыка просто не играет
    style = s;
    master = c.createGain();
    master.gain.value = 0.9;
    master.connect(c.destination);
    if (!noiseBuf) {
        noiseBuf = c.createBuffer(1, Math.ceil(c.sampleRate * 0.2), c.sampleRate);
        const data = noiseBuf.getChannelData(0);
        for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    }
    barIndex = 0;
    nextBarT = c.currentTime + 0.08;
    tick();
    timer = setInterval(tick, TICK_MS);
}

/** Остановить музыку: уже расставленные ноты плавно гаснут за 0.2 с. */
export function stopMusic() {
    if (timer !== null) {
        clearInterval(timer);
        timer = null;
    }
    if (master) {
        const c = getAudioContext();
        const m = master;
        master = null;
        const t = c ? c.currentTime : 0;
        m.gain.setValueAtTime(m.gain.value, t);
        m.gain.exponentialRampToValueAtTime(0.0001, t + 0.2);
        setTimeout(() => { try { m.disconnect(); } catch (e) { /* уже отключён */ } }, 300);
    }
    style = null;
}